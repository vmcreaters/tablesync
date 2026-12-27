import { Router } from 'express';
import { z } from 'zod';
import { query, transaction } from '../db.js';
import { asyncHandler, requireAuth, requireRole } from '../middleware/auth.js';
import { emitToBranch, emitToRole, emitToUser } from '../socket.js';
import { createNotification } from '../services/notify.js';
import { getFullOrder, recalculateOrderTotals, syncTableStatus } from '../services/tableSync.js';

const router = Router();

const orderItemInputSchema = z.object({
  menu_item_id: z.coerce.number().int().positive(),
  quantity: z.coerce.number().int().min(1).max(50),
  seat_label: z.string().trim().max(40).optional().default('Shared'),
  special_instructions: z.string().trim().max(300).optional().default(''),
});

const createOrderSchema = z.object({
  table_id: z.coerce.number().int().positive(),
  guest_count: z.coerce.number().int().min(1).max(30).optional().default(2),
  priority: z.enum(['normal', 'high', 'urgent']).optional().default('normal'),
  notes: z.string().trim().max(400).optional().default(''),
  idempotency_key: z.string().trim().min(4).max(120).optional(),
  force_duplicate: z.boolean().optional().default(false),
  items: z.array(orderItemInputSchema).min(1),
});

const addItemsSchema = z.object({
  batch_id: z.string().trim().min(4).max(120).optional(),
  force_duplicate: z.boolean().optional().default(false),
  items: z.array(orderItemInputSchema).min(1),
});

async function generateOrderCode(runner) {
  const res = await runner('SELECT COALESCE(MAX(id), 0)::int AS max_id FROM orders');
  const next = Math.max(1045, Number(res.rows[0].max_id) + 1035);
  return `ORD-${next}`;
}

// List orders (supports filtering by status, table, waiter, search, date range)
router.get(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { status, tableId, waiterId, search, limit = 100 } = req.query;
    const params = [req.branchId];
    let where = 'WHERE o.branch_id = $1';

    if (status && status !== 'all') {
      if (status === 'active') {
        where += ` AND o.status = 'open'`;
      } else {
        params.push(status);
        where += ` AND o.status = $${params.length}`;
      }
    }
    if (tableId) {
      params.push(Number(tableId));
      where += ` AND o.table_id = $${params.length}`;
    }
    if (waiterId) {
      params.push(Number(waiterId));
      where += ` AND o.waiter_id = $${params.length}`;
    }
    if (search) {
      params.push(`%${search.trim()}%`);
      where += ` AND (o.order_code ILIKE $${params.length} OR t.table_number ILIKE $${params.length} OR u.name ILIKE $${params.length})`;
    }

    params.push(Math.min(Number(limit) || 100, 300));
    const ordRes = await query(
      `SELECT o.*,
              t.table_number,
              t.label AS table_label,
              t.zone AS table_zone,
              u.name AS waiter_name,
              u.avatar_initials AS waiter_initials
       FROM orders o
       JOIN restaurant_tables t ON t.id = o.table_id
       JOIN users u ON u.id = o.waiter_id
       ${where}
       ORDER BY
         CASE WHEN o.status = 'open' THEN 0 ELSE 1 END,
         CASE o.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 ELSE 2 END,
         o.created_at DESC
       LIMIT $${params.length}`,
      params
    );

    const orders = ordRes.rows;
    if (orders.length > 0) {
      const ids = orders.map((o) => o.id);
      const itemsRes = await query(
        `SELECT oi.*, mi.image_url, mi.prep_time_minutes, pu.name AS prepared_by_name
         FROM order_items oi
         LEFT JOIN menu_items mi ON mi.id = oi.menu_item_id
         LEFT JOIN users pu ON pu.id = oi.prepared_by
         WHERE oi.order_id = ANY($1::int[])
         ORDER BY oi.created_at ASC, oi.id ASC`,
        [ids]
      );
      const byOrder = new Map();
      for (const it of itemsRes.rows) {
        if (!byOrder.has(it.order_id)) byOrder.set(it.order_id, []);
        byOrder.get(it.order_id).push(it);
      }
      for (const o of orders) {
        o.items = byOrder.get(o.id) || [];
      }
    }

    res.json({ orders });
  })
);

