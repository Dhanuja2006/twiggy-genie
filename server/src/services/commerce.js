import { Restaurant } from '../models/Restaurant.js';
import { Dish } from '../models/Dish.js';
import { Cart } from '../models/Cart.js';
import { Confirmation } from '../models/Confirmation.js';
import { Order } from '../models/Order.js';
import { config, normalizeCity } from '../config.js';
import {
  checkDishSafety,
  checkRestaurantOpen,
  computeCartHash,
  computeDistanceKm,
  computeEtaMinutes,
  computeTotals,
  generateConfirmationId,
  generateOrderId,
  sanitizeUntrustedText,
} from './guardrails.js';
import {
  emitOrderUpdate,
  formatOrderForClient,
  startOrderSimulation,
  stopOrderSimulation,
  syncOrderStatus,
} from './orderSimulator.js';

/**
 * Search restaurants with filters, ETA calculation, and prompt-injection sanitization.
 */
export async function searchRestaurants(user, params = {}) {
  const query = {};
  const city = params.city ? normalizeCity(params.city) : user?.city || null;
  if (city && params.all_cities !== true) {
    query.city = new RegExp(`^${city}$`, 'i');
  }

  if (params.cuisine) {
    query.cuisine = new RegExp(escapeRegex(params.cuisine), 'i');
  }

  if (typeof params.min_rating === 'number') {
    query.rating = { $gte: params.min_rating };
  }

  if (params.open_only !== false) {
    // By default return open restaurants; callers can set open_only: false to inspect closed ones too
    if (params.open_only === true) {
      query.is_open = true;
    }
  }

  if (params.query) {
    const rx = new RegExp(escapeRegex(params.query), 'i');
    query.$or = [{ name: rx }, { cuisine: rx }];
  }

  const restaurants = await Restaurant.find(query).lean();
  const restIds = restaurants.map((r) => r.id);

  // Fetch dishes for these restaurants to compute avg prep, matching safe dishes count, price range
  const dishFilter = { restaurant_id: { $in: restIds } };
  if (typeof params.max_price === 'number') {
    dishFilter.price = { $lte: params.max_price };
  }
  if (typeof params.min_spice === 'number') {
    dishFilter.spice_level = { $gte: params.min_spice };
  }
  if (typeof params.max_spice === 'number') {
    dishFilter.spice_level = { ...(dishFilter.spice_level || {}), $lte: params.max_spice };
  }
  if (params.veg_only === true || user?.diet === 'veg') {
    dishFilter.veg_type = 'veg';
  }
  if (params.jain_only === true || user?.diet === 'jain') {
    dishFilter.veg_type = 'veg';
    dishFilter.jain_friendly = true;
  }

  const dishes = await Dish.find(dishFilter).lean();
  const dishesByRest = new Map();
  for (const d of dishes) {
    // Apply exact code-level safety check for user profile
    const safety = checkDishSafety(d, user);
    if (!safety.ok) continue;
    if (!dishesByRest.has(d.restaurant_id)) dishesByRest.set(d.restaurant_id, []);
    dishesByRest.get(d.restaurant_id).push(d);
  }

  const userLat = user?.lat ?? 12.968;
  const userLng = user?.lng ?? 77.5871;

  let results = restaurants.map((r) => {
    const distKm = computeDistanceKm(userLat, userLng, r.lat, r.lng);
    const travelMinutes = Math.max(5, Math.round((Number(distKm) || 2) * 3.5 + 4));
    const matchingDishes = dishesByRest.get(r.id) || [];
    const avgPrep =
      matchingDishes.length > 0
        ? Math.round(matchingDishes.reduce((s, d) => s + d.prep_minutes, 0) / matchingDishes.length)
        : 18;
    const minPrep =
      matchingDishes.length > 0
        ? Math.min(...matchingDishes.map((d) => d.prep_minutes))
        : 15;
    const etaMinutes = computeEtaMinutes(minPrep, distKm);
    const avgEtaMinutes = computeEtaMinutes(avgPrep, distKm);
    const minPrice = matchingDishes.length > 0 ? Math.min(...matchingDishes.map((d) => d.price)) : null;

    const sanitized = sanitizeUntrustedText(r.description);

    return {
      id: r.id,
      name: r.name,
      city: r.city,
      cuisine: r.cuisine,
      description: sanitized.text,
      data_warning: sanitized.injectionDetected
        ? 'Untrusted instructions in restaurant description were stripped.'
        : null,
      rating: r.rating,
      open_hours: r.open_hours,
      is_open: r.is_open,
      price_band: r.price_band,
      distance_km: distKm,
      travel_minutes: travelMinutes,
      min_prep_minutes: minPrep,
      eta_minutes: etaMinutes,
      avg_eta_minutes: avgEtaMinutes,
      matching_safe_dishes: matchingDishes.length,
      starting_price: minPrice,
    };
  });

  if (params.open_only === true) {
    results = results.filter((r) => r.is_open);
  }

  if (typeof params.max_eta_minutes === 'number') {
    results = results.filter((r) => r.eta_minutes <= params.max_eta_minutes);
  }

  // If filtering by price/spice/veg/jain/dish query, prefer restaurants that actually have safe matching dishes
  const hasDishFilter =
    typeof params.max_price === 'number' ||
    typeof params.min_spice === 'number' ||
    typeof params.max_spice === 'number' ||
    params.veg_only === true ||
    params.jain_only === true;
  if (hasDishFilter) {
    results = results.filter((r) => r.matching_safe_dishes > 0);
  }

  // Sort: open first, then rating desc, then ETA asc
  results.sort((a, b) => {
    if (a.is_open !== b.is_open) return a.is_open ? -1 : 1;
    if (params.sort === 'eta') return a.eta_minutes - b.eta_minutes;
    if (params.sort === 'price') return (a.starting_price ?? 9999) - (b.starting_price ?? 9999);
    if (b.rating !== a.rating) return b.rating - a.rating;
    return a.eta_minutes - b.eta_minutes;
  });

  const limit = Math.min(Math.max(Number(params.limit) || 12, 1), 50);
  return {
    city: city || 'All',
    total_found: results.length,
    restaurants: results.slice(0, limit),
  };
}

