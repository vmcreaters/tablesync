import React, { useCallback, useEffect, useState } from 'react';
import {
  ShieldCheck,
  Users,
  Building2,
  FolderTree,
  Package,
  History,
  Settings,
  Bell,
  BarChart3,
  Download,
  Plus,
  Minus,
  AlertTriangle,
  DatabaseBackup,
  Pencil,
  Trash2,
  Receipt,
  Crown,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import AppShell from '../components/AppShell';
import StatCard from '../components/StatCard';
import Modal from '../components/Modal';
import OrderDetailModal from '../components/OrderDetailModal';
import BillingPanel from '../components/BillingPanel';
import SubscriptionPanel from '../components/SubscriptionPanel';
import { useAuth } from '../context/AuthContext';
import { useRealtime } from '../context/RealtimeContext';
import { api, downloadWithAuth } from '../lib/api';
import { PERMISSION_LABELS, STATIONS, formatCurrency, formatRelativeTime } from '../lib/constants';

const CHART_COLORS = ['#E85D2A', '#3B82F6', '#10B981', '#F59E0B', '#8B5CF6', '#EC4899'];

const NOTIF_EVENT_LABELS = {
  new_order: 'New order sent to kitchen',
  item_preparing: 'Dish started preparing',
  item_ready: 'Dish ready to serve',
  service_request: 'Waiter service & assistance requests',
  order_cancelled: 'Order / dish cancellations',
  item_unavailable: 'Dish unavailable (86) alerts',
  delayed_order: 'Delayed order SLA escalations',
  announcement: 'Manager & admin broadcasts',
  complaint: 'Customer complaints',
  low_stock: 'Low inventory stock warnings',
  periodic_reminder: '20-minute subscription & trial reminder (Admin only)',
};

export default function AdminDashboard() {
  const { user, currency, refreshSettings } = useAuth();
  const { pushToast, subscribe } = useRealtime();

  const [tab, setTab] = useState('overview');
  const [overview, setOverview] = useState(null);
  const [staff, setStaff] = useState([]);
  const [branches, setBranches] = useState([]);
  const [categories, setCategories] = useState([]);
  const [inventory, setInventory] = useState([]);
  const [invLogs, setInvLogs] = useState([]);
  const [orders, setOrders] = useState([]);
  const [settingsForm, setSettingsForm] = useState(null);
  const [loading, setLoading] = useState(true);

  // Modals
  const [staffModal, setStaffModal] = useState(false);
  const [editingStaff, setEditingStaff] = useState(null);
  const [staffForm, setStaffForm] = useState({ name: '', email: '', password: '', new_password: '', role: 'waiter', phone: '', branch_id: '', is_active: true });

  const [branchModal, setBranchModal] = useState(false);
  const [editingBranch, setEditingBranch] = useState(null);
  const [branchForm, setBranchForm] = useState({ name: '', code: '', address: '', phone: '', is_active: true });

  const [catModal, setCatModal] = useState(false);
  const [editingCat, setEditingCat] = useState(null);
  const [catForm, setCatForm] = useState({ name: '', description: '', station: 'hot_kitchen', sort_order: 10 });

  const [invModal, setInvModal] = useState(false);
  const [editingInv, setEditingInv] = useState(null);
  const [invForm, setInvForm] = useState({ name: '', sku: '', category: 'Pantry', unit: 'kg', quantity: 10, reorder_level: 5, unit_cost: 0, supplier: '' });

  const [orderSearch, setOrderSearch] = useState('');
  const [inspectOrderId, setInspectOrderId] = useState(null);

  const loadAll = useCallback(async () => {
    try {
      const [ov, sRes, bRes, mRes, iRes, oRes, setRes] = await Promise.all([
        api('/reports/overview'),
        api('/staff?allBranches=true'),
        api('/admin/branches'),
        api('/menu?includeInactive=true'),
        api('/admin/inventory'),
        api('/orders?limit=150'),
        api('/admin/settings'),
      ]);
      setOverview(ov);
      setStaff(sRes.staff || []);
      setBranches(bRes.branches || []);
      setCategories(mRes.categories || []);
      setInventory(iRes.items || []);
      setInvLogs(iRes.logs || []);
      setOrders(oRes.orders || []);
      setSettingsForm(setRes.settings || null);
    } catch (err) {
      pushToast({ title: 'Admin load failed', message: err.message, severity: 'urgent' });
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // Real-time Socket.IO sync for Admin KPIs, Orders & Inventory
  useEffect(() => {
    const refreshOv = () => api('/reports/overview').then(setOverview).catch(() => {});
    const unsubs = [
      subscribe('order:created', (ord) => {
        setOrders((prev) => [ord, ...prev.filter((o) => o.id !== ord.id)]);
        refreshOv();
      }),
      subscribe('order:updated', (ord) => {
        setOrders((prev) => {
          const exists = prev.some((o) => o.id === ord.id);
          return exists ? prev.map((o) => (o.id === ord.id ? ord : o)) : [ord, ...prev];
        });
        refreshOv();
      }),
      subscribe('table:updated', refreshOv),
      subscribe('inventory:low_stock', (item) => {
        setInventory((prev) => prev.map((i) => (i.id === item.id ? item : i)));
        refreshOv();
      }),
      subscribe('complaint:created', refreshOv),
    ];
    return () => unsubs.forEach((fn) => fn());
  }, [subscribe]);

  const openStaffCreate = () => {
    setEditingStaff(null);
    setStaffForm({ name: '', email: '', password: '', new_password: '', role: 'waiter', phone: '', branch_id: '', is_active: true });
    setStaffModal(true);
  };

  const openStaffEdit = (m) => {
    setEditingStaff(m);
    setStaffForm({
      name: m.name,
      email: m.email,
      password: '',
      new_password: '',
      role: m.role,
      phone: m.phone || '',
      branch_id: m.branch_id || '',
      is_active: m.is_active,
    });
    setStaffModal(true);
  };

  const saveStaff = async (e) => {
    e.preventDefault();
    try {
      if (editingStaff) {
        const body = {
          name: staffForm.name,
          email: staffForm.email,
          role: staffForm.role,
          phone: staffForm.phone,
          branch_id: staffForm.branch_id ? Number(staffForm.branch_id) : undefined,
          is_active: staffForm.is_active,
        };
        if (staffForm.new_password && staffForm.new_password.length >= 6) {
          body.new_password = staffForm.new_password;
        }
        await api(`/staff/${editingStaff.id}`, { method: 'PATCH', body });
        pushToast({ title: 'Staff updated', message: `${staffForm.name} saved.`, severity: 'success' });
      } else {
        await api('/staff', {
          method: 'POST',
          body: {
            name: staffForm.name,
            email: staffForm.email,
            password: staffForm.password,
            role: staffForm.role,
            phone: staffForm.phone,
            branch_id: staffForm.branch_id ? Number(staffForm.branch_id) : undefined,
          },
        });
        pushToast({ title: 'Account created', message: 'Staff member can sign in immediately.', severity: 'success' });
      }
      setStaffModal(false);
      loadAll();
    } catch (err) {
      pushToast({ title: 'Error', message: err.message, severity: 'urgent' });
    }
  };

  const togglePerm = async (member, key) => {
    try {
      const nextPerms = { ...(member.permissions || {}), [key]: !member.permissions?.[key] };
      await api(`/staff/${member.id}`, { method: 'PATCH', body: { permissions: nextPerms } });
      setStaff((prev) => prev.map((s) => (s.id === member.id ? { ...s, permissions: nextPerms } : s)));
    } catch (err) {
      pushToast({ title: 'Error', message: err.message, severity: 'urgent' });
    }
  };

  const saveBranch = async (e) => {
    e.preventDefault();
    try {
      if (editingBranch) {
        await api(`/admin/branches/${editingBranch.id}`, {
          method: 'PATCH',
          body: { name: branchForm.name, address: branchForm.address, phone: branchForm.phone, is_active: branchForm.is_active },
        });
        pushToast({ title: 'Branch updated', message: branchForm.name, severity: 'success' });
      } else {
        await api('/admin/branches', { method: 'POST', body: branchForm });
        pushToast({ title: 'Branch added', message: 'Ready for tables and staff assignment.', severity: 'success' });
      }
      setBranchModal(false);
      loadAll();
    } catch (err) {
      pushToast({ title: 'Error', message: err.message, severity: 'urgent' });
    }
  };

  const saveCategory = async (e) => {
    e.preventDefault();
    try {
      if (editingCat) {
        await api(`/menu/categories/${editingCat.id}`, { method: 'PATCH', body: catForm });
        pushToast({ title: 'Category updated', message: catForm.name, severity: 'success' });
      } else {
        await api('/menu/categories', { method: 'POST', body: catForm });
        pushToast({ title: 'Category created', message: 'Synced to menus.', severity: 'success' });
      }
      setCatModal(false);
      loadAll();
    } catch (err) {
      pushToast({ title: 'Error', message: err.message, severity: 'urgent' });
    }
  };

  const deleteCategory = async (c) => {
    if (!window.confirm(`Deactivate category "${c.name}"?`)) return;
    try {
      await api(`/menu/categories/${c.id}`, { method: 'DELETE' });
      pushToast({ title: 'Category deactivated', message: c.name, severity: 'info' });
      loadAll();
    } catch (err) {
      pushToast({ title: 'Cannot remove', message: err.message, severity: 'warning' });
    }
  };

  const saveInventory = async (e) => {
    e.preventDefault();
    try {
      if (editingInv) {
        await api(`/admin/inventory/${editingInv.id}`, { method: 'PATCH', body: invForm });
        pushToast({ title: 'SKU updated', message: invForm.name, severity: 'success' });
      } else {
        await api('/admin/inventory', { method: 'POST', body: invForm });
        pushToast({ title: 'Stock item added', message: 'Tracked in inventory ledger.', severity: 'success' });
      }
      setInvModal(false);
      loadAll();
    } catch (err) {
      pushToast({ title: 'Error', message: err.message, severity: 'urgent' });
    }
  };

  const deleteInventory = async (item) => {
    if (!window.confirm(`Delete SKU "${item.name}"?`)) return;
    try {
      await api(`/admin/inventory/${item.id}`, { method: 'DELETE' });
      pushToast({ title: 'SKU deleted', message: item.name, severity: 'info' });
      loadAll();
    } catch (err) {
      pushToast({ title: 'Error', message: err.message, severity: 'urgent' });
    }
  };

  const adjustStock = async (itemId, delta) => {
    try {
      await api(`/admin/inventory/${itemId}/adjust`, {
        method: 'POST',
        body: { change_qty: delta, reason: delta > 0 ? 'Quick restock' : 'Kitchen usage' },
      });
      loadAll();
    } catch (err) {
      pushToast({ title: 'Error', message: err.message, severity: 'urgent' });
    }
  };

  const saveSettings = async (e) => {
    e?.preventDefault();
    try {
      const res = await api('/admin/settings', { method: 'PATCH', body: settingsForm });
      setSettingsForm(res.settings);
      await refreshSettings();
      pushToast({ title: 'Settings saved', message: 'Applied to all connected stations.', severity: 'success' });
    } catch (err) {
      pushToast({ title: 'Error', message: err.message, severity: 'urgent' });
    }
  };

  const navItems = [
    { id: 'overview', label: 'Platform Overview', icon: ShieldCheck },
    { id: 'billing', label: 'Billing & GST', icon: Receipt },
    { id: 'subscription', label: 'Subscriptions (₹100)', icon: Crown },
    { id: 'reports', label: 'Sales & Reports', icon: BarChart3 },
    { id: 'staff', label: 'Accounts & Roles', icon: Users },
    { id: 'branches', label: 'Branches', icon: Building2 },
    { id: 'categories', label: 'Menu Categories', icon: FolderTree },
    { id: 'inventory', label: 'Inventory', icon: Package, badge: inventory.filter((i) => Number(i.quantity) <= Number(i.reorder_level)).length, badgeTone: 'orange' },
    { id: 'history', label: 'Order History', icon: History },
    { id: 'settings', label: 'Restaurant Settings', icon: Settings },
    { id: 'notifications', label: 'Alert Settings', icon: Bell },
  ];

  const filteredOrders = orders.filter((o) => {
    const q = orderSearch.trim().toLowerCase();
    return !q || o.order_code.toLowerCase().includes(q) || o.table_number.toLowerCase().includes(q) || o.waiter_name.toLowerCase().includes(q);
  });

  const catSalesData = (overview?.categorySales || [])
    .map((c) => ({ ...c, revenue: Number(c.revenue || 0) }))
    .filter((c) => c.revenue > 0);

  return (
    <AppShell
      title="Admin Control Panel"
      subtitle={`${user?.name} • Full platform governance, branches, inventory & backups`}
      navItems={navItems}
      activeTab={tab}
      onTabChange={setTab}
      headerActions={
        <button
          onClick={() => downloadWithAuth('/admin/backup', `tablesync-backup-${Date.now()}.json`)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-ink-900 hover:bg-brand-600 text-white text-xs font-bold"
        >
          <DatabaseBackup className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Backup DB</span>
        </button>
      }
    >
      {loading ? (
        <div className="py-20 text-center text-ink-400 text-sm">Loading platform controls...</div>
      ) : (
        <>
          {tab === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <StatCard label="Branches" value={branches.length} sublabel="Active locations" icon={Building2} tone="violet" onClick={() => setTab('branches')} />
                <StatCard label="Staff Accounts" value={staff.length} sublabel={`${staff.filter((s) => s.is_active).length} active`} icon={Users} tone="blue" onClick={() => setTab('staff')} />
                <StatCard label="Revenue Today" value={formatCurrency(overview?.kpis?.revenue_today, currency)} sublabel={`${overview?.kpis?.completed_today || 0} settled orders`} icon={BarChart3} tone="green" onClick={() => setTab('reports')} />
                <StatCard label="Low Stock Items" value={inventory.filter((i) => Number(i.quantity) <= Number(i.reorder_level)).length} sublabel={`${inventory.length} tracked SKUs`} icon={AlertTriangle} tone="amber" onClick={() => setTab('inventory')} />
              </div>

              <div className="bg-white border border-cream-200 rounded-2xl p-6 shadow-card flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h3 className="text-base font-bold">Database Backup & Export</h3>
                  <p className="text-xs text-ink-500 mt-1">
                    Download a full consistent snapshot of all branches, settings, tables, menus, orders, complaints, and inventory directly from PostgreSQL.
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => downloadWithAuth('/orders/export/csv', 'tablesync-orders.csv')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-cream-300 hover:bg-cream-100 text-xs font-bold"
                  >
                    <Download className="w-4 h-4" /> Orders CSV
                  </button>
                  <button
                    onClick={() => downloadWithAuth('/admin/backup', `tablesync-backup-${Date.now()}.json`)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-bold"
                  >
                    <DatabaseBackup className="w-4 h-4" /> JSON Snapshot
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* BILLING & GST INVOICES */}
          {tab === 'billing' && <BillingPanel />}

          {/* SUBSCRIPTIONS (₹100 / month) */}
          {tab === 'subscription' && <SubscriptionPanel />}

          {/* SALES & OPERATIONAL REPORTS */}
          {tab === 'reports' && (
            <div className="space-y-5">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold">Platform Sales & Operational Reports</h3>
                <button
                  onClick={() => downloadWithAuth('/orders/export/csv', 'tablesync-orders.csv')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-cream-300 hover:bg-cream-100 text-xs font-bold"
                >
                  <Download className="w-3.5 h-3.5" /> Export Orders CSV
                </button>
              </div>
              <div className="grid lg:grid-cols-12 gap-5">
                <div className="lg:col-span-7 bg-white border border-cream-200 rounded-2xl p-5 shadow-card">
                  <h4 className="text-sm font-bold mb-1">Hourly Revenue (Last 24 Hours)</h4>
                  <div className="h-72 mt-3">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={(overview?.hourlySales || []).map((h) => ({ ...h, revenue: Number(h.revenue || 0) }))}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#EFEBE2" />
                        <XAxis dataKey="hour" tick={{ fontSize: 11 }} />
                        <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `${currency}${v}`} />
                        <Tooltip formatter={(val) => formatCurrency(val, currency)} />
                        <Bar dataKey="revenue" name="Revenue" fill="#E85D2A" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
                <div className="lg:col-span-5 bg-white border border-cream-200 rounded-2xl p-5 shadow-card">
                  <h4 className="text-sm font-bold mb-1">Sales by Category</h4>
                  <div className="h-72 mt-3">
                    {catSalesData.length === 0 ? (
                      <div className="h-full flex items-center justify-center text-xs text-ink-400">No sales recorded yet.</div>
                    ) : (
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie data={catSalesData} dataKey="revenue" nameKey="category" cx="50%" cy="45%" innerRadius={52} outerRadius={86} paddingAngle={3}>
                            {catSalesData.map((_, idx) => (
                              <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                            ))}
                          </Pie>
                          <Tooltip formatter={(val) => formatCurrency(val, currency)} />
                          <Legend wrapperStyle={{ fontSize: 11 }} />
                        </PieChart>
                      </ResponsiveContainer>
                    )}
                  </div>
                </div>
              </div>
              <div className="bg-white border border-cream-200 rounded-2xl shadow-card overflow-hidden">
                <div className="p-4 border-b border-cream-200">
                  <h4 className="text-sm font-bold">Top Selling Menu Items</h4>
                </div>
                <table className="w-full text-left text-xs">
                  <thead className="bg-cream-50 text-ink-500 uppercase text-[10px]">
                    <tr>
                      <th className="px-4 py-3">Dish</th>
                      <th className="px-4 py-3">Units Sold</th>
                      <th className="px-4 py-3">Revenue</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-cream-200">
                    {(overview?.topItems || []).map((t) => (
                      <tr key={t.item_name}>
                        <td className="px-4 py-3 font-bold">{t.item_name}</td>
                        <td className="px-4 py-3">{t.qty_sold}</td>
                        <td className="px-4 py-3 font-bold text-emerald-700">{formatCurrency(t.revenue, currency)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* STAFF ACCOUNTS & PERMISSIONS MATRIX */}
          {tab === 'staff' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold">All Staff Accounts & Permission Matrix</h3>
                <button onClick={openStaffCreate} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-ink-900 text-white text-xs font-bold">
                  <Plus className="w-3.5 h-3.5" /> New Account
                </button>
              </div>
              <div className="bg-white border border-cream-200 rounded-2xl shadow-card overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-cream-50 text-ink-500 uppercase text-[10px]">
                    <tr>
                      <th className="px-4 py-3">User</th>
                      <th className="px-4 py-3">Role / Branch</th>
                      <th className="px-4 py-3">Create Order</th>
                      <th className="px-4 py-3">Cancel</th>
                      <th className="px-4 py-3">Edit Menu</th>
                      <th className="px-4 py-3">86 Stock</th>
                      <th className="px-4 py-3">Broadcast</th>
                      <th className="px-4 py-3">Reports</th>
                      <th className="px-4 py-3 text-right">Edit</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-cream-200">
                    {staff.map((m) => (
                      <tr key={m.id} className={!m.is_active ? 'opacity-55 bg-cream-50' : ''}>
                        <td className="px-4 py-3">
                          <p className="font-bold">
                            {m.name} {!m.is_active && <span className="ml-1 px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 text-[9px] font-bold">DISABLED</span>}
                          </p>
                          <p className="text-[11px] text-ink-400">{m.email}</p>
                        </td>
                        <td className="px-4 py-3">
                          <span className="capitalize font-bold">{m.role}</span>
                          <p className="text-[10px] text-ink-400">{m.branch_name}</p>
                        </td>
                        {['can_create_order', 'can_cancel_order', 'can_edit_menu', 'can_toggle_availability', 'can_send_announcement', 'can_view_reports'].map((perm) => (
                          <td key={perm} className="px-4 py-3">
                            <input
                              type="checkbox"
                              checked={Boolean(m.permissions?.[perm])}
                              onChange={() => togglePerm(m, perm)}
                              className="w-4 h-4 accent-brand-500 cursor-pointer"
                              title={PERMISSION_LABELS[perm]}
                            />
                          </td>
                        ))}
                        <td className="px-4 py-3 text-right">
                          <button onClick={() => openStaffEdit(m)} className="p-1.5 rounded-lg hover:bg-cream-100 text-ink-700" title="Edit account / reset password">
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* BRANCHES */}
          {tab === 'branches' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold">Restaurant Branches ({branches.length})</h3>
                <button
                  onClick={() => {
                    setEditingBranch(null);
                    setBranchForm({ name: '', code: '', address: '', phone: '', is_active: true });
                    setBranchModal(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-ink-900 text-white text-xs font-bold"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Branch
                </button>
              </div>
              <div className="grid md:grid-cols-2 gap-4">
                {branches.map((b) => (
                  <div key={b.id} className={`bg-white border border-cream-200 rounded-2xl p-5 shadow-card space-y-2 ${!b.is_active ? 'opacity-60' : ''}`}>
                    <div className="flex items-start justify-between">
                      <div>
                        <h4 className="text-base font-extrabold">{b.name}</h4>
                        <p className="text-xs text-ink-400">{b.address || 'No address set'}</p>
                        {b.phone && <p className="text-[11px] text-ink-500 mt-0.5">{b.phone}</p>}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="px-2.5 py-1 rounded-lg bg-cream-100 text-xs font-bold">{b.code}</span>
                        <button
                          onClick={() => {
                            setEditingBranch(b);
                            setBranchForm({ name: b.name, code: b.code, address: b.address || '', phone: b.phone || '', is_active: b.is_active });
                            setBranchModal(true);
                          }}
                          className="p-1.5 rounded-lg hover:bg-cream-100 text-ink-600"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <div className="flex gap-4 pt-2 border-t border-cream-200 text-xs font-semibold text-ink-600">
                      <span>{b.table_count} tables</span>
                      <span>{b.staff_count} staff</span>
                      <span className="text-brand-600">{b.active_orders} open orders</span>
                      <span className={`ml-auto ${b.is_active ? 'text-emerald-600' : 'text-rose-600'}`}>{b.is_active ? 'Active' : 'Inactive'}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* CATEGORIES */}
          {tab === 'categories' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold">Menu Categories ({categories.filter((c) => c.is_active).length} active)</h3>
                <button
                  onClick={() => {
                    setEditingCat(null);
                    setCatForm({ name: '', description: '', station: 'hot_kitchen', sort_order: 10 });
                    setCatModal(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-ink-900 text-white text-xs font-bold"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Category
                </button>
              </div>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {categories.map((c) => (
                  <div key={c.id} className={`bg-white border border-cream-200 rounded-2xl p-4 shadow-card ${!c.is_active ? 'opacity-50' : ''}`}>
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="font-bold text-sm truncate">{c.name}</h4>
                      <div className="flex items-center gap-1 shrink-0">
                        <span className="px-2 py-0.5 rounded bg-cream-100 text-[10px] font-bold uppercase">{String(c.station).replace('_', ' ')}</span>
                        <button
                          onClick={() => {
                            setEditingCat(c);
                            setCatForm({ name: c.name, description: c.description || '', station: c.station, sort_order: c.sort_order });
                            setCatModal(true);
                          }}
                          className="p-1 rounded hover:bg-cream-100 text-ink-600"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        {c.is_active && (
                          <button onClick={() => deleteCategory(c)} className="p-1 rounded hover:bg-rose-50 text-rose-600">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                    <p className="text-xs text-ink-500 mt-1">{c.description || '—'}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* INVENTORY */}
          {tab === 'inventory' && (
            <div className="space-y-5">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold">Kitchen Inventory & Low-Stock Alerts</h3>
                <button
                  onClick={() => {
                    setEditingInv(null);
                    setInvForm({ name: '', sku: '', category: 'Pantry', unit: 'kg', quantity: 10, reorder_level: 5, unit_cost: 0, supplier: '' });
                    setInvModal(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-ink-900 text-white text-xs font-bold"
                >
                  <Plus className="w-3.5 h-3.5" /> Add SKU
                </button>
              </div>
              <div className="bg-white border border-cream-200 rounded-2xl shadow-card overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-cream-50 text-ink-500 uppercase text-[10px]">
                    <tr>
                      <th className="px-4 py-3">Item</th>
                      <th className="px-4 py-3">Category</th>
                      <th className="px-4 py-3">Stock</th>
                      <th className="px-4 py-3">Reorder At</th>
                      <th className="px-4 py-3">Supplier</th>
                      <th className="px-4 py-3 text-right">Adjust / Edit</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-cream-200">
                    {inventory.map((i) => {
                      const low = Number(i.quantity) <= Number(i.reorder_level);
                      return (
                        <tr key={i.id} className={low ? 'bg-amber-50/60' : ''}>
                          <td className="px-4 py-3 font-bold">
                            {i.name} {low && <span className="ml-1.5 px-1.5 py-0.5 rounded bg-rose-500 text-white text-[9px] font-bold">LOW</span>}
                          </td>
                          <td className="px-4 py-3 text-ink-500">{i.category}</td>
                          <td className="px-4 py-3 font-extrabold">{i.quantity} {i.unit}</td>
                          <td className="px-4 py-3 text-ink-500">{i.reorder_level} {i.unit}</td>
                          <td className="px-4 py-3 text-ink-500">{i.supplier || '—'}</td>
                          <td className="px-4 py-3 text-right space-x-1 whitespace-nowrap">
                            <button onClick={() => adjustStock(i.id, -1)} className="inline-flex p-1.5 rounded-lg border border-cream-300 bg-white hover:bg-rose-50" title="Subtract 1"><Minus className="w-3 h-3" /></button>
                            <button onClick={() => adjustStock(i.id, 5)} className="inline-flex p-1.5 rounded-lg bg-ink-900 text-white hover:bg-emerald-600" title="Restock +5"><Plus className="w-3 h-3" /></button>
                            <button
                              onClick={() => {
                                setEditingInv(i);
                                setInvForm({
                                  name: i.name,
                                  sku: i.sku || '',
                                  category: i.category || 'Pantry',
                                  unit: i.unit,
                                  quantity: i.quantity,
                                  reorder_level: i.reorder_level,
                                  unit_cost: i.unit_cost || 0,
                                  supplier: i.supplier || '',
                                });
                                setInvModal(true);
                              }}
                              className="inline-flex p-1.5 rounded-lg hover:bg-cream-200 text-ink-700"
                              title="Edit SKU"
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                            <button onClick={() => deleteInventory(i)} className="inline-flex p-1.5 rounded-lg hover:bg-rose-50 text-rose-600" title="Delete SKU">
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {invLogs.length > 0 && (
                <div className="bg-white border border-cream-200 rounded-2xl p-4 shadow-card">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-ink-500 mb-2">Recent Stock Adjustments</h4>
                  <div className="space-y-1.5 text-xs">
                    {invLogs.slice(0, 8).map((l) => (
                      <div key={l.id} className="flex justify-between text-ink-600">
                        <span><strong>{l.item_name}</strong> ({l.change_qty > 0 ? `+${l.change_qty}` : l.change_qty} {l.unit}) → {l.new_qty} {l.unit}</span>
                        <span className="text-ink-400">{l.actor_name} • {formatRelativeTime(l.created_at)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* COMPLETE ORDER HISTORY */}
          {tab === 'history' && (
            <div className="bg-white border border-cream-200 rounded-2xl shadow-card overflow-hidden">
              <div className="p-4 border-b border-cream-200 flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-sm font-bold">Complete Order Ledger ({filteredOrders.length}) — click a row for receipt & audit trail</h3>
                <input
                  value={orderSearch}
                  onChange={(e) => setOrderSearch(e.target.value)}
                  placeholder="Search code, table, waiter..."
                  className="px-3 py-1.5 rounded-xl border border-cream-300 bg-cream-50 text-xs w-64"
                />
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-cream-50 text-ink-500 uppercase text-[10px]">
                    <tr>
                      <th className="px-4 py-3">Order</th>
                      <th className="px-4 py-3">Table</th>
                      <th className="px-4 py-3">Waiter</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Total</th>
                      <th className="px-4 py-3">Created</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-cream-200">
                    {filteredOrders.map((o) => (
                      <tr
                        key={o.id}
                        onClick={() => setInspectOrderId(o.id)}
                        className="hover:bg-cream-50 cursor-pointer transition-colors"
                      >
                        <td className="px-4 py-3 font-bold text-brand-600 underline decoration-dotted">{o.order_code}</td>
                        <td className="px-4 py-3 font-semibold">{o.table_number}</td>
                        <td className="px-4 py-3">{o.waiter_name}</td>
                        <td className="px-4 py-3 capitalize font-semibold">{o.status}</td>
                        <td className="px-4 py-3 font-bold">{formatCurrency(o.total_amount, currency)}</td>
                        <td className="px-4 py-3 text-ink-500">{formatRelativeTime(o.created_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* RESTAURANT SETTINGS */}
          {tab === 'settings' && settingsForm && (
            <form onSubmit={saveSettings} className="max-w-2xl bg-white border border-cream-200 rounded-2xl p-6 shadow-card space-y-4">
              <h3 className="text-base font-bold">Restaurant Configuration</h3>
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold mb-1">Restaurant Name</label>
                  <input value={settingsForm.restaurant_name || ''} onChange={(e) => setSettingsForm({ ...settingsForm, restaurant_name: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Currency Symbol</label>
                  <input value={settingsForm.currency_symbol || '₹'} onChange={(e) => setSettingsForm({ ...settingsForm, currency_symbol: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Tax / GST Rate (%)</label>
                  <input type="number" step="0.1" value={settingsForm.tax_rate ?? 5} onChange={(e) => setSettingsForm({ ...settingsForm, tax_rate: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Delay Warning (minutes)</label>
                  <input type="number" value={settingsForm.delay_warning_minutes ?? 15} onChange={(e) => setSettingsForm({ ...settingsForm, delay_warning_minutes: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Critical Delay Alert (minutes)</label>
                  <input type="number" value={settingsForm.delay_critical_minutes ?? 25} onChange={(e) => setSettingsForm({ ...settingsForm, delay_critical_minutes: Number(e.target.value) })} className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Merchant UPI ID (for QR payments)</label>
                  <input value={settingsForm.upi_id || ''} placeholder="yourname@okaxis / yourname@ybl" onChange={(e) => setSettingsForm({ ...settingsForm, upi_id: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm font-mono" />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">GSTIN (printed on invoices)</label>
                  <input value={settingsForm.gstin || ''} placeholder="22AAAAA0000A1Z5" onChange={(e) => setSettingsForm({ ...settingsForm, gstin: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm font-mono uppercase" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Receipt Footer</label>
                <input value={settingsForm.receipt_footer || ''} onChange={(e) => setSettingsForm({ ...settingsForm, receipt_footer: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm" />
              </div>
              <button type="submit" className="px-6 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-sm font-bold">
                Save Settings
              </button>
            </form>
          )}

          {/* NOTIFICATION SETTINGS */}
          {tab === 'notifications' && settingsForm && (
            <div className="max-w-2xl bg-white border border-cream-200 rounded-2xl p-6 shadow-card space-y-4">
              <div>
                <h3 className="text-base font-bold">Notification & Sound Alert Rules</h3>
                <p className="text-xs text-ink-500 mt-0.5">Control which real-time alerts are dispatched across this branch.</p>
              </div>
              <div className="divide-y divide-cream-200">
                {Object.entries(NOTIF_EVENT_LABELS).map(([key, label]) => (
                  <label key={key} className="flex items-center justify-between py-3 cursor-pointer">
                    <span className="text-sm font-medium text-ink-800">{label}</span>
                    <input
                      type="checkbox"
                      checked={settingsForm.notification_config?.[key] !== false}
                      onChange={(e) =>
                        setSettingsForm({
                          ...settingsForm,
                          notification_config: { ...(settingsForm.notification_config || {}), [key]: e.target.checked },
                        })
                      }
                      className="w-4 h-4 accent-brand-500"
                    />
                  </label>
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                <button onClick={saveSettings} className="px-6 py-2.5 rounded-xl bg-ink-900 hover:bg-brand-600 text-white text-sm font-bold">
                  Save Notification Preferences
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await api('/notifications/send-reminder', { method: 'POST' });
                      pushToast({ title: 'Subscription Reminder Sent!', message: '20-min trial/subscription alert delivered to Admin.', severity: 'success' });
                    } catch (err) {
                      pushToast({ title: 'Failed', message: err.message, severity: 'urgent' });
                    }
                  }}
                  className="px-5 py-2.5 rounded-xl border border-cream-300 bg-cream-50 hover:bg-cream-100 text-ink-800 text-sm font-bold"
                >
                  Test Sub Reminder
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {/* Order Detail & Print Receipt Modal */}
      <OrderDetailModal orderId={inspectOrderId} onClose={() => setInspectOrderId(null)} />

      {/* Staff Create/Edit Modal */}
      <Modal open={staffModal} onClose={() => setStaffModal(false)} title={editingStaff ? `Edit Account: ${editingStaff.name}` : 'Create New Staff Account'} size="sm">
        <form onSubmit={saveStaff} className="space-y-3">
          <input required placeholder="Full Name" value={staffForm.name} onChange={(e) => setStaffForm({ ...staffForm, name: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm" />
          <input required type="email" placeholder="Email (used for login / Google)" value={staffForm.email} onChange={(e) => setStaffForm({ ...staffForm, email: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm" />
          {!editingStaff && (
            <input required type="password" minLength={6} placeholder="Password" value={staffForm.password} onChange={(e) => setStaffForm({ ...staffForm, password: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm" />
          )}
          <input placeholder="Phone number" value={staffForm.phone} onChange={(e) => setStaffForm({ ...staffForm, phone: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm" />
          <select value={staffForm.role} onChange={(e) => setStaffForm({ ...staffForm, role: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm">
            <option value="waiter">Waiter</option>
            <option value="kitchen">Kitchen Staff</option>
            <option value="manager">Manager</option>
            <option value="admin">Admin</option>
          </select>
          <select value={staffForm.branch_id} onChange={(e) => setStaffForm({ ...staffForm, branch_id: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm">
            <option value="">Default Branch</option>
            {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
          {editingStaff && (
            <>
              <input type="password" minLength={6} placeholder="New password (leave blank to keep)" value={staffForm.new_password} onChange={(e) => setStaffForm({ ...staffForm, new_password: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm" />
              <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                <input type="checkbox" checked={Boolean(staffForm.is_active)} onChange={(e) => setStaffForm({ ...staffForm, is_active: e.target.checked })} className="w-4 h-4 accent-brand-500" />
                <span>Account active (can sign in)</span>
              </label>
            </>
          )}
          <button type="submit" className="w-full py-2.5 rounded-xl bg-brand-500 text-white text-sm font-bold">
            {editingStaff ? 'Save Account Changes' : 'Create Account'}
          </button>
        </form>
      </Modal>

      {/* Branch Create/Edit Modal */}
      <Modal open={branchModal} onClose={() => setBranchModal(false)} title={editingBranch ? 'Edit Branch' : 'Add Restaurant Branch'} size="sm">
        <form onSubmit={saveBranch} className="space-y-3">
          <input required placeholder="Branch Name" value={branchForm.name} onChange={(e) => setBranchForm({ ...branchForm, name: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm" />
          {!editingBranch && (
            <input required placeholder="Branch Code (e.g., UP-03)" value={branchForm.code} onChange={(e) => setBranchForm({ ...branchForm, code: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm" />
          )}
          <input placeholder="Address" value={branchForm.address} onChange={(e) => setBranchForm({ ...branchForm, address: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm" />
          <input placeholder="Phone" value={branchForm.phone} onChange={(e) => setBranchForm({ ...branchForm, phone: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm" />
          {editingBranch && (
            <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
              <input type="checkbox" checked={Boolean(branchForm.is_active)} onChange={(e) => setBranchForm({ ...branchForm, is_active: e.target.checked })} className="w-4 h-4 accent-brand-500" />
              <span>Branch Active</span>
            </label>
          )}
          <button type="submit" className="w-full py-2.5 rounded-xl bg-brand-500 text-white text-sm font-bold">
            {editingBranch ? 'Save Branch' : 'Create Branch'}
          </button>
        </form>
      </Modal>

      {/* Category Create/Edit Modal */}
      <Modal open={catModal} onClose={() => setCatModal(false)} title={editingCat ? 'Edit Menu Category' : 'Add Menu Category'} size="sm">
        <form onSubmit={saveCategory} className="space-y-3">
          <input required placeholder="Category Name" value={catForm.name} onChange={(e) => setCatForm({ ...catForm, name: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm" />
          <input placeholder="Description" value={catForm.description} onChange={(e) => setCatForm({ ...catForm, description: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm" />
          <select value={catForm.station} onChange={(e) => setCatForm({ ...catForm, station: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm">
            {STATIONS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
          <button type="submit" className="w-full py-2.5 rounded-xl bg-brand-500 text-white text-sm font-bold">Save Category</button>
        </form>
      </Modal>

      {/* Inventory Create/Edit Modal */}
      <Modal open={invModal} onClose={() => setInvModal(false)} title={editingInv ? 'Edit Inventory SKU' : 'Add Inventory SKU'} size="sm">
        <form onSubmit={saveInventory} className="space-y-3">
          <input required placeholder="Item Name" value={invForm.name} onChange={(e) => setInvForm({ ...invForm, name: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm" />
          <div className="grid grid-cols-2 gap-2">
            <input placeholder="SKU" value={invForm.sku} onChange={(e) => setInvForm({ ...invForm, sku: e.target.value })} className="px-3 py-2 rounded-xl border border-cream-300 text-sm" />
            <input placeholder="Unit (kg, pcs)" value={invForm.unit} onChange={(e) => setInvForm({ ...invForm, unit: e.target.value })} className="px-3 py-2 rounded-xl border border-cream-300 text-sm" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            {!editingInv && (
              <input type="number" step="0.1" placeholder="Quantity" value={invForm.quantity} onChange={(e) => setInvForm({ ...invForm, quantity: Number(e.target.value) })} className="px-3 py-2 rounded-xl border border-cream-300 text-sm" />
            )}
            <input type="number" step="0.1" placeholder="Reorder level" value={invForm.reorder_level} onChange={(e) => setInvForm({ ...invForm, reorder_level: Number(e.target.value) })} className="px-3 py-2 rounded-xl border border-cream-300 text-sm" />
            <input type="number" step="0.01" placeholder="Unit cost" value={invForm.unit_cost} onChange={(e) => setInvForm({ ...invForm, unit_cost: Number(e.target.value) })} className="px-3 py-2 rounded-xl border border-cream-300 text-sm" />
          </div>
          <input placeholder="Supplier" value={invForm.supplier} onChange={(e) => setInvForm({ ...invForm, supplier: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm" />
          <button type="submit" className="w-full py-2.5 rounded-xl bg-brand-500 text-white text-sm font-bold">
            {editingInv ? 'Save SKU Changes' : 'Add Inventory Item'}
          </button>
        </form>
      </Modal>
    </AppShell>
  );
}
