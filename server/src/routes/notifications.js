import { Router } from 'express';
import { query } from '../db.js';
import { asyncHandler, requireAuth, requireRole } from '../middleware/auth.js';
import { emitToUser } from '../socket.js';
import { sendPeriodicReminderForBranch } from '../services/tableSync.js';

const router = Router();

router.get(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const isAdminOrManager = ['admin', 'manager'].includes(req.user.role);
    const params = [req.branchId, req.user.id, req.user.role];

    const result = await query(
      `SELECT n.*, u.name AS acknowledged_by_name
       FROM notifications n
       LEFT JOIN users u ON u.id = n.acknowledged_by
       WHERE n.branch_id = $1
         AND (
           ${isAdminOrManager ? 'TRUE' : '(n.recipient_user_id = $2 OR (n.recipient_user_id IS NULL AND (n.recipient_role = $3 OR n.recipient_role IS NULL)))'}
         )
       ORDER BY n.created_at DESC
       LIMIT 60`,
      isAdminOrManager ? [req.branchId] : params
    );

    const unreadCount = result.rows.filter((r) => !r.acknowledged_at).length;
    res.json({ notifications: result.rows, unreadCount });
  })
);

router.patch(
  '/:id/acknowledge',
  requireAuth,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const updated = await query(
      `UPDATE notifications
       SET is_read = TRUE,
           acknowledged_by = COALESCE(acknowledged_by, $1),
           acknowledged_at = COALESCE(acknowledged_at, NOW())
       WHERE id = $2 AND branch_id = $3
       RETURNING *`,
      [req.user.id, id, req.branchId]
    );
    if (!updated.rows.length) return res.status(404).json({ error: 'Notification not found' });
    emitToUser(req.user.id, 'notification:acknowledged', updated.rows[0]);
    res.json({ notification: updated.rows[0] });
  })
);

router.post(
  '/acknowledge-all',
  requireAuth,
  asyncHandler(async (req, res) => {
    const isAdminOrManager = ['admin', 'manager'].includes(req.user.role);
    if (isAdminOrManager) {
      await query(
        `UPDATE notifications
         SET is_read = TRUE, acknowledged_by = COALESCE(acknowledged_by, $1), acknowledged_at = COALESCE(acknowledged_at, NOW())
         WHERE branch_id = $2 AND acknowledged_at IS NULL`,
        [req.user.id, req.branchId]
      );
    } else {
      await query(
        `UPDATE notifications
         SET is_read = TRUE, acknowledged_by = COALESCE(acknowledged_by, $1), acknowledged_at = COALESCE(acknowledged_at, NOW())
         WHERE branch_id = $2 AND acknowledged_at IS NULL
           AND (recipient_user_id = $1 OR (recipient_user_id IS NULL AND (recipient_role = $3 OR recipient_role IS NULL)))`,
        [req.user.id, req.branchId, req.user.role]
      );
    }
    res.json({ ok: true });
  })
);

router.post(
  '/send-reminder',
  requireAuth,
  requireRole('manager', 'admin'),
  asyncHandler(async (req, res) => {
    const notification = await sendPeriodicReminderForBranch(req.branchId);
    res.json({ ok: true, notification });
  })
);

export default router;