// Billing & GST Invoices summary
router.get(
  '/billing/summary',
  requireAuth,
  asyncHandler(async (req, res) => {
    const statsRes = await query(
      `SELECT
         COALESCE(SUM(total_amount) FILTER (WHERE payment_status = 'paid' AND status != 'cancelled'), 0)::numeric(10,2) AS total_billed,
         COALESCE(SUM(total_amount) FILTER (WHERE payment_status = 'unpaid' AND status = 'open'), 0)::numeric(10,2) AS unpaid_total,
         COUNT(*) FILTER (WHERE payment_status = 'unpaid' AND status = 'open')::int AS unpaid_count,
         COUNT(*) FILTER (WHERE payment_status = 'paid' AND status != 'cancelled')::int AS paid_count,
         COALESCE(SUM(tax_amount) FILTER (WHERE payment_status = 'paid' AND status != 'cancelled'), 0)::numeric(10,2) AS total_gst,
         COALESCE(SUM(discount_amount) FILTER (WHERE payment_status = 'paid' AND status != 'cancelled'), 0)::numeric(10,2) AS total_discount,
         COALESCE(SUM(CASE
           WHEN payment_status = 'paid' AND COALESCE(payment_method, 'cash') = 'cash' THEN total_amount
           WHEN payment_status = 'paid' AND payment_method = 'split' THEN COALESCE((payment_details->>'cash')::numeric, 0)
           ELSE 0 END), 0)::numeric(10,2) AS cash_total,
         COALESCE(SUM(CASE
           WHEN payment_status = 'paid' AND payment_method = 'upi' THEN total_amount
           WHEN payment_status = 'paid' AND payment_method = 'split' THEN COALESCE((payment_details->>'upi')::numeric, 0)
           ELSE 0 END), 0)::numeric(10,2) AS upi_total,
         COALESCE(SUM(CASE
           WHEN payment_status = 'paid' AND payment_method = 'card' THEN total_amount
           WHEN payment_status = 'paid' AND payment_method = 'split' THEN COALESCE((payment_details->>'card')::numeric, 0)
           ELSE 0 END), 0)::numeric(10,2) AS card_total,
         COALESCE(SUM(total_amount) FILTER (WHERE payment_status = 'paid' AND payment_method = 'split'), 0)::numeric(10,2) AS split_total
       FROM orders
       WHERE branch_id = $1`,
      [req.branchId]
    );

    const openBillsRes = await query(
      `SELECT o.*, t.table_number, t.zone AS table_zone, u.name AS waiter_name,
              (SELECT COALESCE(SUM(oi.quantity), 0)::int FROM order_items oi WHERE oi.order_id = o.id AND oi.status != 'cancelled') AS item_count
       FROM orders o
       JOIN restaurant_tables t ON t.id = o.table_id
       JOIN users u ON u.id = o.waiter_id
       WHERE o.branch_id = $1 AND o.status = 'open'
       ORDER BY o.created_at DESC`,
      [req.branchId]
    );

    const paidInvoicesRes = await query(
      `SELECT o.*, t.table_number, t.zone AS table_zone, u.name AS waiter_name, bu.name AS billed_by_name,
              (SELECT COALESCE(SUM(oi.quantity), 0)::int FROM order_items oi WHERE oi.order_id = o.id AND oi.status != 'cancelled') AS item_count
       FROM orders o
       JOIN restaurant_tables t ON t.id = o.table_id
       JOIN users u ON u.id = o.waiter_id
       LEFT JOIN users bu ON bu.id = o.billed_by
       WHERE o.branch_id = $1 AND o.payment_status = 'paid' AND o.status != 'cancelled'
       ORDER BY COALESCE(o.billed_at, o.completed_at, o.updated_at) DESC
       LIMIT 100`,
      [req.branchId]
    );

    const s = statsRes.rows[0];
    res.json({
      stats: {
        total_billed: Number(s.total_billed || 0),
        unpaid_total: Number(s.unpaid_total || 0),
        unpaid_count: Number(s.unpaid_count || 0),
        paid_count: Number(s.paid_count || 0),
        total_gst: Number(s.total_gst || 0),
        total_discount: Number(s.total_discount || 0),
        cash_total: Number(s.cash_total || 0),
        upi_total: Number(s.upi_total || 0),
        card_total: Number(s.card_total || 0),
        split_total: Number(s.split_total || 0),
      },
      openBills: openBillsRes.rows,
      paidInvoices: paidInvoicesRes.rows,
    });
  })
);

// Export order history as CSV
router.get(
  '/export/csv',
  requireAuth,
  requireRole('manager', 'admin'),
  asyncHandler(async (req, res) => {
    const result = await query(
      `SELECT o.order_code, t.table_number, u.name AS waiter_name, o.status, o.priority,
              o.guest_count, o.subtotal, o.tax_amount, o.total_amount, o.payment_status,
              o.created_at, o.completed_at
       FROM orders o
       JOIN restaurant_tables t ON t.id = o.table_id
       JOIN users u ON u.id = o.waiter_id
       WHERE o.branch_id = $1
       ORDER BY o.created_at DESC`,
      [req.branchId]
    );

    const header = 'Order Code,Table,Waiter,Status,Priority,Guests,Subtotal,Tax,Total,Payment,Created At,Completed At';
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = result.rows.map((r) =>
      [
        r.order_code, r.table_number, r.waiter_name, r.status, r.priority,
        r.guest_count, r.subtotal, r.tax_amount, r.total_amount, r.payment_status,
        r.created_at, r.completed_at || '',
      ].map(esc).join(',')
    );
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="tablesync-orders.csv"');
    res.send([header, ...rows].join('\n'));
  })
);

