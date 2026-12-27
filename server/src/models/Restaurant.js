import mongoose from 'mongoose';

const restaurantSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, unique: true, index: true }, // R001..R120
    name: { type: String, required: true, index: true },
    city: { type: String, required: true, index: true },
    cuisine: { type: String, required: true, index: true },
    description: { type: String, default: '' },
    lat: { type: Number, required: true },
    lng: { type: Number, required: true },
    rating: { type: Number, required: true, index: true },
    open_hours: { type: String, default: '10:00-23:00' },
    is_open: { type: Boolean, default: true, index: true },
    price_band: { type: Number, min: 1, max: 4, default: 2 },
  },
  { timestamps: false, versionKey: false }
);

export const Restaurant = mongoose.model('Restaurant', restaurantSchema);

