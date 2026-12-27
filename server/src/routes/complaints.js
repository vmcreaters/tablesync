import { Router } from 'express';
import { z } from 'zod';
import { query } from '../db.js';
import { asyncHandler, requireAuth } from '../middleware/auth.js';
import { emitToBranch } from '../socket.js';
import { createNotification } from '../services/notify.js';

const router = Router();

const createSchema = z.object({
  table_id: z.coerce.number().int().positive().nullable().optional(),
  order_id: z.coerce.number().int().positive().nullable().optional(),
  customer_name: z.string().trim().max(120).optional().default('Walk-in Guest'),
  severity: z.enum(['low', 'medium', 'high', 'critical']).optional().default('medium'),
  category: z.string().trim().min(1).max(48).optional().default('Service'),
  description: z.string().trim().min(3).max(1000),
});

const updateSchema = z.object({
  status: z.enum(['open', 'in_progress', 'resolved']).optional(),
  severity: z.enum(['low', 'medium', 'high', 'critical']).optional(),
  resolution_notes: z.string().trim().max(1000).optional(),
  assigned_to: z.coerce.number().int().positive().nullable().optional(),
});

router.get(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const result = await query(
      `SELECT c.*,
              t.table_number,
              o.order_code,
              ru.name AS reported_by_name,
              au.name AS assigned_to_name
       FROM complaints c
       LEFT JOIN restaurant_tables t ON t.id = c.table_id
       LEFT JOIN orders o ON o.id = c.order_id
       LEFT JOIN users ru ON ru.id = c.reported_by
       LEFT JOIN users au ON au.id = c.assigned_to
       WHERE c.branch_id = $1
       ORDER BY
         CASE c.status WHEN 'open' THEN 0 WHEN 'in_progress' THEN 1 ELSE 2 END,
         CASE c.severity WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END,
         c.created_at DESC`,
      [req.branchId]
    );
    res.json({ complaints: result.rows });
  })
);

router.post(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const data = createSchema.parse(req.body);
    const inserted = await query(
      `INSERT INTO complaints (branch_id, table_id, order_id, customer_name, severity, category, description, reported_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id`,
      [
        req.branchId, data.table_id ?? null, data.order_id ?? null,
        data.customer_name, data.severity, data.category, data.description, req.user.id,
      ]
    );

    const full = await query(
      `SELECT c.*, t.table_number, o.order_code, ru.name AS reported_by_name
       FROM complaints c
       LEFT JOIN restaurant_tables t ON t.id = c.table_id
       LEFT JOIN orders o ON o.id = c.order_id
       LEFT JOIN users ru ON ru.id = c.reported_by
       WHERE c.id = $1`,
      [inserted.rows[0].id]
    );
    const complaint = full.rows[0];
    emitToBranch(req.branchId, 'complaint:created', complaint);

    await createNotification({
      branchId: req.branchId,
      recipientRole: 'manager',
      type: 'complaint',
      severity: ['critical', 'high'].includes(data.severity) ? 'urgent' : 'warning',
      title: `Customer Complaint${complaint.table_number ? ` — Table ${complaint.table_number}` : ''}`,
      message: `${data.category} (${data.severity}): ${data.description}`,
      entityType: 'complaint',
      entityId: complaint.id,
    });

    res.status(201).json({ complaint });
  })
);

router.patch(
  '/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const data = updateSchema.parse(req.body);
    const existingRes = await query('SELECT * FROM complaints WHERE id = $1 AND branch_id = $2', [id, req.branchId]);
    if (!existingRes.rows.length) return res.status(404).json({ error: 'Complaint not found' });
    const row = existingRes.rows[0];

    const nextStatus = data.status ?? row.status;
    await query(
      `UPDATE complaints
       SET status = $1::varchar,
           severity = $2::varchar,
           resolution_notes = $3::text,
           assigned_to = $4::int,
           resolved_at = CASE WHEN $1::varchar = 'resolved' THEN COALESCE(resolved_at, NOW()) ELSE NULL END,
           updated_at = NOW()
       WHERE id = $5::int`,
      [
        nextStatus,
        data.severity ?? row.severity,
        data.resolution_notes ?? row.resolution_notes,
        data.assigned_to !== undefined ? data.assigned_to : row.assigned_to,
        id,
      ]
    );

    const full = await query(
      `SELECT c.*, t.table_number, o.order_code, ru.name AS reported_by_name, au.name AS assigned_to_name
       FROM complaints c
       LEFT JOIN restaurant_tables t ON t.id = c.table_id
       LEFT JOIN orders o ON o.id = c.order_id
       LEFT JOIN users ru ON ru.id = c.reported_by
       LEFT JOIN users au ON au.id = c.assigned_to
       WHERE c.id = $1`,
      [id]
    );
    emitToBranch(req.branchId, 'complaint:updated', full.rows[0]);
    res.json({ complaint: full.rows[0] });
  })
);

export default router;