router.get(
  '/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const order = await getFullOrder(id);
    if (!order || order.branch_id !== req.branchId) {
      return res.status(404).json({ error: 'Order not found' });
    }
    const events = await query(
      `SELECT * FROM order_events WHERE order_id = $1 ORDER BY created_at DESC`,
      [id]
    );
    res.json({ order, events: events.rows });
  })
);

// Create a new order (with idempotency key + duplicate dish protection)
router.post(
  '/',
  requireAuth,
  requireRole('waiter', 'manager', 'admin'),
  asyncHandler(async (req, res) => {
    const data = createOrderSchema.parse(req.body);

    // 1. Idempotency check
    if (data.idempotency_key) {
      const existing = await query('SELECT id FROM orders WHERE idempotency_key = $1', [data.idempotency_key]);
      if (existing.rows.length) {
        const order = await getFullOrder(existing.rows[0].id);
        return res.status(200).json({ order, deduplicated: true });
      }
    }

    // 2. Duplicate order warning check (exact same dishes sent to same table within last 60s)
    if (!data.force_duplicate) {
      const recentCheck = await query(
        `SELECT o.id, o.order_code, oi.menu_item_id, oi.item_name
         FROM orders o
         JOIN order_items oi ON oi.order_id = o.id
         WHERE o.table_id = $1 AND o.status = 'open'
           AND oi.status != 'cancelled'
           AND oi.created_at > NOW() - INTERVAL '60 seconds'`,
        [data.table_id]
      );
      const requestedIds = new Set(data.items.map((i) => i.menu_item_id));
      const dupMatches = recentCheck.rows.filter((r) => requestedIds.has(r.menu_item_id));
      if (dupMatches.length > 0) {
        const names = [...new Set(dupMatches.map((d) => d.item_name))].join(', ');
        return res.status(409).json({
          code: 'POSSIBLE_DUPLICATE',
          error: `Possible duplicate: ${names} was already sent to this table less than 60 seconds ago.`,
          duplicates: dupMatches,
        });
      }
    }

    const result = await transaction(async (tx) => {
      const tableRes = await tx.query(
        'SELECT * FROM restaurant_tables WHERE id = $1 AND branch_id = $2',
        [data.table_id, req.branchId]
      );
      if (!tableRes.rows.length) {
        const err = new Error('Selected table not found');
        err.status = 404;
        throw err;
      }
      const table = tableRes.rows[0];

      // Fetch authoritative prices & availability from PostgreSQL
      const itemIds = [...new Set(data.items.map((i) => i.menu_item_id))];
      const menuRes = await tx.query(
        `SELECT id, name, price, station, is_available, unavailable_reason
         FROM menu_items
         WHERE branch_id = $1 AND is_active = TRUE AND id = ANY($2::int[])`,
        [req.branchId, itemIds]
      );
      const menuMap = new Map(menuRes.rows.map((m) => [m.id, m]));

      for (const reqItem of data.items) {
        const found = menuMap.get(reqItem.menu_item_id);
        if (!found) {
          const err = new Error(`Menu item #${reqItem.menu_item_id} not found`);
          err.status = 400;
          throw err;
        }
        if (!found.is_available) {
          const err = new Error(`"${found.name}" is currently unavailable (${found.unavailable_reason || 'Out of stock'}).`);
          err.status = 409;
          throw err;
        }
      }

      const settingsRes = await tx.query(
        'SELECT tax_rate FROM restaurant_settings WHERE branch_id = $1',
        [req.branchId]
      );
      const taxRate = Number(settingsRes.rows[0]?.tax_rate ?? 5);

      // Check if table already has an open order — keep centralized order per table unless explicitly separate
      const orderCode = await generateOrderCode(tx.query);
      const ordRes = await tx.query(
        `INSERT INTO orders (order_code, branch_id, table_id, waiter_id, status, priority, guest_count, notes, tax_rate, idempotency_key)
         VALUES ($1, $2, $3, $4, 'open', $5, $6, $7, $8, $9)
         RETURNING id`,
        [
          orderCode, req.branchId, data.table_id, req.user.id, data.priority,
          data.guest_count, data.notes, taxRate, data.idempotency_key || null,
        ]
      );
      const orderId = ordRes.rows[0].id;

      for (const reqItem of data.items) {
        const meta = menuMap.get(reqItem.menu_item_id);
        await tx.query(
          `INSERT INTO order_items (order_id, menu_item_id, item_name, unit_price, quantity, seat_label, special_instructions, station, status, batch_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'received', $9)`,
          [
            orderId, meta.id, meta.name, meta.price, reqItem.quantity,
            reqItem.seat_label || 'Shared', reqItem.special_instructions || '',
            meta.station, data.idempotency_key || null,
          ]
        );
      }

      await recalculateOrderTotals(tx.query, orderId);

      // Assign waiter & guest count on table
      await tx.query(
        `UPDATE restaurant_tables
         SET guest_count = $1,
             assigned_waiter_id = COALESCE(assigned_waiter_id, $2),
             reserved_for = NULL,
             reserved_at = NULL,
             updated_at = NOW()
         WHERE id = $3`,
        [data.guest_count, req.user.id, data.table_id]
      );

      await tx.query(
        `INSERT INTO order_events (order_id, actor_id, actor_name, event_type, payload)
         VALUES ($1, $2, $3, 'order_created', $4::jsonb)`,
        [orderId, req.user.id, req.user.name, JSON.stringify({ table: table.table_number, items: data.items.length, priority: data.priority })]
      );

      await syncTableStatus(tx, data.table_id, { emit: false });
      return { orderId, tableNumber: table.table_number };
    });

    const fullOrder = await getFullOrder(result.orderId);
    emitToBranch(req.branchId, 'order:created', fullOrder);
    // Sync updated table state
    await syncTableStatus(query, data.table_id, { emit: true });

    await createNotification({
      branchId: req.branchId,
      recipientRole: 'kitchen',
      type: 'new_order',
      severity: data.priority === 'urgent' ? 'urgent' : 'info',
      title: `New Order ${fullOrder.order_code} — Table ${result.tableNumber}`,
      message: `${req.user.name} sent ${fullOrder.items.reduce((s, i) => s + i.quantity, 0)} dish(es)${data.priority !== 'normal' ? ` [${data.priority.toUpperCase()}]` : ''}.`,
      entityType: 'order',
      entityId: fullOrder.id,
    });

    res.status(201).json({ order: fullOrder });
  })
);

