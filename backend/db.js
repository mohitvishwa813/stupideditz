import { createClient } from '@libsql/client';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.join(__dirname, '.env') });

const url = process.env.TURSO_DATABASE_URL;
const authToken = process.env.TURSO_AUTH_TOKEN;

if (!url || !authToken) {
  console.error('❌ [Backend DB] Missing TURSO_DATABASE_URL or TURSO_AUTH_TOKEN in environment!');
}

export const db = createClient({
  url: url || 'libsql://stupideditz-stupideditz-business.aws-ap-south-1.turso.io',
  authToken: authToken || '',
});

// Initialize database schema for single authoritative users table
export async function initDbSchema() {
  try {
    await db.execute(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        full_name TEXT NOT NULL,
        phone TEXT,
        country TEXT,
        avatar_url TEXT,
        role TEXT DEFAULT 'student',
        status TEXT DEFAULT 'active',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Ensure phone and country columns exist
    try {
      await db.execute(`ALTER TABLE users ADD COLUMN phone TEXT`);
    } catch {
      // Column may already exist
    }
    try {
      await db.execute(`ALTER TABLE users ADD COLUMN country TEXT`);
    } catch {
      // Column may already exist
    }

    await db.execute(`
      CREATE TABLE IF NOT EXISTS payment_orders (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        razorpay_order_id TEXT NOT NULL,
        amount INTEGER NOT NULL,
        currency TEXT NOT NULL,
        status TEXT DEFAULT 'created',
        item_type TEXT,
        item_id TEXT,
        coupon_code TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    try {
      await db.execute(`ALTER TABLE payment_orders ADD COLUMN coupon_code TEXT`);
    } catch {
      // Column may already exist
    }

    await db.execute(`
      CREATE TABLE IF NOT EXISTS coupons (
        id TEXT PRIMARY KEY,
        code TEXT UNIQUE NOT NULL,
        discount_type TEXT NOT NULL DEFAULT 'percent',
        discount_value REAL NOT NULL,
        applies_to TEXT NOT NULL DEFAULT 'all',
        max_uses INTEGER,
        used_count INTEGER DEFAULT 0,
        is_active INTEGER DEFAULT 1,
        expires_at TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    await db.execute(`
      CREATE TABLE IF NOT EXISTS payment_logs (
        id TEXT PRIMARY KEY,
        order_id TEXT,
        razorpay_payment_id TEXT,
        razorpay_signature TEXT,
        status TEXT,
        method TEXT,
        amount INTEGER,
        event_type TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `);

    console.log('⚡ [Backend DB] Turso Cloud DB connection & users table initialized successfully!');
  } catch (err) {
    console.error('❌ [Backend DB] Table initialization error:', err);
  }
}
