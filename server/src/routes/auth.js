import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import rateLimit from 'express-rate-limit';
import { query } from '../db.js';
import { config } from '../config.js';
import { asyncHandler, requireAuth, signToken } from '../middleware/auth.js';

const router = Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many login attempts. Please wait a few minutes.' },
});

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
  station_role: z.enum(['waiter', 'kitchen', 'manager', 'admin']).optional(),
  block_admin: z.boolean().optional(),
});

// Public demo account directory (emails + roles only — no hashes/secrets)
router.get(
  '/demo-accounts',
  asyncHandler(async (_req, res) => {
    const result = await query(
      `SELECT name, email, role, avatar_initials, station
       FROM users
       WHERE is_active = TRUE
       ORDER BY CASE role WHEN 'waiter' THEN 1 WHEN 'kitchen' THEN 2 WHEN 'manager' THEN 3 WHEN 'admin' THEN 4 END, id ASC`
    );
    res.json({ accounts: result.rows });
  })
);

router.post(
  '/login',
  authLimiter,
  asyncHandler(async (req, res) => {
    const { email, password, station_role, block_admin } = loginSchema.parse(req.body);
    const result = await query(
      `SELECT id, branch_id, name, email, password_hash, role, phone, avatar_initials, station, permissions, is_active
       FROM users
       WHERE LOWER(email) = LOWER($1)`,
      [email]
    );

    if (!result.rows.length) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const user = result.rows[0];
    if (!user.is_active) {
      return res.status(403).json({ error: 'Your account is currently deactivated. Contact an administrator.' });
    }

    if (block_admin && user.role === 'admin') {
      return res.status(403).json({ error: 'Staff station login only. Admin access is restricted.' });
    }

    if (station_role && user.role !== station_role) {
      return res.status(403).json({
        error: `This account does not belong to the ${station_role.toUpperCase()} station.`,
      });
    }

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid station password' });
    }

    await query('UPDATE users SET last_login_at = NOW() WHERE id = $1', [user.id]);
    const token = signToken(user);

    const { password_hash: _omit, ...safeUser } = user;
    const branchRes = await query('SELECT * FROM branches WHERE id = $1', [user.branch_id]);
    const settingsRes = await query('SELECT * FROM restaurant_settings WHERE branch_id = $1', [user.branch_id]);

    res.json({
      token,
      user: safeUser,
      branch: branchRes.rows[0] || null,
      settings: settingsRes.rows[0] || null,
    });
  })
);

router.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const branchRes = await query('SELECT * FROM branches WHERE id = $1', [req.branchId]);
    const settingsRes = await query('SELECT * FROM restaurant_settings WHERE branch_id = $1', [req.branchId]);
    const branchesRes =
      req.user.role === 'admin' || req.user.role === 'manager'
        ? await query('SELECT * FROM branches WHERE is_active = TRUE ORDER BY id ASC')
        : { rows: branchRes.rows };

    res.json({
      user: req.user,
      branch: branchRes.rows[0] || null,
      branches: branchesRes.rows,
      settings: settingsRes.rows[0] || null,
    });
  })
);

// Public Google OAuth config check for /owner-login
router.get('/google-config', (_req, res) => {
  res.json({
    enabled: Boolean(config.googleClientId),
    clientId: config.googleClientId || null,
  });
});

// Genuine Google Identity Services ID token verification (Owner/Admin only)
router.post(
  '/google',
  authLimiter,
  asyncHandler(async (req, res) => {
    if (!config.googleClientId) {
      return res.status(503).json({
        error: 'Google Sign-In is not configured yet. Add GOOGLE_CLIENT_ID to your .env file and restart the server.',
      });
    }

    const { credential } = z.object({ credential: z.string().min(20) }).parse(req.body);

    // Verify signed Google ID token directly with Google's tokeninfo endpoint
    const verifyRes = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`
    );
    if (!verifyRes.ok) {
      return res.status(401).json({ error: 'Google token verification failed. Please try again.' });
    }
    const payload = await verifyRes.json();

    if (payload.aud !== config.googleClientId) {
      return res.status(401).json({ error: 'Google token audience mismatch.' });
    }
    if (payload.email_verified !== 'true' && payload.email_verified !== true) {
      return res.status(401).json({ error: 'Your Google email address is not verified.' });
    }

    const googleEmail = String(payload.email || '').toLowerCase();
    const userRes = await query(
      `SELECT id, branch_id, name, email, role, phone, avatar_initials, station, permissions, is_active
       FROM users
       WHERE LOWER(email) = $1`,
      [googleEmail]
    );
    if (!userRes.rows.length) {
      return res.status(403).json({
        error: `Google account (${googleEmail}) is not authorized for the Owner Admin portal.`,
      });
    }

    const user = userRes.rows[0];
    if (!user.is_active) {
      return res.status(403).json({ error: 'Your account is deactivated.' });
    }
    if (user.role !== 'admin') {
      return res.status(403).json({ error: 'Only the Owner Admin account can sign in with Google here.' });
    }

    await query('UPDATE users SET last_login_at = NOW() WHERE id = $1', [user.id]);
    const token = signToken(user);
    const branchRes = await query('SELECT * FROM branches WHERE id = $1', [user.branch_id]);
    const settingsRes = await query('SELECT * FROM restaurant_settings WHERE branch_id = $1', [user.branch_id]);

    res.json({
      token,
      user,
      branch: branchRes.rows[0] || null,
      settings: settingsRes.rows[0] || null,
    });
  })
);

router.post('/logout', (_req, res) => {
  res.json({ ok: true });
});

export default router;