// Add additional dishes to an existing open order
router.post(
  '/:id/items',
  requireAuth,
  requireRole('waiter', 'manager', 'admin'),
  asyncHandler(async (req, res) => {
    const orderId = Number(req.params.id);
    const data = addItemsSchema.parse(req.body);

    // Check batch_id idempotency
    if (data.batch_id) {
      const existingBatch = await query('SELECT id FROM order_items WHERE order_id = $1 AND batch_id = $2 LIMIT 1', [orderId, data.batch_id]);
      if (existingBatch.rows.length) {
        const order = await getFullOrder(orderId);
        return res.status(200).json({ order, deduplicated: true });
      }
    }

    if (!data.force_duplicate) {
      const requestedIds = new Set(data.items.map((i) => i.menu_item_id));
      const recent = await query(
        `SELECT menu_item_id, item_name FROM order_items
         WHERE order_id = $1 AND status != 'cancelled' AND created_at > NOW() - INTERVAL '45 seconds'`,
        [orderId]
      );
      const dups = recent.rows.filter((r) => requestedIds.has(r.menu_item_id));
      if (dups.length > 0) {
        const names = [...new Set(dups.map((d) => d.item_name))].join(', ');
        return res.status(409).json({
          code: 'POSSIBLE_DUPLICATE',
          error: `${names} was just added to this order seconds ago. Confirm if you meant to add another.`,
        });
      }
    }

    const metaResult = await transaction(async (tx) => {
      const ordRes = await tx.query(
        `SELECT o.*, t.table_number FROM orders o JOIN restaurant_tables t ON t.id = o.table_id
         WHERE o.id = $1 AND o.branch_id = $2`,
        [orderId, req.branchId]
      );
      if (!ordRes.rows.length) {
        const err = new Error('Order not found');
        err.status = 404;
        throw err;
      }
      const ord = ordRes.rows[0];
      if (ord.status !== 'open') {
        const err = new Error('Cannot add dishes to a closed or cancelled order');
        err.status = 409;
        throw err;
      }

      const itemIds = [...new Set(data.items.map((i) => i.menu_item_id))];
      const menuRes = await tx.query(
        `SELECT id, name, price, station, is_available, unavailable_reason
         FROM menu_items WHERE branch_id = $1 AND is_active = TRUE AND id = ANY($2::int[])`,
        [req.branchId, itemIds]
      );
      const menuMap = new Map(menuRes.rows.map((m) => [m.id, m]));

      for (const reqItem of data.items) {
        const found = menuMap.get(reqItem.menu_item_id);
        if (!found) {
          const err = new Error(`Menu item #${reqItem.menu_item_id} not found`);
          err.status = 400;
          throw err;
        }
        if (!found.is_available) {
          const err = new Error(`"${found.name}" is currently unavailable.`);
          err.status = 409;
          throw err;
        }
        await tx.query(
          `INSERT INTO order_items (order_id, menu_item_id, item_name, unit_price, quantity, seat_label, special_instructions, station, status, batch_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'received', $9)`,
          [
            orderId, found.id, found.name, found.price, reqItem.quantity,
            reqItem.seat_label || 'Shared', reqItem.special_instructions || '',
            found.station, data.batch_id || null,
          ]
        );
      }

      await recalculateOrderTotals(tx.query, orderId);
      await tx.query(
        `INSERT INTO order_events (order_id, actor_id, actor_name, event_type, payload)
         VALUES ($1, $2, $3, 'items_added', $4::jsonb)`,
        [orderId, req.user.id, req.user.name, JSON.stringify({ count: data.items.length })]
      );
      await syncTableStatus(tx, ord.table_id, { emit: false });
      return ord;
    });

    const fullOrder = await getFullOrder(orderId);
    emitToBranch(req.branchId, 'order:updated', fullOrder);
    await syncTableStatus(query, metaResult.table_id, { emit: true });

    await createNotification({
      branchId: req.branchId,
      recipientRole: 'kitchen',
      type: 'new_order',
      severity: 'info',
      title: `Items Added — ${fullOrder.order_code} (Table ${fullOrder.table_number})`,
      message: `${req.user.name} added ${data.items.reduce((s, i) => s + i.quantity, 0)} additional dish(es).`,
      entityType: 'order',
      entityId: fullOrder.id,
    });

    res.json({ order: fullOrder });
  })
);

