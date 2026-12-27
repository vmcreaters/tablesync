import bcrypt from 'bcryptjs';
import { query, closeDb, initDb } from '../db.js';

export const STATION_PASSWORDS = {
  waiter: 'Waiter@2026',
  kitchen: 'Kitchen@2026',
  manager: 'Manager@2026',
  admin: 'Admin@2026',
};

async function applyStationPasswords() {
  await initDb();
  const usersRes = await query('SELECT id, name, email, role FROM users ORDER BY id ASC');
  for (const user of usersRes.rows) {
    const newPass = STATION_PASSWORDS[user.role];
    if (!newPass) continue;
    const hash = await bcrypt.hash(newPass, 10);
    await query('UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2', [hash, user.id]);
    console.log(`[Passwords] Updated ${user.role.toUpperCase()} — ${user.email}`);
  }
  console.log('[Passwords] All station passwords updated cleanly.');
}

applyStationPasswords()
  .then(() => closeDb())
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('[Passwords] Failed:', err);
    process.exit(1);
  });
