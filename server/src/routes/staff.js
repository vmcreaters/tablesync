import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { query } from '../db.js';
import { asyncHandler, requireAuth, requireRole } from '../middleware/auth.js';
import { DEFAULT_PERMISSIONS } from '../seed.js';
import { getOnlineStaff } from '../socket.js';

const router = Router();

const createStaffSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email(),
  password: z.string().min(6).max(100),
  role: z.enum(['waiter', 'kitchen', 'manager', 'admin']),
  phone: z.string().trim().max(40).optional().default(''),
  station: z.string().trim().max(40).optional().default('all'),
  branch_id: z.coerce.number().int().positive().optional(),
  permissions: z.record(z.boolean()).optional(),
});

const updateStaffSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  email: z.string().trim().email().optional(),
  role: z.enum(['waiter', 'kitchen', 'manager', 'admin']).optional(),
  phone: z.string().trim().max(40).optional(),
  station: z.string().trim().max(40).optional(),
  branch_id: z.coerce.number().int().positive().optional(),
  is_active: z.boolean().optional(),
  permissions: z.record(z.boolean()).optional(),
  new_password: z.string().min(6).max(100).optional(),
});

function makeInitials(name) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('') || 'TS';
}

router.get(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const scopeAll = req.user.role === 'admin' && req.query.allBranches === 'true';
    const result = await query(
      `SELECT u.id, u.branch_id, u.name, u.email, u.role, u.phone, u.avatar_initials, u.station, u.permissions,
              u.is_active, u.last_login_at, u.created_at,
              b.name AS branch_name
       FROM users u
       JOIN branches b ON b.id = u.branch_id
       ${scopeAll ? '' : 'WHERE u.branch_id = $1'}
       ORDER BY CASE u.role WHEN 'admin' THEN 1 WHEN 'manager' THEN 2 WHEN 'kitchen' THEN 3 WHEN 'waiter' THEN 4 END, u.name ASC`,
      scopeAll ? [] : [req.branchId]
    );
    const online = new Set(getOnlineStaff(req.branchId).map((m) => m.userId));
    const staff = result.rows.map((u) => ({ ...u, is_online: online.has(u.id) }));
    res.json({ staff });
  })
);

router.post(
  '/',
  requireAuth,
  requireRole('manager', 'admin'),
  asyncHandler(async (req, res) => {
    const data = createStaffSchema.parse(req.body);
    if (req.user.role === 'manager' && ['admin', 'manager'].includes(data.role)) {
      return res.status(403).json({ error: 'Only Administrators can create Manager or Admin accounts.' });
    }
    const passwordHash = await bcrypt.hash(data.password, 10);
    const targetBranch = req.user.role === 'admin' ? (data.branch_id ?? req.branchId) : req.branchId;
    const perms = { ...DEFAULT_PERMISSIONS[data.role], ...(data.permissions || {}) };

    const inserted = await query(
      `INSERT INTO users (branch_id, name, email, password_hash, role, phone, avatar_initials, station, permissions)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)
       RETURNING id, branch_id, name, email, role, phone, avatar_initials, station, permissions, is_active, created_at`,
      [targetBranch, data.name, data.email.toLowerCase(), passwordHash, data.role, data.phone, makeInitials(data.name), data.station, JSON.stringify(perms)]
    );

    res.status(201).json({ member: inserted.rows[0] });
  })
);

router.patch(
  '/:id',
  requireAuth,
  requireRole('manager', 'admin'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const existingRes = await query('SELECT * FROM users WHERE id = $1', [id]);
    if (!existingRes.rows.length) return res.status(404).json({ error: 'Staff member not found' });
    const row = existingRes.rows[0];

    if (req.user.role === 'manager' && (row.role === 'admin' || row.branch_id !== req.branchId)) {
      return res.status(403).json({ error: 'Insufficient permissions to modify this account.' });
    }

    const data = updateStaffSchema.parse(req.body);
    if (req.user.role === 'manager' && data.role && ['admin', 'manager'].includes(data.role)) {
      return res.status(403).json({ error: 'Only Administrators can promote users to Manager or Admin.' });
    }

    const nextName = data.name ?? row.name;
    const nextEmail = data.email ? data.email.toLowerCase() : row.email;
    const nextRole = data.role ?? row.role;
    const nextPerms = data.permissions ? { ...(row.permissions || {}), ...data.permissions } : (row.permissions || {});
    const passwordHash = data.new_password ? await bcrypt.hash(data.new_password, 10) : row.password_hash;

    const updated = await query(
      `UPDATE users
       SET name = $1,
           email = $2,
           avatar_initials = $3,
           role = $4,
           phone = $5,
           station = $6,
           branch_id = $7,
           is_active = $8,
           permissions = $9::jsonb,
           password_hash = $10,
           updated_at = NOW()
       WHERE id = $11
       RETURNING id, branch_id, name, email, role, phone, avatar_initials, station, permissions, is_active, last_login_at, created_at`,
      [
        nextName,
        nextEmail,
        makeInitials(nextName),
        nextRole,
        data.phone ?? row.phone,
        data.station ?? row.station,
        req.user.role === 'admin' ? (data.branch_id ?? row.branch_id) : row.branch_id,
        data.is_active ?? row.is_active,
        JSON.stringify(nextPerms),
        passwordHash,
        id,
      ]
    );

    res.json({ member: updated.rows[0] });
  })
);

export default router;
