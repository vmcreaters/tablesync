import { Router } from 'express';
import { z } from 'zod';
import { query } from '../db.js';
import { asyncHandler, requireAuth } from '../middleware/auth.js';
import { emitToBranch } from '../socket.js';
import { createNotification } from '../services/notify.js';

const router = Router();

const createRequestSchema = z.object({
  table_id: z.coerce.number().int().positive(),
  request_type: z.enum(['water', 'extra_plates', 'tissues', 'bill', 'assistance', 'cleaning']),
  priority: z.enum(['normal', 'high', 'urgent']).optional().default('normal'),
  message: z.string().trim().max(300).optional().default(''),
});

const REQUEST_LABELS = {
  water: 'Water Refill',
  extra_plates: 'Extra Plates',
  tissues: 'Tissues / Napkins',
  bill: 'Bill Requested',
  assistance: 'Manager Assistance',
  cleaning: 'Table Cleaning',
};

router.get(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const status = req.query.status || 'all';
    const params = [req.branchId];
    let where = 'WHERE sr.branch_id = $1';
    if (status === 'active') {
      where += ` AND sr.status != 'resolved'`;
    } else if (status !== 'all') {
      params.push(status);
      where += ` AND sr.status = $${params.length}`;
    }

    const result = await query(
      `SELECT sr.*,
              t.table_number,
              u.name AS requested_by_name,
              au.name AS acknowledged_by_name,
              ru.name AS resolved_by_name
       FROM service_requests sr
       JOIN restaurant_tables t ON t.id = sr.table_id
       JOIN users u ON u.id = sr.requested_by
       LEFT JOIN users au ON au.id = sr.acknowledged_by
       LEFT JOIN users ru ON ru.id = sr.resolved_by
       ${where}
       ORDER BY
         CASE sr.status WHEN 'open' THEN 0 WHEN 'acknowledged' THEN 1 ELSE 2 END,
         CASE sr.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 ELSE 2 END,
         sr.created_at DESC
       LIMIT 100`,
      params
    );
    res.json({ requests: result.rows });
  })
);

router.post(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const data = createRequestSchema.parse(req.body);
    const tableRes = await query('SELECT id, table_number FROM restaurant_tables WHERE id = $1 AND branch_id = $2', [data.table_id, req.branchId]);
    if (!tableRes.rows.length) return res.status(404).json({ error: 'Table not found' });
    const table = tableRes.rows[0];

    const priority = data.request_type === 'assistance' ? 'urgent' : data.priority;
    const inserted = await query(
      `INSERT INTO service_requests (branch_id, table_id, requested_by, request_type, priority, message)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [req.branchId, data.table_id, req.user.id, data.request_type, priority, data.message]
    );

    const request = {
      ...inserted.rows[0],
      table_number: table.table_number,
      requested_by_name: req.user.name,
    };

    emitToBranch(req.branchId, 'request:created', request);

    await createNotification({
      branchId: req.branchId,
      recipientRole: 'manager',
      type: 'service_request',
      severity: priority === 'urgent' ? 'urgent' : 'warning',
      title: `${REQUEST_LABELS[data.request_type]} — Table ${table.table_number}`,
      message: `${req.user.name}${data.message ? `: ${data.message}` : ' requested immediate table support.'}`,
      entityType: 'service_request',
      entityId: request.id,
    });

    res.status(201).json({ request });
  })
);

router.patch(
  '/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const schema = z.object({
      status: z.enum(['acknowledged', 'resolved']),
    });
    const { status } = schema.parse(req.body);

    const updated = await query(
      `UPDATE service_requests
       SET status = $1::varchar,
           acknowledged_by = CASE WHEN $1::varchar = 'acknowledged' THEN $2::int ELSE COALESCE(acknowledged_by, $2::int) END,
           acknowledged_at = CASE WHEN $1::varchar = 'acknowledged' THEN COALESCE(acknowledged_at, NOW()) ELSE acknowledged_at END,
           resolved_by = CASE WHEN $1::varchar = 'resolved' THEN $2::int ELSE resolved_by END,
           resolved_at = CASE WHEN $1::varchar = 'resolved' THEN NOW() ELSE resolved_at END
       WHERE id = $3::int AND branch_id = $4::int
       RETURNING *`,
      [status, req.user.id, id, req.branchId]
    );
    if (!updated.rows.length) return res.status(404).json({ error: 'Request not found' });

    const fullRes = await query(
      `SELECT sr.*, t.table_number, u.name AS requested_by_name, au.name AS acknowledged_by_name, ru.name AS resolved_by_name
       FROM service_requests sr
       JOIN restaurant_tables t ON t.id = sr.table_id
       JOIN users u ON u.id = sr.requested_by
       LEFT JOIN users au ON au.id = sr.acknowledged_by
       LEFT JOIN users ru ON ru.id = sr.resolved_by
       WHERE sr.id = $1`,
      [id]
    );

    const request = fullRes.rows[0];
    emitToBranch(req.branchId, 'request:updated', request);
    res.json({ request });
  })
);

export default router;
