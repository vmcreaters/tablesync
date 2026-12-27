import { Router } from 'express';
import { z } from 'zod';
import { query, transaction } from '../db.js';
import { asyncHandler, requireAuth, requireRole } from '../middleware/auth.js';
import { emitToBranch } from '../socket.js';
import { createNotification } from '../services/notify.js';

const router = Router();

// --- Branches ---
router.get(
  '/branches',
  requireAuth,
  asyncHandler(async (_req, res) => {
    const result = await query(
      `SELECT b.*,
              (SELECT COUNT(*)::int FROM restaurant_tables t WHERE t.branch_id = b.id) AS table_count,
              (SELECT COUNT(*)::int FROM users u WHERE u.branch_id = b.id AND u.is_active = TRUE) AS staff_count,
              (SELECT COUNT(*)::int FROM orders o WHERE o.branch_id = b.id AND o.status = 'open') AS active_orders
       FROM branches b
       ORDER BY b.id ASC`
    );
    res.json({ branches: result.rows });
  })
);

router.post(
  '/branches',
  requireAuth,
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      name: z.string().trim().min(2).max(120),
      code: z.string().trim().min(2).max(32),
      address: z.string().trim().max(300).optional().default(''),
      phone: z.string().trim().max(40).optional().default(''),
      timezone: z.string().trim().max(64).optional().default('Asia/Kolkata'),
    });
    const data = schema.parse(req.body);
    const branch = await transaction(async (tx) => {
      const inserted = await tx.query(
        `INSERT INTO branches (name, code, address, phone, timezone)
         VALUES ($1, $2, $3, $4, $5) RETURNING *`,
        [data.name, data.code.toUpperCase(), data.address, data.phone, data.timezone]
      );
      const b = inserted.rows[0];
      await tx.query(
        `INSERT INTO restaurant_settings (branch_id, restaurant_name) VALUES ($1, $2)`,
        [b.id, `${data.name} — TableSync`]
      );
      return b;
    });
    res.status(201).json({ branch });
  })
);

router.patch(
  '/branches/:id',
  requireAuth,
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const schema = z.object({
      name: z.string().trim().min(2).max(120).optional(),
      address: z.string().trim().max(300).optional(),
      phone: z.string().trim().max(40).optional(),
      timezone: z.string().trim().max(64).optional(),
      is_active: z.boolean().optional(),
    });
    const data = schema.parse(req.body);
    const existing = await query('SELECT * FROM branches WHERE id = $1', [id]);
    if (!existing.rows.length) return res.status(404).json({ error: 'Branch not found' });
    const row = existing.rows[0];
    const updated = await query(
      `UPDATE branches SET name = $1, address = $2, phone = $3, timezone = $4, is_active = $5 WHERE id = $6 RETURNING *`,
      [data.name ?? row.name, data.address ?? row.address, data.phone ?? row.phone, data.timezone ?? row.timezone, data.is_active ?? row.is_active, id]
    );
    res.json({ branch: updated.rows[0] });
  })
);

// --- Restaurant & Notification Settings ---
router.get(
  '/settings',
  requireAuth,
  asyncHandler(async (req, res) => {
    const result = await query('SELECT * FROM restaurant_settings WHERE branch_id = $1', [req.branchId]);
    res.json({ settings: result.rows[0] || null });
  })
);

