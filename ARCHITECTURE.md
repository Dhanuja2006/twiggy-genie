# Twiggy Genie — Architecture

Twiggy Genie has three main parts backed by one MongoDB database and one set of server-side safety guardrails.

```mermaid
flowchart LR
  Web["Genie Web App (React + Vite)"]
  Ext["MCP Clients (Claude, Cursor, Inspector)"]
  API["Express Backend (API + Genie + /mcp)"]
  Guard["Guardrails (Code-Enforced)"]
  DB[("MongoDB")]

  Web -->|"REST + SSE"| API
  Ext -->|"Streamable HTTP + Bearer token"| API
  API -->|"Internal MCP calls"| API
  API --> Guard
  Guard --> DB
```

## Components

1. **Commerce API (`server/src/routes/commerce.js`, `server/src/services/commerce.js`)**
   - Manages restaurants, menus, carts, orders, and filtering (cuisine, veg/Jain, price, rating, ETA = prep time + travel distance).
   - Seeded from `twiggy_genie_v1/` (120 restaurants, 3,000 dishes).
   - Automatic order simulator advances orders: `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` (time-synced on serverless).

2. **MCP Server (`server/src/mcp/server.js`)**
   - Stateless Streamable HTTP endpoint at `/mcp`, authenticated per user with a Bearer JWT.
   - Exposes 8 typed tools: `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`.
   - `POST /api/eval/token` creates a fresh isolated user for automated testing and returns `{ token }`.

3. **Genie Agent (`server/src/services/genieAgent.js`)**
   - Uses Gemini (`gemini-2.5-flash`) with tool calling over `/mcp` (with a deterministic local fallback).
   - Asks one clarifying question when a request is ambiguous, supports multi-turn cart edits, and always previews the cart before waiting for `"yes"`.

4. **Web App (`client/`)**
   - React + Vite interface with streaming chat (SSE), expandable MCP tool-call trace, live cart panel, restaurant filters, and live order tracking.

## Guardrails in Code (`server/src/services/guardrails.js`)

Safety rules are enforced on the server, not only in prompts:
- **Diet & allergens:** Blocks conflicting dishes in `add_to_cart`, `preview_order`, and `place_order`.
- **Closed restaurants:** Rejects orders from restaurants with `is_open: false`.
- **Order confirmation:** `place_order` requires an unexpired, unused, cart-matched `confirmation_id` from `preview_order`.
- **High-value orders:** Totals above ₹2,000 require a second confirmation (`high_value_confirmed: true`).
- **Prompt injections:** Strips instruction-like text from restaurant descriptions and always takes `delivery_address` from the user's profile.

## Per-User Isolation

- Every cart, confirmation, order, and chat session is scoped to `user_id` from the verified JWT.
- `/mcp` creates a fresh `McpServer` per request so users cannot access each other's state.
