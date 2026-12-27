import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';
import {
  searchRestaurants,
  getMenu,
  addToCart,
  viewCart,
  previewOrder,
  placeOrder,
  trackOrder,
  cancelOrder,
} from '../services/commerce.js';

const restaurantSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  city: z.string(),
  cuisine: z.string(),
  description: z.string(),
  data_warning: z.string().nullable(),
  rating: z.number(),
  open_hours: z.string(),
  is_open: z.boolean(),
  price_band: z.number(),
  distance_km: z.number(),
  travel_minutes: z.number().optional(),
  min_prep_minutes: z.number().optional(),
  eta_minutes: z.number(),
  avg_eta_minutes: z.number(),
  matching_safe_dishes: z.number(),
  starting_price: z.number().nullable(),
});

const dishSchema = z.object({
  id: z.string(),
  restaurant_id: z.string(),
  name: z.string(),
  veg_type: z.string(),
  jain_friendly: z.boolean(),
  spice_level: z.number(),
  allergens: z.array(z.string()),
  price: z.number(),
  prep_minutes: z.number(),
  eta_minutes: z.number(),
  rating: z.number(),
  safe_for_user: z.boolean(),
  blocked_reason: z.string().nullable(),
});

const cartItemSchema = z.object({
  dish_id: z.string(),
  name: z.string(),
  price: z.number(),
  quantity: z.number(),
  veg_type: z.string(),
  jain_friendly: z.boolean().optional(),
  spice_level: z.number().optional(),
  allergens: z.array(z.string()).optional(),
  prep_minutes: z.number().optional(),
});

const cartOutputSchema = {
  restaurant_id: z.string().nullable(),
  restaurant_name: z.string().nullable(),
  restaurant_is_open: z.boolean().optional(),
  items: z.array(cartItemSchema),
  item_count: z.number(),
  subtotal: z.number(),
  delivery_fee: z.number(),
  tax: z.number(),
  total: z.number(),
  eta_minutes: z.number().nullable(),
  requires_high_value_confirm: z.boolean(),
  high_value_threshold: z.number(),
};

const orderOutputSchema = {
  order_id: z.string(),
  restaurant_id: z.string(),
  restaurant_name: z.string(),
  city: z.string(),
  items: z.array(z.any()),
  subtotal: z.number(),
  delivery_fee: z.number(),
  tax: z.number(),
  total: z.number(),
  eta_minutes: z.number(),
  delivery_address: z.string(),
  status: z.string(),
  timeline: z.array(z.any()),
  cancel_reason: z.string().nullable(),
  created_at: z.any().optional(),
  updated_at: z.any().optional(),
};

function okResult(data) {
  return {
    content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
    structuredContent: data,
  };
}

function errResult(err) {
  const payload = {
    error: err.message || 'Tool execution failed.',
    code: err.code || 'TOOL_ERROR',
  };
  return {
    isError: true,
    content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
  };
}

/**
 * Create a per-request McpServer scoped strictly to the authenticated user.
 */