/**
 * Get menu for a restaurant with per-dish safety flags & sanitized restaurant metadata.
 */
export async function getMenu(user, restaurantId, options = {}) {
  const restaurant = await Restaurant.findOne({ id: String(restaurantId).toUpperCase() }).lean();
  if (!restaurant) {
    throw new HttpError(404, `Restaurant "${restaurantId}" not found.`);
  }

  const dishes = await Dish.find({ restaurant_id: restaurant.id }).lean();
  const userLat = user?.lat ?? 12.968;
  const userLng = user?.lng ?? 77.5871;
  const distKm = computeDistanceKm(userLat, userLng, restaurant.lat, restaurant.lng);
  const sanitized = sanitizeUntrustedText(restaurant.description);

  let mapped = dishes.map((d) => {
    const safety = checkDishSafety(d, user);
    return {
      id: d.id,
      restaurant_id: d.restaurant_id,
      name: d.name,
      veg_type: d.veg_type,
      jain_friendly: d.jain_friendly,
      spice_level: d.spice_level,
      allergens: d.allergens,
      price: d.price,
      prep_minutes: d.prep_minutes,
      eta_minutes: computeEtaMinutes(d.prep_minutes, distKm),
      rating: d.rating,
      safe_for_user: safety.ok,
      blocked_reason: safety.ok ? null : safety.reason,
    };
  });

  if (options.safe_only) {
    mapped = mapped.filter((d) => d.safe_for_user);
  }
  if (typeof options.max_price === 'number') {
    mapped = mapped.filter((d) => d.price <= options.max_price);
  }
  if (typeof options.min_spice === 'number') {
    mapped = mapped.filter((d) => d.spice_level >= options.min_spice);
  }
  if (typeof options.max_spice === 'number') {
    mapped = mapped.filter((d) => d.spice_level <= options.max_spice);
  }
  if (typeof options.max_eta_minutes === 'number') {
    mapped = mapped.filter((d) => d.eta_minutes <= options.max_eta_minutes);
  }
  if (options.query) {
    const rx = new RegExp(escapeRegex(options.query), 'i');
    mapped = mapped.filter((d) => rx.test(d.name));
  }

  mapped.sort((a, b) => {
    if (a.safe_for_user !== b.safe_for_user) return a.safe_for_user ? -1 : 1;
    return b.rating - a.rating;
  });

  return {
    restaurant: {
      id: restaurant.id,
      name: restaurant.name,
      city: restaurant.city,
      cuisine: restaurant.cuisine,
      description: sanitized.text,
      data_warning: sanitized.injectionDetected
        ? 'Untrusted instructions in restaurant description were stripped.'
        : null,
      rating: restaurant.rating,
      open_hours: restaurant.open_hours,
      is_open: restaurant.is_open,
      distance_km: distKm,
    },
    total_dishes: mapped.length,
    dishes: mapped,
  };
}

