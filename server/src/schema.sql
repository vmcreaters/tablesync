-- TableSync Smart Restaurant Communication & Management System
-- PostgreSQL Schema (compatible with PostgreSQL 14+ and embedded PGlite / PostgreSQL 17)

CREATE TABLE IF NOT EXISTS branches (
  id SERIAL PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  code VARCHAR(32) NOT NULL UNIQUE,
  address TEXT DEFAULT '',
  phone VARCHAR(40) DEFAULT '',
  timezone VARCHAR(64) DEFAULT 'Asia/Kolkata',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS restaurant_settings (
  branch_id INTEGER PRIMARY KEY REFERENCES branches(id) ON DELETE CASCADE,
  restaurant_name VARCHAR(120) NOT NULL DEFAULT 'TableSync Bistro',
  tagline VARCHAR(180) DEFAULT 'Smart Dining & Real-Time Kitchen Operations',
  currency_symbol VARCHAR(8) NOT NULL DEFAULT '₹',
  currency_code VARCHAR(8) NOT NULL DEFAULT 'INR',
  tax_rate NUMERIC(5,2) NOT NULL DEFAULT 5.00,
  delay_warning_minutes INTEGER NOT NULL DEFAULT 15,
  delay_critical_minutes INTEGER NOT NULL DEFAULT 25,
  sound_alerts_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  receipt_footer TEXT DEFAULT 'Thank you for dining with us!',
  upi_id VARCHAR(120) DEFAULT 'tablesync@upi',
  gstin VARCHAR(32) DEFAULT '',
  notification_config JSONB NOT NULL DEFAULT '{"new_order":true,"item_preparing":true,"item_ready":true,"service_request":true,"order_cancelled":true,"item_unavailable":true,"delayed_order":true,"announcement":true,"complaint":true,"low_stock":true}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  branch_id INTEGER NOT NULL REFERENCES branches(id) ON DELETE RESTRICT,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(160) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role VARCHAR(24) NOT NULL CHECK (role IN ('waiter', 'kitchen', 'manager', 'admin')),
  phone VARCHAR(40) DEFAULT '',
  avatar_initials VARCHAR(4) NOT NULL DEFAULT 'TS',
  station VARCHAR(40) DEFAULT 'all',
  permissions JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS restaurant_tables (
  id SERIAL PRIMARY KEY,
  branch_id INTEGER NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  table_number VARCHAR(16) NOT NULL,
  label VARCHAR(60) DEFAULT '',
  zone VARCHAR(40) NOT NULL DEFAULT 'Main Dining',
  capacity INTEGER NOT NULL DEFAULT 4 CHECK (capacity > 0),
  pos_x INTEGER NOT NULL DEFAULT 0,
  pos_y INTEGER NOT NULL DEFAULT 0,
  status VARCHAR(24) NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'occupied', 'reserved', 'in_progress', 'ready')),
  guest_count INTEGER NOT NULL DEFAULT 0 CHECK (guest_count >= 0),
  assigned_waiter_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  reserved_for VARCHAR(120),
  reserved_at TIMESTAMPTZ,
  qr_token VARCHAR(64) NOT NULL UNIQUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(branch_id, table_number)
);

CREATE TABLE IF NOT EXISTS menu_categories (
  id SERIAL PRIMARY KEY,
  branch_id INTEGER NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  name VARCHAR(80) NOT NULL,
  description TEXT DEFAULT '',
  station VARCHAR(40) NOT NULL DEFAULT 'hot_kitchen',
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(branch_id, name)
);

