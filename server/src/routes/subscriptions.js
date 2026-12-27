import { Router } from 'express';
import crypto from 'crypto';
import { z } from 'zod';
import { query, transaction } from '../db.js';
import { asyncHandler, requireAuth, requireRole } from '../middleware/auth.js';
import { emitToBranch } from '../socket.js';

const router = Router();

export const SUBSCRIPTION_PLANS = [
  {
    id: 'monthly',
    plan_name: 'TableSync Pro',
    billing_cycle: 'monthly',
    price_inr: 100,
    duration_days: 30,
    badge: '₹100 / Month',
    savings_label: 'Simple flat monthly pricing — cancel anytime',
    features: [
      'Real-time Waiter, Kitchen KDS & Manager sync',
      'Unlimited tables, orders & digital menu dishes',
      'Billing & GST invoices (CGST + SGST + thermal print)',
      'Instant 86 unavailable alerts & SLA delay timers',
      'Inventory tracking, complaints & staff broadcasts',
      'CSV exports, analytics charts & DB backup',
    ],
  },
];

async function ensureSubscription(branchId) {
  const existing = await query('SELECT * FROM subscriptions WHERE branch_id = $1', [branchId]);
  if (existing.rows.length) return existing.rows[0];
  const created = await query(
    `INSERT INTO subscriptions (branch_id, plan_name, price_inr, billing_cycle, status, starts_at, expires_at, auto_renew)
     VALUES ($1, 'TableSync Pro', 100.00, 'monthly', 'trial', NOW(), NOW() + INTERVAL '2 days', TRUE)
     ON CONFLICT (branch_id) DO NOTHING
     RETURNING *`,
    [branchId]
  );
  if (created.rows.length) return created.rows[0];
  const retry = await query('SELECT * FROM subscriptions WHERE branch_id = $1', [branchId]);
  return retry.rows[0];
}

// Current branch subscription (Manager & Admin — Manager can only view & pay their own branch)
router.get(
  '/current',
  requireAuth,
  requireRole('manager', 'admin'),
  asyncHandler(async (req, res) => {
    const sub = await ensureSubscription(req.branchId);
    const payments = await query(
      `SELECT sp.*, u.name AS paid_by_name
       FROM subscription_payments sp
       LEFT JOIN users u ON u.id = sp.paid_by
       WHERE sp.branch_id = $1
       ORDER BY sp.paid_at DESC
       LIMIT 30`,
      [req.branchId]
    );
    const daysRemaining = Math.max(
      0,
      Math.ceil((new Date(sub.expires_at).getTime() - Date.now()) / (1000 * 60 * 60 * 24))
    );

    res.json({
      subscription: {
        ...sub,
        price_inr: Number(sub.price_inr),
        days_remaining: daysRemaining,
      },
      plans: SUBSCRIPTION_PLANS,
      payments: payments.rows.map((p) => ({
        ...p,
        amount_inr: Number(p.amount_inr),
        gst_amount: Number(p.gst_amount),
        total_amount: Number(p.total_amount),
      })),
    });
  })
);

// Admin overview across ALL branches + all payments + MRR stats
router.get(
  '/all',
  requireAuth,
  requireRole('admin'),
  asyncHandler(async (_req, res) => {
    // Ensure every active branch has a subscription row so Admin can control it
    const allBranches = await query('SELECT id FROM branches ORDER BY id ASC');
    for (const b of allBranches.rows) {
      await ensureSubscription(b.id);
    }

    const subs = await query(
      `SELECT b.id AS branch_id, b.name AS branch_name, b.code, b.is_active AS branch_active,
              s.id, s.plan_name, s.price_inr, s.billing_cycle, s.status, s.starts_at, s.expires_at,
              s.auto_renew, s.payment_method, s.last_payment_ref, s.updated_at
       FROM branches b
       LEFT JOIN subscriptions s ON s.branch_id = b.id
       ORDER BY b.id ASC`
    );

    const payments = await query(
      `SELECT sp.*, b.name AS branch_name, b.code AS branch_code, u.name AS paid_by_name
       FROM subscription_payments sp
       JOIN branches b ON b.id = sp.branch_id
       LEFT JOIN users u ON u.id = sp.paid_by
       ORDER BY sp.paid_at DESC
       LIMIT 100`
    );

    const rows = subs.rows.map((r) => ({
      ...r,
      price_inr: Number(r.price_inr ?? 100),
      days_remaining: r.expires_at
        ? Math.max(0, Math.ceil((new Date(r.expires_at).getTime() - Date.now()) / (1000 * 60 * 60 * 24)))
        : 0,
    }));

    const activeCount = rows.filter((r) => r.status === 'active').length;
    const trialCount = rows.filter((r) => r.status === 'trial').length;
    const expiredCount = rows.filter((r) => r.status === 'expired' || r.status === 'cancelled').length;
    const mrr = rows.filter((r) => r.status === 'active').reduce((s, r) => s + r.price_inr, 0);

    const totalRevenue = payments.rows.reduce((s, p) => s + Number(p.total_amount || 0), 0);

    res.json({
      branches: rows,
      payments: payments.rows.map((p) => ({
        ...p,
        amount_inr: Number(p.amount_inr),
        gst_amount: Number(p.gst_amount),
        total_amount: Number(p.total_amount),
      })),
      stats: {
        totalBranches: rows.length,
        activeCount,
        trialCount,
        expiredCount,
        mrr,
        totalRevenue,
        paymentCount: payments.rows.length,
      },
      totalRevenue,
      paymentCount: payments.rows.length,
    });
  })
);

