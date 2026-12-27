import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, '../.env') });

export const CITY_COORDS = {
  Bengaluru: { lat: 12.968, lng: 77.5871, address: '12th Main, Indiranagar, Bengaluru 560038' },
  Mumbai: { lat: 19.059, lng: 72.8782, address: 'Linking Road, Bandra West, Mumbai 400050' },
  Delhi: { lat: 28.6225, lng: 77.2146, address: 'Connaught Place, New Delhi 110001' },
  Hyderabad: { lat: 17.3892, lng: 78.4804, address: 'Road No. 12, Banjara Hills, Hyderabad 500034' },
  Pune: { lat: 18.5116, lng: 73.8745, address: 'FC Road, Shivajinagar, Pune 411004' },
  Chennai: { lat: 13.0689, lng: 80.2747, address: 'Anna Nagar East, Chennai 600102' },
};

export const SUPPORTED_CITIES = Object.keys(CITY_COORDS);
export const VALID_DIETS = ['veg', 'jain', 'eggetarian', 'nonveg'];
export const KNOWN_ALLERGENS = ['peanut', 'tree_nut', 'dairy', 'gluten', 'soy', 'egg', 'shellfish'];

export const config = {
  port: Number(process.env.PORT) || 4000,
  mongoUri: process.env.MONGODB_URI || '',
  jwtSecret: process.env.JWT_SECRET || 'dev-secret-change-in-production',
  publicUrl: (
    process.env.PUBLIC_URL ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : '') ||
    `http://localhost:${Number(process.env.PORT) || 4000}`
  ).replace(/\/$/, ''),
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  orderStepMs: Number(process.env.ORDER_STEP_MS) || 8000,
  highValueThreshold: 2000,
  confirmationTtlMs: 10 * 60 * 1000, // 10 minutes
  deliveryFee: 30,
  freeDeliveryAbove: 500,
  gstRate: 0.05,
  geminiApiKey: process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '',
  geminiModel: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
  openaiApiKey: process.env.OPENAI_API_KEY || '',
  openaiModel: process.env.OPENAI_MODEL || 'gpt-4o-mini',
  groqApiKey: process.env.GROQ_API_KEY || '',
  groqModel: process.env.GROQ_MODEL || 'llama-3.3-70b-versatile',
  openrouterApiKey: process.env.OPENROUTER_API_KEY || '',
  openrouterModel: process.env.OPENROUTER_MODEL || 'openai/gpt-4o-mini',
};

export function normalizeCity(city) {
  if (!city || typeof city !== 'string') return 'Bengaluru';
  const match = SUPPORTED_CITIES.find((c) => c.toLowerCase() === city.trim().toLowerCase());
  return match || 'Bengaluru';
}

export function normalizeDiet(diet) {
  if (!diet || typeof diet !== 'string') return 'nonveg';
  const d = diet.trim().toLowerCase().replace(/[\s_-]+/g, '');
  if (d === 'jain') return 'jain';
  if (d === 'veg' || d === 'vegetarian') return 'veg';
  if (d === 'egg' || d === 'eggetarian') return 'eggetarian';
  return 'nonveg';
}

export function getCityDefaults(city) {
  const canonical = normalizeCity(city);
  return { city: canonical, ...CITY_COORDS[canonical] };
}
