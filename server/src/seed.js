import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { query, transaction, initDb, closeDb } from './db.js';

export const DEFAULT_PERMISSIONS = {
  waiter: {
    can_create_order: true,
    can_cancel_order: false,
    can_manage_tables: true,
    can_edit_menu: false,
    can_toggle_availability: false,
    can_send_announcement: false,
    can_view_reports: false,
    can_manage_staff: false,
    can_manage_inventory: false,
  },
  kitchen: {
    can_create_order: false,
    can_cancel_order: true,
    can_manage_tables: false,
    can_edit_menu: false,
    can_toggle_availability: true,
    can_send_announcement: false,
    can_view_reports: false,
    can_manage_staff: false,
    can_manage_inventory: false,
  },
  manager: {
    can_create_order: true,
    can_cancel_order: true,
    can_manage_tables: true,
    can_edit_menu: true,
    can_toggle_availability: true,
    can_send_announcement: true,
    can_view_reports: true,
    can_manage_staff: true,
    can_manage_inventory: true,
  },
  admin: {
    can_create_order: true,
    can_cancel_order: true,
    can_manage_tables: true,
    can_edit_menu: true,
    can_toggle_availability: true,
    can_send_announcement: true,
    can_view_reports: true,
    can_manage_staff: true,
    can_manage_inventory: true,
  },
};

