import { EventEmitter } from 'events';
import { Order, ORDER_STATUSES } from '../models/Order.js';
import { config } from '../config.js';

export const orderEvents = new EventEmitter();
orderEvents.setMaxListeners(100);

const STATUS_NOTES = {
  PLACED: 'Order placed and sent to restaurant.',
  ACCEPTED: 'Restaurant accepted your order.',
  PREPARING: 'Kitchen is freshly preparing your dishes.',
  OUT_FOR_DELIVERY: 'Delivery partner picked up your order and is on the way.',
  DELIVERED: 'Order delivered. Enjoy your meal!',
  CANCELLED: 'Order cancelled.',
};

const activeTimers = new Map();

export function emitOrderUpdate(order) {
  const payload = formatOrderForClient(order);
  orderEvents.emit(`user:${String(order.user_id)}`, payload);
  orderEvents.emit(`order:${order.order_id}`, payload);
}

export function formatOrderForClient(order) {
  if (!order) return null;
  const o = typeof order.toObject === 'function' ? order.toObject() : order;
  return {
    order_id: o.order_id,
    restaurant_id: o.restaurant_id,
    restaurant_name: o.restaurant_name,
    city: o.city,
    items: o.items,
    subtotal: o.subtotal,
    delivery_fee: o.delivery_fee,
    tax: o.tax,
    total: o.total,
    eta_minutes: o.eta_minutes,
    delivery_address: o.delivery_address,
    status: o.status,
    timeline: o.timeline,
    cancel_reason: o.cancel_reason || null,
    created_at: o.createdAt,
    updated_at: o.updatedAt,
  };
}

/**
 * Serverless-safe automatic simulator sync:
 * Advances an order's lifecycle based on elapsed wall-clock time since creation
 * (ORDER_STEP_MS per step) so orders progress automatically even on Vercel Serverless
 * where background setInterval timers are frozen between requests.
 */
export async function syncOrderStatus(orderDoc) {
  if (!orderDoc || orderDoc.status === 'CANCELLED' || orderDoc.status === 'DELIVERED') {
    return orderDoc;
  }

  const createdMs = new Date(orderDoc.createdAt || Date.now()).getTime();
  const stepMs = Math.max(1000, config.orderStepMs);
  const elapsedSteps = Math.floor((Date.now() - createdMs) / stepMs);
  const targetIdx = Math.min(elapsedSteps, ORDER_STATUSES.length - 1);
  const currentIdx = ORDER_STATUSES.indexOf(orderDoc.status);

  if (currentIdx === -1 || targetIdx <= currentIdx) {
    return orderDoc;
  }

  const isMongooseDoc = typeof orderDoc.save === 'function';
  const doc = isMongooseDoc ? orderDoc : await Order.findById(orderDoc._id);
  if (!doc || doc.status === 'CANCELLED' || doc.status === 'DELIVERED') return doc;

  for (let idx = currentIdx + 1; idx <= targetIdx; idx++) {
    const st = ORDER_STATUSES[idx];
    doc.timeline.push({
      status: st,
      timestamp: new Date(createdMs + idx * stepMs),
      note: STATUS_NOTES[st] || st,
    });
  }
  doc.status = ORDER_STATUSES[targetIdx];
  await doc.save();
  emitOrderUpdate(doc);
  return doc;
}

export function startOrderSimulation(orderId) {
  // On Vercel Serverless, wall-clock syncOrderStatus handles progression reliably.
  if (process.env.VERCEL) return;
  stopOrderSimulation(orderId);

  const timer = setInterval(async () => {
    try {
      const order = await Order.findOne({ order_id: orderId });
      if (!order || order.status === 'CANCELLED' || order.status === 'DELIVERED') {
        stopOrderSimulation(orderId);
        return;
      }

      const idx = ORDER_STATUSES.indexOf(order.status);
      if (idx === -1 || idx >= ORDER_STATUSES.length - 1) {
        stopOrderSimulation(orderId);
        return;
      }

      const nextStatus = ORDER_STATUSES[idx + 1];
      order.status = nextStatus;
      order.timeline.push({
        status: nextStatus,
        timestamp: new Date(),
        note: STATUS_NOTES[nextStatus] || nextStatus,
      });
      await order.save();
      emitOrderUpdate(order);

      if (nextStatus === 'DELIVERED') {
        stopOrderSimulation(orderId);
      }
    } catch (err) {
      console.error(`[simulator] Error advancing ${orderId}:`, err.message);
      stopOrderSimulation(orderId);
    }
  }, config.orderStepMs);

  // Don't keep Node process alive solely for simulator timers (helpful for tests/evals)
  if (typeof timer.unref === 'function') timer.unref();
  activeTimers.set(orderId, timer);
}

export async function resumeActiveOrderSimulations() {
  const active = await Order.find({
    status: { $in: ORDER_STATUSES.slice(0, ORDER_STATUSES.length - 1) },
  })
    .select('order_id')
    .lean();
  for (const o of active) {
    startOrderSimulation(o.order_id);
  }
  if (active.length > 0) {
    console.log(`[simulator] Resumed automatic simulation for ${active.length} active order(s)`);
  }
}

export function stopOrderSimulation(orderId) {
  const t = activeTimers.get(orderId);
  if (t) {
    clearInterval(t);
    activeTimers.delete(orderId);
  }
}

export function stopAllSimulations() {
  for (const [, timer] of activeTimers) clearInterval(timer);
  activeTimers.clear();
}

