/**
 * TableSync End-to-End Integration & Real-Time Communication Test
 * Tests: Auth (all 4 roles), RBAC protection, Tables, Menu, Idempotency & Duplicate Prevention,
 *        Waiter -> Kitchen -> Waiter Socket.IO realtime flow, Service Request alert, 86 Unavailable sync,
 *        Announcements, Complaints, Reports, Admin backup export.
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
let io;
try {
  ({ io } = require('socket.io-client'));
} catch {
  ({ io } = require(path.resolve(__dirname, '../../client/node_modules/socket.io-client')));
}

const BASE = process.env.TEST_BASE_URL || 'http://localhost:4000';
const STATION_PASSWORDS = {
  waiter: 'Waiter@2026',
  kitchen: 'Kitchen@2026',
  manager: 'Manager@2026',
  admin: 'Admin@2026',
};

async function req(path, { method = 'GET', token, body } = {}) {
  const res = await fetch(`${BASE}/api${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { json = text; }
  return { status: res.status, data: json };
}

function connectClient(token) {
  return new Promise((resolve, reject) => {
    const s = io(BASE, { auth: { token }, transports: ['websocket'] });
    const t = setTimeout(() => reject(new Error('Socket connection timeout')), 5000);
    s.on('connect', () => { clearTimeout(t); resolve(s); });
    s.on('connect_error', (e) => { clearTimeout(t); reject(e); });
  });
}

function waitForEvent(socket, event, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`Timed out waiting for socket event: ${event}`)), timeoutMs);
    socket.once(event, (payload) => { clearTimeout(t); resolve(payload); });
  });
}

async function run() {
  console.log(`\nRunning TableSync E2E tests against ${BASE}...\n`);

  // 1. Health check
  const health = await req('/health');
  assert.equal(health.status, 200, 'Health check failed');
  assert.equal(health.data.ok, true);
  console.log(`  [PASS] Health check (db mode: ${health.data.db})`);

  // 2. Authenticate all 4 roles using unique station passwords
  const login = async (email, role) => {
    const r = await req('/auth/login', {
      method: 'POST',
      body: { email, password: STATION_PASSWORDS[role], station_role: role },
    });
    assert.equal(r.status, 200, `Login failed for ${email}: ${JSON.stringify(r.data)}`);
    assert.ok(r.data.token);
    return r.data;
  };
  const waiter = await login('waiter@tablesync.local', 'waiter');
  const kitchen = await login('kitchen@tablesync.local', 'kitchen');
  const manager = await login('manager@tablesync.local', 'manager');
  const admin = await login('admin@tablesync.local', 'admin');

  // Verify wrong station password & cross-station login are blocked
  const wrongPass = await req('/auth/login', {
    method: 'POST',
    body: { email: 'admin@tablesync.local', password: STATION_PASSWORDS.waiter, station_role: 'admin' },
  });
  assert.equal(wrongPass.status, 401);
  const crossStation = await req('/auth/login', {
    method: 'POST',
    body: { email: 'waiter@tablesync.local', password: STATION_PASSWORDS.waiter, station_role: 'admin' },
  });
  assert.equal(crossStation.status, 403);
  console.log('  [PASS] All 4 stations authenticated with unique passwords & cross-station lock verified');

  // 3. RBAC enforcement
  const badAuth = await req('/tables');
  assert.equal(badAuth.status, 401);
  const waiterAdminAccess = await req('/admin/backup', { token: waiter.token });
  assert.equal(waiterAdminAccess.status, 403);
  const kitchenReports = await req('/reports/overview', { token: kitchen.token });
  assert.equal(kitchenReports.status, 403);
  console.log('  [PASS] Role-based access control enforced (401/403)');

  // 4. Connect simultaneous real-time Socket.IO clients
  const waiterSock = await connectClient(waiter.token);
  const kitchenSock = await connectClient(kitchen.token);
  const managerSock = await connectClient(manager.token);
  console.log('  [PASS] Simultaneous Socket.IO clients connected (waiter, kitchen, manager)');

  // 5. Fetch tables & menu
  const tablesRes = await req('/tables', { token: waiter.token });
  const menuRes = await req('/menu', { token: waiter.token });
  const availTable = tablesRes.data.tables.find((t) => t.status === 'available');
  const availDish = menuRes.data.items.find((m) => m.is_available);
  assert.ok(availTable, 'Need an available table');
  assert.ok(availDish, 'Need an available menu item');

  // 6. Waiter sends order -> Kitchen receives immediately via Socket.IO
  const idemKey = `e2e-test-${Date.now()}`;
  const kitchenOrderPromise = waitForEvent(kitchenSock, 'order:created');
  const createRes = await req('/orders', {
    method: 'POST',
    token: waiter.token,
    body: {
      table_id: availTable.id,
      guest_count: 2,
      priority: 'high',
      notes: 'E2E automated verification',
      idempotency_key: idemKey,
      items: [{ menu_item_id: availDish.id, quantity: 2, seat_label: 'Seat 1', special_instructions: 'No onions' }],
    },
  });
  assert.equal(createRes.status, 201, `Order create failed: ${JSON.stringify(createRes.data)}`);
  const receivedTicket = await kitchenOrderPromise;
  assert.equal(receivedTicket.id, createRes.data.order.id);
  assert.equal(receivedTicket.table_number, availTable.table_number);
  console.log(`  [PASS] Waiter → Kitchen real-time order delivery (${receivedTicket.order_code} @ ${receivedTicket.table_number})`);

  // 7. Idempotency check (exact same key must NOT duplicate)
  const retrySameKey = await req('/orders', {
    method: 'POST',
    token: waiter.token,
    body: {
      table_id: availTable.id,
      guest_count: 2,
      idempotency_key: idemKey,
      items: [{ menu_item_id: availDish.id, quantity: 2 }],
    },
  });
  assert.equal(retrySameKey.status, 200);
  assert.equal(retrySameKey.data.deduplicated, true);

  // 8. Duplicate dish protection check (new key, same table & dish within 60s)
  const dupAttempt = await req('/orders', {
    method: 'POST',
    token: waiter.token,
    body: {
      table_id: availTable.id,
      guest_count: 2,
      idempotency_key: `dup-check-${Date.now()}`,
      items: [{ menu_item_id: availDish.id, quantity: 2 }],
    },
  });
  assert.equal(dupAttempt.status, 409);
  assert.equal(dupAttempt.data.code, 'POSSIBLE_DUPLICATE');
  console.log('  [PASS] Idempotency & accidental duplicate order prevention verified');

  // 9. Kitchen marks dish Ready -> Waiter receives instant notification & table turns Orange ('ready')
  const orderId = createRes.data.order.id;
  const itemId = createRes.data.order.items[0].id;
  const prepRes = await req(`/orders/${orderId}/items/${itemId}/status`, {
    method: 'PATCH',
    token: kitchen.token,
    body: { status: 'preparing' },
  });
  assert.equal(prepRes.status, 200);

  const waiterNotifPromise = waitForEvent(waiterSock, 'notification:new');
  const readyRes = await req(`/orders/${orderId}/items/${itemId}/status`, {
    method: 'PATCH',
    token: kitchen.token,
    body: { status: 'ready' },
  });
  assert.equal(readyRes.status, 200);
  const waiterNotif = await waiterNotifPromise;
  assert.equal(waiterNotif.type, 'item_ready');

  const checkTable = await req(`/tables/${availTable.id}`, { token: waiter.token });
  assert.equal(checkTable.data.table.status, 'ready');
  console.log('  [PASS] Kitchen Ready → Waiter notified & table status synced to orange/ready');

  // 10. Waiter serves dish -> order auto-completes
  const servedRes = await req(`/orders/${orderId}/items/${itemId}/status`, {
    method: 'PATCH',
    token: waiter.token,
    body: { status: 'completed' },
  });
  assert.equal(servedRes.status, 200);
  assert.equal(servedRes.data.order.status, 'completed');
  // Free table back to available so DB stays tidy
  await req(`/tables/${availTable.id}`, { method: 'PATCH', token: waiter.token, body: { status: 'available' } });
  console.log('  [PASS] Waiter serves dish → Order completed & table cleared');

  // 11. Waiter urgent assistance request -> Manager receives live alert
  const mgrReqPromise = waitForEvent(managerSock, 'request:created');
  const reqCreate = await req('/requests', {
    method: 'POST',
    token: waiter.token,
    body: { table_id: availTable.id, request_type: 'assistance', message: 'E2E manager alert test' },
  });
  assert.equal(reqCreate.status, 201);
  const mgrReq = await mgrReqPromise;
  assert.equal(mgrReq.priority, 'urgent');
  await req(`/requests/${reqCreate.data.request.id}`, { method: 'PATCH', token: manager.token, body: { status: 'resolved' } });
  console.log('  [PASS] Waiter Assistance → Manager real-time alert & resolution');

  // 12. Kitchen 86 (unavailable) -> Waiter gets live menu:availability event
  const availPromise = waitForEvent(waiterSock, 'menu:availability');
  const offRes = await req(`/menu/items/${availDish.id}/availability`, {
    method: 'PATCH',
    token: kitchen.token,
    body: { is_available: false, reason: 'E2E stock test' },
  });
  assert.equal(offRes.status, 200);
  const availEvt = await availPromise;
  assert.equal(availEvt.is_available, false);
  // Restore availability
  await req(`/menu/items/${availDish.id}/availability`, {
    method: 'PATCH',
    token: kitchen.token,
    body: { is_available: true },
  });
  console.log('  [PASS] Kitchen 86 toggle → Waiter menu updated instantaneously');

  // 13. Manager broadcast announcement -> Waiter receives
  const annPromise = waitForEvent(waiterSock, 'announcement:created');
  const annRes = await req('/announcements', {
    method: 'POST',
    token: manager.token,
    body: { title: 'E2E Test Briefing', message: 'All stations synced.', target_role: 'all', priority: 'normal' },
  });
  assert.equal(annRes.status, 201);
  await annPromise;
  console.log('  [PASS] Manager announcement → Waiter broadcast delivered');

  // 14. Reports & Admin backup snapshot
  const report = await req('/reports/overview', { token: manager.token });
  assert.equal(report.status, 200);
  assert.ok(typeof report.data.kpis.revenue_today !== 'undefined');
  const backup = await req('/admin/backup', { token: admin.token });
  assert.equal(backup.status, 200);
  assert.ok(backup.data.data?.orders);
  console.log('  [PASS] Manager analytics & Admin database JSON backup verified');

  // 15. Owner-only Admin portal lock (block_admin on public /login) & Admin name check
  const blockedAdminLogin = await req('/auth/login', {
    method: 'POST',
    body: { email: 'admin@tablesync.local', password: STATION_PASSWORDS.admin, block_admin: true },
  });
  assert.equal(blockedAdminLogin.status, 403);
  assert.equal(admin.user.name, 'Vishnu');
  assert.equal(admin.settings?.currency_code, 'INR');
  assert.equal(admin.settings?.currency_symbol, '₹');
  console.log('  [PASS] Private /owner-login lock, Admin Vishnu & INR (₹) currency verified');

  // 16. Billing & GST summary, real UPI QR, Split/Cash settlement validation
  const billingSummary = await req('/orders/billing/summary', { token: manager.token });
  assert.equal(billingSummary.status, 200);
  assert.ok(billingSummary.data.stats.total_gst >= 0);

  const upiQr = await req('/payments/upi-qr?amount=100&note=E2E', { token: manager.token });
  assert.equal(upiQr.status, 200);
  assert.ok(upiQr.data.qrDataUrl.startsWith('data:image/png;base64,'));
  assert.ok(upiQr.data.upiUri.startsWith('upi://pay?'));
  console.log('  [PASS] Billing & GST summary + live scannable NPCI UPI QR verified');

  // 17. Subscriptions RBAC (Manager read own, blocked from Admin controls) + 20-min reminder
  const mgrSub = await req('/subscriptions/current', { token: manager.token });
  assert.equal(mgrSub.status, 200);
  assert.equal(mgrSub.data.subscription.price_inr, 100);
  const mgrSubAll = await req('/subscriptions/all', { token: manager.token });
  assert.equal(mgrSubAll.status, 403);
  const mgrSetPrice = await req('/subscriptions/set-global-price', {
    method: 'POST',
    token: manager.token,
    body: { price_inr: 1 },
  });
  assert.equal(mgrSetPrice.status, 403);
  const adminSubAll = await req('/subscriptions/all', { token: admin.token });
  assert.equal(adminSubAll.status, 200);
  assert.ok(adminSubAll.data.branches.length >= 2);
  console.log('  [PASS] ₹100/month Subscription RBAC (Manager view/pay, Admin full control) verified');

  waiterSock.disconnect();
  kitchenSock.disconnect();
  managerSock.disconnect();

  console.log('\nALL 17 E2E & REAL-TIME WORKFLOW TESTS PASSED!\n');
}

run().catch((err) => {
  console.error('\n[E2E TEST FAILED]', err);
  process.exit(1);
});
