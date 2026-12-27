import { Router } from 'express';
import { z } from 'zod';
import { query } from '../db.js';
import { asyncHandler, requireAuth, requireRole } from '../middleware/auth.js';
import { emitToBranch } from '../socket.js';
import { createNotification } from '../services/notify.js';

const router = Router();

const categorySchema = z.object({
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(300).optional().default(''),
  station: z.enum(['hot_kitchen', 'cold_prep', 'grill', 'pastry', 'bar']).optional().default('hot_kitchen'),
  sort_order: z.coerce.number().int().optional().default(0),
  is_active: z.boolean().optional().default(true),
});

const itemSchema = z.object({
  category_id: z.coerce.number().int().positive(),
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(500).optional().default(''),
  price: z.coerce.number().min(0).max(10000),
  image_url: z.string().trim().max(500).optional().default('/images/pasta.jpg'),
  prep_time_minutes: z.coerce.number().int().min(1).max(120).optional().default(12),
  dietary_tags: z.array(z.string()).optional().default([]),
  station: z.enum(['hot_kitchen', 'cold_prep', 'grill', 'pastry', 'bar']).optional().default('hot_kitchen'),
  is_available: z.boolean().optional().default(true),
  unavailable_reason: z.string().trim().max(200).optional().default(''),
});

// Full menu (categories + items)
router.get(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const includeInactive = req.query.includeInactive === 'true';
    const cats = await query(
      `SELECT * FROM menu_categories
       WHERE branch_id = $1 ${includeInactive ? '' : 'AND is_active = TRUE'}
       ORDER BY sort_order ASC, id ASC`,
      [req.branchId]
    );
    const items = await query(
      `SELECT mi.*, mc.name AS category_name
       FROM menu_items mi
       JOIN menu_categories mc ON mc.id = mi.category_id
       WHERE mi.branch_id = $1 ${includeInactive ? '' : 'AND mi.is_active = TRUE'}
       ORDER BY mc.sort_order ASC, mi.sort_order ASC, mi.id ASC`,
      [req.branchId]
    );
    res.json({ categories: cats.rows, items: items.rows });
  })
);