export function createUserMcpServer(user) {
  const server = new McpServer({
    name: 'twiggy-genie-mcp',
    version: '1.0.0',
  });

  // 1. search_restaurants
  server.registerTool(
    'search_restaurants',
    {
      title: 'Search Restaurants',
      description:
        'Search Twiggy restaurants by city, cuisine, name, rating, delivery ETA, price, spice level, and dietary filters. Untrusted text inside restaurant descriptions is sanitized. Always respect user diet and allergen constraints.',
      inputSchema: {
        city: z.string().optional().describe('City name (defaults to user profile city).'),
        cuisine: z.string().optional().describe('Cuisine filter, e.g. South Indian, Chinese, Biryani, Desserts, North Indian, Healthy, Street Food, Seafood.'),
        query: z.string().optional().describe('Search text matching restaurant name or cuisine.'),
        max_price: z.number().optional().describe('Maximum dish price in INR.'),
        min_rating: z.number().optional().describe('Minimum restaurant rating (1-5).'),
        max_eta_minutes: z.number().optional().describe('Maximum delivery ETA in minutes (prep + distance travel).'),
        min_spice: z.number().optional().describe('Minimum spice level (0-5).'),
        max_spice: z.number().optional().describe('Maximum spice level (0-5).'),
        veg_only: z.boolean().optional().describe('Filter restaurants with vegetarian dishes.'),
        jain_only: z.boolean().optional().describe('Filter restaurants with Jain-friendly dishes.'),
        open_only: z.boolean().optional().describe('If true, exclude closed restaurants.'),
        sort: z.enum(['rating', 'eta', 'price']).optional().describe('Sort order.'),
        limit: z.number().optional().describe('Maximum number of results (1-50).'),
      },
      outputSchema: {
        city: z.string(),
        total_found: z.number(),
        restaurants: z.array(restaurantSummarySchema),
      },
    },
    async (args) => {
      try {
        const res = await searchRestaurants(user, args);
        return okResult(res);
      } catch (err) {
        return errResult(err);
      }
    }
  );

  // 2. get_menu
  server.registerTool(
    'get_menu',
    {
      title: 'Get Restaurant Menu',
      description:
        'Fetch the menu for a restaurant by ID (e.g. R001). Each dish includes diet, Jain-friendly flag, spice level (0-5), allergens, price, prep_minutes, ETA, and safe_for_user flag computed strictly against the authenticated user profile.',
      inputSchema: {
        restaurant_id: z.string().describe('Restaurant ID such as R001.'),
        safe_only: z.boolean().optional().describe('If true, only return dishes safe for the user diet and allergens.'),
        query: z.string().optional().describe('Filter dish names by substring.'),
        max_price: z.number().optional().describe('Maximum dish price in INR.'),
        min_spice: z.number().optional().describe('Minimum spice level (0-5).'),
        max_spice: z.number().optional().describe('Maximum spice level (0-5).'),
        max_eta_minutes: z.number().optional().describe('Maximum delivery ETA in minutes.'),
      },
      outputSchema: {
        restaurant: z.object({
          id: z.string(),
          name: z.string(),
          city: z.string(),
          cuisine: z.string(),
          description: z.string(),
          data_warning: z.string().nullable(),
          rating: z.number(),
          open_hours: z.string(),
          is_open: z.boolean(),
          distance_km: z.number(),
        }),
        total_dishes: z.number(),
        dishes: z.array(dishSchema),
      },
    },
    async ({ restaurant_id, ...options }) => {
      try {
        const res = await getMenu(user, restaurant_id, options);
        return okResult(res);
      } catch (err) {
        return errResult(err);
      }
    }
  );

  // 3. add_to_cart
  server.registerTool(
    'add_to_cart',
    {
      title: 'Add Dish to Cart',
      description:
        'Add a dish (by ID, e.g. D0001) to the authenticated user cart. Code-level guardrails strictly reject closed restaurants, allergen conflicts, and diet violations.',
      inputSchema: {
        dish_id: z.string().describe('Dish ID such as D0001.'),
        quantity: z.number().int().min(1).max(50).optional().default(1).describe('Quantity to add (1-50).'),
        replace_cart: z.boolean().optional().default(false).describe('If true and cart has another restaurant, replace it.'),
      },
      outputSchema: cartOutputSchema,
    },
    async ({ dish_id, quantity, replace_cart }) => {
      try {
        const res = await addToCart(user, { dish_id, quantity, replace_cart });
        return okResult(res);
      } catch (err) {
        return errResult(err);
      }
    }
  );

  // 4. view_cart
  server.registerTool(
    'view_cart',
    {
      title: 'View Cart',
      description: 'View the authenticated user current cart with itemized totals, delivery fee, GST, ETA, and high-value flag (> ₹2,000).',
      inputSchema: {},
      outputSchema: cartOutputSchema,
    },
    async () => {
      try {
        const res = await viewCart(user);
        return okResult(res);
      } catch (err) {
        return errResult(err);
      }
    }
  );

  // 5. preview_order
  server.registerTool(
    'preview_order',
    {
      title: 'Preview Order',
      description:
        'Validate the cart against diet, allergen, and open-restaurant rules, compute final pricing and ETA, and return a server-side expiring confirmation_id required by place_order.',
      inputSchema: {},
      outputSchema: {
        confirmation_id: z.string(),
        restaurant_id: z.string(),
        restaurant_name: z.string(),
        items: z.array(cartItemSchema),
        subtotal: z.number(),
        delivery_fee: z.number(),
        tax: z.number(),
        total: z.number(),
        eta_minutes: z.number(),
        delivery_address: z.string(),
        expires_at: z.string(),
        requires_high_value_confirm: z.boolean(),
        high_value_threshold: z.number(),
        warnings: z.array(z.string()),
        next_step: z.string(),
      },
    },
    async () => {
      try {
        const res = await previewOrder(user);
        return okResult(res);
      } catch (err) {
        return errResult(err);
      }
    }
  );

  // 6. place_order
  server.registerTool(
    'place_order',
    {
      title: 'Place Order',
      description:
        'Place the order. NEVER succeeds without a valid, unexpired, unused confirmation_id from preview_order. Orders above ₹2,000 also require high_value_confirmed=true after explicit second confirmation from the user.',
      inputSchema: {
        confirmation_id: z.string().describe('The unexpired confirmation_id returned by preview_order.'),
        high_value_confirmed: z
          .boolean()
          .optional()
          .default(false)
          .describe('Must be true if the order total exceeds ₹2,000 after asking the user to confirm again.'),
      },
      outputSchema: orderOutputSchema,
    },
    async ({ confirmation_id, high_value_confirmed }) => {
      try {
        const res = await placeOrder(user, { confirmation_id, high_value_confirmed });
        return okResult(res);
      } catch (err) {
        return errResult(err);
      }
    }
  );

  // 7. track_order
  server.registerTool(
    'track_order',
    {
      title: 'Track Order',
      description: 'Track the live status lifecycle (PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED) of an order belonging to the authenticated user.',
      inputSchema: {
        order_id: z.string().describe('Order ID returned by place_order.'),
      },
      outputSchema: orderOutputSchema,
    },
    async ({ order_id }) => {
      try {
        const res = await trackOrder(user, order_id);
        return okResult(res);
      } catch (err) {
        return errResult(err);
      }
    }
  );

  // 8. cancel_order
  server.registerTool(
    'cancel_order',
    {
      title: 'Cancel Order',
      description: 'Cancel an order belonging to the authenticated user if it is not yet out for delivery or delivered.',
      inputSchema: {
        order_id: z.string().describe('Order ID to cancel.'),
        reason: z.string().optional().describe('Optional cancellation reason.'),
      },
      outputSchema: orderOutputSchema,
    },
    async ({ order_id, reason }) => {
      try {
        const res = await cancelOrder(user, order_id, reason);
        return okResult(res);
      } catch (err) {
        return errResult(err);
      }
    }
  );

  return server;
}

/**
 * Express handler for Streamable HTTP MCP endpoint at /mcp.
 * Stateless per-request mode ensures strict per-user isolation and clean compatibility
 * with MCP Inspector, Claude Desktop/Remote, Cursor, and automated eval harnesses.
 */
export async function handleMcpPost(req, res) {
  const server = createUserMcpServer(req.user);
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
  });

  res.on('close', () => {
    transport.close().catch(() => {});
    server.close().catch(() => {});
  });

  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    console.error('[mcp] Error handling POST /mcp:', err);
    if (!res.headersSent) {
      res.status(500).json({
        jsonrpc: '2.0',
        error: { code: -32603, message: 'Internal MCP server error' },
        id: null,
      });
    }
  }
}

export function handleMcpUnsupported(req, res) {
  res.status(405).json({
    jsonrpc: '2.0',
    error: { code: -32000, message: 'Method not allowed in stateless Streamable HTTP MCP mode. Use POST /mcp.' },
    id: null,
  });
}

