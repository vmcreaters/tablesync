import { query, transaction, initDb, closeDb } from '../db.js';

const RATE = 20; // Converts sample bistro prices ($14.50 -> ₹290, $22 -> ₹440, $34 -> ₹680)

async function convertToInr() {
  await initDb();

  const settingsRes = await query('SELECT branch_id, currency_code, currency_symbol FROM restaurant_settings');
  const alreadyInr = settingsRes.rows.length > 0 && settingsRes.rows.every((r) => r.currency_code === 'INR');

  if (alreadyInr) {
    console.log('[INR] Database is already configured in INR (₹) — skipping price conversion.');
    return;
  }

  await transaction(async (tx) => {
    await tx.query(
      `UPDATE restaurant_settings
       SET currency_symbol = '₹',
           currency_code = 'INR',
           updated_at = NOW()`
    );

    await tx.query(`UPDATE menu_items SET price = ROUND(price * $1, 2)`, [RATE]);
    await tx.query(`UPDATE order_items SET unit_price = ROUND(unit_price * $1, 2)`, [RATE]);
    await tx.query(
      `UPDATE orders
       SET subtotal = ROUND(subtotal * $1, 2),
           tax_amount = ROUND(tax_amount * $1, 2),
           total_amount = ROUND(total_amount * $1, 2)`,
      [RATE]
    );
    await tx.query(`UPDATE inventory_items SET unit_cost = ROUND(unit_cost * $1, 2)`, [RATE]);
  });

  const sample = await query('SELECT name, price FROM menu_items ORDER BY id ASC LIMIT 5');
  console.log('[INR] Converted all prices & totals to Indian Rupees (₹ / INR):');
  for (const s of sample.rows) console.log(`  - ${s.name}: ₹${s.price}`);
}

convertToInr()
  .then(() => closeDb())
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('[INR] Failed:', err);
    process.exit(1);
  });
