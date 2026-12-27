import { Router } from 'express';
import crypto from 'crypto';
import { z } from 'zod';
import { query } from '../db.js';
import { asyncHandler, requireAuth, requireRole } from '../middleware/auth.js';
import { emitToBranch } from '../socket.js';
import { getFullOrder, getTableWithSummary } from '../services/tableSync.js';

const router = Router();

const createTableSchema = z.object({
  table_number: z.string().trim().min(1).max(16),
  label: z.string().trim().max(60).optional().default(''),
  zone: z.string().trim().min(1).max(40).optional().default('Main Dining'),
  capacity: z.coerce.number().int().min(1).max(30),
  pos_x: z.coerce.number().int().min(0).max(10).optional().default(0),
  pos_y: z.coerce.number().int().min(0).max(10).optional().default(0),
  assigned_waiter_id: z.coerce.number().int().positive().nullable().optional(),
});

const updateTableSchema = z.object({
  label: z.string().trim().max(60).optional(),
  zone: z.string().trim().min(1).max(40).optional(),
  capacity: z.coerce.number().int().min(1).max(30).optional(),
  status: z.enum(['available', 'occupied', 'reserved', 'in_progress', 'ready']).optional(),
  guest_count: z.coerce.number().int().min(0).max(30).optional(),
  assigned_waiter_id: z.coerce.number().int().positive().nullable().optional(),
  reserved_for: z.string().trim().max(120).nullable().optional(),
  reserved_at: z.string().nullable().optional(),
});

router.get(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const result = await query(
      `SELECT t.*,
              u.name AS assigned_waiter_name,
              u.avatar_initials AS assigned_waiter_initials,
              (
                SELECT json_build_object(
                  'id', o.id,
                  'order_code', o.order_code,
                  'status', o.status,
                  'priority', o.priority,
                  'total_amount', o.total_amount,
                  'created_at', o.created_at,
                  'waiter_id', o.waiter_id,
                  'waiter_name', wu.name,
                  'item_count', (SELECT COALESCE(SUM(quantity), 0)::int FROM order_items oi WHERE oi.order_id = o.id AND oi.status != 'cancelled'),
                  'ready_count', (SELECT COUNT(*)::int FROM order_items oi WHERE oi.order_id = o.id AND oi.status = 'ready'),
                  'preparing_count', (SELECT COUNT(*)::int FROM order_items oi WHERE oi.order_id = o.id AND oi.status = 'preparing'),
                  'received_count', (SELECT COUNT(*)::int FROM order_items oi WHERE oi.order_id = o.id AND oi.status = 'received'),
                  'completed_count', (SELECT COUNT(*)::int FROM order_items oi WHERE oi.order_id = o.id AND oi.status = 'completed')
                )
                FROM orders o
                JOIN users wu ON wu.id = o.waiter_id
                WHERE o.table_id = t.id AND o.status = 'open'
                ORDER BY o.created_at DESC
                LIMIT 1
              ) AS active_order
       FROM restaurant_tables t
       LEFT JOIN users u ON u.id = t.assigned_waiter_id
       WHERE t.branch_id = $1
       ORDER BY t.pos_y ASC, t.pos_x ASC, t.id ASC`,
      [req.branchId]
    );
    res.json({ tables: result.rows });
  })
);

router.get(
  '/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const table = await getTableWithSummary(id);
    if (!table || table.branch_id !== req.branchId) {
      return res.status(404).json({ error: 'Table not found' });
    }

    const activeOrdersRes = await query(
      `SELECT id FROM orders WHERE table_id = $1 AND status = 'open' ORDER BY created_at DESC`,
      [id]
    );
    const activeOrders = [];
    for (const row of activeOrdersRes.rows) {
      const full = await getFullOrder(row.id);
      if (full) activeOrders.push(full);
    }

    const requestsRes = await query(
      `SELECT sr.*, u.name AS requested_by_name
       FROM service_requests sr
       JOIN users u ON u.id = sr.requested_by
       WHERE sr.table_id = $1 AND sr.status != 'resolved'
       ORDER BY sr.created_at DESC`,
      [id]
    );

    res.json({ table, activeOrders, serviceRequests: requestsRes.rows });
  })
);

router.post(
  '/',
  requireAuth,
  requireRole('manager', 'admin'),
  asyncHandler(async (req, res) => {
    const data = createTableSchema.parse(req.body);
    const qrToken = `qr_${crypto.randomBytes(8).toString('hex')}`;
    const result = await query(
      `INSERT INTO restaurant_tables (branch_id, table_number, label, zone, capacity, pos_x, pos_y, assigned_waiter_id, qr_token)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING id`,
      [req.branchId, data.table_number, data.label, data.zone, data.capacity, data.pos_x, data.pos_y, data.assigned_waiter_id ?? null, qrToken]
    );
    const table = await getTableWithSummary(result.rows[0].id);
    emitToBranch(req.branchId, 'table:updated', table);
    res.status(201).json({ table });
  })
);

router.patch(
  '/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const existingRes = await query('SELECT * FROM restaurant_tables WHERE id = $1 AND branch_id = $2', [id, req.branchId]);
    if (!existingRes.rows.length) {
      return res.status(404).json({ error: 'Table not found' });
    }
    const existing = existingRes.rows[0];
    const data = updateTableSchema.parse(req.body);

    // Prevent clearing a table that still has open orders
    if (data.status === 'available') {
      const openCheck = await query(`SELECT COUNT(*)::int AS cnt FROM orders WHERE table_id = $1 AND status = 'open'`, [id]);
      if (Number(openCheck.rows[0].cnt) > 0) {
        return res.status(409).json({
          error: 'Cannot mark table Available while it has an open order. Complete or cancel the order first.',
        });
      }
    }

    const nextStatus = data.status ?? existing.status;
    const nextGuests =
      data.status === 'available' || data.status === 'reserved'
        ? 0
        : (data.guest_count ?? existing.guest_count);

    await query(
      `UPDATE restaurant_tables
       SET label = $1,
           zone = $2,
           capacity = $3,
           status = $4,
           guest_count = $5,
           assigned_waiter_id = $6,
           reserved_for = $7,
           reserved_at = $8,
           updated_at = NOW()
       WHERE id = $9`,
      [
        data.label ?? existing.label,
        data.zone ?? existing.zone,
        data.capacity ?? existing.capacity,
        nextStatus,
        nextGuests,
        data.assigned_waiter_id !== undefined ? data.assigned_waiter_id : existing.assigned_waiter_id,
        nextStatus === 'reserved' ? (data.reserved_for ?? existing.reserved_for) : null,
        nextStatus === 'reserved' ? (data.reserved_at ?? existing.reserved_at ?? new Date().toISOString()) : null,
        id,
      ]
    );

    const table = await getTableWithSummary(id);
    emitToBranch(req.branchId, 'table:updated', table);
    res.json({ table });
  })
);

router.delete(
  '/:id',
  requireAuth,
  requireRole('manager', 'admin'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const openOrders = await query(`SELECT COUNT(*)::int AS cnt FROM orders WHERE table_id = $1`, [id]);
    if (Number(openOrders.rows[0].cnt) > 0) {
      return res.status(409).json({ error: 'Table has order history and cannot be deleted. Rename or reassign it instead.' });
    }
    await query('DELETE FROM restaurant_tables WHERE id = $1 AND branch_id = $2', [id, req.branchId]);
    emitToBranch(req.branchId, 'table:deleted', { id });
    res.json({ ok: true });
  })
);

export default router;