router.patch(
  '/settings',
  requireAuth,
  requireRole('manager', 'admin'),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      restaurant_name: z.string().trim().min(2).max(120).optional(),
      tagline: z.string().trim().max(180).optional(),
      currency_symbol: z.string().trim().min(1).max(8).optional(),
      currency_code: z.string().trim().min(2).max(8).optional(),
      tax_rate: z.coerce.number().min(0).max(50).optional(),
      delay_warning_minutes: z.coerce.number().int().min(1).max(180).optional(),
      delay_critical_minutes: z.coerce.number().int().min(2).max(240).optional(),
      sound_alerts_enabled: z.boolean().optional(),
      receipt_footer: z.string().trim().max(300).optional(),
      upi_id: z.string().trim().max(120).optional(),
      gstin: z.string().trim().max(32).optional(),
      notification_config: z.record(z.boolean()).optional(),
    });
    const data = schema.parse(req.body);
    const existingRes = await query('SELECT * FROM restaurant_settings WHERE branch_id = $1', [req.branchId]);
    const row = existingRes.rows[0];
    if (!row) {
      const inserted = await query(
        `INSERT INTO restaurant_settings (branch_id, restaurant_name) VALUES ($1, $2) RETURNING *`,
        [req.branchId, data.restaurant_name || 'TableSync Bistro']
      );
      return res.json({ settings: inserted.rows[0] });
    }

    const updated = await query(
      `UPDATE restaurant_settings
       SET restaurant_name = $1,
           tagline = $2,
           currency_symbol = $3,
           currency_code = $4,
           tax_rate = $5,
           delay_warning_minutes = $6,
           delay_critical_minutes = $7,
           sound_alerts_enabled = $8,
           receipt_footer = $9,
           upi_id = $10,
           gstin = $11,
           notification_config = $12::jsonb,
           updated_at = NOW()
       WHERE branch_id = $13
       RETURNING *`,
      [
        data.restaurant_name ?? row.restaurant_name,
        data.tagline ?? row.tagline,
        data.currency_symbol ?? row.currency_symbol,
        data.currency_code ?? row.currency_code,
        data.tax_rate ?? row.tax_rate,
        data.delay_warning_minutes ?? row.delay_warning_minutes,
        data.delay_critical_minutes ?? row.delay_critical_minutes,
        data.sound_alerts_enabled ?? row.sound_alerts_enabled,
        data.receipt_footer ?? row.receipt_footer,
        data.upi_id ?? row.upi_id ?? 'tablesync@upi',
        data.gstin ?? row.gstin ?? '',
        JSON.stringify(data.notification_config ? { ...row.notification_config, ...data.notification_config } : row.notification_config),
        req.branchId,
      ]
    );
    emitToBranch(req.branchId, 'settings:updated', updated.rows[0]);
    res.json({ settings: updated.rows[0] });
  })
);

// --- Inventory Management ---
router.get(
  '/inventory',
  requireAuth,
  asyncHandler(async (req, res) => {
    const items = await query(
      `SELECT * FROM inventory_items WHERE branch_id = $1 ORDER BY (quantity <= reorder_level) DESC, name ASC`,
      [req.branchId]
    );
    const logs = await query(
      `SELECT il.*, ii.name AS item_name, ii.unit, u.name AS actor_name
       FROM inventory_logs il
       JOIN inventory_items ii ON ii.id = il.inventory_item_id
       LEFT JOIN users u ON u.id = il.actor_id
       WHERE ii.branch_id = $1
       ORDER BY il.created_at DESC
       LIMIT 30`,
      [req.branchId]
    );
    res.json({ items: items.rows, logs: logs.rows });
  })
);

router.post(
  '/inventory',
  requireAuth,
  requireRole('manager', 'admin'),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      name: z.string().trim().min(1).max(120),
      sku: z.string().trim().max(40).optional().default(''),
      category: z.string().trim().max(60).optional().default('General'),
      unit: z.string().trim().max(24).optional().default('kg'),
      quantity: z.coerce.number().min(0),
      reorder_level: z.coerce.number().min(0).optional().default(5),
      unit_cost: z.coerce.number().min(0).optional().default(0),
      supplier: z.string().trim().max(120).optional().default(''),
    });
    const data = schema.parse(req.body);
    const inserted = await query(
      `INSERT INTO inventory_items (branch_id, name, sku, category, unit, quantity, reorder_level, unit_cost, supplier, last_restocked_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW()) RETURNING *`,
      [req.branchId, data.name, data.sku, data.category, data.unit, data.quantity, data.reorder_level, data.unit_cost, data.supplier]
    );
    res.status(201).json({ item: inserted.rows[0] });
  })
);

