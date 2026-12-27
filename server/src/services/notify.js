import { query } from '../db.js';
import { emitToBranch, emitToRole, emitToUser } from '../socket.js';

export async function createNotification({
  branchId,
  recipientUserId = null,
  recipientRole = null,
  type,
  severity = 'info',
  title,
  message,
  entityType = null,
  entityId = null,
}) {
  // Check branch notification config toggle if present
  try {
    const cfgRes = await query(
      'SELECT notification_config FROM restaurant_settings WHERE branch_id = $1',
      [branchId]
    );
    const notifCfg = cfgRes.rows[0]?.notification_config || {};
    if (notifCfg[type] === false) {
      return null;
    }
  } catch {
    // Continue if settings lookup fails
  }

  const res = await query(
    `INSERT INTO notifications (branch_id, recipient_user_id, recipient_role, type, severity, title, message, entity_type, entity_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     RETURNING *`,
    [branchId, recipientUserId, recipientRole, type, severity, title, message, entityType, entityId]
  );

  const notification = res.rows[0];

  if (recipientUserId) {
    emitToUser(recipientUserId, 'notification:new', notification);
    // Also mirror important alerts to managers/admins
    if (['item_ready', 'delayed_order', 'order_cancelled', 'service_request'].includes(type)) {
      emitToRole(branchId, 'manager', 'notification:new', notification);
      emitToRole(branchId, 'admin', 'notification:new', notification);
    }
  } else if (recipientRole) {
    emitToRole(branchId, recipientRole, 'notification:new', notification);
    if (recipientRole !== 'admin') {
      emitToRole(branchId, 'admin', 'notification:new', notification);
    }
    if (['service_request', 'delayed_order', 'complaint', 'low_stock', 'order_cancelled'].includes(type) && recipientRole !== 'manager') {
      emitToRole(branchId, 'manager', 'notification:new', notification);
    }
  } else {
    emitToBranch(branchId, 'notification:new', notification);
  }

  return notification;
}