// Admin full control: update any branch's plan, price, status, expiry, auto-renew
router.patch(
  '/branch/:branchId',
  requireAuth,
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const branchId = Number(req.params.branchId);
    const schema = z.object({
      plan_name: z.string().trim().min(2).max(80).optional(),
      price_inr: z.coerce.number().min(0).max(1000000).optional(),
      status: z.enum(['trial', 'active', 'expired', 'cancelled']).optional(),
      auto_renew: z.boolean().optional(),
      expires_at: z.string().optional(),
      extend_days: z.coerce.number().int().min(-365).max(3650).optional(),
    });
    const data = schema.parse(req.body);
    const current = await ensureSubscription(branchId);

    let nextExpires = current.expires_at;
    if (data.expires_at) {
      const parsed = new Date(data.expires_at);
      if (!Number.isNaN(parsed.getTime())) nextExpires = parsed.toISOString();
    } else if (data.extend_days !== undefined && data.extend_days !== 0) {
      const base = Math.max(Date.now(), new Date(current.expires_at).getTime());
      nextExpires = new Date(base + data.extend_days * 24 * 60 * 60 * 1000).toISOString();
    }

    const updated = await query(
      `UPDATE subscriptions
       SET plan_name = $1::varchar,
           price_inr = $2::numeric,
           status = $3::varchar,
           auto_renew = $4::boolean,
           expires_at = $5::timestamptz,
           updated_at = NOW()
       WHERE branch_id = $6::int
       RETURNING *`,
      [
        data.plan_name ?? current.plan_name,
        data.price_inr ?? current.price_inr,
        data.status ?? current.status,
        data.auto_renew ?? current.auto_renew,
        nextExpires,
        branchId,
      ]
    );

    emitToBranch(branchId, 'subscription:updated', updated.rows[0]);
    res.json({ subscription: updated.rows[0] });
  })
);

