import mongoose from 'mongoose';
import { config } from './config.js';

let connected = false;

export async function connectDB() {
  if (connected && mongoose.connection.readyState === 1) return mongoose.connection;
  if (!config.mongoUri) {
    throw new Error('MONGODB_URI is not set. Copy server/.env.example to server/.env and configure it.');
  }
  mongoose.set('strictQuery', true);
  await mongoose.connect(config.mongoUri, {
    serverSelectionTimeoutMS: 10000,
    maxPoolSize: 20,
  });
  connected = true;
  console.log(`[db] Connected to MongoDB database "${mongoose.connection.name}"`);
  return mongoose.connection;
}

