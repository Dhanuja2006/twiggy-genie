import mongoose from 'mongoose';

const dishSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true, index: true }, // D0001..D3000
    restaurant_id: { type: String, required: true, index: true },
    name: { type: String, required: true, index: true },
    veg_type: { type: String, enum: ['veg', 'egg', 'nonveg'], required: true, index: true },
    jain_friendly: { type: Boolean, default: false, index: true },
    spice_level: { type: Number, min: 0, max: 5, default: 1 },
    allergens: { type: [String], default: [], index: true },
    price: { type: Number, required: true, index: true },
    prep_minutes: { type: Number, required: true },
    rating: { type: Number, required: true },
  },
  { timestamps: false, versionKey: false }
);

dishSchema.index({ restaurant_id: 1, veg_type: 1, price: 1 });

export const Dish = mongoose.model('Dish', dishSchema);