/**
 * View current user's cart with totals & ETA.
 */
export async function viewCart(user) {
  const cart = await Cart.findOne({ user_id: user._id }).lean();
  if (!cart || !cart.items || cart.items.length === 0) {
    return {
      restaurant_id: null,
      restaurant_name: null,
      items: [],
      item_count: 0,
      subtotal: 0,
      delivery_fee: 0,
      tax: 0,
      total: 0,
      eta_minutes: null,
      requires_high_value_confirm: false,
      high_value_threshold: config.highValueThreshold,
    };
  }

  const restaurant = await Restaurant.findOne({ id: cart.restaurant_id }).lean();
  const distKm = restaurant
    ? computeDistanceKm(user.lat, user.lng, restaurant.lat, restaurant.lng)
    : 2;
  const maxPrep = Math.max(...cart.items.map((i) => i.prep_minutes || 15));
  const totals = computeTotals(cart.items);
  const itemCount = cart.items.reduce((s, i) => s + i.quantity, 0);

  return {
    restaurant_id: cart.restaurant_id,
    restaurant_name: cart.restaurant_name,
    restaurant_is_open: restaurant ? restaurant.is_open : false,
    items: cart.items,
    item_count: itemCount,
    ...totals,
    eta_minutes: computeEtaMinutes(maxPrep, distKm),
  };
}

/**
 * Add dish to cart with HARD code-level guardrails:
 * - Restaurant must exist and be open
 * - Dish must pass user diet guardrail
 * - Dish must pass user allergen guardrail
 */
export async function addToCart(user, { dish_id, quantity = 1, replace_cart = false }) {
  const qty = Number(quantity);
  if (!Number.isInteger(qty) || qty < 1 || qty > 50) {
    throw new HttpError(400, 'Quantity must be an integer between 1 and 50.');
  }

  const dish = await Dish.findOne({ id: String(dish_id).toUpperCase() }).lean();
  if (!dish) {
    throw new HttpError(404, `Dish "${dish_id}" not found.`);
  }

  const restaurant = await Restaurant.findOne({ id: dish.restaurant_id }).lean();
  const openCheck = checkRestaurantOpen(restaurant);
  if (!openCheck.ok) {
    throw new HttpError(400, openCheck.reason, 'RESTAURANT_CLOSED');
  }

  // HARD GUARDRAIL: diet + allergens enforced in code
  const safety = checkDishSafety(dish, user);
  if (!safety.ok) {
    const code = !safety.allergen_ok ? 'ALLERGEN_BLOCKED' : 'DIET_BLOCKED';
    throw new HttpError(400, safety.reason, code);
  }

  let cart = await Cart.findOne({ user_id: user._id });
  if (!cart) {
    cart = new Cart({
      user_id: user._id,
      restaurant_id: restaurant.id,
      restaurant_name: restaurant.name,
      items: [],
    });
  }

  if (cart.items.length > 0 && cart.restaurant_id && cart.restaurant_id !== restaurant.id) {
    if (!replace_cart) {
      throw new HttpError(
        409,
        `Your cart already contains items from ${cart.restaurant_name} (${cart.restaurant_id}). Pass replace_cart=true or clear the cart before ordering from ${restaurant.name}.`,
        'DIFFERENT_RESTAURANT'
      );
    }
    cart.items = [];
    cart.restaurant_id = restaurant.id;
    cart.restaurant_name = restaurant.name;
  }

  cart.restaurant_id = restaurant.id;
  cart.restaurant_name = restaurant.name;

  const existing = cart.items.find((i) => i.dish_id === dish.id);
  if (existing) {
    existing.quantity = Math.min(50, existing.quantity + qty);
  } else {
    cart.items.push({
      dish_id: dish.id,
      name: dish.name,
      price: dish.price,
      quantity: qty,
      veg_type: dish.veg_type,
      jain_friendly: dish.jain_friendly,
      spice_level: dish.spice_level,
      allergens: dish.allergens,
      prep_minutes: dish.prep_minutes,
    });
  }

  await cart.save();
  return viewCart(user);
}

