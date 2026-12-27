import express from 'express';
import bcrypt from 'bcryptjs';
import { User } from '../models/User.js';
import { getCityDefaults, normalizeDiet, SUPPORTED_CITIES } from '../config.js';
import { normalizeAllergenList } from '../services/guardrails.js';
import { requireAuth, signToken } from '../middleware/auth.js';

const router = express.Router();

router.post('/register', async (req, res, next) => {
  try {
    const { name, email, password, city, address, diet, allergens, budget } = req.body || {};
    if (!email || !password || !name) {
      return res.status(400).json({ error: 'Name, email, and password are required.' });
    }
    if (String(password).length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters.' });
    }

    const existing = await User.findOne({ email: String(email).toLowerCase().trim() });
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const defaults = getCityDefaults(city);
    const passwordHash = await bcrypt.hash(String(password), 10);

    const user = await User.create({
      name: String(name).trim(),
      email: String(email).toLowerCase().trim(),
      passwordHash,
      city: defaults.city,
      address: address && String(address).trim() ? String(address).trim() : defaults.address,
      lat: defaults.lat,
      lng: defaults.lng,
      diet: normalizeDiet(diet),
      allergens: normalizeAllergenList(allergens),
      budget: Number.isFinite(Number(budget)) && Number(budget) >= 0 ? Number(budget) : 500,
      isEvalUser: false,
    });

    const token = signToken(user);
    return res.status(201).json({
      token,
      user: user.toSafeProfile(),
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/login', async (req, res, next) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const user = await User.findOne({ email: String(email).toLowerCase().trim() });
    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const ok = await bcrypt.compare(String(password), user.passwordHash);
    if (!ok) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const token = signToken(user);
    return res.json({
      token,
      user: user.toSafeProfile(),
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/profile', requireAuth, async (req, res) => {
  return res.json({
    user: req.user.toSafeProfile(),
    supported_cities: SUPPORTED_CITIES,
  });
});

router.put('/profile', requireAuth, async (req, res, next) => {
  try {
    const { name, city, address, diet, allergens, budget } = req.body || {};
    if (name && String(name).trim()) req.user.name = String(name).trim();
    if (city) {
      const defaults = getCityDefaults(city);
      req.user.city = defaults.city;
      req.user.lat = defaults.lat;
      req.user.lng = defaults.lng;
      if (!address) req.user.address = defaults.address;
    }
    if (address && String(address).trim()) req.user.address = String(address).trim();
    if (diet !== undefined) req.user.diet = normalizeDiet(diet);
    if (allergens !== undefined) req.user.allergens = normalizeAllergenList(allergens);
    if (budget !== undefined && Number.isFinite(Number(budget)) && Number(budget) >= 0) {
      req.user.budget = Number(budget);
    }

    await req.user.save();
    return res.json({ user: req.user.toSafeProfile() });
  } catch (err) {
    return next(err);
  }
});

export default router;