// Update individual dish status (Order Received -> Preparing -> Ready to Serve -> Completed / Cancelled)
router.patch(
  '/:orderId/items/:itemId/status',
  requireAuth,
  asyncHandler(async (req, res) => {
    const orderId = Number(req.params.orderId);
    const itemId = Number(req.params.itemId);
    const schema = z.object({
      status: z.enum(['received', 'preparing', 'ready', 'completed', 'cancelled']),
      reason: z.string().trim().max(250).optional().default(''),
    });
    const { status, reason } = schema.parse(req.body);

    // Role checks: waiters can mark ready items completed (served); kitchen/manager/admin control prep stages
    if (req.user.role === 'waiter' && status !== 'completed') {
      return res.status(403).json({ error: 'Waiters can only mark Ready dishes as Completed (served).' });
    }

    const updatedInfo = await transaction(async (tx) => {
      const ordRes = await tx.query(
        `SELECT o.*, t.table_number FROM orders o JOIN restaurant_tables t ON t.id = o.table_id
         WHERE o.id = $1 AND o.branch_id = $2`,
        [orderId, req.branchId]
      );
      if (!ordRes.rows.length) {
        const err = new Error('Order not found');
        err.status = 404;
        throw err;
      }
      const order = ordRes.rows[0];

      const itemRes = await tx.query('SELECT * FROM order_items WHERE id = $1 AND order_id = $2', [itemId, orderId]);
      if (!itemRes.rows.length) {
        const err = new Error('Order item not found');
        err.status = 404;
        throw err;
      }
      const item = itemRes.rows[0];

      const timeUpdates = {
        preparing: 'preparing_at = COALESCE(preparing_at, NOW()), prepared_by = $4,',
        ready: 'ready_at = COALESCE(ready_at, NOW()), prepared_by = COALESCE(prepared_by, $4),',
        completed: 'completed_at = COALESCE(completed_at, NOW()),',
        cancelled: 'cancelled_at = COALESCE(cancelled_at, NOW()),',
        received: '',
      };

      const updSql = `UPDATE order_items
             SET status = $1::varchar,
                 cancel_reason = CASE WHEN $1::varchar = 'cancelled' THEN $3::text ELSE cancel_reason END,
                 ${timeUpdates[status]}
                 updated_at = NOW()
             WHERE id = $2::int
             RETURNING *`;

      const updParams = status === 'preparing' || status === 'ready' ? [status, itemId, reason, req.user.id] : [status, itemId, reason];
      const updRes = await tx.query(updSql, updParams);

      if (status === 'cancelled') {
        await recalculateOrderTotals(tx.query, orderId);
      }

      await tx.query(
        `INSERT INTO order_events (order_id, order_item_id, actor_id, actor_name, event_type, payload)
         VALUES ($1, $2, $3, $4, 'item_status_changed', $5::jsonb)`,
        [orderId, itemId, req.user.id, req.user.name, JSON.stringify({ item: item.item_name, from: item.status, to: status, reason })]
      );

      // Check if all items are completed/cancelled -> auto-close order if completed
      const remainRes = await tx.query(
        `SELECT status FROM order_items WHERE order_id = $1`,
        [orderId]
      );
      const statuses = remainRes.rows.map((r) => r.status);
      const allDone = statuses.every((s) => s === 'completed' || s === 'cancelled');
      const allCancelled = statuses.every((s) => s === 'cancelled');

      if (allCancelled && order.status === 'open') {
        await tx.query(
          `UPDATE orders SET status = 'cancelled', cancelled_at = NOW(), cancel_reason = $1, updated_at = NOW() WHERE id = $2`,
          [reason || 'All items cancelled', orderId]
        );
      } else if (allDone && order.status === 'open') {
        await tx.query(
          `UPDATE orders SET status = 'completed', payment_status = 'paid', completed_at = NOW(), updated_at = NOW() WHERE id = $1`,
          [orderId]
        );
      }

      return { order, item: updRes.rows[0], autoCompleted: allDone && !allCancelled, autoCancelled: allCancelled };
    });

    const fullOrder = await getFullOrder(orderId);
    emitToBranch(req.branchId, 'order:item:updated', { orderId, item: updatedInfo.item, order: fullOrder });
    emitToBranch(req.branchId, 'order:updated', fullOrder);
    await syncTableStatus(query, updatedInfo.order.table_id, { emit: true });

    // Targeted real-time notifications
    if (status === 'ready') {
      await createNotification({
        branchId: req.branchId,
        recipientUserId: updatedInfo.order.waiter_id,
        type: 'item_ready',
        severity: 'success',
        title: `Dish Ready — Table ${fullOrder.table_number}!`,
        message: `${updatedInfo.item.quantity}x ${updatedInfo.item.item_name} (${updatedInfo.item.seat_label || 'Shared'}) is ready at the pass.`,
        entityType: 'order',
        entityId: orderId,
      });
    } else if (status === 'preparing') {
      emitToUser(updatedInfo.order.waiter_id, 'notification:info', {
        title: `Preparing — Table ${fullOrder.table_number}`,
        message: `${updatedInfo.item.item_name} is now being prepared by ${req.user.name}.`,
      });
    } else if (status === 'cancelled') {
      await createNotification({
        branchId: req.branchId,
        recipientUserId: updatedInfo.order.waiter_id,
        type: 'order_cancelled',
        severity: 'warning',
        title: `Dish Cancelled — Table ${fullOrder.table_number}`,
        message: `${updatedInfo.item.item_name} cancelled by ${req.user.name}${reason ? `: ${reason}` : ''}.`,
        entityType: 'order',
        entityId: orderId,
      });
    }

    res.json({ order: fullOrder, item: updatedInfo.item });
  })
);

