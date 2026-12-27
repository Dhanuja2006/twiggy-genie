import mongoose from 'mongoose';
import { VALID_DIETS } from '../config.js';

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    passwordHash: { type: String, required: true },
    city: { type: String, default: 'Bengaluru', trim: true },
    address: { type: String, default: '12th Main, Indiranagar, Bengaluru 560038', trim: true },
    lat: { type: Number, default: 12.968 },
    lng: { type: Number, default: 77.5871 },
    diet: { type: String, enum: VALID_DIETS, default: 'nonveg' },
    allergens: { type: [String], default: [] },
    budget: { type: Number, default: 500, min: 0 },
    isEvalUser: { type: Boolean, default: false },
  },
  { timestamps: true }
);

userSchema.methods.toSafeProfile = function () {
  return {
    id: String(this._id),
    name: this.name,
    email: this.email,
    city: this.city,
    address: this.address,
    lat: this.lat,
    lng: this.lng,
    diet: this.diet,
    allergens: this.allergens,
    budget: this.budget,
    isEvalUser: this.isEvalUser,
  };
};

export const User = mongoose.model('User', userSchema);

