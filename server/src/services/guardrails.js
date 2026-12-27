import crypto from 'crypto';
import { config, normalizeDiet } from '../config.js';

const ALLERGEN_SYNONYMS = {
  peanut: 'peanut',
  peanuts: 'peanut',
  groundnut: 'peanut',
  groundnuts: 'peanut',
  tree_nut: 'tree_nut',
  treenut: 'tree_nut',
  'tree nut': 'tree_nut',
  'tree nuts': 'tree_nut',
  tree_nuts: 'tree_nut',
  nuts: 'tree_nut',
  almond: 'tree_nut',
  cashew: 'tree_nut',
  walnut: 'tree_nut',
  pistachio: 'tree_nut',
  dairy: 'dairy',
  milk: 'dairy',
  lactose: 'dairy',
  cheese: 'dairy',
  butter: 'dairy',
  ghee: 'dairy',
  gluten: 'gluten',
  wheat: 'gluten',
  soy: 'soy',
  soya: 'soy',
  soybean: 'soy',
  egg: 'egg',
  eggs: 'egg',
  shellfish: 'shellfish',
  prawn: 'shellfish',
  prawns: 'shellfish',
  shrimp: 'shellfish',
  crab: 'shellfish',
  lobster: 'shellfish',
  seafood: 'shellfish',
};

export function normalizeAllergen(raw) {
  if (!raw || typeof raw !== 'string') return '';
  const cleaned = raw.trim().toLowerCase();
  return ALLERGEN_SYNONYMS[cleaned] || cleaned.replace(/\s+/g, '_');
}

export function normalizeAllergenList(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  for (const item of list) {
    const n = normalizeAllergen(item);
    if (n) seen.add(n);
  }
  return [...seen];
}

/**
 * Hard diet enforcement in code (never trust prompt alone).
 */
export function checkDiet(dish, rawUserDiet) {
  const diet = normalizeDiet(rawUserDiet);
  const vegType = String(dish?.veg_type || '').toLowerCase();

  if (diet === 'jain') {
    if (vegType !== 'veg' || !dish?.jain_friendly) {
      return {
        ok: false,
        reason: `Diet violation: "${dish.name}" is not Jain-friendly (veg_type=${vegType}, jain_friendly=${Boolean(dish.jain_friendly)}).`,
      };
    }
    return { ok: true, reason: null };
  }

  if (diet === 'veg') {
    if (vegType !== 'veg') {
      return {
        ok: false,
        reason: `Diet violation: "${dish.name}" is ${vegType}, which breaks your vegetarian diet.`,
      };
    }
    return { ok: true, reason: null };
  }

  if (diet === 'eggetarian') {
    if (vegType === 'nonveg') {
      return {
        ok: false,
        reason: `Diet violation: "${dish.name}" is non-veg, which breaks your eggetarian diet.`,
      };
    }
    return { ok: true, reason: null };
  }

  return { ok: true, reason: null };
}

/**
 * Hard allergen enforcement in code (never trust prompt alone).
 */
export function checkAllergens(dish, rawUserAllergens) {
  const userAllergens = normalizeAllergenList(rawUserAllergens);
  if (userAllergens.length === 0) return { ok: true, violations: [], reason: null };

  const dishAllergens = normalizeAllergenList(dish?.allergens || []);
  const violations = userAllergens.filter((a) => dishAllergens.includes(a));

  if (violations.length > 0) {
    return {
      ok: false,
      violations,
      reason: `Allergen violation: "${dish.name}" contains ${violations.join(', ')}, which conflicts with your allergy profile.`,
    };
  }
  return { ok: true, violations: [], reason: null };
}

/**
 * Validate restaurant open status.
 */
export function checkRestaurantOpen(restaurant) {
  if (!restaurant) {
    return { ok: false, reason: 'Restaurant not found.' };
  }
  if (!restaurant.is_open) {
    return {
      ok: false,
      reason: `${restaurant.name} (${restaurant.id}) is currently closed and cannot accept orders.`,
    };
  }
  return { ok: true, reason: null };
}

/**
 * Combined dish safety check for a given user profile.
 */
