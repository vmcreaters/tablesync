import { query } from '../db.js';
import { emitToBranch } from '../socket.js';
import { createNotification } from './notify.js';

/**
 * Recomputes a table's live status based on its open orders and dish statuses.
 * Green: available | Red: occupied | Yellow: reserved | Blue: in_progress | Orange: ready
 */
export async function syncTableStatus(txOrQuery, tableId, { emit = true } = {}) {
  const runner = typeof txOrQuery === 'function' ? txOrQuery : txOrQuery.query;

  const tableRes = await runner('SELECT * FROM restaurant_tables WHERE id = $1', [tableId]);
  if (!tableRes.rows.length) return null;
  const table = tableRes.rows[0];

  const itemsRes = await runner(
    `SELECT oi.status
     FROM order_items oi
     JOIN orders o ON o.id = oi.order_id
     WHERE o.table_id = $1 AND o.status = 'open' AND oi.status != 'cancelled'`,
    [tableId]
  );

  const openOrdersRes = await runner(
    `SELECT COUNT(*)::int AS cnt, MAX(guest_count)::int AS guests
     FROM orders WHERE table_id = $1 AND status = 'open'`,
    [tableId]
  );
  const hasOpenOrders = Number(openOrdersRes.rows[0]?.cnt || 0) > 0;
  const statuses = itemsRes.rows.map((r) => r.status);

  let nextStatus = table.status;
  if (hasOpenOrders) {
    if (statuses.includes('ready')) {
      nextStatus = 'ready';
    } else if (statuses.includes('received') || statuses.includes('preparing')) {
      nextStatus = 'in_progress';
    } else {
      nextStatus = 'occupied';
    }
  } else if (table.status === 'in_progress' || table.status === 'ready') {
    nextStatus = 'occupied';
  }

  const updatedRes = await runner(
    `UPDATE restaurant_tables
     SET status = $1,
         updated_at = NOW()
     WHERE id = $2
     RETURNING *`,
    [nextStatus, tableId]
  );

  const updated = updatedRes.rows[0];
  if (emit) {
    const full = await getTableWithSummary(tableId);
    if (full) emitToBranch(full.branch_id, 'table:updated', full);
  }
  return updated;
}

export async function getTableWithSummary(tableId) {
  const res = await query(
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
     WHERE t.id = $1`,
    [tableId]
  );
  return res.rows[0] || null;
}

export async function recalculateOrderTotals(runner, orderId) {
  const orderRes = await runner('SELECT tax_rate, discount_type, discount_value FROM orders WHERE id = $1', [orderId]);
  const taxRate = Number(orderRes.rows[0]?.tax_rate ?? 5);
  const discType = orderRes.rows[0]?.discount_type || 'none';
  const discVal = Number(orderRes.rows[0]?.discount_value || 0);

  const sumRes = await runner(
    `SELECT COALESCE(SUM(unit_price * quantity), 0)::numeric(10,2) AS subtotal
     FROM order_items
     WHERE order_id = $1 AND status != 'cancelled'`,
    [orderId]
  );
  const subtotal = Number(sumRes.rows[0]?.subtotal || 0);
  let discountAmount = 0;
  if (discType === 'percent') {
    discountAmount = Math.min(subtotal, Number(((subtotal * Math.max(0, Math.min(100, discVal))) / 100).toFixed(2)));
  } else if (discType === 'flat') {
    discountAmount = Math.min(subtotal, Number(Math.max(0, discVal).toFixed(2)));
  }
  const taxable = Math.max(0, subtotal - discountAmount);
  const taxAmount = Number(((taxable * taxRate) / 100).toFixed(2));
  const totalAmount = Number((taxable + taxAmount).toFixed(2));

  const updated = await runner(
    `UPDATE orders
     SET subtotal = $1, discount_amount = $2, tax_amount = $3, total_amount = $4, updated_at = NOW()
     WHERE id = $5
     RETURNING *`,
    [subtotal, discountAmount, taxAmount, totalAmount, orderId]
  );
  return updated.rows[0];
}

export async function getFullOrder(orderId) {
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
     WHERE o.id = $1`,
    [orderId]
  );
  if (!ordRes.rows.length) return null;
  const order = ordRes.rows[0];

  const itemsRes = await query(
    `SELECT oi.*,
            mi.image_url,
            mi.prep_time_minutes,
            pu.name AS prepared_by_name
     FROM order_items oi
     LEFT JOIN menu_items mi ON mi.id = oi.menu_item_id
     LEFT JOIN users pu ON pu.id = oi.prepared_by
     WHERE oi.order_id = $1
     ORDER BY oi.created_at ASC, oi.id ASC`,
    [orderId]
  );

  order.items = itemsRes.rows;
  return order;
}

/**
 * Periodic SLA watcher that emits delayed-order alerts to Kitchen, Manager, and Waiter.
 */
