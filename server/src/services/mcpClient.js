import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { config } from '../config.js';

/**
 * Creates a real MCP client connected over Streamable HTTP to /mcp
 * using the authenticated user's bearer token.
 * Genie uses this exact client so every action goes through the same MCP server contract.
 */
export async function withMcpClient(token, fn, baseUrl) {
  const client = new Client({
    name: 'twiggy-genie-web-agent',
    version: '1.0.0',
  });

  const resolvedBase = (baseUrl || config.publicUrl).replace(/\/$/, '');
  const mcpUrl = new URL(`${resolvedBase}/mcp`);
  const transport = new StreamableHTTPClientTransport(mcpUrl, {
    requestInit: {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  });

  await client.connect(transport);
  try {
    return await fn(client);
  } finally {
    await client.close().catch(() => {});
  }
}

export async function callMcpTool(client, name, args = {}, trace = []) {
  const started = Date.now();
  const result = await client.callTool({ name, arguments: args });
  const latencyMs = Date.now() - started;

  let parsed = null;
  if (result.structuredContent) {
    parsed = result.structuredContent;
  } else if (result.content && result.content[0]?.text) {
    try {
      parsed = JSON.parse(result.content[0].text);
    } catch {
      parsed = { raw: result.content[0].text };
    }
  }

  const entry = {
    tool: name,
    args,
    is_error: Boolean(result.isError),
    latency_ms: latencyMs,
    summary: summarizeToolResult(name, parsed, Boolean(result.isError)),
    result: parsed,
  };
  trace.push(entry);

  return entry;
}

function summarizeToolResult(tool, data, isError) {
  if (!data) return isError ? 'Error' : 'Done';
  if (isError) return data.error || 'Blocked by guardrail';
  switch (tool) {
    case 'search_restaurants':
      return `Found ${data.total_found ?? data.restaurants?.length ?? 0} restaurants in ${data.city || 'city'}`;
    case 'get_menu': {
      const safeCount = (data.dishes || []).filter((d) => d.safe_for_user).length;
      return `${data.restaurant?.name}: ${safeCount}/${data.total_dishes} safe dishes`;
    }
    case 'add_to_cart':
      return `Cart has ${data.item_count} item(s) · ₹${data.total}`;
    case 'view_cart':
      return data.item_count > 0 ? `${data.item_count} item(s) · ₹${data.total}` : 'Cart is empty';
    case 'preview_order':
      return `Preview ${data.confirmation_id} · ₹${data.total} · ETA ${data.eta_minutes}m`;
    case 'place_order':
      return `Placed ${data.order_id} · ${data.status} · ₹${data.total}`;
    case 'track_order':
      return `${data.order_id}: ${data.status}`;
    case 'cancel_order':
      return `Cancelled ${data.order_id}`;
    default:
      return 'OK';
  }
}