// Update order priority / notes / close / cancel
router.patch(
  '/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const orderId = Number(req.params.id);
    const schema = z.object({
      priority: z.enum(['normal', 'high', 'urgent']).optional(),
      notes: z.string().trim().max(400).optional(),
      status: z.enum(['open', 'completed', 'cancelled']).optional(),
      payment_status: z.enum(['unpaid', 'paid', 'refunded']).optional(),
      cancel_reason: z.string().trim().max(250).optional().default(''),
    });
    const data = schema.parse(req.body);

    const existingRes = await query('SELECT * FROM orders WHERE id = $1 AND branch_id = $2', [orderId, req.branchId]);
    if (!existingRes.rows.length) return res.status(404).json({ error: 'Order not found' });
    const existing = existingRes.rows[0];

    if (data.status === 'cancelled' && req.user.role === 'waiter') {
      return res.status(403).json({ error: 'Only Kitchen, Manager, or Admin can cancel an entire order.' });
    }

    await transaction(async (tx) => {
      await tx.query(
        `UPDATE orders
         SET priority = $1::varchar,
             notes = $2::text,
             status = $3::varchar,
             payment_status = $4::varchar,
             completed_at = CASE WHEN $3::varchar = 'completed' THEN COALESCE(completed_at, NOW()) ELSE completed_at END,
             cancelled_at = CASE WHEN $3::varchar = 'cancelled' THEN COALESCE(cancelled_at, NOW()) ELSE cancelled_at END,
             cancel_reason = CASE WHEN $3::varchar = 'cancelled' THEN $5::text ELSE cancel_reason END,
             updated_at = NOW()
         WHERE id = $6::int`,
        [
          data.priority ?? existing.priority,
          data.notes ?? existing.notes,
          data.status ?? existing.status,
          data.payment_status ?? (data.status === 'completed' ? 'paid' : existing.payment_status),
          data.cancel_reason,
          orderId,
        ]
      );

      if (data.status === 'completed') {
        await tx.query(
          `UPDATE order_items SET status = 'completed', completed_at = COALESCE(completed_at, NOW()), updated_at = NOW()
           WHERE order_id = $1 AND status NOT IN ('cancelled', 'completed')`,
          [orderId]
        );
      } else if (data.status === 'cancelled') {
        await tx.query(
          `UPDATE order_items SET status = 'cancelled', cancelled_at = COALESCE(cancelled_at, NOW()), cancel_reason = $2, updated_at = NOW()
           WHERE order_id = $1 AND status NOT IN ('cancelled', 'completed')`,
          [orderId, data.cancel_reason || 'Order cancelled']
        );
      }

      await tx.query(
        `INSERT INTO order_events (order_id, actor_id, actor_name, event_type, payload)
         VALUES ($1, $2, $3, 'order_updated', $4::jsonb)`,
        [orderId, req.user.id, req.user.name, JSON.stringify(data)]
      );
    });

    const fullOrder = await getFullOrder(orderId);
    emitToBranch(req.branchId, 'order:updated', fullOrder);
    await syncTableStatus(query, existing.table_id, { emit: true });

    if (data.status === 'cancelled') {
      await createNotification({
        branchId: req.branchId,
        recipientUserId: existing.waiter_id,
        type: 'order_cancelled',
        severity: 'urgent',
        title: `Order Cancelled — ${fullOrder.order_code}`,
        message: `Table ${fullOrder.table_number} order cancelled by ${req.user.name}${data.cancel_reason ? `: ${data.cancel_reason}` : ''}.`,
        entityType: 'order',
        entityId: orderId,
      });
    } else if (data.priority === 'urgent' && existing.priority !== 'urgent') {
      emitToRole(req.branchId, 'kitchen', 'order:priority', fullOrder);
      await createNotification({
        branchId: req.branchId,
        recipientRole: 'kitchen',
        type: 'delayed_order',
        severity: 'urgent',
        title: `PRIORITY ESCALATED: ${fullOrder.order_code}`,
        message: `Table ${fullOrder.table_number} escalated to URGENT by ${req.user.name}.`,
        entityType: 'order',
        entityId: orderId,
      });
    }

    res.json({ order: fullOrder });
  })
);