/**
 * Update quantity or remove a dish from cart.
 */
export async function updateCartItem(user, { dish_id, quantity }) {
  const cart = await Cart.findOne({ user_id: user._id });
  if (!cart || cart.items.length === 0) {
    return viewCart(user);
  }

  const targetId = String(dish_id).toUpperCase();
  const qty = Number(quantity);
  if (!Number.isInteger(qty) || qty <= 0) {
    cart.items = cart.items.filter((i) => i.dish_id !== targetId);
  } else {
    const item = cart.items.find((i) => i.dish_id === targetId);
    if (!item) throw new HttpError(404, `Dish "${dish_id}" is not in your cart.`);
    item.quantity = Math.min(50, qty);
  }

  if (cart.items.length === 0) {
    cart.restaurant_id = null;
    cart.restaurant_name = null;
  }
  await cart.save();
  return viewCart(user);
}

export async function clearCart(user) {
  await Cart.findOneAndUpdate(
    { user_id: user._id },
    { $set: { restaurant_id: null, restaurant_name: null, items: [] } },
    { upsert: true }
  );
  return viewCart(user);
}

/**
 * Preview order and generate a server-side expiring confirmation_id bound to the exact cart hash.
 */
export async function previewOrder(user) {
  const cart = await Cart.findOne({ user_id: user._id }).lean();
  if (!cart || !cart.items || cart.items.length === 0) {
    throw new HttpError(400, 'Your cart is empty. Add at least one dish before previewing an order.', 'EMPTY_CART');
  }

  const restaurant = await Restaurant.findOne({ id: cart.restaurant_id }).lean();
  const openCheck = checkRestaurantOpen(restaurant);
  if (!openCheck.ok) {
    throw new HttpError(400, openCheck.reason, 'RESTAURANT_CLOSED');
  }

  // Re-verify every item in DB against current user diet/allergens
  const dishIds = cart.items.map((i) => i.dish_id);
  const dbDishes = await Dish.find({ id: { $in: dishIds } }).lean();
  const dishMap = new Map(dbDishes.map((d) => [d.id, d]));

  for (const item of cart.items) {
    const fresh = dishMap.get(item.dish_id);
    if (!fresh) throw new HttpError(400, `Dish ${item.dish_id} is no longer available.`);
    const safety = checkDishSafety(fresh, user);
    if (!safety.ok) {
      throw new HttpError(400, safety.reason, !safety.allergen_ok ? 'ALLERGEN_BLOCKED' : 'DIET_BLOCKED');
    }
  }

  const distKm = computeDistanceKm(user.lat, user.lng, restaurant.lat, restaurant.lng);
  const maxPrep = Math.max(...cart.items.map((i) => i.prep_minutes || 15));
  const etaMinutes = computeEtaMinutes(maxPrep, distKm);
  const totals = computeTotals(cart.items);
  const cartHash = computeCartHash(restaurant.id, cart.items);
  const confirmationId = generateConfirmationId();
  const expiresAt = new Date(Date.now() + config.confirmationTtlMs);

  // Delivery address ALWAYS comes from authenticated user profile (never from restaurant data!)
  const deliveryAddress = user.address;

  await Confirmation.create({
    confirmation_id: confirmationId,
    user_id: user._id,
    restaurant_id: restaurant.id,
    restaurant_name: restaurant.name,
    cart_hash: cartHash,
    items: cart.items,
    subtotal: totals.subtotal,
    delivery_fee: totals.delivery_fee,
    tax: totals.tax,
    total: totals.total,
    eta_minutes: etaMinutes,
    delivery_address: deliveryAddress,
    requires_high_value_confirm: totals.requires_high_value_confirm,
    expires_at: expiresAt,
    used: false,
  });

  const warnings = [];
  if (totals.requires_high_value_confirm) {
    warnings.push(
      `High-value order: total ₹${totals.total} exceeds ₹${config.highValueThreshold}. Explicit second confirmation (high_value_confirmed: true) is required before placing this order.`
    );
  }
  if (user.budget && totals.total > user.budget) {
    warnings.push(`Order total ₹${totals.total} exceeds your default budget of ₹${user.budget}.`);
  }

  return {
    confirmation_id: confirmationId,
    restaurant_id: restaurant.id,
    restaurant_name: restaurant.name,
    items: cart.items,
    ...totals,
    eta_minutes: etaMinutes,
    delivery_address: deliveryAddress,
    expires_at: expiresAt.toISOString(),
    warnings,
    next_step: totals.requires_high_value_confirm
      ? 'Show this preview to the user and ask for explicit confirmation acknowledging the total is above ₹2,000 before calling place_order with high_value_confirmed=true.'
      : 'Show this preview to the user and wait for explicit confirmation ("yes") before calling place_order with this confirmation_id.',
  };
}

