# TableSync — Quick Deploy & Run Guide

## Files Included
- `tablesync-deploy.zip` (7.36 MB) — clean source package ready to upload to GitHub / Render / Railway / Docker.
- `start-tablesync.bat` — double-click on Windows to launch TableSync locally and open `http://localhost:4000/login`.
- `Dockerfile` & `render.yaml` — one-click Render Blueprint deployment with managed PostgreSQL.
- `railway.json` — Railway deployment configuration.

## Logins
- **Staff Portal (`/login`)**
  - Waiter: `waiter@tablesync.local` / `Waiter@2026`
  - Kitchen Chef: `kitchen@tablesync.local` / `Kitchen@2026`
  - Manager: `manager@tablesync.local` / `Manager@2026`
- **Owner / Admin Portal (`/owner-login`, hidden)**
  - Admin (**Vishnu**): `admin@tablesync.local` / `Admin@2026`

## Deploy on Render (Free Tier)
1. Unzip `tablesync-deploy.zip` and upload its contents to a new GitHub repository named `tablesync`.
2. Go to https://dashboard.render.com → **New +** → **Blueprint** → choose your `tablesync` repo.
3. Optionally enter `MERCHANT_UPI_ID` (your real UPI ID), `GOOGLE_CLIENT_ID`, and `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET`.
4. Click **Apply**. When live, open `https://tablesync-app.onrender.com` on phones/tablets and tap **Install App**!