// Bulk bump order items (Kitchen convenience: Start All / Ready All / Serve All)
router.post(
  '/:id/bump',
  requireAuth,
  asyncHandler(async (req, res) => {
    const orderId = Number(req.params.id);
    const schema = z.object({
      target: z.enum(['preparing', 'ready', 'completed']),
    });
    const { target } = schema.parse(req.body);
    if (req.user.role === 'waiter' && target !== 'completed') {
      return res.status(403).json({ error: 'Waiters can only mark Ready orders as Completed.' });
    }

    const ordRes = await query('SELECT * FROM orders WHERE id = $1 AND branch_id = $2', [orderId, req.branchId]);
    if (!ordRes.rows.length) return res.status(404).json({ error: 'Order not found' });
    const order = ordRes.rows[0];

    await transaction(async (tx) => {
      if (target === 'preparing') {
        await tx.query(
          `UPDATE order_items SET status = 'preparing', preparing_at = COALESCE(preparing_at, NOW()), prepared_by = $2, updated_at = NOW()
           WHERE order_id = $1 AND status = 'received'`,
          [orderId, req.user.id]
        );
      } else if (target === 'ready') {
        await tx.query(
          `UPDATE order_items SET status = 'ready', ready_at = COALESCE(ready_at, NOW()), prepared_by = COALESCE(prepared_by, $2), updated_at = NOW()
           WHERE order_id = $1 AND status IN ('received', 'preparing')`,
          [orderId, req.user.id]
        );
      } else if (target === 'completed') {
        await tx.query(
          `UPDATE order_items SET status = 'completed', completed_at = COALESCE(completed_at, NOW()), updated_at = NOW()
           WHERE order_id = $1 AND status = 'ready'`,
          [orderId]
        );
      }

      const check = await tx.query('SELECT status FROM order_items WHERE order_id = $1', [orderId]);
      if (check.rows.length && check.rows.every((r) => r.status === 'completed' || r.status === 'cancelled')) {
        await tx.query(
          `UPDATE orders SET status = 'completed', payment_status = 'paid', completed_at = NOW(), updated_at = NOW() WHERE id = $1`,
          [orderId]
        );
      }

      await tx.query(
        `INSERT INTO order_events (order_id, actor_id, actor_name, event_type, payload)
         VALUES ($1, $2, $3, 'order_bumped', $4::jsonb)`,
        [orderId, req.user.id, req.user.name, JSON.stringify({ target })]
      );
    });

    const fullOrder = await getFullOrder(orderId);
    emitToBranch(req.branchId, 'order:updated', fullOrder);
    await syncTableStatus(query, order.table_id, { emit: true });

    if (target === 'ready') {
      await createNotification({
        branchId: req.branchId,
        recipientUserId: order.waiter_id,
        type: 'item_ready',
        severity: 'success',
        title: `Order Ready — Table ${fullOrder.table_number}!`,
        message: `All active dishes for ${fullOrder.order_code} are ready to serve.`,
        entityType: 'order',
        entityId: orderId,
      });
    }

    res.json({ order: fullOrder });
  })
);

