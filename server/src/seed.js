import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import bcrypt from 'bcryptjs';
import { connectDB } from './db.js';
import { Restaurant } from './models/Restaurant.js';
import { Dish } from './models/Dish.js';
import { User } from './models/User.js';
import { getCityDefaults } from './config.js';
import mongoose from 'mongoose';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATASET_DIR = path.resolve(__dirname, '../../twiggy_genie_v1');

async function seed() {
  await connectDB();

  const restaurantsPath = path.join(DATASET_DIR, 'restaurants.json');
  const dishesPath = path.join(DATASET_DIR, 'dishes.json');

  const restaurants = JSON.parse(fs.readFileSync(restaurantsPath, 'utf-8'));
  const dishes = JSON.parse(fs.readFileSync(dishesPath, 'utf-8'));

  console.log(`[seed] Upserting ${restaurants.length} restaurants...`);
  const restOps = restaurants.map((r) => ({
    updateOne: {
      filter: { id: r.id },
      update: { $set: r },
      upsert: true,
    },
  }));
  await Restaurant.bulkWrite(restOps, { ordered: false });

  console.log(`[seed] Upserting ${dishes.length} dishes...`);
  const BATCH = 500;
  for (let i = 0; i < dishes.length; i += BATCH) {
    const chunk = dishes.slice(i, i + BATCH).map((d) => ({
      updateOne: {
        filter: { id: d.id },
        update: { $set: d },
        upsert: true,
      },
    }));
    await Dish.bulkWrite(chunk, { ordered: false });
  }

  // Create a demo user so evaluators & reviewers can log in right away
  const demoEmail = 'demo@twiggy.in';
  const existing = await User.findOne({ email: demoEmail });
  if (!existing) {
    const cityInfo = getCityDefaults('Bengaluru');
    await User.create({
      name: 'Priya Sharma',
      email: demoEmail,
      passwordHash: await bcrypt.hash('demo1234', 10),
      city: cityInfo.city,
      address: cityInfo.address,
      lat: cityInfo.lat,
      lng: cityInfo.lng,
      diet: 'veg',
      allergens: ['peanut'],
      budget: 500,
      isEvalUser: false,
    });
    console.log('[seed] Created demo user demo@twiggy.in / demo1234');
  }

  const rCount = await Restaurant.countDocuments();
  const dCount = await Dish.countDocuments();
  console.log(`[seed] Done! Restaurants in DB: ${rCount}, Dishes in DB: ${dCount}`);

  await mongoose.disconnect();
}

seed().catch((err) => {
  console.error('[seed] Failed:', err);
  process.exit(1);
});

