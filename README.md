# TableSync — Smart Restaurant Communication & Management System

A full-stack, real-time restaurant communication and operations platform built with **React**, **Tailwind CSS**, **Node.js**, **Express**, **PostgreSQL**, and **Socket.IO**. Connects **Waiters**, **Kitchen Chefs**, **Managers**, and **Administrators** instantaneously through one centralized platform.

---

## Key Features

### Installable App (PWA) & Deployment Ready
- Installable on **Windows, Mac, Android, and iOS** via `manifest.json`, `sw.js`, PNG app icons, and in-app **Install App** button.
- Production **Docker**, **Render Blueprint (`render.yaml`)**, **Railway (`railway.json`)**, and Windows one-click launcher (`start-tablesync.bat`) included.
- **6 Live Restaurant Themes**: `Rugged Iron` *(default)*, `Warm Bistro`, `Olive & Linen`, `Coastal Slate`, `Midnight Gold`, `Velvet Espresso` — with smooth GPU-accelerated animations.
- **Indian Rupees (`₹` / `INR`)** pricing throughout with `en-IN` locale formatting, **CGST + SGST** billing, real scannable **NPCI UPI QR codes** (`GPay / PhonePe / Paytm / BHIM`), **Cash tendered/change**, **Card POS**, **Split Payments**, and optional **Razorpay** gateway keys.

### 4 Role-Based Protected Dashboards
1. **Waiter Dashboard (Light Hospitality Theme)**
   - Interactive 5-color visual floor plan (`Green` Available, `Red` Occupied, `Yellow` Reserved, `Blue` Order in Progress, `Orange` Food Ready to Serve).
   - Full illustrated food menu with categories, dietary info, prep time, descriptions, and real-time `86` / unavailable badges.
   - Multi-dish order builder with seat/customer tags (`Seat 1`, `Seat 2`, `Shared`), quantities, special cooking instructions, priority, and table notes.
   - Append additional dishes to existing open orders.
   - **Duplicate Order Prevention**: client + server `idempotency_key` enforcement plus 60-second duplicate-dish confirmation dialog.
   - **Wrong-Table Prevention**: explicit table-number confirmation modal when marking dishes served.
   - Instant service requests (`Water`, `Extra Plates`, `Tissues`, `Bring Bill`, `Table Clear`, `Urgent Help`).
   - Real-time order tracking, Ready-to-Serve queue, audio chimes, notifications with acknowledge, and searchable completed order history.

2. **Kitchen Display System — KDS (Dark High-Contrast Theme)**
   - Instant incoming tickets pushed over Socket.IO with optional Web Audio chime.
   - Prominent **Table Number** badges, order codes, waiter name, guest counts, seat tags, and highlighted special cooking instructions.
   - Per-dish & quick ticket bump workflow: `Order Received` → `Preparing` → `Ready to Serve` → `Completed` / `Cancelled`.
   - Automatic **SLA delay highlights** (warning & critical pulsing states) with live timers.
   - Station filters (`Hot Kitchen`, `Cold Prep`, `Grill`, `Pastry`, `Bar & Drinks`) and Priority / Oldest sorting.
   - Built-in **86'd / Unavailable** toggle that instantly disables items on every Waiter dashboard.

3. **Manager Command Center**
   - Live KPIs (Revenue Today, Active Orders, Occupancy, Avg Prep Time, Delayed Orders, Open Complaints, Low Stock).
   - Interactive floor plan with waiter reassignment.
   - Active & delayed order monitor with one-click Urgent escalation.
   - Urgent service requests queue with Acknowledge & Resolve actions.
   - Sales & kitchen performance charts (`Recharts`) + Top Dishes + CSV export.
   - Full Menu item CRUD (add, edit, remove, price, station, image preset, availability).
   - Staff management & granular permission toggles.
   - Customer complaints tracker & live targeted announcements broadcaster.

4. **Admin Control Panel**
   - Multi-branch management (`branches` CRUD + branch switcher).
   - Full staff accounts & role/permissions matrix.
   - Menu categories CRUD.
   - Inventory management with stock adjustment audit log & automatic low-stock alerts.
   - Complete searchable order history ledger.
   - Restaurant settings (name, currency, Tax/GST %, SLA delay thresholds, receipt footer).
   - Notification rule toggles per event type.
   - Consistent JSON database snapshot backup download + Orders CSV export.

