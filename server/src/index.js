import http from 'http';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { config } from './config.js';
import { initDb, getDbMode, closeDb, query } from './db.js';
import { runSeed } from './seed.js';
import { initSocket } from './socket.js';
import { errorHandler } from './middleware/auth.js';
import { startDelayMonitor, startPeriodicReminderMonitor } from './services/tableSync.js';

import authRoutes from './routes/auth.js';
import tableRoutes from './routes/tables.js';
import menuRoutes from './routes/menu.js';
import orderRoutes from './routes/orders.js';
import requestRoutes from './routes/requests.js';
import notificationRoutes from './routes/notifications.js';
import announcementRoutes from './routes/announcements.js';
import complaintRoutes from './routes/complaints.js';
import staffRoutes from './routes/staff.js';
import adminRoutes from './routes/admin.js';
import reportRoutes from './routes/reports.js';
import subscriptionRoutes from './routes/subscriptions.js';
import paymentRoutes from './routes/payments.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const server = http.createServer(app);

app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' }, contentSecurityPolicy: false }));
app.use(
  cors({
    origin: (origin, cb) => cb(null, true),
    credentials: true,
  })
);
app.use(express.json({ limit: '2mb' }));

// Health check
app.get('/api/health', async (_req, res) => {
  try {
    await query('SELECT 1');
    res.json({ ok: true, db: getDbMode(), timestamp: new Date().toISOString() });
  } catch (err) {
    res.status(503).json({ ok: false, error: err.message });
  }
});

// Mount API routes
app.use('/api/auth', authRoutes);
app.use('/api/tables', tableRoutes);
app.use('/api/menu', menuRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/requests', requestRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/announcements', announcementRoutes);
app.use('/api/complaints', complaintRoutes);
app.use('/api/staff', staffRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/subscriptions', subscriptionRoutes);
app.use('/api/payments', paymentRoutes);

// Serve built frontend in production if present
const clientDist = path.resolve(__dirname, '../../client/dist');
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

app.use((req, res) => {
  res.status(404).json({ error: `Endpoint not found: ${req.method} ${req.path}` });
});
app.use(errorHandler);

async function bootstrap() {
  await initDb();
  await runSeed();
  initSocket(server);
  startDelayMonitor(25000);
  startPeriodicReminderMonitor(20 * 60 * 1000);

  server.listen(config.port, '0.0.0.0', () => {
    console.log(`\n  TableSync Server running on http://localhost:${config.port}`);
    console.log(`  Database mode: ${getDbMode() === 'postgres' ? 'External PostgreSQL' : 'Embedded PostgreSQL (PGlite)'}`);
    console.log(`  Socket.IO real-time engine: ACTIVE\n`);
  });
}

const shutdown = async () => {
  console.log('\n[Server] Shutting down gracefully...');
  server.close();
  await closeDb();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

bootstrap().catch((err) => {
  console.error('[Bootstrap Error]', err);
  process.exit(1);
});
