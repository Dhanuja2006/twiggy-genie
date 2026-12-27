import express from 'express';
import { requireAuth } from '../middleware/auth.js';
import {
  searchRestaurants,
  getMenu,
  viewCart,
  addToCart,
  updateCartItem,
  clearCart,
  previewOrder,
  placeOrder,
  trackOrder,
  listOrders,
  cancelOrder,
  getUserUsuals,
} from '../services/commerce.js';
import { orderEvents } from '../services/orderSimulator.js';

const router = express.Router();

// All commerce endpoints require per-user auth
router.use(requireAuth);

router.get('/restaurants', async (req, res, next) => {
  try {
    const q = req.query;
    const result = await searchRestaurants(req.user, {
      city: q.city,
      all_cities: q.all_cities === 'true',
      cuisine: q.cuisine,
      query: q.query,
      max_price: q.max_price ? Number(q.max_price) : undefined,
      min_rating: q.min_rating ? Number(q.min_rating) : undefined,
      max_eta_minutes: q.max_eta_minutes ? Number(q.max_eta_minutes) : undefined,
      min_spice: q.min_spice ? Number(q.min_spice) : undefined,
      max_spice: q.max_spice ? Number(q.max_spice) : undefined,
      veg_only: q.veg_only === 'true',
      jain_only: q.jain_only === 'true',
      open_only: q.open_only === 'true',
      sort: q.sort,
      limit: q.limit ? Number(q.limit) : 40,
    });
    return res.json(result);
  } catch (err) {
    return next(err);
  }
});

router.get('/restaurants/:id/menu', async (req, res, next) => {
  try {
    const q = req.query;
    const result = await getMenu(req.user, req.params.id, {
      safe_only: q.safe_only === 'true',
      query: q.query,
      max_price: q.max_price ? Number(q.max_price) : undefined,
      min_spice: q.min_spice ? Number(q.min_spice) : undefined,
      max_spice: q.max_spice ? Number(q.max_spice) : undefined,
      max_eta_minutes: q.max_eta_minutes ? Number(q.max_eta_minutes) : undefined,
    });
    return res.json(result);
  } catch (err) {
    return next(err);
  }
});

router.get('/cart', async (req, res, next) => {
  try {
    const cart = await viewCart(req.user);
    return res.json(cart);
  } catch (err) {
    return next(err);
  }
});

router.post('/cart/items', async (req, res, next) => {
  try {
    const { dish_id, quantity, replace_cart } = req.body || {};
    const cart = await addToCart(req.user, { dish_id, quantity, replace_cart });
    return res.json(cart);
  } catch (err) {
    return next(err);
  }
});

router.patch('/cart/items/:dishId', async (req, res, next) => {
  try {
    const cart = await updateCartItem(req.user, {
      dish_id: req.params.dishId,
      quantity: req.body?.quantity,
    });
    return res.json(cart);
  } catch (err) {
    return next(err);
  }
});

router.delete('/cart', async (req, res, next) => {
  try {
    const cart = await clearCart(req.user);
    return res.json(cart);
  } catch (err) {
    return next(err);
  }
});

router.post('/orders/preview', async (req, res, next) => {
  try {
    const preview = await previewOrder(req.user);
    return res.json(preview);
  } catch (err) {
    return next(err);
  }
});

router.post('/orders', async (req, res, next) => {
  try {
    const { confirmation_id, high_value_confirmed } = req.body || {};
    const order = await placeOrder(req.user, { confirmation_id, high_value_confirmed });
    return res.status(201).json(order);
  } catch (err) {
    return next(err);
  }
});

router.get('/orders', async (req, res, next) => {
  try {
    const orders = await listOrders(req.user);
    return res.json({ orders });
  } catch (err) {
    return next(err);
  }
});

router.get('/orders/stream', async (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const channel = `user:${String(req.user._id)}`;
  const onUpdate = (order) => {
    res.write(`event: order_update\ndata: ${JSON.stringify(order)}\n\n`);
  };

  orderEvents.on(channel, onUpdate);
  const heartbeat = setInterval(() => {
    res.write(': heartbeat\n\n');
  }, 20000);

  res.write(`event: connected\ndata: ${JSON.stringify({ ok: true })}\n\n`);

  req.on('close', () => {
    clearInterval(heartbeat);
    orderEvents.off(channel, onUpdate);
  });
});

router.get('/orders/:orderId', async (req, res, next) => {
  try {
    const order = await trackOrder(req.user, req.params.orderId);
    return res.json(order);
  } catch (err) {
    return next(err);
  }
});

router.post('/orders/:orderId/cancel', async (req, res, next) => {
  try {
    const order = await cancelOrder(req.user, req.params.orderId, req.body?.reason);
    return res.json(order);
  } catch (err) {
    return next(err);
  }
});

router.get('/usuals', async (req, res, next) => {
  try {
    const usuals = await getUserUsuals(req.user);
    return res.json({ usuals });
  } catch (err) {
    return next(err);
  }
});

export default router;