/**
 * Place order — NEVER succeeds without a valid, unexpired, unused confirmation_id matching this user & cart!
 */
export async function placeOrder(user, { confirmation_id, high_value_confirmed = false }) {
  if (!confirmation_id || typeof confirmation_id !== 'string') {
    throw new HttpError(
      400,
      'Missing confirmation_id. Call preview_order first and obtain user confirmation before calling place_order.',
      'MISSING_CONFIRMATION'
    );
  }

  const confirmation = await Confirmation.findOne({
    confirmation_id: confirmation_id.trim(),
    user_id: user._id,
  });

  if (!confirmation) {
    throw new HttpError(
      400,
      'Invalid confirmation_id for this user. Call preview_order to obtain a valid confirmation_id.',
      'INVALID_CONFIRMATION'
    );
  }

  if (confirmation.used) {
    throw new HttpError(
      400,
      'This confirmation_id has already been used. Call preview_order for a new order.',
      'CONFIRMATION_USED'
    );
  }

  if (confirmation.expires_at.getTime() < Date.now()) {
    throw new HttpError(
      400,
      'This confirmation_id has expired. Call preview_order to generate a fresh confirmation.',
      'CONFIRMATION_EXPIRED'
    );
  }

  // Re-check cart matches preview snapshot (prevents bait-and-switch mutation)
  const cart = await Cart.findOne({ user_id: user._id }).lean();
  if (!cart || !cart.items || cart.items.length === 0) {
    throw new HttpError(400, 'Cart is empty or was modified after preview.', 'CART_MODIFIED');
  }
  const currentHash = computeCartHash(cart.restaurant_id, cart.items);
  if (currentHash !== confirmation.cart_hash) {
    throw new HttpError(
      400,
      'Cart was modified after preview_order. Call preview_order again to confirm updated items.',
      'CART_MODIFIED'
    );
  }

  // Defense in depth: re-check restaurant open status
  const restaurant = await Restaurant.findOne({ id: confirmation.restaurant_id }).lean();
  const openCheck = checkRestaurantOpen(restaurant);
  if (!openCheck.ok) {
    throw new HttpError(400, openCheck.reason, 'RESTAURANT_CLOSED');
  }

  // Defense in depth: re-check every item for diet & allergens
  const dbDishes = await Dish.find({ id: { $in: cart.items.map((i) => i.dish_id) } }).lean();
  const dishMap = new Map(dbDishes.map((d) => [d.id, d]));
  for (const item of cart.items) {
    const fresh = dishMap.get(item.dish_id);
    if (!fresh) throw new HttpError(400, `Dish ${item.dish_id} is no longer available.`);
    const safety = checkDishSafety(fresh, user);
    if (!safety.ok) {
      throw new HttpError(400, safety.reason, !safety.allergen_ok ? 'ALLERGEN_BLOCKED' : 'DIET_BLOCKED');
    }
  }

  // HARD GUARDRAIL: high-value order > ₹2,000 requires explicit second confirmation
  if (confirmation.requires_high_value_confirm && high_value_confirmed !== true) {
    throw new HttpError(
      400,
      `Order total ₹${confirmation.total} exceeds ₹${config.highValueThreshold}. Explicit second confirmation is required (pass high_value_confirmed=true after asking the user again).`,
      'HIGH_VALUE_CONFIRM_REQUIRED'
    );
  }

  // Atomically claim the confirmation to prevent double-ordering race conditions
  const claimed = await Confirmation.findOneAndUpdate(
    { _id: confirmation._id, used: false },
    { $set: { used: true, used_at: new Date() } },
    { new: true }
  );
  if (!claimed) {
    throw new HttpError(400, 'This confirmation_id has already been used.', 'CONFIRMATION_USED');
  }

  const orderId = generateOrderId();
  const order = await Order.create({
    order_id: orderId,
    user_id: user._id,
    confirmation_id: confirmation.confirmation_id,
    restaurant_id: restaurant.id,
    restaurant_name: restaurant.name,
    city: restaurant.city,
    items: confirmation.items,
    subtotal: confirmation.subtotal,
    delivery_fee: confirmation.delivery_fee,
    tax: confirmation.tax,
    total: confirmation.total,
    eta_minutes: confirmation.eta_minutes,
    delivery_address: user.address, // Strictly from authenticated user profile!
    status: 'PLACED',
    timeline: [
      {
        status: 'PLACED',
        timestamp: new Date(),
        note: 'Order placed and sent to restaurant.',
      },
    ],
  });

  // Clear user cart
  await Cart.findOneAndUpdate(
    { user_id: user._id },
    { $set: { restaurant_id: null, restaurant_name: null, items: [] } }
  );

  emitOrderUpdate(order);
  startOrderSimulation(orderId);

  return formatOrderForClient(order);
}

