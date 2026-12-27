import mongoose from 'mongoose';

export const ORDER_STATUSES = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
];

const timelineEntrySchema = new mongoose.Schema(
  {
    status: { type: String, required: true },
    timestamp: { type: Date, default: Date.now },
    note: { type: String, default: '' },
  },
  { _id: false }
);

const orderSchema = new mongoose.Schema(
  {
    order_id: { type: String, required: true, unique: true, index: true },
    user_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    confirmation_id: { type: String, required: true },
    restaurant_id: { type: String, required: true },
    restaurant_name: { type: String, required: true },
    city: { type: String, required: true },
    items: { type: Array, required: true },
    subtotal: { type: Number, required: true },
    delivery_fee: { type: Number, required: true },
    tax: { type: Number, required: true },
    total: { type: Number, required: true },
    eta_minutes: { type: Number, required: true },
    delivery_address: { type: String, required: true },
    status: {
      type: String,
      enum: [...ORDER_STATUSES, 'CANCELLED'],
      default: 'PLACED',
      index: true,
    },
    timeline: { type: [timelineEntrySchema], default: [] },
    cancel_reason: { type: String, default: null },
  },
  { timestamps: true }
);

export const Order = mongoose.model('Order', orderSchema);

