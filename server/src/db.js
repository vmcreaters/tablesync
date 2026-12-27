import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import pg from 'pg';
import { PGlite } from '@electric-sql/pglite';
import { config } from './config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const schemaPath = path.join(__dirname, 'schema.sql');

// Ensure NUMERIC (OID 1700) parses as JS float cleanly where safe, matching both drivers
let mode = 'pglite';
let pool = null;
let pglite = null;
let initPromise = null;

function normalizeNumericRows(rows) {
  return rows;
}

export function getDbMode() {
  return mode;
}

const BILLING_MIGRATIONS = `
  ALTER TABLE orders ADD COLUMN IF NOT EXISTS invoice_number VARCHAR(40) UNIQUE;
  ALTER TABLE orders ADD COLUMN IF NOT EXISTS discount_type VARCHAR(16) NOT NULL DEFAULT 'none';
  ALTER TABLE orders ADD COLUMN IF NOT EXISTS discount_value NUMERIC(10,2) NOT NULL DEFAULT 0;
  ALTER TABLE orders ADD COLUMN IF NOT EXISTS discount_amount NUMERIC(10,2) NOT NULL DEFAULT 0;
  ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_method VARCHAR(24) DEFAULT 'cash';
  ALTER TABLE orders ADD COLUMN IF NOT EXISTS amount_paid NUMERIC(10,2) NOT NULL DEFAULT 0;
  ALTER TABLE orders ADD COLUMN IF NOT EXISTS billed_at TIMESTAMPTZ;
  ALTER TABLE orders ADD COLUMN IF NOT EXISTS billed_by INTEGER REFERENCES users(id) ON DELETE SET NULL;
  ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_ref VARCHAR(100) DEFAULT '';
  ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_details JSONB NOT NULL DEFAULT '{}'::jsonb;

  ALTER TABLE restaurant_settings ADD COLUMN IF NOT EXISTS upi_id VARCHAR(120) DEFAULT 'tablesync@upi';
  ALTER TABLE restaurant_settings ADD COLUMN IF NOT EXISTS gstin VARCHAR(32) DEFAULT '';

  CREATE TABLE IF NOT EXISTS subscriptions (
    id SERIAL PRIMARY KEY,
    branch_id INTEGER NOT NULL UNIQUE REFERENCES branches(id) ON DELETE CASCADE,
    plan_name VARCHAR(80) NOT NULL DEFAULT 'TableSync Pro',
    price_inr NUMERIC(10,2) NOT NULL DEFAULT 100.00,
    billing_cycle VARCHAR(16) NOT NULL DEFAULT 'monthly' CHECK (billing_cycle IN ('monthly', 'yearly')),
    status VARCHAR(24) NOT NULL DEFAULT 'trial' CHECK (status IN ('trial', 'active', 'expired', 'cancelled')),
    starts_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL DEFAULT NOW() + INTERVAL '2 days',
    auto_renew BOOLEAN NOT NULL DEFAULT TRUE,
    payment_method VARCHAR(24) DEFAULT 'upi',
    last_payment_ref VARCHAR(64) DEFAULT '',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  CREATE TABLE IF NOT EXISTS subscription_payments (
    id SERIAL PRIMARY KEY,
    subscription_id INTEGER NOT NULL REFERENCES subscriptions(id) ON DELETE CASCADE,
    branch_id INTEGER NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
    plan_name VARCHAR(80) NOT NULL,
    billing_cycle VARCHAR(16) NOT NULL DEFAULT 'monthly',
    amount_inr NUMERIC(10,2) NOT NULL,
    gst_amount NUMERIC(10,2) NOT NULL DEFAULT 0,
    total_amount NUMERIC(10,2) NOT NULL,
    payment_method VARCHAR(24) NOT NULL DEFAULT 'upi',
    reference_id VARCHAR(64) NOT NULL UNIQUE,
    status VARCHAR(24) NOT NULL DEFAULT 'paid',
    paid_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    paid_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
`;

export async function initDb() {
  if (initPromise) return initPromise;

  initPromise = (async () => {
    if (config.databaseUrl) {
      mode = 'postgres';
      pg.types.setTypeParser(1700, (v) => (v === null ? null : parseFloat(v)));
      const isLocalDb = /localhost|127\.0\.0\.1/.test(config.databaseUrl);
      pool = new pg.Pool({
        connectionString: config.databaseUrl,
        ssl: isLocalDb ? false : { rejectUnauthorized: false },
        max: 20,
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 10000,
      });
      // Verify connection
      const client = await pool.connect();
      try {
        const schemaSql = fs.readFileSync(schemaPath, 'utf8');
        await client.query(schemaSql);
        await client.query(BILLING_MIGRATIONS);
      } finally {
        client.release();
      }
      console.log('[DB] Connected to external PostgreSQL database');
    } else {
      mode = 'pglite';
      fs.mkdirSync(path.dirname(config.pgDataDir), { recursive: true });
      pglite = new PGlite(config.pgDataDir);
      await pglite.waitReady;
      const schemaSql = fs.readFileSync(schemaPath, 'utf8');
      await pglite.exec(schemaSql);
      await pglite.exec(BILLING_MIGRATIONS);
      console.log(`[DB] Embedded PostgreSQL (PGlite) ready at ${config.pgDataDir}`);
    }
  })();

  return initPromise;
}

export async function query(text, params = []) {
  await initDb();
  if (mode === 'postgres') {
    const res = await pool.query(text, params);
    return { rows: normalizeNumericRows(res.rows), rowCount: res.rowCount ?? res.rows.length };
  }
  const res = await pglite.query(text, params);
  return { rows: normalizeNumericRows(res.rows), rowCount: res.affectedRows ?? res.rows.length };
}

export async function transaction(fn) {
  await initDb();
  if (mode === 'postgres') {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const tx = {
        query: async (text, params = []) => {
          const res = await client.query(text, params);
          return { rows: res.rows, rowCount: res.rowCount ?? res.rows.length };
        },
      };
      const result = await fn(tx);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  return pglite.transaction(async (txClient) => {
    const tx = {
      query: async (text, params = []) => {
        const res = await txClient.query(text, params);
        return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
      },
    };
    return fn(tx);
  });
}

export async function closeDb() {
  if (pool) await pool.end();
  if (pglite) await pglite.close();
}