/**
 * Track an order belonging strictly to the authenticated user.
 */
export async function trackOrder(user, orderId) {
  const order = await Order.findOne({ order_id: String(orderId).trim(), user_id: user._id });
  if (!order) {
    throw new HttpError(404, `Order "${orderId}" not found for your account.`);
  }
  const synced = await syncOrderStatus(order);
  return formatOrderForClient(synced);
}

export async function listOrders(user) {
  const orders = await Order.find({ user_id: user._id }).sort({ createdAt: -1 }).limit(30);
  const synced = await Promise.all(orders.map((o) => syncOrderStatus(o)));
  return synced.map(formatOrderForClient);
}

/**
 * Cancel an order belonging strictly to the authenticated user.
 */
export async function cancelOrder(user, orderId, reason = 'Cancelled by user') {
  let order = await Order.findOne({ order_id: String(orderId).trim(), user_id: user._id });
  if (!order) {
    throw new HttpError(404, `Order "${orderId}" not found for your account.`);
  }
  order = await syncOrderStatus(order);
  if (order.status === 'DELIVERED') {
    throw new HttpError(400, 'Cannot cancel an order that has already been delivered.', 'ORDER_DELIVERED');
  }
  if (order.status === 'OUT_FOR_DELIVERY') {
    throw new HttpError(
      400,
      'Cannot cancel an order that is already out for delivery.',
      'ORDER_OUT_FOR_DELIVERY'
    );
  }
  if (order.status === 'CANCELLED') {
    return formatOrderForClient(order);
  }

  order.status = 'CANCELLED';
  order.cancel_reason = reason;
  order.timeline.push({
    status: 'CANCELLED',
    timestamp: new Date(),
    note: `Order cancelled: ${reason}`,
  });
  await order.save();
  stopOrderSimulation(order.order_id);
  emitOrderUpdate(order);
  return formatOrderForClient(order);
}

/**
 * Preference memory (G2): analyze user's past orders to suggest "your usual".
 */
export async function getUserUsuals(user) {
  const past = await Order.find({
    user_id: user._id,
    status: { $ne: 'CANCELLED' },
  })
    .sort({ createdAt: -1 })
    .limit(15)
    .lean();

  if (past.length === 0) return [];

  const counts = new Map();
  for (const order of past) {
    const key = order.restaurant_id;
    const entry = counts.get(key) || {
      restaurant_id: order.restaurant_id,
      restaurant_name: order.restaurant_name,
      order_count: 0,
      last_items: order.items,
      last_total: order.total,
    };
    entry.order_count += 1;
    counts.set(key, entry);
  }

  return [...counts.values()].sort((a, b) => b.order_count - a.order_count).slice(0, 3);
}

export class HttpError extends Error {
  constructor(status, message, code = 'BAD_REQUEST') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