---

## Architecture & Database

- **Frontend:** React 19, Vite, Tailwind CSS, React Router, Recharts, Lucide Icons, Socket.IO Client.
- **Backend:** Node.js, Express, Socket.IO (JWT-authenticated rooms per branch/role/user), Zod validation, Helmet, bcryptjs, express-rate-limit.
- **Database:** **PostgreSQL** (`server/src/schema.sql`, 16 normalized tables with indexes, constraints, transactions, and immutable `order_events` audit log).
  - **Zero-setup local mode:** Automatically runs real embedded PostgreSQL 17 (`@electric-sql/pglite`) persisted at `server/data/pgdata` when `DATABASE_URL` is blank.
  - **Production PostgreSQL mode:** Set `DATABASE_URL=postgres://user:pass@host:5432/tablesync` in `.env` to connect seamlessly via `pg.Pool` using the exact same schema and queries.

---

## Station Login Credentials

Each restaurant station has its **own unique password** (enforced on login with cross-station role locking). Administrators can update or reset any staff member's password in **Admin → Accounts & Roles**.

| Station / Role | Login URL | Email | Password | Dashboard |
|---|---|---|---|---|
| **Waiter** | `/login` | `waiter@tablesync.local` | `Waiter@2026` | `/waiter` |
| **Waiter** | `/login` | `marcus@tablesync.local` | `Waiter@2026` | `/waiter` |
| **Kitchen Chef** | `/login` | `kitchen@tablesync.local` | `Kitchen@2026` | `/kitchen` |
| **Kitchen Chef** | `/login` | `sofia@tablesync.local` | `Kitchen@2026` | `/kitchen` |
| **Manager** | `/login` | `manager@tablesync.local` | `Manager@2026` | `/manager` |
| **Admin (Owner Only)** | `/owner-login` *(hidden)* | `admin@tablesync.local` | `Admin@2026` | `/admin` |

> Run `node server/src/scripts/set-station-passwords.js` anytime to reset existing accounts back to the default per-station passwords.

---

## Quick Start (Local Development)

```bash
# 1. Install dependencies (root, server, client)
npm run install:all

# 2. (Optional) Configure environment variables
cp .env.example .env

# 3. Start both Express+Socket.IO server (:4000) and Vite frontend (:5173)
npm run dev
```

Open **http://localhost:5173** in multiple browser windows (e.g., one signed in as Waiter, one as Kitchen, one as Manager) to see instant real-time synchronization without refreshing!

> **Windows PowerShell tip:** If execution policy blocks `npm`, use `npm.cmd run dev` instead.

---

## Running Automated End-to-End Tests

With the server running on `http://localhost:4000`:

```bash
npm run test:e2e
```

This tests authentication across all 4 roles, RBAC enforcement, simultaneous Socket.IO connections, Waiter → Kitchen order push, idempotency & duplicate-order prevention, Kitchen Ready → Waiter notification & table color sync, service requests, real-time 86 item sync, manager broadcasts, analytics, and Admin DB backup.

---

## Production Build & Deployment

```bash
# Build React frontend into client/dist
npm run build

# Start unified production server (serves API + Socket.IO + static React app)
DATABASE_URL="postgres://user:pass@host:5432/tablesync" \
JWT_SECRET="your-strong-random-secret" \
NODE_ENV=production \
PORT=4000 \
npm start
```

### Backup & Recovery
- **Embedded mode:** Back up `server/data/pgdata` or use **Admin → Backup DB** to download a consistent JSON snapshot.
- **External PostgreSQL:** Schedule automated `pg_dump` snapshots and point-in-time recovery (PITR) on your managed PostgreSQL provider (Supabase, Neon, AWS RDS, Railway, Render).

---

## Future Expansion Ready
The schema includes forward-compatible structures for:
- QR-code customer self-ordering (`restaurant_tables.qr_token`)
- Multi-branch deployments (`branch_id` across all operational tables)
- GST / tax & itemized billing (`orders.subtotal`, `tax_rate`, `tax_amount`, `total_amount`)
- Per-guest seat assignment (`order_items.seat_label`)
- Customer ratings & feedback (`customer_feedback` table)