export async function runSeed() {
  await initDb();

  const existing = await query('SELECT COUNT(*)::int AS count FROM branches');
  if (Number(existing.rows[0].count) > 0) {
    console.log('[Seed] Database already seeded — skipping.');
    return;
  }

  console.log('[Seed] Populating initial restaurant data...');

  await transaction(async (tx) => {
    // 1. Branches
    const branchMain = await tx.query(
      `INSERT INTO branches (name, code, address, phone, timezone)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      ['Downtown Flagship', 'DT-01', '42 Mercer Street, Midtown District', '+1 (555) 234-8900', 'Asia/Kolkata']
    );
    const branchId = branchMain.rows[0].id;

    await tx.query(
      `INSERT INTO branches (name, code, address, phone, timezone)
       VALUES ($1, $2, $3, $4, $5)`,
      ['Harbor Terrace', 'HT-02', '118 Waterfront Promenade', '+1 (555) 234-8912', 'Asia/Kolkata']
    );

    // 2. Restaurant Settings
    await tx.query(
      `INSERT INTO restaurant_settings (branch_id, restaurant_name, tagline, currency_symbol, currency_code, tax_rate, delay_warning_minutes, delay_critical_minutes, sound_alerts_enabled, receipt_footer)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [branchId, 'TableSync Bistro', 'Precision Kitchen & Hospitality Operations', '₹', 'INR', 5.0, 15, 25, true, 'Thank you for dining with us. Service perfected by TableSync.']
    );

    // 3. Users (unique password per station, hashed with bcrypt)
    const stationHashes = {
      waiter: await bcrypt.hash('Waiter@2026', 10),
      kitchen: await bcrypt.hash('Kitchen@2026', 10),
      manager: await bcrypt.hash('Manager@2026', 10),
      admin: await bcrypt.hash('Admin@2026', 10),
    };
    const usersToCreate = [
      ['Elena Rostova', 'waiter@tablesync.local', 'waiter', 'ER', 'all', '+1 (555) 101-2001'],
      ['Marcus Chen', 'marcus@tablesync.local', 'waiter', 'MC', 'all', '+1 (555) 101-2002'],
      ['Chef Arjun Patel', 'kitchen@tablesync.local', 'kitchen', 'AP', 'hot_kitchen', '+1 (555) 101-2003'],
      ['Sofia Morales', 'sofia@tablesync.local', 'kitchen', 'SM', 'grill', '+1 (555) 101-2004'],
      ['David Kim', 'manager@tablesync.local', 'manager', 'DK', 'all', '+1 (555) 101-2005'],
      ['Vishnu', 'admin@tablesync.local', 'admin', 'V', 'all', '+1 (555) 101-2006'],
    ];

    const userIds = {};
    for (const [name, email, role, initials, station, phone] of usersToCreate) {
      const r = await tx.query(
        `INSERT INTO users (branch_id, name, email, password_hash, role, avatar_initials, station, phone, permissions)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb) RETURNING id`,
        [branchId, name, email, stationHashes[role], role, initials, station, phone, JSON.stringify(DEFAULT_PERMISSIONS[role])]
      );
      userIds[email] = r.rows[0].id;
    }

    const waiter1 = userIds['waiter@tablesync.local'];
    const waiter2 = userIds['marcus@tablesync.local'];
    const chef1 = userIds['kitchen@tablesync.local'];
    const manager1 = userIds['manager@tablesync.local'];

    // 4. Restaurant Tables (12 tables across 3 zones)
    const tablesData = [
      // Main Dining
      ['T1', 'Window Booth', 'Main Dining', 2, 0, 0, 'available', 0, waiter1, null],
      ['T2', 'Garden View', 'Main Dining', 4, 1, 0, 'in_progress', 4, waiter1, null],
      ['T3', 'Center Table', 'Main Dining', 4, 2, 0, 'ready', 3, waiter1, null],
      ['T4', 'Corner Booth', 'Main Dining', 6, 3, 0, 'occupied', 5, waiter2, null],
      ['T5', 'Chef Counter', 'Main Dining', 2, 0, 1, 'available', 0, waiter2, null],
      ['T6', 'Oak Four-Top', 'Main Dining', 4, 1, 1, 'reserved', 0, waiter1, 'Mr. & Mrs. Thompson'],
      // Terrace Patio
      ['T7', 'Patio Lounge', 'Terrace', 4, 2, 1, 'in_progress', 2, waiter2, null],
      ['T8', 'Lantern Table', 'Terrace', 4, 3, 1, 'available', 0, waiter2, null],
      ['T9', 'Sunset Duo', 'Terrace', 2, 0, 2, 'reserved', 0, waiter1, 'Aria Kapoor'],
      // Private Room
      ['T10', 'Olive Suite', 'Private Lounge', 8, 1, 2, 'in_progress', 6, waiter1, null],
      ['T11', 'Amber Table', 'Private Lounge', 6, 2, 2, 'available', 0, waiter2, null],
      ['T12', 'VIP Salon', 'Private Lounge', 10, 3, 2, 'available', 0, manager1, null],
    ];

    const tableIds = {};
    for (const [num, label, zone, cap, px, py, status, guests, wid, reservedFor] of tablesData) {
      const qrToken = `qr_${crypto.randomBytes(8).toString('hex')}`;
      const r = await tx.query(
        `INSERT INTO restaurant_tables (branch_id, table_number, label, zone, capacity, pos_x, pos_y, status, guest_count, assigned_waiter_id, reserved_for, reserved_at, qr_token)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) RETURNING id`,
        [
          branchId, num, label, zone, cap, px, py, status, guests, wid,
          reservedFor,
          reservedFor ? new Date(Date.now() + 45 * 60000).toISOString() : null,
          qrToken,
        ]
      );
      tableIds[num] = r.rows[0].id;
    }

    // 5. Menu Categories
    const categoriesData = [
      ['Starters', 'Small plates and artisanal appetizers to share', 'cold_prep', 1],
      ['Salads & Bowls', 'Seasonal crisp greens and wholesome bowls', 'cold_prep', 2],
      ['Artisan Mains', 'Signature pasta, wood-fired pizza, and heritage curries', 'hot_kitchen', 3],
      ['From the Grill', 'Char-grilled seafood and prime cuts', 'grill', 4],
      ['Desserts', 'Handcrafted house sweets and espresso pairings', 'pastry', 5],
      ['Beverages', 'Craft mocktails, coffees, and table refreshers', 'bar', 6],
    ];

    const catIds = {};
    for (const [name, desc, station, sortOrder] of categoriesData) {
      const r = await tx.query(
        `INSERT INTO menu_categories (branch_id, name, description, station, sort_order)
         VALUES ($1, $2, $3, $4, $5) RETURNING id`,
        [branchId, name, desc, station, sortOrder]
      );
      catIds[name] = r.rows[0].id;
    }

    // 6. Menu Items (15 real dishes in INR ₹ mapped to crisp generated local photography)
    const menuItemsData = [
      ['Starters', 'Truffle Burrata Bruschetta', 'Grilled sourdough layered with creamy burrata, heirloom tomatoes, basil oil, and shaved black truffle.', 290.00, '/images/starter.jpg', 9, ['vegetarian', 'signature'], 'cold_prep', true],
      ['Starters', 'Crispy Calamari Rings', 'Lightly dusted calamari served with smoked paprika aioli and charred lemon wedge.', 300.00, '/images/starter.jpg', 10, ['seafood'], 'hot_kitchen', true],
      ['Salads & Bowls', 'Charred Caesar Salad', 'Baby romaine, aged parmesan shavings, garlic herb croutons, and classic dressing.', 260.00, '/images/salad.jpg', 7, ['vegetarian'], 'cold_prep', true],
      ['Salads & Bowls', 'Harvest Quinoa Bowl', 'Roasted squash, avocado, toasted pepitas, baby kale, and citrus tahini drizzle.', 280.00, '/images/salad.jpg', 8, ['vegan', 'gluten-free'], 'cold_prep', true],
      ['Artisan Mains', 'Wild Mushroom Tagliatelle', 'Fresh egg ribbon pasta tossed in roasted porcini cream, thyme, and aged grana padano.', 430.00, '/images/pasta.jpg', 14, ['vegetarian', 'signature'], 'hot_kitchen', true],
      ['Artisan Mains', 'Wood-Fired Margherita', 'San Marzano tomatoes, fior di latte mozzarella, sweet basil, blistered sourdough crust.', 360.00, '/images/pizza.jpg', 12, ['vegetarian'], 'hot_kitchen', true],
      ['Artisan Mains', 'Butter Chicken Masala', 'Charred chicken simmered in velvety tomato-fenugreek gravy with garlic butter naan.', 440.00, '/images/curry.jpg', 15, ['spicy', 'signature'], 'hot_kitchen', true],
      ['Artisan Mains', 'Royal Dum Biryani', 'Fragrant aged basmati layered with caramelized onions, saffron, mint, and cooling raita.', 410.00, '/images/biryani.jpg', 16, ['spicy', 'gluten-free'], 'hot_kitchen', true],
      ['Artisan Mains', 'Truffle Paneer Tikka Masala', 'Char-grilled cottage cheese cubes in spiced makhani sauce with jeera pulao.', 390.00, '/images/curry.jpg', 14, ['vegetarian', 'spicy'], 'hot_kitchen', false],
      ['From the Grill', 'Herb-Crusted Atlantic Salmon', 'Pan-seared salmon fillet with charred asparagus, baby potatoes, and saffron emulsion.', 560.00, '/images/grill.jpg', 16, ['seafood', 'gluten-free', 'signature'], 'grill', true],
      ['From the Grill', 'Smoked Pepper Ribeye', 'Prime 10oz ribeye finished with rosemary butter and roasted garlic jus.', 680.00, '/images/grill.jpg', 18, ['gluten-free'], 'grill', true],
      ['Desserts', 'Classic Espresso Tiramisu', 'Savoiardi soaked in single-origin espresso with mascarpone cream and dark cocoa.', 210.00, '/images/dessert.jpg', 5, ['vegetarian', 'signature'], 'pastry', true],
      ['Desserts', 'Warm Molten Lava Cake', 'Rich dark chocolate cake paired with Madagascar vanilla bean gelato.', 230.00, '/images/dessert.jpg', 9, ['vegetarian'], 'pastry', true],
      ['Beverages', 'Citrus Rosemary Spritz', 'Blood orange reduction, fresh rosemary sprig, tonic water, and crushed crystal ice.', 170.00, '/images/drink.jpg', 4, ['vegan', 'gluten-free'], 'bar', true],
      ['Beverages', 'Artisan Cold Brew Tonic', '18-hour single-origin cold brew layered over chilled elderflower tonic.', 150.00, '/images/drink.jpg', 3, ['vegan'], 'bar', true],
    ];

    const itemMap = {};
    let sortIdx = 1;
    for (const [catName, name, desc, price, imageUrl, prep, tags, station, available] of menuItemsData) {
      const r = await tx.query(
        `INSERT INTO menu_items (branch_id, category_id, name, description, price, image_url, prep_time_minutes, dietary_tags, station, is_available, unavailable_reason, sort_order)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10, $11, $12) RETURNING id, name, price, station`,
        [
          branchId, catIds[catName], name, desc, price, imageUrl, prep,
          JSON.stringify(tags), station, available,
          available ? '' : 'Fresh paneer batch arriving at 6:00 PM',
          sortIdx++,
        ]
      );
      itemMap[name] = r.rows[0];
    }

    // 7. Helper to create seeded orders cleanly
    const makeOrder = async ({ code, tableNum, waiterId, status, priority, guests, minutesAgo, items, notes = '' }) => {
      const createdAt = new Date(Date.now() - minutesAgo * 60000).toISOString();
      const subtotal = items.reduce((s, it) => s + Number(itemMap[it.name].price) * it.qty, 0);
      const taxRate = 5.0;
      const taxAmount = Number((subtotal * taxRate / 100).toFixed(2));
      const totalAmount = Number((subtotal + taxAmount).toFixed(2));
      const completedAt = status === 'completed' ? new Date(Date.now() - Math.max(2, minutesAgo - 22) * 60000).toISOString() : null;

      const ordRes = await tx.query(
        `INSERT INTO orders (order_code, branch_id, table_id, waiter_id, status, priority, guest_count, notes, subtotal, tax_rate, tax_amount, total_amount, payment_status, created_at, updated_at, completed_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $14, $15) RETURNING id`,
        [
          code, branchId, tableIds[tableNum], waiterId, status, priority, guests, notes,
          subtotal, taxRate, taxAmount, totalAmount,
          status === 'completed' ? 'paid' : 'unpaid',
          createdAt, completedAt,
        ]
      );
      const orderId = ordRes.rows[0].id;

      for (const it of items) {
        const meta = itemMap[it.name];
        const prepAt = ['preparing', 'ready', 'completed'].includes(it.status) ? new Date(Date.now() - Math.max(1, minutesAgo - 3) * 60000).toISOString() : null;
        const rdyAt = ['ready', 'completed'].includes(it.status) ? new Date(Date.now() - Math.max(1, minutesAgo - 11) * 60000).toISOString() : null;
        const cmpAt = it.status === 'completed' ? completedAt : null;

        await tx.query(
          `INSERT INTO order_items (order_id, menu_item_id, item_name, unit_price, quantity, seat_label, special_instructions, station, status, prepared_by, received_at, preparing_at, ready_at, completed_at, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $11, $11)`,
          [
            orderId, meta.id, meta.name, meta.price, it.qty, it.seat || 'Shared',
            it.note || '', meta.station, it.status,
            it.status !== 'received' ? chef1 : null,
            createdAt, prepAt, rdyAt, cmpAt,
          ]
        );
      }

      await tx.query(
        `INSERT INTO order_events (order_id, actor_id, actor_name, event_type, payload, created_at)
         VALUES ($1, $2, $3, $4, $5::jsonb, $6)`,
        [orderId, waiterId, waiterId === waiter1 ? 'Elena Rostova' : 'Marcus Chen', 'order_created', JSON.stringify({ table: tableNum, itemCount: items.length }), createdAt]
      );

      return orderId;
    };

    // Active orders matching table statuses
    const o1 = await makeOrder({
      code: 'ORD-1041', tableNum: 'T2', waiterId: waiter1, status: 'open', priority: 'high', guests: 4, minutesAgo: 18,
      notes: 'Anniversary couple — please plate neatly',
      items: [
        { name: 'Wild Mushroom Tagliatelle', qty: 2, seat: 'Seat 1 & 2', note: 'Extra parmesan, no black pepper', status: 'preparing' },
        { name: 'Butter Chicken Masala', qty: 1, seat: 'Seat 3', note: 'Medium spice', status: 'preparing' },
        { name: 'Citrus Rosemary Spritz', qty: 2, seat: 'Shared', note: 'Less ice', status: 'completed' },
      ],
    });

    await makeOrder({
      code: 'ORD-1042', tableNum: 'T3', waiterId: waiter1, status: 'open', priority: 'normal', guests: 3, minutesAgo: 11,
      items: [
        { name: 'Herb-Crusted Atlantic Salmon', qty: 1, seat: 'Seat 1', note: 'Well done asparagus', status: 'ready' },
        { name: 'Wood-Fired Margherita', qty: 1, seat: 'Seat 2', note: 'Extra fresh basil', status: 'ready' },
        { name: 'Charred Caesar Salad', qty: 1, seat: 'Seat 3', note: 'Dressing on side', status: 'completed' },
      ],
    });

    await makeOrder({
      code: 'ORD-1043', tableNum: 'T7', waiterId: waiter2, status: 'open', priority: 'normal', guests: 2, minutesAgo: 4,
      items: [
        { name: 'Truffle Burrata Bruschetta', qty: 1, seat: 'Shared', note: '', status: 'received' },
        { name: 'Royal Dum Biryani', qty: 1, seat: 'Seat 1', note: 'Extra raita please', status: 'received' },
        { name: 'Classic Espresso Tiramisu', qty: 1, seat: 'Shared', note: 'Hold until mains cleared', status: 'received' },
      ],
    });

    await makeOrder({
      code: 'ORD-1044', tableNum: 'T10', waiterId: waiter1, status: 'open', priority: 'urgent', guests: 6, minutesAgo: 27,
      notes: 'Corporate lunch — tight 45m window',
      items: [
        { name: 'Smoked Pepper Ribeye', qty: 2, seat: 'Seat 1 & 4', note: 'Medium rare', status: 'preparing' },
        { name: 'Butter Chicken Masala', qty: 2, seat: 'Seat 2 & 3', note: 'Mild spice', status: 'preparing' },
        { name: 'Crispy Calamari Rings', qty: 2, seat: 'Shared', note: 'Allergy note: no sesame', status: 'completed' },
      ],
    });

    // Completed orders today for realistic live analytics & history
    const completedSpecs = [
      { code: 'ORD-1035', tableNum: 'T1', waiterId: waiter1, mins: 185, guests: 2, items: [{ name: 'Truffle Burrata Bruschetta', qty: 1, status: 'completed' }, { name: 'Herb-Crusted Atlantic Salmon', qty: 2, status: 'completed' }, { name: 'Citrus Rosemary Spritz', qty: 2, status: 'completed' }] },
      { code: 'ORD-1036', tableNum: 'T5', waiterId: waiter2, mins: 145, guests: 2, items: [{ name: 'Charred Caesar Salad', qty: 1, status: 'completed' }, { name: 'Wood-Fired Margherita', qty: 1, status: 'completed' }, { name: 'Artisan Cold Brew Tonic', qty: 2, status: 'completed' }] },
      { code: 'ORD-1037', tableNum: 'T8', waiterId: waiter2, mins: 112, guests: 4, items: [{ name: 'Royal Dum Biryani', qty: 2, status: 'completed' }, { name: 'Butter Chicken Masala', qty: 2, status: 'completed' }, { name: 'Classic Espresso Tiramisu', qty: 2, status: 'completed' }] },
      { code: 'ORD-1038', tableNum: 'T11', waiterId: waiter2, mins: 84, guests: 3, items: [{ name: 'Smoked Pepper Ribeye', qty: 2, status: 'completed' }, { name: 'Wild Mushroom Tagliatelle', qty: 1, status: 'completed' }, { name: 'Warm Molten Lava Cake', qty: 2, status: 'completed' }] },
      { code: 'ORD-1039', tableNum: 'T4', waiterId: waiter1, mins: 58, guests: 4, items: [{ name: 'Harvest Quinoa Bowl', qty: 2, status: 'completed' }, { name: 'Crispy Calamari Rings', qty: 2, status: 'completed' }, { name: 'Citrus Rosemary Spritz', qty: 3, status: 'completed' }] },
      { code: 'ORD-1040', tableNum: 'T12', waiterId: waiter1, mins: 38, guests: 5, items: [{ name: 'Herb-Crusted Atlantic Salmon', qty: 2, status: 'completed' }, { name: 'Royal Dum Biryani', qty: 2, status: 'completed' }, { name: 'Classic Espresso Tiramisu', qty: 3, status: 'completed' }] },
    ];
    for (const s of completedSpecs) {
      await makeOrder({
        code: s.code, tableNum: s.tableNum, waiterId: s.waiterId,
        status: 'completed', priority: 'normal', guests: s.guests, minutesAgo: s.mins, items: s.items,
      });
    }

    // 8. Service Requests
    await tx.query(
      `INSERT INTO service_requests (branch_id, table_id, requested_by, request_type, priority, message, status)
       VALUES ($1, $2, $3, 'water', 'normal', 'Still chilled carafe for 4 guests', 'open'),
              ($1, $4, $5, 'assistance', 'urgent', 'Guest asked for allergy confirmation from manager', 'open')`,
      [branchId, tableIds['T4'], waiter2, tableIds['T10'], waiter1]
    );

    // 9. Notifications
    await tx.query(
      `INSERT INTO notifications (branch_id, recipient_user_id, recipient_role, type, severity, title, message, entity_type, entity_id)
       VALUES ($1, $2, 'waiter', 'item_ready', 'success', 'Table T3 — Dishes Ready!', 'Herb-Crusted Atlantic Salmon & Wood-Fired Margherita are ready at the pass.', 'table', $3),
              ($1, NULL, 'manager', 'delayed_order', 'urgent', 'Order ORD-1044 Delayed (27m)', 'Table T10 corporate lunch order has exceeded the 25-minute critical SLA.', 'order', $4),
              ($1, NULL, 'waiter', 'item_unavailable', 'warning', '86 Alert: Truffle Paneer Tikka Masala', 'Marked unavailable by kitchen — Fresh paneer batch arriving at 6:00 PM.', 'menu_item', $5)`,
      [branchId, waiter1, tableIds['T3'], o1, itemMap['Truffle Paneer Tikka Masala'].id]
    );

    // 10. Announcements
    await tx.query(
      `INSERT INTO announcements (branch_id, created_by, target_role, title, message, priority)
       VALUES ($1, $2, 'all', 'Evening Rush Briefing', 'VIP party of 6 at T10 has a 45-minute lunch window. Prioritize pass pickup and confirm allergy tags before serving.', 'important')`,
      [branchId, manager1]
    );

    // 11. Complaints
    await tx.query(
      `INSERT INTO complaints (branch_id, table_id, order_id, customer_name, severity, category, description, status, reported_by, assigned_to)
       VALUES ($1, $2, $3, 'Daniel Brooks', 'medium', 'Wait Time', 'Main course took slightly longer than expected during peak seating.', 'open', $4, $5)`,
      [branchId, tableIds['T2'], o1, waiter1, manager1]
    );

    // 12. Inventory Items
    const invItems = [
      ['Atlantic Salmon Fillet', 'INV-101', 'Seafood', 'kg', 14.5, 6, 18.50, 'OceanFresh Imports'],
      ['Aged Basmati Rice', 'INV-102', 'Grains', 'kg', 32.0, 10, 3.20, 'Heritage Spices Co.'],
      ['San Marzano Tomatoes', 'INV-103', 'Pantry', 'cans', 8.0, 12, 4.10, 'Bella Italia Wholesale'],
      ['Fresh Burrata Balls', 'INV-104', 'Dairy', 'pcs', 4.0, 10, 3.80, 'Artisan Creamery'],
      ['Prime Ribeye Cuts', 'INV-105', 'Meat', 'pcs', 12.0, 6, 16.00, 'Valley Ranch Meats'],
      ['Black Truffle Oil', 'INV-106', 'Specialty', 'bottles', 3.0, 4, 24.00, 'Gourmet Pantry'],
      ['Espresso Beans (Single Origin)', 'INV-107', 'Beverages', 'kg', 7.5, 4, 19.00, 'RoastCraft'],
      ['Cottage Cheese (Paneer)', 'INV-108', 'Dairy', 'kg', 0.5, 5, 7.20, 'Artisan Creamery'],
    ];
    for (const [name, sku, cat, unit, qty, reorder, cost, supplier] of invItems) {
      await tx.query(
        `INSERT INTO inventory_items (branch_id, name, sku, category, unit, quantity, reorder_level, unit_cost, supplier, last_restocked_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW() - INTERVAL '2 days')`,
        [branchId, name, sku, cat, unit, qty, reorder, cost, supplier]
      );
    }
  });

  console.log('[Seed] Done! Unique station passwords configured (see README.md).');
}

// Allow direct invocation: `node src/seed.js`
if (process.argv[1] && process.argv[1].endsWith('seed.js')) {
  runSeed()
    .then(() => closeDb())
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('[Seed] Failed:', err);
      process.exit(1);
    });
}
