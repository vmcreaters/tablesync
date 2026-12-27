import { Router } from 'express';
import { z } from 'zod';
import { query } from '../db.js';
import { asyncHandler, requireAuth, requireRole } from '../middleware/auth.js';
import { emitToBranch, emitToRole } from '../socket.js';
import { createNotification } from '../services/notify.js';

const router = Router();

const createSchema = z.object({
  title: z.string().trim().min(2).max(160),
  message: z.string().trim().min(2).max(1000),
  target_role: z.enum(['all', 'waiter', 'kitchen', 'manager', 'admin']).optional().default('all'),
  priority: z.enum(['normal', 'important', 'urgent']).optional().default('normal'),
});

router.get(
  '/',
  requireAuth,
  asyncHandler(async (req, res) => {
    const isAdminOrManager = ['admin', 'manager'].includes(req.user.role);
    const result = await query(
      `SELECT a.*, u.name AS author_name, u.role AS author_role
       FROM announcements a
       JOIN users u ON u.id = a.created_by
       WHERE a.branch_id = $1
         ${isAdminOrManager ? '' : `AND (a.target_role = 'all' OR a.target_role = $2)`}
       ORDER BY a.created_at DESC
       LIMIT 30`,
      isAdminOrManager ? [req.branchId] : [req.branchId, req.user.role]
    );
    res.json({ announcements: result.rows });
  })
);

router.post(
  '/',
  requireAuth,
  requireRole('manager', 'admin'),
  asyncHandler(async (req, res) => {
    const data = createSchema.parse(req.body);
    const inserted = await query(
      `INSERT INTO announcements (branch_id, created_by, target_role, title, message, priority)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [req.branchId, req.user.id, data.target_role, data.title, data.message, data.priority]
    );

    const announcement = {
      ...inserted.rows[0],
      author_name: req.user.name,
      author_role: req.user.role,
    };

    if (data.target_role === 'all') {
      emitToBranch(req.branchId, 'announcement:created', announcement);
    } else {
      emitToRole(req.branchId, data.target_role, 'announcement:created', announcement);
      emitToRole(req.branchId, 'manager', 'announcement:created', announcement);
      emitToRole(req.branchId, 'admin', 'announcement:created', announcement);
    }

    await createNotification({
      branchId: req.branchId,
      recipientRole: data.target_role === 'all' ? null : data.target_role,
      type: 'announcement',
      severity: data.priority === 'urgent' ? 'urgent' : data.priority === 'important' ? 'warning' : 'info',
      title: `Announcement: ${data.title}`,
      message: `${req.user.name}: ${data.message}`,
      entityType: 'announcement',
      entityId: announcement.id,
    });

    res.status(201).json({ announcement });
  })
);

export default router;
