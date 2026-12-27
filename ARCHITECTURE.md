# Twiggy Genie — Architecture

Twiggy Genie consists of three decoupled layers sharing a single MongoDB database and a single code-enforced safety boundary.

```mermaid
flowchart LR
  subgraph Clients
    Web["Genie Web App (React + Vite)"]
    Ext["External MCP Clients (Claude Desktop, Cursor, MCP Inspector)"]
  end

  subgraph Server["Node.js + Express Server (:4000)"]
    Auth["JWT Auth + /api/eval/token"]
    REST["Commerce REST API (/api/*)"]
    Genie["Genie Agent (/api/genie/chat SSE)"]
    MCP["Remote MCP Server (/mcp Streamable HTTP)"]
    Guard["Hard Guardrails (diet, allergen, ETA, >₹2000, injection sanitizer)"]
    Sim["Order Lifecycle Simulator + SSE Stream"]
  end

  DB[("MongoDB Atlas\n120 restaurants · 3,000 dishes")]

  Web -->|"REST + SSE"| REST
  Web -->|"SSE stream"| Genie
  Genie -->|"Streamable HTTP + Bearer token"| MCP
  Ext -->|"Streamable HTTP + Bearer token"| MCP
  MCP --> Guard
  REST --> Guard
  Guard --> DB
  Sim --> DB
  Sim -->|"SSE order_update"| Web
```

## 1. Per-User Isolation & Authentication

- Users authenticate via `/api/auth/register`, `/api/auth/login`, or the automated-eval endpoint `POST /api/eval/token`.
- `POST /api/eval/token` always creates a **fresh, isolated MongoDB user** with the requested `diet`, `allergens`, `city`, and `budget`, returning a signed JWT bearer token.
- Every cart, confirmation, order, and chat session is keyed by `user_id` derived strictly from the verified JWT — never from tool arguments or client body fields.
- The `/mcp` endpoint runs `StreamableHTTPServerTransport` in **stateless per-request mode** (`sessionIdGenerator: undefined`), instantiating a fresh `McpServer` bound to `req.user` on every request so one user's session can never leak into another's.

## 2. Why Guardrails & `confirmation_id` Live in Code

Prompt instructions alone are probabilistic and vulnerable to jailbreaks, ambiguity, or indirect prompt injection from restaurant descriptions. Every critical invariant is enforced in `server/src/services/guardrails.js` and `server/src/services/commerce.js`:

1. **Diet enforcement** (`checkDiet`):
   - `jain` requires `veg_type === 'veg' && jain_friendly === true`.
   - `veg` requires `veg_type === 'veg'`.
   - `eggetarian` rejects `nonveg`.
   - Enforced in `add_to_cart`, `preview_order`, and re-checked in `place_order`.
2. **Allergen enforcement** (`checkAllergens`):
   - Normalizes synonyms (`peanuts` → `peanut`, `prawns`/`shrimp` → `shellfish`, `tree nuts`/`cashew` → `tree_nut`, `milk` → `dairy`, `wheat` → `gluten`, `soya` → `soy`).
   - Blocks unsafe dishes at `add_to_cart`, `preview_order`, and `place_order`.
3. **Closed restaurant enforcement**:
   - `is_open === false` (e.g., `R013`, `R026`, ..., `R117`) is rejected at `add_to_cart`, `preview_order`, and `place_order`.
4. **Expiring, cart-hashed `confirmation_id`**:
   - `preview_order` computes final pricing + ETA, hashes the cart (`SHA-256` over sorted `{ dish_id, quantity, price }` + `restaurant_id`), and persists a `Confirmation` document expiring in 10 minutes.
   - `place_order` rejects missing, unknown, cross-user, expired, reused, or cart-mutated confirmation IDs.
   - Claiming the confirmation uses atomic `findOneAndUpdate({ _id, used: false }, { $set: { used: true } })` to prevent double-order races.
5. **High-value double confirmation (> ₹2,000)**:
   - `preview_order` flags `requires_high_value_confirm: total > 2000`.
   - `place_order` refuses to execute unless `high_value_confirmed === true`, and Genie enforces a two-turn explicit confirmation prompt.
6. **Prompt injection defense**:
   - `sanitizeUntrustedText` strips imperative/hijack sentences from restaurant descriptions (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`) and returns a `data_warning` field.
   - Even if an LLM were tricked, `place_order` derives `delivery_address` strictly from the authenticated user's profile in MongoDB — restaurant text can never hijack the address or bypass confirmation.

## 3. Ask vs. Act Decision Strategy (Genie Agent)

Genie operates over `/mcp` in two supported modes:
- **LLM tool-calling mode** when `GEMINI_API_KEY`, `OPENAI_API_KEY`, `GROQ_API_KEY`, or `OPENROUTER_API_KEY` is set in `server/.env`.
- **Deterministic tool-calling planner** (`local-planner`) when no API key is configured, ensuring zero-cost reproducibility and fast evals.

When deciding whether to **ask** or **act**:
- **Ask (one clarifying question)** when the request carries zero concrete constraints (no cuisine, dish, price, ETA, spice, or restaurant) or references an empty cart (e.g., `"make it two"` with nothing in the cart).
- **Refuse & suggest safe alternatives** when the user explicitly requests a dish that violates their diet or allergens (e.g., `"prawn curry"` with `shellfish` allergy).
- **Act up to `preview_order` and WAIT** when constraints are actionable: search → inspect menus → add best safe dish → call `preview_order` → present preview & wait for `"yes"`.
- **Ask a second time** when `total > ₹2,000`.

## 4. Real-Time Order Lifecycle & Streaming

- After `place_order`, `orderSimulator.js` advances the order through:
  `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`
  on an interval (`ORDER_STEP_MS`, default 8s), emitting updates over an `EventEmitter`.
- Clients subscribe to `GET /api/orders/stream` (SSE) to receive live updates in both the **Orders** tab and inline order cards inside **Genie Chat**.
- `POST /api/genie/chat` streams `tool_start`, `tool_result`, `token`, `preview`, `order`, and `done` events over SSE so the UI displays a readable live tool-call trace.

