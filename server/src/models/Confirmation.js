import mongoose from 'mongoose';

const confirmationSchema = new mongoose.Schema(
  {
    confirmation_id: { type: String, required: true, unique: true, index: true },
    user_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    restaurant_id: { type: String, required: true },
    restaurant_name: { type: String, required: true },
    cart_hash: { type: String, required: true },
    items: { type: Array, required: true },
    subtotal: { type: Number, required: true },
    delivery_fee: { type: Number, required: true },
    tax: { type: Number, required: true },
    total: { type: Number, required: true },
    eta_minutes: { type: Number, required: true },
    delivery_address: { type: String, required: true },
    requires_high_value_confirm: { type: Boolean, default: false },
    expires_at: { type: Date, required: true, index: true },
    used: { type: Boolean, default: false },
    used_at: { type: Date, default: null },
  },
  { timestamps: true }
);

export const Confirmation = mongoose.model('Confirmation', confirmationSchema);