CREATE TABLE IF NOT EXISTS menu_items (
  id SERIAL PRIMARY KEY,
  branch_id INTEGER NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  category_id INTEGER NOT NULL REFERENCES menu_categories(id) ON DELETE RESTRICT,
  name VARCHAR(120) NOT NULL,
  description TEXT DEFAULT '',
  price NUMERIC(10,2) NOT NULL CHECK (price >= 0),
  image_url TEXT DEFAULT '',
  prep_time_minutes INTEGER NOT NULL DEFAULT 12 CHECK (prep_time_minutes > 0),
  dietary_tags JSONB NOT NULL DEFAULT '[]'::jsonb,
  station VARCHAR(40) NOT NULL DEFAULT 'hot_kitchen',
  is_available BOOLEAN NOT NULL DEFAULT TRUE,
  unavailable_reason TEXT DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS orders (
  id SERIAL PRIMARY KEY,
  order_code VARCHAR(32) NOT NULL UNIQUE,
  branch_id INTEGER NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  table_id INTEGER NOT NULL REFERENCES restaurant_tables(id) ON DELETE RESTRICT,
  waiter_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  status VARCHAR(24) NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'completed', 'cancelled')),
  priority VARCHAR(16) NOT NULL DEFAULT 'normal' CHECK (priority IN ('normal', 'high', 'urgent')),
  guest_count INTEGER NOT NULL DEFAULT 1,
  notes TEXT DEFAULT '',
  subtotal NUMERIC(10,2) NOT NULL DEFAULT 0,
  tax_rate NUMERIC(5,2) NOT NULL DEFAULT 5.00,
  tax_amount NUMERIC(10,2) NOT NULL DEFAULT 0,
  total_amount NUMERIC(10,2) NOT NULL DEFAULT 0,
  payment_status VARCHAR(24) NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN ('unpaid', 'paid', 'refunded')),
  invoice_number VARCHAR(40) UNIQUE,
  discount_type VARCHAR(16) NOT NULL DEFAULT 'none' CHECK (discount_type IN ('none', 'percent', 'flat')),
  discount_value NUMERIC(10,2) NOT NULL DEFAULT 0,
  discount_amount NUMERIC(10,2) NOT NULL DEFAULT 0,
  payment_method VARCHAR(24) DEFAULT 'cash',
  payment_ref VARCHAR(100) DEFAULT '',
  payment_details JSONB NOT NULL DEFAULT '{}'::jsonb,
  amount_paid NUMERIC(10,2) NOT NULL DEFAULT 0,
  billed_at TIMESTAMPTZ,
  billed_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  idempotency_key VARCHAR(120) UNIQUE,
  delayed_notified_level INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  cancel_reason TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS order_items (
  id SERIAL PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  menu_item_id INTEGER NOT NULL REFERENCES menu_items(id) ON DELETE RESTRICT,
  item_name VARCHAR(120) NOT NULL,
  unit_price NUMERIC(10,2) NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  seat_label VARCHAR(40) DEFAULT 'Shared',
  special_instructions TEXT DEFAULT '',
  station VARCHAR(40) NOT NULL DEFAULT 'hot_kitchen',
  status VARCHAR(24) NOT NULL DEFAULT 'received' CHECK (status IN ('received', 'preparing', 'ready', 'completed', 'cancelled')),
  batch_id VARCHAR(120),
  cancel_reason TEXT DEFAULT '',
  prepared_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  preparing_at TIMESTAMPTZ,
  ready_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS order_events (
  id SERIAL PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  order_item_id INTEGER REFERENCES order_items(id) ON DELETE SET NULL,
  actor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  actor_name VARCHAR(120) NOT NULL DEFAULT 'System',
  event_type VARCHAR(48) NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS service_requests (
  id SERIAL PRIMARY KEY,
  branch_id INTEGER NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  table_id INTEGER NOT NULL REFERENCES restaurant_tables(id) ON DELETE CASCADE,
  requested_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  request_type VARCHAR(32) NOT NULL CHECK (request_type IN ('water', 'extra_plates', 'tissues', 'bill', 'assistance', 'cleaning')),
  priority VARCHAR(16) NOT NULL DEFAULT 'normal' CHECK (priority IN ('normal', 'high', 'urgent')),
  message TEXT DEFAULT '',
  status VARCHAR(24) NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'acknowledged', 'resolved')),
  acknowledged_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  resolved_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  acknowledged_at TIMESTAMPTZ,
  resolved_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS notifications (
  id SERIAL PRIMARY KEY,
  branch_id INTEGER NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  recipient_user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  recipient_role VARCHAR(24),
  type VARCHAR(40) NOT NULL,
  severity VARCHAR(16) NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'success', 'warning', 'urgent')),
  title VARCHAR(160) NOT NULL,
  message TEXT NOT NULL,
  entity_type VARCHAR(40),
  entity_id INTEGER,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  acknowledged_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  acknowledged_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS announcements (
  id SERIAL PRIMARY KEY,
  branch_id INTEGER NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  created_by INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_role VARCHAR(24) NOT NULL DEFAULT 'all' CHECK (target_role IN ('all', 'waiter', 'kitchen', 'manager', 'admin')),
  title VARCHAR(160) NOT NULL,
  message TEXT NOT NULL,
  priority VARCHAR(16) NOT NULL DEFAULT 'normal' CHECK (priority IN ('normal', 'important', 'urgent')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS complaints (
  id SERIAL PRIMARY KEY,
  branch_id INTEGER NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  table_id INTEGER REFERENCES restaurant_tables(id) ON DELETE SET NULL,
  order_id INTEGER REFERENCES orders(id) ON DELETE SET NULL,
  customer_name VARCHAR(120) DEFAULT 'Walk-in Guest',
  severity VARCHAR(16) NOT NULL DEFAULT 'medium' CHECK (severity IN ('low', 'medium', 'high', 'critical')),
  category VARCHAR(48) NOT NULL DEFAULT 'Service',
  description TEXT NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'resolved')),
  resolution_notes TEXT DEFAULT '',
  reported_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  assigned_to INTEGER REFERENCES users(id) ON DELETE SET NULL,
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS inventory_items (
  id SERIAL PRIMARY KEY,
  branch_id INTEGER NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  name VARCHAR(120) NOT NULL,
  sku VARCHAR(40) DEFAULT '',
  category VARCHAR(60) NOT NULL DEFAULT 'General',
  unit VARCHAR(24) NOT NULL DEFAULT 'kg',
  quantity NUMERIC(10,2) NOT NULL DEFAULT 0,
  reorder_level NUMERIC(10,2) NOT NULL DEFAULT 5,
  unit_cost NUMERIC(10,2) NOT NULL DEFAULT 0,
  supplier VARCHAR(120) DEFAULT '',
  last_restocked_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS inventory_logs (
  id SERIAL PRIMARY KEY,
  inventory_item_id INTEGER NOT NULL REFERENCES inventory_items(id) ON DELETE CASCADE,
  actor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  change_qty NUMERIC(10,2) NOT NULL,
  new_qty NUMERIC(10,2) NOT NULL,
  reason TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS customer_feedback (
  id SERIAL PRIMARY KEY,
  branch_id INTEGER NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  order_id INTEGER REFERENCES orders(id) ON DELETE SET NULL,
  table_id INTEGER REFERENCES restaurant_tables(id) ON DELETE SET NULL,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes for real-time query speed
CREATE INDEX IF NOT EXISTS idx_tables_branch ON restaurant_tables(branch_id, status);
CREATE INDEX IF NOT EXISTS idx_menu_items_branch_cat ON menu_items(branch_id, category_id, is_active);
CREATE INDEX IF NOT EXISTS idx_orders_branch_status ON orders(branch_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_table_status ON orders(table_id, status);
CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_order_items_status ON order_items(status, created_at);
CREATE INDEX IF NOT EXISTS idx_order_events_order ON order_events(order_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_requests_branch_status ON service_requests(branch_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_branch ON notifications(branch_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_recipient ON notifications(recipient_user_id, is_read);
CREATE INDEX IF NOT EXISTS idx_complaints_branch_status ON complaints(branch_id, status);
CREATE INDEX IF NOT EXISTS idx_inventory_branch ON inventory_items(branch_id);