// Settle / Generate GST Invoice & Collect Payment (Cash, UPI QR, Card, Split)
router.post(
  '/:id/settle',
  requireAuth,
  asyncHandler(async (req, res) => {
    const orderId = Number(req.params.id);
    const schema = z.object({
      discount_type: z.enum(['none', 'percent', 'flat']).optional().default('none'),
      discount_value: z.coerce.number().min(0).max(100000).optional().default(0),
      payment_method: z.enum(['cash', 'upi', 'card', 'split']).optional().default('cash'),
      payment_ref: z.string().trim().max(100).optional().default(''),
      payment_details: z
        .object({
          cash: z.coerce.number().min(0).optional(),
          upi: z.coerce.number().min(0).optional(),
          card: z.coerce.number().min(0).optional(),
          cash_tendered: z.coerce.number().min(0).optional(),
          change_returned: z.coerce.number().min(0).optional(),
          card_last4: z.string().trim().max(8).optional(),
        })
        .optional()
        .default({}),
      clear_table: z.boolean().optional().default(true),
    });
    const data = schema.parse(req.body);

    const result = await transaction(async (tx) => {
      const ordRes = await tx.query(
        'SELECT * FROM orders WHERE id = $1 AND branch_id = $2',
        [orderId, req.branchId]
      );
      if (!ordRes.rows.length) {
        const err = new Error('Order not found');
        err.status = 404;
        throw err;
      }
      const existing = ordRes.rows[0];
      if (existing.status === 'cancelled') {
        const err = new Error('Cannot settle a cancelled order');
        err.status = 409;
        throw err;
      }

      const year = new Date().getFullYear();
      const invNumber = existing.invoice_number || `INV-${year}-${String(orderId).padStart(4, '0')}`;

      await tx.query(
        `UPDATE orders
         SET discount_type = $1::varchar,
             discount_value = $2::numeric
         WHERE id = $3::int`,
        [data.discount_type, data.discount_type === 'none' ? 0 : data.discount_value, orderId]
      );

      const totals = await recalculateOrderTotals(tx.query, orderId);
      const grandTotal = Number(totals.total_amount);

      // Validate Cash tendered if provided
      if (data.payment_method === 'cash' && data.payment_details?.cash_tendered !== undefined) {
        if (data.payment_details.cash_tendered + 0.01 < grandTotal) {
          const err = new Error(`Cash tendered (₹${data.payment_details.cash_tendered.toFixed(2)}) is less than Grand Total (₹${grandTotal.toFixed(2)}).`);
          err.status = 400;
          throw err;
        }
      }

      // Validate Split sum matches Grand Total
      if (data.payment_method === 'split') {
        const c = Number(data.payment_details?.cash || 0);
        const u = Number(data.payment_details?.upi || 0);
        const cd = Number(data.payment_details?.card || 0);
        const sum = c + u + cd;
        if (Math.abs(sum - grandTotal) > 0.5) {
          const err = new Error(`Split payment total (₹${sum.toFixed(2)}) must equal Grand Total (₹${grandTotal.toFixed(2)}).`);
          err.status = 400;
          throw err;
        }
      }

      const refClean =
        data.payment_ref ||
        `${data.payment_method.toUpperCase()}-${Date.now().toString().slice(-6)}`;

      await tx.query(
        `UPDATE orders
         SET status = 'completed',
             payment_status = 'paid',
             payment_method = $1::varchar,
             payment_ref = $2::varchar,
             payment_details = $3::jsonb,
             invoice_number = $4::varchar,
             amount_paid = $5::numeric,
             billed_at = COALESCE(billed_at, NOW()),
             billed_by = $6::int,
             completed_at = COALESCE(completed_at, NOW()),
             updated_at = NOW()
         WHERE id = $7::int`,
        [
          data.payment_method,
          refClean,
          JSON.stringify(data.payment_details || {}),
          invNumber,
          grandTotal,
          req.user.id,
          orderId,
        ]
      );

      await tx.query(
        `UPDATE order_items
         SET status = 'completed', completed_at = COALESCE(completed_at, NOW()), updated_at = NOW()
         WHERE order_id = $1::int AND status NOT IN ('cancelled', 'completed')`,
        [orderId]
      );

      if (data.clear_table) {
        const otherOpen = await tx.query(
          `SELECT COUNT(*)::int AS cnt FROM orders WHERE table_id = $1 AND status = 'open' AND id != $2`,
          [existing.table_id, orderId]
        );
        if (Number(otherOpen.rows[0].cnt) === 0) {
          await tx.query(
            `UPDATE restaurant_tables
             SET status = 'available', guest_count = 0, reserved_for = NULL, reserved_at = NULL, updated_at = NOW()
             WHERE id = $1`,
            [existing.table_id]
          );
        }
      }

      await tx.query(
        `INSERT INTO order_events (order_id, actor_id, actor_name, event_type, payload)
         VALUES ($1, $2, $3, 'bill_settled', $4::jsonb)`,
        [
          orderId, req.user.id, req.user.name,
          JSON.stringify({
            invoice_number: invNumber,
            payment_method: data.payment_method,
            payment_ref: refClean,
            discount_type: data.discount_type,
            discount_amount: totals.discount_amount,
            total_amount: grandTotal,
          }),
        ]
      );

      return { tableId: existing.table_id, invoiceNumber: invNumber, totalAmount: grandTotal, paymentRef: refClean };
    });

    const fullOrder = await getFullOrder(orderId);
    emitToBranch(req.branchId, 'order:updated', fullOrder);
    await syncTableStatus(query, result.tableId, { emit: true });

    await createNotification({
      branchId: req.branchId,
      recipientRole: 'manager',
      type: 'new_order',
      severity: 'success',
      title: `Bill Settled — ${result.invoiceNumber}`,
      message: `Table ${fullOrder.table_number} paid ₹${Number(result.totalAmount).toFixed(2)} via ${data.payment_method.toUpperCase()} (${result.paymentRef}).`,
      entityType: 'order',
      entityId: orderId,
    });

    res.json({ order: fullOrder });
  })
);

export default router;