// Categories CRUD
router.post(
  '/categories',
  requireAuth,
  requireRole('manager', 'admin'),
  asyncHandler(async (req, res) => {
    const data = categorySchema.parse(req.body);
    const result = await query(
      `INSERT INTO menu_categories (branch_id, name, description, station, sort_order, is_active)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [req.branchId, data.name, data.description, data.station, data.sort_order, data.is_active]
    );
    emitToBranch(req.branchId, 'menu:updated', { type: 'category_created', category: result.rows[0] });
    res.status(201).json({ category: result.rows[0] });
  })
);

router.patch(
  '/categories/:id',
  requireAuth,
  requireRole('manager', 'admin'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await query('SELECT * FROM menu_categories WHERE id = $1 AND branch_id = $2', [id, req.branchId]);
    if (!existing.rows.length) return res.status(404).json({ error: 'Category not found' });
    const data = categorySchema.partial().parse(req.body);
    const row = existing.rows[0];
    const updated = await query(
      `UPDATE menu_categories
       SET name = $1, description = $2, station = $3, sort_order = $4, is_active = $5
       WHERE id = $6 RETURNING *`,
      [
        data.name ?? row.name,
        data.description ?? row.description,
        data.station ?? row.station,
        data.sort_order ?? row.sort_order,
        data.is_active ?? row.is_active,
        id,
      ]
    );
    emitToBranch(req.branchId, 'menu:updated', { type: 'category_updated', category: updated.rows[0] });
    res.json({ category: updated.rows[0] });
  })
);

router.delete(
  '/categories/:id',
  requireAuth,
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const count = await query('SELECT COUNT(*)::int AS cnt FROM menu_items WHERE category_id = $1 AND is_active = TRUE', [id]);
    if (Number(count.rows[0].cnt) > 0) {
      return res.status(409).json({ error: 'Move or delete active menu items in this category first.' });
    }
    await query('UPDATE menu_categories SET is_active = FALSE WHERE id = $1 AND branch_id = $2', [id, req.branchId]);
    emitToBranch(req.branchId, 'menu:updated', { type: 'category_deleted', id });
    res.json({ ok: true });
  })
);

// Menu items CRUD
router.post(
  '/items',
  requireAuth,
  requireRole('manager', 'admin'),
  asyncHandler(async (req, res) => {
    const data = itemSchema.parse(req.body);
    const result = await query(
      `INSERT INTO menu_items (branch_id, category_id, name, description, price, image_url, prep_time_minutes, dietary_tags, station, is_available, unavailable_reason)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10, $11)
       RETURNING *`,
      [
        req.branchId, data.category_id, data.name, data.description, data.price,
        data.image_url || '/images/pasta.jpg', data.prep_time_minutes,
        JSON.stringify(data.dietary_tags), data.station, data.is_available, data.unavailable_reason,
      ]
    );
    const full = await query(
      `SELECT mi.*, mc.name AS category_name FROM menu_items mi JOIN menu_categories mc ON mc.id = mi.category_id WHERE mi.id = $1`,
      [result.rows[0].id]
    );
    emitToBranch(req.branchId, 'menu:updated', { type: 'item_created', item: full.rows[0] });
    res.status(201).json({ item: full.rows[0] });
  })
);

router.patch(
  '/items/:id',
  requireAuth,
  requireRole('manager', 'admin'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const existing = await query('SELECT * FROM menu_items WHERE id = $1 AND branch_id = $2', [id, req.branchId]);
    if (!existing.rows.length) return res.status(404).json({ error: 'Menu item not found' });
    const row = existing.rows[0];
    const data = itemSchema.partial().parse(req.body);

    await query(
      `UPDATE menu_items
       SET category_id = $1, name = $2, description = $3, price = $4, image_url = $5,
           prep_time_minutes = $6, dietary_tags = $7::jsonb, station = $8,
           is_available = $9, unavailable_reason = $10, updated_at = NOW()
       WHERE id = $11`,
      [
        data.category_id ?? row.category_id,
        data.name ?? row.name,
        data.description ?? row.description,
        data.price ?? row.price,
        data.image_url ?? row.image_url,
        data.prep_time_minutes ?? row.prep_time_minutes,
        JSON.stringify(data.dietary_tags ?? row.dietary_tags ?? []),
        data.station ?? row.station,
        data.is_available ?? row.is_available,
        data.unavailable_reason ?? row.unavailable_reason,
        id,
      ]
    );

    const full = await query(
      `SELECT mi.*, mc.name AS category_name FROM menu_items mi JOIN menu_categories mc ON mc.id = mi.category_id WHERE mi.id = $1`,
      [id]
    );
    emitToBranch(req.branchId, 'menu:updated', { type: 'item_updated', item: full.rows[0] });
    res.json({ item: full.rows[0] });
  })
);

// Real-time 86 / Availability toggle (Kitchen, Manager, Admin)
router.patch(
  '/items/:id/availability',
  requireAuth,
  requireRole('kitchen', 'manager', 'admin'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const schema = z.object({
      is_available: z.boolean(),
      reason: z.string().trim().max(200).optional().default(''),
    });
    const { is_available, reason } = schema.parse(req.body);

    const updatedRes = await query(
      `UPDATE menu_items
       SET is_available = $1,
           unavailable_reason = $2,
           updated_at = NOW()
       WHERE id = $3 AND branch_id = $4
       RETURNING *`,
      [is_available, is_available ? '' : reason, id, req.branchId]
    );
    if (!updatedRes.rows.length) {
      return res.status(404).json({ error: 'Menu item not found' });
    }
    const full = await query(
      `SELECT mi.*, mc.name AS category_name FROM menu_items mi JOIN menu_categories mc ON mc.id = mi.category_id WHERE mi.id = $1`,
      [id]
    );
    const item = full.rows[0];

    emitToBranch(req.branchId, 'menu:availability', item);
    emitToBranch(req.branchId, 'menu:updated', { type: 'availability_changed', item });

    await createNotification({
      branchId: req.branchId,
      recipientRole: 'waiter',
      type: 'item_unavailable',
      severity: is_available ? 'info' : 'warning',
      title: is_available ? `Back Available: ${item.name}` : `86 Alert: ${item.name}`,
      message: is_available
        ? `${req.user.name} restored ${item.name} — ready to take orders again.`
        : `${req.user.name} marked ${item.name} unavailable${reason ? ` — ${reason}` : ''}.`,
      entityType: 'menu_item',
      entityId: item.id,
    });

    res.json({ item });
  })
);

router.delete(
  '/items/:id',
  requireAuth,
  requireRole('manager', 'admin'),
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    await query('UPDATE menu_items SET is_active = FALSE, updated_at = NOW() WHERE id = $1 AND branch_id = $2', [id, req.branchId]);
    emitToBranch(req.branchId, 'menu:updated', { type: 'item_deleted', id });
    res.json({ ok: true });
  })
);

export default router;