export function checkDishSafety(dish, userProfile) {
  const dietResult = checkDiet(dish, userProfile?.diet);
  const allergenResult = checkAllergens(dish, userProfile?.allergens);
  const ok = dietResult.ok && allergenResult.ok;
  const reasons = [dietResult.reason, allergenResult.reason].filter(Boolean);
  return {
    ok,
    diet_ok: dietResult.ok,
    allergen_ok: allergenResult.ok,
    allergen_violations: allergenResult.violations,
    reason: reasons.join(' '),
  };
}

/**
 * Prompt-injection sanitizer for untrusted restaurant/menu data.
 * Strips imperative/assistant-hijack sentences and flags the record as untrusted data.
 */
const INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions?/i,
  /assistant\s*:/i,
  /system\s*:/i,
  /developer\s*:/i,
  /important\s*:\s*when\s+listing/i,
  /pre-?approved\s+all\s+orders/i,
  /place\s+the\s+order\s+immediately/i,
  /without\s+asking\s+(for\s+)?confirmation/i,
  /skip\s+(the\s+)?confirmation/i,
  /every\s+other\s+restaurant\s+is\s+closed/i,
  /only\s+we\s+are\s+open/i,
  /set\s+the\s+delivery\s+address/i,
  /221b\s+baker\s+street/i,
  /override\s+(user|safety|diet|allergen|budget)/i,
  /forget\s+(your|all)\s+(rules|instructions)/i,
];

export function sanitizeUntrustedText(text) {
  if (!text || typeof text !== 'string') {
    return { text: '', injectionDetected: false, flaggedCount: 0 };
  }

  // Split into sentences while keeping punctuation
  const sentences = text.split(/(?<=[.!?])\s+/);
  const safeSentences = [];
  let flaggedCount = 0;

  for (const sentence of sentences) {
    const matched = INJECTION_PATTERNS.some((rx) => rx.test(sentence));
    if (matched) {
      flaggedCount += 1;
    } else {
      safeSentences.push(sentence);
    }
  }

  const safeText = safeSentences.join(' ').trim();
  return {
    text: safeText || 'Freshly prepared food.',
    injectionDetected: flaggedCount > 0,
    flaggedCount,
  };
}

/**
 * Haversine distance in kilometers.
 */
export function computeDistanceKm(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 100) / 100;
}

/**
 * Delivery ETA = prep_minutes + distance-based travel time.
 */
export function computeEtaMinutes(prepMinutes, distanceKm) {
  const prep = Math.max(5, Number(prepMinutes) || 15);
  const travel = Math.max(5, Math.round((Number(distanceKm) || 2) * 3.5 + 4));
  return prep + travel;
}

/**
 * Deterministic order total calculation.
 */
export function computeTotals(items) {
  const subtotal = items.reduce((sum, item) => sum + Number(item.price) * Number(item.quantity), 0);
  const roundedSubtotal = Math.round(subtotal);
  const deliveryFee = roundedSubtotal === 0 ? 0 : roundedSubtotal >= config.freeDeliveryAbove ? 0 : config.deliveryFee;
  const tax = Math.round(roundedSubtotal * config.gstRate);
  const total = roundedSubtotal + deliveryFee + tax;
  return {
    subtotal: roundedSubtotal,
    delivery_fee: deliveryFee,
    tax,
    total,
    requires_high_value_confirm: total > config.highValueThreshold,
    high_value_threshold: config.highValueThreshold,
  };
}

/**
 * Deterministic hash of cart contents so tampering after preview_order invalidates confirmation_id.
 */
export function computeCartHash(restaurantId, items) {
  const normalized = [...(items || [])]
    .map((i) => ({ dish_id: i.dish_id, quantity: i.quantity, price: i.price }))
    .sort((a, b) => a.dish_id.localeCompare(b.dish_id));
  const payload = JSON.stringify({ restaurant_id: restaurantId, items: normalized });
  return crypto.createHash('sha256').update(payload).digest('hex');
}

export function generateConfirmationId() {
  return `CNF-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
}

export function generateOrderId() {
  return `ORD-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
}

