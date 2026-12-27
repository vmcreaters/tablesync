import { Router } from 'express';
import { query } from '../db.js';
import { asyncHandler, requireAuth, requireRole } from '../middleware/auth.js';

const router = Router();

router.get(
  '/overview',
  requireAuth,
  requireRole('manager', 'admin'),
  asyncHandler(async (req, res) => {
    const settingsRes = await query('SELECT * FROM restaurant_settings WHERE branch_id = $1', [req.branchId]);
    const warnMins = Number(settingsRes.rows[0]?.delay_warning_minutes || 15);
    const critMins = Number(settingsRes.rows[0]?.delay_critical_minutes || 25);

    const kpisRes = await query(
      `SELECT
         (SELECT COUNT(*)::int FROM restaurant_tables WHERE branch_id = $1) AS total_tables,
         (SELECT COUNT(*)::int FROM restaurant_tables WHERE branch_id = $1 AND status IN ('occupied', 'in_progress', 'ready')) AS occupied_tables,
         (SELECT COUNT(*)::int FROM restaurant_tables WHERE branch_id = $1 AND status = 'available') AS available_tables,
         (SELECT COUNT(*)::int FROM restaurant_tables WHERE branch_id = $1 AND status = 'reserved') AS reserved_tables,
         (SELECT COUNT(*)::int FROM orders WHERE branch_id = $1 AND status = 'open') AS active_orders,
         (SELECT COUNT(*)::int FROM orders WHERE branch_id = $1 AND status = 'completed' AND created_at::date = CURRENT_DATE) AS completed_today,
         (SELECT COALESCE(SUM(total_amount), 0)::numeric(10,2) FROM orders WHERE branch_id = $1 AND status != 'cancelled' AND created_at::date = CURRENT_DATE) AS revenue_today,
         (SELECT COALESCE(AVG(total_amount), 0)::numeric(10,2) FROM orders WHERE branch_id = $1 AND status = 'completed') AS avg_order_value,
         (SELECT COUNT(*)::int FROM service_requests WHERE branch_id = $1 AND status != 'resolved') AS open_requests,
         (SELECT COUNT(*)::int FROM complaints WHERE branch_id = $1 AND status != 'resolved') AS open_complaints,
         (SELECT COUNT(*)::int FROM menu_items WHERE branch_id = $1 AND is_active = TRUE AND is_available = FALSE) AS unavailable_items,
         (SELECT COUNT(*)::int FROM inventory_items WHERE branch_id = $1 AND quantity <= reorder_level) AS low_stock_count`,
      [req.branchId]
    );

    const prepStatsRes = await query(
      `SELECT
         COALESCE(AVG(EXTRACT(EPOCH FROM (oi.ready_at - oi.received_at)) / 60), 0)::numeric(10,1) AS avg_prep_minutes,
         COUNT(*) FILTER (WHERE oi.ready_at IS NOT NULL)::int AS dishes_prepared,
         COUNT(*) FILTER (WHERE oi.status = 'ready')::int AS dishes_ready,
         COUNT(*) FILTER (WHERE oi.status = 'preparing')::int AS dishes_preparing,
         COUNT(*) FILTER (WHERE oi.status = 'received')::int AS dishes_queued
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       WHERE o.branch_id = $1 AND oi.status != 'cancelled'`,
      [req.branchId]
    );

    const delayedRes = await query(
      `SELECT o.id, o.order_code, o.priority, o.created_at, t.table_number, u.name AS waiter_name,
              FLOOR(EXTRACT(EPOCH FROM (NOW() - o.created_at)) / 60)::int AS elapsed_minutes,
              (SELECT COUNT(*)::int FROM order_items oi WHERE oi.order_id = o.id AND oi.status IN ('received', 'preparing')) AS pending_items
       FROM orders o
       JOIN restaurant_tables t ON t.id = o.table_id
       JOIN users u ON u.id = o.waiter_id
       WHERE o.branch_id = $1
         AND o.status = 'open'
         AND EXTRACT(EPOCH FROM (NOW() - o.created_at)) / 60 >= $2
         AND EXISTS (SELECT 1 FROM order_items oi WHERE oi.order_id = o.id AND oi.status IN ('received', 'preparing'))
       ORDER BY elapsed_minutes DESC`,
      [req.branchId, warnMins]
    );

    const topItemsRes = await query(
      `SELECT oi.item_name,
              SUM(oi.quantity)::int AS qty_sold,
              SUM(oi.unit_price * oi.quantity)::numeric(10,2) AS revenue
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       WHERE o.branch_id = $1 AND o.status != 'cancelled' AND oi.status != 'cancelled'
       GROUP BY oi.item_name
       ORDER BY revenue DESC
       LIMIT 6`,
      [req.branchId]
    );

    const categorySalesRes = await query(
      `SELECT mc.name AS category,
              COALESCE(SUM(oi.unit_price * oi.quantity), 0)::numeric(10,2) AS revenue,
              COALESCE(SUM(oi.quantity), 0)::int AS units
       FROM menu_categories mc
       LEFT JOIN menu_items mi ON mi.category_id = mc.id
       LEFT JOIN order_items oi ON oi.menu_item_id = mi.id AND oi.status != 'cancelled'
       LEFT JOIN orders o ON o.id = oi.order_id AND o.status != 'cancelled' AND o.branch_id = $1
       WHERE mc.branch_id = $1 AND mc.is_active = TRUE
       GROUP BY mc.name
       ORDER BY revenue DESC`,
      [req.branchId]
    );

    const hourlyRes = await query(
      `SELECT TO_CHAR(o.created_at, 'HH24:00') AS hour,
              COUNT(*)::int AS orders,
              COALESCE(SUM(o.total_amount), 0)::numeric(10,2) AS revenue
       FROM orders o
       WHERE o.branch_id = $1 AND o.status != 'cancelled' AND o.created_at >= NOW() - INTERVAL '24 hours'
       GROUP BY TO_CHAR(o.created_at, 'HH24:00')
       ORDER BY hour ASC`,
      [req.branchId]
    );

    const stationRes = await query(
      `SELECT oi.station,
              COUNT(*) FILTER (WHERE oi.status = 'received')::int AS queued,
              COUNT(*) FILTER (WHERE oi.status = 'preparing')::int AS preparing,
              COUNT(*) FILTER (WHERE oi.status = 'ready')::int AS ready,
              COUNT(*) FILTER (WHERE oi.status = 'completed')::int AS completed
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       WHERE o.branch_id = $1 AND oi.status != 'cancelled'
       GROUP BY oi.station`,
      [req.branchId]
    );

    res.json({
      kpis: {
        ...kpisRes.rows[0],
        revenue_today: Number(kpisRes.rows[0].revenue_today || 0),
        avg_order_value: Number(kpisRes.rows[0].avg_order_value || 0),
        delayed_orders: delayedRes.rows.length,
        warn_minutes: warnMins,
        crit_minutes: critMins,
      },
      kitchen: {
        ...prepStatsRes.rows[0],
        avg_prep_minutes: Number(prepStatsRes.rows[0].avg_prep_minutes || 0),
      },
      delayedOrders: delayedRes.rows,
      topItems: topItemsRes.rows.map((r) => ({ ...r, qty_sold: Number(r.qty_sold || 0), revenue: Number(r.revenue || 0) })),
      categorySales: categorySalesRes.rows.map((r) => ({ ...r, units: Number(r.units || 0), revenue: Number(r.revenue || 0) })),
      hourlySales: hourlyRes.rows.map((r) => ({ ...r, orders: Number(r.orders || 0), revenue: Number(r.revenue || 0) })),
      stationLoad: stationRes.rows.map((r) => ({
        ...r,
        queued: Number(r.queued || 0),
        preparing: Number(r.preparing || 0),
        ready: Number(r.ready || 0),
        completed: Number(r.completed || 0),
      })),
    });
  })
);

export default router;