router.post(
  '/inventory/:id/adjust',
  requireAuth,
  requireRole('kitchen', 'manager', 'admin'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const schema = z.object({
      change_qty: z.coerce.number(),
      reason: z.string().trim().max(200).optional().default('Manual adjustment'),
    });
    const { change_qty, reason } = schema.parse(req.body);

    const item = await transaction(async (tx) => {
      const existing = await tx.query('SELECT * FROM inventory_items WHERE id = $1 AND branch_id = $2', [id, req.branchId]);
      if (!existing.rows.length) {
        const err = new Error('Inventory item not found');
        err.status = 404;
        throw err;
      }
      const row = existing.rows[0];
      const newQty = Math.max(0, Number((Number(row.quantity) + change_qty).toFixed(2)));
      const updated = await tx.query(
        `UPDATE inventory_items
         SET quantity = $1::numeric,
             last_restocked_at = CASE WHEN $2::numeric > 0 THEN NOW() ELSE last_restocked_at END,
             updated_at = NOW()
         WHERE id = $3::int RETURNING *`,
        [newQty, change_qty, id]
      );
      await tx.query(
        `INSERT INTO inventory_logs (inventory_item_id, actor_id, change_qty, new_qty, reason)
         VALUES ($1, $2, $3, $4, $5)`,
        [id, req.user.id, change_qty, newQty, reason]
      );
      return updated.rows[0];
    });

    if (Number(item.quantity) <= Number(item.reorder_level)) {
      emitToBranch(req.branchId, 'inventory:low_stock', item);
      await createNotification({
        branchId: req.branchId,
        recipientRole: 'manager',
        type: 'low_stock',
        severity: 'warning',
        title: `Low Stock Alert: ${item.name}`,
        message: `Only ${item.quantity} ${item.unit} remaining (reorder level: ${item.reorder_level} ${item.unit}).`,
        entityType: 'inventory',
        entityId: item.id,
      });
    }

    res.json({ item });
  })
);

router.patch(
  '/inventory/:id',
  requireAuth,
  requireRole('manager', 'admin'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const schema = z.object({
      name: z.string().trim().min(1).max(120).optional(),
      sku: z.string().trim().max(40).optional(),
      category: z.string().trim().max(60).optional(),
      unit: z.string().trim().max(24).optional(),
      reorder_level: z.coerce.number().min(0).optional(),
      unit_cost: z.coerce.number().min(0).optional(),
      supplier: z.string().trim().max(120).optional(),
    });
    const data = schema.parse(req.body);
    const existing = await query('SELECT * FROM inventory_items WHERE id = $1 AND branch_id = $2', [id, req.branchId]);
    if (!existing.rows.length) return res.status(404).json({ error: 'Inventory item not found' });
    const row = existing.rows[0];
    const updated = await query(
      `UPDATE inventory_items
       SET name = $1, sku = $2, category = $3, unit = $4, reorder_level = $5, unit_cost = $6, supplier = $7, updated_at = NOW()
       WHERE id = $8 RETURNING *`,
      [
        data.name ?? row.name,
        data.sku ?? row.sku,
        data.category ?? row.category,
        data.unit ?? row.unit,
        data.reorder_level ?? row.reorder_level,
        data.unit_cost ?? row.unit_cost,
        data.supplier ?? row.supplier,
        id,
      ]
    );
    res.json({ item: updated.rows[0] });
  })
);

router.delete(
  '/inventory/:id',
  requireAuth,
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    await query('DELETE FROM inventory_items WHERE id = $1 AND branch_id = $2', [id, req.branchId]);
    res.json({ ok: true });
  })
);

// --- Database Snapshot Backup Export (Admin) ---
router.get(
  '/backup',
  requireAuth,
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const tables = [
      'branches', 'restaurant_settings', 'restaurant_tables', 'menu_categories',
      'menu_items', 'orders', 'order_items', 'service_requests',
      'announcements', 'complaints', 'inventory_items',
    ];
    const snapshot = { exportedAt: new Date().toISOString(), app: 'TableSync', data: {} };
    for (const tbl of tables) {
      const r = await query(`SELECT * FROM ${tbl}`);
      snapshot.data[tbl] = r.rows;
    }
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="tablesync-backup-${Date.now()}.json"`);
    res.send(JSON.stringify(snapshot, null, 2));
  })
);

export default router;
