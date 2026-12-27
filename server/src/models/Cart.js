import mongoose from 'mongoose';

const cartItemSchema = new mongoose.Schema(
  {
    dish_id: { type: String, required: true },
    name: { type: String, required: true },
    price: { type: Number, required: true },
    quantity: { type: Number, required: true, min: 1, max: 50 },
    veg_type: { type: String, required: true },
    jain_friendly: { type: Boolean, default: false },
    spice_level: { type: Number, default: 1 },
    allergens: { type: [String], default: [] },
    prep_minutes: { type: Number, required: true },
  },
  { _id: false }
);

const cartSchema = new mongoose.Schema(
  {
    user_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true, index: true },
    restaurant_id: { type: String, default: null },
    restaurant_name: { type: String, default: null },
    items: { type: [cartItemSchema], default: [] },
  },
  { timestamps: true }
);

export const Cart = mongoose.model('Cart', cartSchema);