export function startDelayMonitor(intervalMs = 30000) {
  const timer = setInterval(async () => {
    try {
      const branches = await query('SELECT id FROM branches WHERE is_active = TRUE');
      for (const b of branches.rows) {
        const settingsRes = await query(
          'SELECT delay_warning_minutes, delay_critical_minutes FROM restaurant_settings WHERE branch_id = $1',
          [b.id]
        );
        const warnMins = Number(settingsRes.rows[0]?.delay_warning_minutes || 15);
        const critMins = Number(settingsRes.rows[0]?.delay_critical_minutes || 25);

        const openOrders = await query(
          `SELECT o.id, o.order_code, o.waiter_id, o.delayed_notified_level, o.created_at,
                  t.table_number,
                  EXTRACT(EPOCH FROM (NOW() - o.created_at)) / 60 AS elapsed_minutes
           FROM orders o
           JOIN restaurant_tables t ON t.id = o.table_id
           WHERE o.branch_id = $1
             AND o.status = 'open'
             AND EXISTS (
               SELECT 1 FROM order_items oi
               WHERE oi.order_id = o.id AND oi.status IN ('received', 'preparing')
             )`,
          [b.id]
        );

        for (const ord of openOrders.rows) {
          const elapsed = Math.floor(Number(ord.elapsed_minutes || 0));
          const level = elapsed >= critMins ? 2 : elapsed >= warnMins ? 1 : 0;

          if (level > Number(ord.delayed_notified_level || 0)) {
            await query('UPDATE orders SET delayed_notified_level = $1 WHERE id = $2', [level, ord.id]);
            const severity = level === 2 ? 'urgent' : 'warning';
            const label = level === 2 ? 'Critical Delay' : 'Delayed Order';

            emitToBranch(b.id, 'order:delayed', {
              orderId: ord.id,
              orderCode: ord.order_code,
              tableNumber: ord.table_number,
              elapsedMinutes: elapsed,
              level,
            });

            await createNotification({
              branchId: b.id,
              recipientRole: 'kitchen',
              type: 'delayed_order',
              severity,
              title: `${label}: ${ord.order_code} (${elapsed}m)`,
              message: `Table ${ord.table_number} still has dishes waiting past the ${level === 2 ? critMins : warnMins}-minute target.`,
              entityType: 'order',
              entityId: ord.id,
            });
          }
        }
      }
    } catch (err) {
      console.error('[DelayMonitor] Error:', err.message);
    }
  }, intervalMs);

  timer.unref();
  return timer;
}

/**
 * Fires a subscription status notification every 20 minutes for branches on trial,
 * expiring soon (<= 24h), expired, or cancelled.
 */
export async function sendPeriodicReminderForBranch(branchId) {
  const bRes = await query(
    `SELECT b.name AS branch_name,
            s.status,
            s.price_inr,
            s.plan_name,
            EXTRACT(EPOCH FROM (s.expires_at - NOW())) / 3600 AS hours_left
     FROM branches b
     LEFT JOIN subscriptions s ON s.branch_id = b.id
     WHERE b.id = $1`,
    [branchId]
  );
  const row = bRes.rows[0];
  if (!row) return null;

  const status = row.status || 'trial';
  const hrsLeft = Math.max(0, Math.round(Number(row.hours_left ?? 0)));
  const price = Number(row.price_inr ?? 100);
  const name = row.branch_name || 'Branch';

  let title = '';
  let message = '';
  let severity = 'warning';

  if (status === 'trial') {
    severity = hrsLeft <= 12 ? 'urgent' : 'warning';
    title = `Subscription Trial Reminder — ${name} (${hrsLeft}h left)`;
    message = `Free 2-day trial is running (${hrsLeft} hours remaining). Activate ${row.plan_name || 'TableSync Pro'} (₹${price}/month) in Admin → Subscriptions.`;
  } else if (status === 'expired' || status === 'cancelled' || hrsLeft === 0) {
    severity = 'urgent';
    title = `Subscription Action Needed — ${name} (${status.toUpperCase()})`;
    message = `${name}'s ₹${price}/month subscription is ${status}. Record payment or reactivate in Admin → Subscriptions.`;
  } else if (hrsLeft <= 24) {
    severity = 'warning';
    title = `Subscription Expiring Soon — ${name} (${hrsLeft}h left)`;
    message = `Renew ${row.plan_name || 'TableSync Pro'} (₹${price}/month) before it expires.`;
  } else {
    // Active with plenty of time left — no spam
    return null;
  }

  return createNotification({
    branchId,
    recipientRole: 'admin',
    type: 'periodic_reminder',
    severity,
    title,
    message,
    entityType: 'subscription',
    entityId: branchId,
  });
}

/**
 * Repeats every 20 minutes by default across all active restaurant branches.
 */
export function startPeriodicReminderMonitor(intervalMs = 20 * 60 * 1000) {
  const timer = setInterval(async () => {
    try {
      const branches = await query('SELECT id FROM branches WHERE is_active = TRUE');
      for (const b of branches.rows) {
        await sendPeriodicReminderForBranch(b.id);
      }
    } catch (err) {
      console.error('[PeriodicReminder] Error:', err.message);
    }
  }, intervalMs);

  timer.unref();
  console.log(`[Reminder] Periodic notification active — every ${Math.round(intervalMs / 60000)} minutes`);
  return timer;
}