// Admin record payment for ANY branch (manual or online receipt + auto-extend & activate)
router.post(
  '/branch/:branchId/record-payment',
  requireAuth,
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const branchId = Number(req.params.branchId);
    const schema = z.object({
      amount_inr: z.coerce.number().min(0).max(1000000).optional(),
      duration_days: z.coerce.number().int().min(1).max(3650).optional().default(30),
      payment_method: z.enum(['upi', 'card', 'bank', 'cash']).default('upi'),
      reference_id: z.string().trim().max(64).optional().default(''),
      auto_renew: z.boolean().optional(),
    });
    const data = schema.parse(req.body);
    const current = await ensureSubscription(branchId);

    const amount = data.amount_inr !== undefined ? data.amount_inr : Number(current.price_inr || 100);
    const refId =
      data.reference_id && data.reference_id.length >= 3
        ? data.reference_id.toUpperCase()
        : `SUB-${new Date().getFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    const result = await transaction(async (tx) => {
      const baseTime =
        current.status === 'active' && new Date(current.expires_at).getTime() > Date.now()
          ? new Date(current.expires_at).getTime()
          : Date.now();
      const newExpires = new Date(baseTime + data.duration_days * 24 * 60 * 60 * 1000).toISOString();

      const updSub = await tx.query(
        `UPDATE subscriptions
         SET status = 'active',
             starts_at = CASE WHEN status = 'active' THEN starts_at ELSE NOW() END,
             expires_at = $1::timestamptz,
             auto_renew = COALESCE($2::boolean, auto_renew),
             payment_method = $3::varchar,
             last_payment_ref = $4::varchar,
             updated_at = NOW()
         WHERE id = $5::int
         RETURNING *`,
        [newExpires, data.auto_renew ?? null, data.payment_method, refId, current.id]
      );

      const gstInclusive = Number(((amount * 18) / 118).toFixed(2));
      const baseAmount = Number((amount - gstInclusive).toFixed(2));

      const insPay = await tx.query(
        `INSERT INTO subscription_payments (subscription_id, branch_id, plan_name, billing_cycle, amount_inr, gst_amount, total_amount, payment_method, reference_id, paid_by)
         VALUES ($1, $2, $3, 'monthly', $4, $5, $6, $7, $8, $9)
         RETURNING *`,
        [current.id, branchId, current.plan_name, baseAmount, gstInclusive, amount, data.payment_method, refId, req.user.id]
      );

      return { subscription: updSub.rows[0], payment: insPay.rows[0] };
    });

    emitToBranch(branchId, 'subscription:updated', result.subscription);
    res.status(201).json(result);
  })
);

// Delete an erroneous manual payment record (Admin only)
router.delete(
  '/payments/:paymentId',
  requireAuth,
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.paymentId);
    const del = await query('DELETE FROM subscription_payments WHERE id = $1 RETURNING id', [id]);
    if (!del.rows.length) return res.status(404).json({ error: 'Payment record not found' });
    res.json({ ok: true });
  })
);

// Update global monthly price across all branches (Admin convenience)
router.post(
  '/set-global-price',
  requireAuth,
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const { price_inr } = z.object({ price_inr: z.coerce.number().min(0).max(1000000) }).parse(req.body);
    await query('UPDATE subscriptions SET price_inr = $1::numeric, updated_at = NOW()', [price_inr]);
    res.json({ ok: true, price_inr });
  })
);

// Subscribe / Pay current active branch (Manager & Admin)
router.post(
  '/subscribe',
  requireAuth,
  requireRole('manager', 'admin'),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      payment_method: z.enum(['upi', 'card', 'bank', 'cash']).default('upi'),
      reference_id: z.string().trim().max(64).optional().default(''),
      auto_renew: z.boolean().optional().default(true),
    });
    const data = schema.parse(req.body);
    const current = await ensureSubscription(req.branchId);
    const amount = Number(current.price_inr || 100);
    const refId =
      data.reference_id && data.reference_id.length >= 3
        ? data.reference_id.toUpperCase()
        : `SUB-${new Date().getFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    const result = await transaction(async (tx) => {
      const baseTime =
        current.status === 'active' && new Date(current.expires_at).getTime() > Date.now()
          ? new Date(current.expires_at).getTime()
          : Date.now();
      const newExpires = new Date(baseTime + 30 * 24 * 60 * 60 * 1000).toISOString();

      const updSub = await tx.query(
        `UPDATE subscriptions
         SET status = 'active',
             starts_at = CASE WHEN status = 'active' THEN starts_at ELSE NOW() END,
             expires_at = $1::timestamptz,
             auto_renew = $2::boolean,
             payment_method = $3::varchar,
             last_payment_ref = $4::varchar,
             updated_at = NOW()
         WHERE id = $5::int
         RETURNING *`,
        [newExpires, data.auto_renew, data.payment_method, refId, current.id]
      );

      const gstInclusive = Number(((amount * 18) / 118).toFixed(2));
      const baseAmount = Number((amount - gstInclusive).toFixed(2));
      const insPay = await tx.query(
        `INSERT INTO subscription_payments (subscription_id, branch_id, plan_name, billing_cycle, amount_inr, gst_amount, total_amount, payment_method, reference_id, paid_by)
         VALUES ($1, $2, $3, 'monthly', $4, $5, $6, $7, $8, $9)
         RETURNING *`,
        [current.id, req.branchId, current.plan_name, baseAmount, gstInclusive, amount, data.payment_method, refId, req.user.id]
      );
      return { subscription: updSub.rows[0], payment: insPay.rows[0] };
    });

    emitToBranch(req.branchId, 'subscription:updated', result.subscription);
    res.status(201).json(result);
  })
);

router.patch(
  '/auto-renew',
  requireAuth,
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const { auto_renew } = z.object({ auto_renew: z.boolean() }).parse(req.body);
    await ensureSubscription(req.branchId);
    const upd = await query(
      `UPDATE subscriptions SET auto_renew = $1, updated_at = NOW() WHERE branch_id = $2 RETURNING *`,
      [auto_renew, req.branchId]
    );
    res.json({ subscription: upd.rows[0] });
  })
);

router.post(
  '/cancel',
  requireAuth,
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    await ensureSubscription(req.branchId);
    const upd = await query(
      `UPDATE subscriptions SET status = 'cancelled', auto_renew = FALSE, updated_at = NOW() WHERE branch_id = $1 RETURNING *`,
      [req.branchId]
    );
    res.json({ subscription: upd.rows[0] });
  })
);

export default router;
