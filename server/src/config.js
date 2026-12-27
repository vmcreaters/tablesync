import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../.env') });

export const config = {
  port: Number(process.env.PORT || 4000),
  nodeEnv: process.env.NODE_ENV || 'development',
  jwtSecret: process.env.JWT_SECRET || 'tablesync-dev-secret-change-in-production-9f8e7d6c5b4a',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '12h',
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  databaseUrl: (process.env.DATABASE_URL || '').trim(),
  pgDataDir: process.env.PGLITE_DATA_DIR || path.resolve(__dirname, '../data/pgdata'),
  delayWarningMinutes: Number(process.env.DELAY_WARNING_MINUTES || 15),
  delayCriticalMinutes: Number(process.env.DELAY_CRITICAL_MINUTES || 25),
  googleClientId: (process.env.GOOGLE_CLIENT_ID || '').trim(),
  razorpayKeyId: (process.env.RAZORPAY_KEY_ID || '').trim(),
  razorpayKeySecret: (process.env.RAZORPAY_KEY_SECRET || '').trim(),
  defaultUpiId: (process.env.MERCHANT_UPI_ID || 'tablesync@upi').trim(),
};
