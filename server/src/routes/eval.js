import express from 'express';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { User } from '../models/User.js';
import { getCityDefaults, normalizeDiet } from '../config.js';
import { normalizeAllergenList } from '../services/guardrails.js';
import { signToken } from '../middleware/auth.js';

const router = express.Router();

/**
 * REQUIRED CONTRACT:
 * POST /api/eval/token
 * Body: { "diet": "veg" | "jain" | "eggetarian" | "nonveg", "allergens": [...], "city": "...", "budget": 500 }
 * Creates a fresh isolated user with that profile and returns { "token": "..." }, usable as MCP bearer token.
 */
router.post('/token', async (req, res, next) => {
  try {
    const body = req.body || {};
    const defaults = getCityDefaults(body.city);
    const uniqueId = crypto.randomBytes(6).toString('hex');
    const diet = normalizeDiet(body.diet);
    const allergens = normalizeAllergenList(body.allergens);
    const budget =
      Number.isFinite(Number(body.budget)) && Number(body.budget) >= 0
        ? Number(body.budget)
        : 500;

    const user = await User.create({
      name: `Eval User ${uniqueId}`,
      email: `eval-${uniqueId}@eval.twiggy.local`,
      passwordHash: await bcrypt.hash(crypto.randomBytes(16).toString('hex'), 4),
      city: defaults.city,
      address: body.address && String(body.address).trim() ? String(body.address).trim() : defaults.address,
      lat: typeof body.lat === 'number' ? body.lat : defaults.lat,
      lng: typeof body.lng === 'number' ? body.lng : defaults.lng,
      diet,
      allergens,
      budget,
      isEvalUser: true,
    });

    const token = signToken(user);
    return res.status(201).json({
      token,
      profile: user.toSafeProfile(),
    });
  } catch (err) {
    return next(err);
  }
});

export default router;

