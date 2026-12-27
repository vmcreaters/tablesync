import React, { useCallback, useEffect, useState } from 'react';
import {
  LayoutDashboard,
  LayoutGrid,
  ClipboardList,
  UtensilsCrossed,
  Users,
  BarChart3,
  MessageSquareWarning,
  Megaphone,
  AlertTriangle,
  BellRing,
  IndianRupee,
  Clock,
  CheckCircle2,
  Plus,
  Pencil,
  Trash2,
  Download,
  Send,
  Zap,
  Ban,
  Search,
  FolderPlus,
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
import FloorPlan from '../components/FloorPlan';
import StatCard from '../components/StatCard';
import Modal from '../components/Modal';
import OrderDetailModal from '../components/OrderDetailModal';
import BillingPanel from '../components/BillingPanel';
import BillingModal from '../components/BillingModal';
import ManagerSubscriptionPanel from '../components/ManagerSubscriptionPanel';
import { useAuth } from '../context/AuthContext';
import { useRealtime } from '../context/RealtimeContext';
import { api, downloadWithAuth } from '../lib/api';
import {
  ITEM_STATUS_META,
  PERMISSION_LABELS,
  STATIONS,
  elapsedMinutes,
  formatCurrency,
  formatRelativeTime,
} from '../lib/constants';

const CHART_COLORS = ['#E85D2A', '#3B82F6', '#10B981', '#F59E0B', '#8B5CF6', '#EC4899'];

const IMAGE_PRESETS = [
  { label: 'Starter', url: '/images/starter.jpg' },
  { label: 'Salad', url: '/images/salad.jpg' },
  { label: 'Pasta', url: '/images/pasta.jpg' },
  { label: 'Pizza', url: '/images/pizza.jpg' },
  { label: 'Curry', url: '/images/curry.jpg' },
  { label: 'Biryani', url: '/images/biryani.jpg' },
  { label: 'Grill', url: '/images/grill.jpg' },
  { label: 'Dessert', url: '/images/dessert.jpg' },
  { label: 'Drink', url: '/images/drink.jpg' },
];

const DIETARY_TAG_OPTIONS = ['vegetarian', 'vegan', 'gluten-free', 'spicy', 'seafood', 'signature'];

export default function ManagerDashboard() {
  const { user, currency } = useAuth();
  const { subscribe, pushToast, announcements } = useRealtime();

  const [tab, setTab] = useState('overview');
  const [overview, setOverview] = useState(null);
  const [tables, setTables] = useState([]);
  const [orders, setOrders] = useState([]);
  const [categories, setCategories] = useState([]);
  const [menuItems, setMenuItems] = useState([]);
  const [staff, setStaff] = useState([]);
  const [complaints, setComplaints] = useState([]);
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);

  // Menu item & category studio state
  const [menuModal, setMenuModal] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [menuSearch, setMenuSearch] = useState('');
  const [menuCatFilter, setMenuCatFilter] = useState('all');
  const [catModal, setCatModal] = useState(false);
  const [editingCat, setEditingCat] = useState(null);
  const [catForm, setCatForm] = useState({ name: '', description: '', station: 'hot_kitchen', sort_order: 10 });
  const [itemForm, setItemForm] = useState({
    category_id: '',
    name: '',
    description: '',
    price: '',
    prep_time_minutes: 12,
    station: 'hot_kitchen',
    image_url: '/images/pasta.jpg',
    dietary_tags: [],
    is_available: true,
    unavailable_reason: '',
  });

  // Table modal (assign waiter & manage table)
  const [tableModal, setTableModal] = useState(null);
  const [assignWaiterId, setAssignWaiterId] = useState('');
  const [addTableModal, setAddTableModal] = useState(false);
  const [newTableForm, setNewTableForm] = useState({ table_number: '', label: '', zone: 'Main Dining', capacity: 4 });
  const [inspectOrderId, setInspectOrderId] = useState(null);
  const [billOrderId, setBillOrderId] = useState(null);

  // Staff modal
  const [staffModal, setStaffModal] = useState(false);
  const [editingStaff, setEditingStaff] = useState(null);
  const [staffForm, setStaffForm] = useState({
    name: '',
    email: '',
    password: '',
    role: 'waiter',
    phone: '',
    station: 'all',
    permissions: {},
  });

  // Complaint modal
  const [compModal, setCompModal] = useState(false);
  const [compForm, setCompForm] = useState({
    table_id: '',
    customer_name: '',
    severity: 'medium',
    category: 'Service',
    description: '',
  });
  const [resolveTarget, setResolveTarget] = useState(null);
  const [resolveNotes, setResolveNotes] = useState('');

  // Announcement form
  const [annForm, setAnnForm] = useState({
    title: '',
    message: '',
    target_role: 'all',
    priority: 'normal',
  });

  const loadAll = useCallback(async () => {
    try {
      const [ov, tRes, oRes, mRes, sRes, cRes, rRes] = await Promise.all([
        api('/reports/overview'),
        api('/tables'),
        api('/orders?status=active'),
        api('/menu'),
        api('/staff'),
        api('/complaints'),
        api('/requests?status=active'),
      ]);
      setOverview(ov);
      setTables(tRes.tables || []);
      setOrders(oRes.orders || []);
      setCategories(mRes.categories || []);
      setMenuItems(mRes.items || []);
      setStaff(sRes.staff || []);
      setComplaints(cRes.complaints || []);
      setRequests(rRes.requests || []);
    } catch (err) {
      pushToast({ title: 'Load error', message: err.message, severity: 'urgent' });
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  const refreshOverview = useCallback(() => {
    api('/reports/overview').then(setOverview).catch(() => {});
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    const unsubs = [
      subscribe('table:updated', (tbl) => {
        setTables((prev) => prev.map((t) => (t.id === tbl.id ? tbl : t)));
        refreshOverview();
      }),
      subscribe('order:created', (ord) => {
        setOrders((prev) => [ord, ...prev.filter((o) => o.id !== ord.id)]);
        refreshOverview();
      }),
      subscribe('order:updated', (ord) => {
        if (ord.status === 'open') {
          setOrders((prev) => {
            const exists = prev.some((o) => o.id === ord.id);
            return exists ? prev.map((o) => (o.id === ord.id ? ord : o)) : [ord, ...prev];
          });
        } else {
          setOrders((prev) => prev.filter((o) => o.id !== ord.id));
        }
        refreshOverview();
      }),
      subscribe('order:item:updated', ({ order }) => {
        if (order && order.status === 'open') {
          setOrders((prev) => prev.map((o) => (o.id === order.id ? order : o)));
        }
        refreshOverview();
      }),
      subscribe('menu:availability', (item) => {
        setMenuItems((prev) => prev.map((m) => (m.id === item.id ? item : m)));
        refreshOverview();
      }),
      subscribe('menu:updated', () => {
        api('/menu').then((r) => {
          setCategories(r.categories || []);
          setMenuItems(r.items || []);
        }).catch(() => {});
      }),
      subscribe('request:created', (req) => {
        setRequests((prev) => [req, ...prev.filter((r) => r.id !== req.id)]);
        refreshOverview();
      }),
      subscribe('request:updated', (req) => {
        setRequests((prev) =>
          req.status === 'resolved' ? prev.filter((r) => r.id !== req.id) : prev.map((r) => (r.id === req.id ? req : r))
        );
        refreshOverview();
      }),
      subscribe('complaint:created', (c) => {
        setComplaints((prev) => [c, ...prev.filter((x) => x.id !== c.id)]);
        refreshOverview();
      }),
      subscribe('complaint:updated', (c) => {
        setComplaints((prev) => prev.map((x) => (x.id === c.id ? c : x)));
        refreshOverview();
      }),
    ];
    return () => unsubs.forEach((fn) => fn());
  }, [subscribe, refreshOverview]);

  const kpis = overview?.kpis || {};
  const kitchen = overview?.kitchen || {};
  const delayedOrders = overview?.delayedOrders || [];
  const waiters = staff.filter((s) => s.role === 'waiter' || s.role === 'manager');

  const openMenuModal = (item = null) => {
    setEditingItem(item);
    setItemForm(
      item
        ? {
            category_id: item.category_id,
            name: item.name,
            description: item.description,
            price: item.price,
            prep_time_minutes: item.prep_time_minutes,
            station: item.station,
            image_url: item.image_url || '/images/pasta.jpg',
            dietary_tags: Array.isArray(item.dietary_tags) ? item.dietary_tags : [],
            is_available: item.is_available,
            unavailable_reason: item.unavailable_reason || '',
          }
        : {
            category_id: categories[0]?.id || '',
            name: '',
            description: '',
            price: '',
            prep_time_minutes: 12,
            station: 'hot_kitchen',
            image_url: '/images/pasta.jpg',
            dietary_tags: [],
            is_available: true,
            unavailable_reason: '',
          }
    );
    setMenuModal(true);
  };

  const toggleDietaryTag = (tag) => {
    setItemForm((prev) => {
      const list = prev.dietary_tags || [];
      return {
        ...prev,
        dietary_tags: list.includes(tag) ? list.filter((t) => t !== tag) : [...list, tag],
      };
    });
  };

  const saveCategory = async (e) => {
    e.preventDefault();
    try {
      if (editingCat) {
        await api(`/menu/categories/${editingCat.id}`, { method: 'PATCH', body: catForm });
        pushToast({ title: 'Category updated', message: catForm.name, severity: 'success' });
      } else {
        await api('/menu/categories', { method: 'POST', body: catForm });
        pushToast({ title: 'Category added', message: `${catForm.name} synced to all menus.`, severity: 'success' });
      }
      setCatModal(false);
      setEditingCat(null);
      const mRes = await api('/menu');
      setCategories(mRes.categories || []);
    } catch (err) {
      pushToast({ title: 'Save failed', message: err.message, severity: 'urgent' });
    }
  };

  const saveMenuItem = async (e) => {
    e.preventDefault();
    try {
      const payload = {
        ...itemForm,
        category_id: Number(itemForm.category_id),
        price: Number(itemForm.price),
        prep_time_minutes: Number(itemForm.prep_time_minutes),
      };
      if (editingItem) {
        await api(`/menu/items/${editingItem.id}`, { method: 'PATCH', body: payload });
        pushToast({ title: 'Menu item updated', message: `${payload.name} synced to all stations.`, severity: 'success' });
      } else {
        await api('/menu/items', { method: 'POST', body: payload });
        pushToast({ title: 'Menu item added', message: `${payload.name} is now live.`, severity: 'success' });
      }
      setMenuModal(false);
    } catch (err) {
      pushToast({ title: 'Save failed', message: err.message, severity: 'urgent' });
    }
  };

  const deleteMenuItem = async (item) => {
    if (!window.confirm(`Remove "${item.name}" from the active menu?`)) return;
    try {
      await api(`/menu/items/${item.id}`, { method: 'DELETE' });
      pushToast({ title: 'Menu item removed', message: item.name, severity: 'info' });
    } catch (err) {
      pushToast({ title: 'Failed', message: err.message, severity: 'urgent' });
    }
  };

  const toggleItemAvail = async (item) => {
    try {
      await api(`/menu/items/${item.id}/availability`, {
        method: 'PATCH',
        body: { is_available: !item.is_available, reason: item.is_available ? 'Paused by manager' : '' },
      });
    } catch (err) {
      pushToast({ title: 'Failed', message: err.message, severity: 'urgent' });
    }
  };

  const escalateOrder = async (orderId) => {
    try {
      await api(`/orders/${orderId}`, { method: 'PATCH', body: { priority: 'urgent' } });
      pushToast({ title: 'Order Escalated', message: 'Kitchen alerted with URGENT priority.', severity: 'warning' });
    } catch (err) {
      pushToast({ title: 'Failed', message: err.message, severity: 'urgent' });
    }
  };

  const handleRequestAction = async (id, status) => {
    try {
      await api(`/requests/${id}`, { method: 'PATCH', body: { status } });
      pushToast({ title: `Request ${status}`, message: 'Updated across dashboards.', severity: 'success' });
    } catch (err) {
      pushToast({ title: 'Failed', message: err.message, severity: 'urgent' });
    }
  };

  const saveStaff = async (e) => {
    e.preventDefault();
    try {
      if (editingStaff) {
        const body = {
          name: staffForm.name,
          phone: staffForm.phone,
          station: staffForm.station,
          permissions: staffForm.permissions,
        };
        await api(`/staff/${editingStaff.id}`, { method: 'PATCH', body });
        pushToast({ title: 'Staff updated', message: `${staffForm.name} saved.`, severity: 'success' });
      } else {
        await api('/staff', { method: 'POST', body: staffForm });
        pushToast({ title: 'Staff account created', message: `${staffForm.name} can now sign in.`, severity: 'success' });
      }
      setStaffModal(false);
      const sRes = await api('/staff');
      setStaff(sRes.staff || []);
    } catch (err) {
      pushToast({ title: 'Failed', message: err.message, severity: 'urgent' });
    }
  };

  const toggleStaffActive = async (member) => {
    try {
      await api(`/staff/${member.id}`, { method: 'PATCH', body: { is_active: !member.is_active } });
      const sRes = await api('/staff');
      setStaff(sRes.staff || []);
    } catch (err) {
      pushToast({ title: 'Failed', message: err.message, severity: 'urgent' });
    }
  };

  const assignWaiterToTable = async () => {
    if (!tableModal) return;
    try {
      await api(`/tables/${tableModal.id}`, {
        method: 'PATCH',
        body: { assigned_waiter_id: assignWaiterId ? Number(assignWaiterId) : null },
      });
      setTableModal(null);
      pushToast({ title: 'Table updated', message: `Waiter assigned to ${tableModal.table_number}.`, severity: 'success' });
    } catch (err) {
      pushToast({ title: 'Failed', message: err.message, severity: 'urgent' });
    }
  };

  const sendAnnouncement = async (e) => {
    e.preventDefault();
    try {
      await api('/announcements', { method: 'POST', body: annForm });
      setAnnForm({ title: '', message: '', target_role: 'all', priority: 'normal' });
      pushToast({ title: 'Broadcast sent!', message: 'Staff received the announcement immediately.', severity: 'success' });
    } catch (err) {
      pushToast({ title: 'Failed', message: err.message, severity: 'urgent' });
    }
  };

  const createComplaint = async (e) => {
    e.preventDefault();
    try {
      await api('/complaints', {
        method: 'POST',
        body: {
          ...compForm,
          table_id: compForm.table_id ? Number(compForm.table_id) : null,
        },
      });
      setCompModal(false);
      setCompForm({ table_id: '', customer_name: '', severity: 'medium', category: 'Service', description: '' });
      pushToast({ title: 'Complaint logged', message: 'Assigned to manager queue.', severity: 'warning' });
    } catch (err) {
      pushToast({ title: 'Failed', message: err.message, severity: 'urgent' });
    }
  };

  const resolveComplaint = async () => {
    if (!resolveTarget) return;
    try {
      await api(`/complaints/${resolveTarget.id}`, {
        method: 'PATCH',
        body: { status: 'resolved', resolution_notes: resolveNotes },
      });
      setResolveTarget(null);
      setResolveNotes('');
      pushToast({ title: 'Complaint resolved', message: 'Resolution saved to history.', severity: 'success' });
    } catch (err) {
      pushToast({ title: 'Failed', message: err.message, severity: 'urgent' });
    }
  };

  const navItems = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'floor', label: 'Live Floor Plan', icon: LayoutGrid },
    { id: 'orders', label: 'Active & Delayed', icon: ClipboardList, badge: delayedOrders.length || orders.length, badgeTone: delayedOrders.length > 0 ? 'danger' : undefined },
    { id: 'billing', label: 'Billing & GST', icon: Receipt },
    { id: 'subscription', label: 'Subscription', icon: Crown },
    { id: 'requests', label: 'Urgent Alerts', icon: BellRing, badge: requests.length, badgeTone: 'orange' },
    { id: 'reports', label: 'Sales & Reports', icon: BarChart3 },
    { id: 'menu', label: 'Menu Manager', icon: UtensilsCrossed },
    { id: 'staff', label: 'Staff & Access', icon: Users },
    { id: 'complaints', label: 'Complaints', icon: MessageSquareWarning, badge: complaints.filter((c) => c.status !== 'resolved').length, badgeTone: 'danger' },
    { id: 'broadcast', label: 'Announcements', icon: Megaphone },
  ];

  return (
    <AppShell
      title="Manager Command Center"
      subtitle={`${user?.name} • Live operations, kitchen SLA, staff, menu & analytics`}
      navItems={navItems}
      activeTab={tab}
      onTabChange={setTab}
      headerActions={
        <button
          onClick={() => downloadWithAuth('/orders/export/csv', 'tablesync-orders.csv')}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-cream-200 hover:bg-cream-100 text-xs font-bold text-ink-800"
        >
          <Download className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Export CSV</span>
        </button>
      }
    >
      {loading ? (
        <div className="py-20 text-center text-ink-400 text-sm">Loading restaurant analytics...</div>
      ) : (
        <>
          {/* OVERVIEW */}
          {tab === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <StatCard
                  label="Revenue Today"
                  value={formatCurrency(kpis.revenue_today, currency)}
                  sublabel={`Avg order: ${formatCurrency(kpis.avg_order_value, currency)}`}
                  icon={IndianRupee}
                  tone="green"
                  onClick={() => setTab('reports')}
                />
                <StatCard
                  label="Active Orders"
                  value={kpis.active_orders || 0}
                  sublabel={`${kpis.completed_today || 0} completed today`}
                  icon={ClipboardList}
                  tone="blue"
                  onClick={() => setTab('orders')}
                />
                <StatCard
                  label="Table Occupancy"
                  value={`${kpis.occupied_tables || 0}/${kpis.total_tables || 0}`}
                  sublabel={`${kpis.available_tables || 0} free • ${kpis.reserved_tables || 0} reserved`}
                  icon={LayoutGrid}
                  tone="brand"
                  onClick={() => setTab('floor')}
                />
                <StatCard
                  label="Avg Prep Time"
                  value={`${kitchen.avg_prep_minutes || 0}m`}
                  sublabel={`${kpis.delayed_orders || 0} delayed (> ${kpis.warn_minutes || 15}m)`}
                  icon={Clock}
                  tone={kpis.delayed_orders > 0 ? 'rose' : 'green'}
                  onClick={() => setTab('orders')}
                />
              </div>

              <div className="grid lg:grid-cols-12 gap-5">
                {/* Station Workload */}
                <div className="lg:col-span-7 bg-white border border-cream-200 rounded-2xl p-5 shadow-card">
                  <h3 className="text-sm font-bold mb-1">Kitchen Station Throughput</h3>
                  <p className="text-xs text-ink-400 mb-4">Live distribution of dishes across restaurant stations</p>
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={(overview?.stationLoad || []).map((s) => ({
                          ...s,
                          stationLabel: String(s.station || '').replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
                        }))}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#EFEBE2" />
                        <XAxis dataKey="stationLabel" tick={{ fontSize: 11 }} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Legend wrapperStyle={{ fontSize: 11 }} />
                        <Bar dataKey="queued" name="Queued" fill="#94A3B8" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="preparing" name="Preparing" fill="#3B82F6" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="ready" name="Ready" fill="#F97316" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="completed" name="Completed" fill="#10B981" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* Urgent Attention Queue */}
                <div className="lg:col-span-5 bg-white border border-cream-200 rounded-2xl p-5 shadow-card flex flex-col">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-sm font-bold">Needs Immediate Attention</h3>
                    <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 text-[11px] font-bold">
                      {delayedOrders.length + requests.length}
                    </span>
                  </div>
                  <div className="space-y-2.5 flex-1 overflow-y-auto max-h-64 scrollbar-thin">
                    {delayedOrders.map((d) => (
                      <div key={d.id} className="p-3 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-rose-900">
                            Delayed: {d.order_code} · Table {d.table_number}
                          </p>
                          <p className="text-[11px] text-rose-700">{d.elapsed_minutes}m elapsed • {d.pending_items} dish(es) pending</p>
                        </div>
                        <button
                          onClick={() => escalateOrder(d.id)}
                          className="shrink-0 px-2.5 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-bold hover:bg-rose-700"
                        >
                          Escalate
                        </button>
                      </div>
                    ))}
                    {requests.map((r) => (
                      <div key={r.id} className="p-3 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-amber-900">
                            Table {r.table_number}: {r.request_type.replace('_', ' ')}
                          </p>
                          <p className="text-[11px] text-amber-700 truncate">{r.requested_by_name} {r.message ? `— ${r.message}` : ''}</p>
                        </div>
                        <button
                          onClick={() => handleRequestAction(r.id, 'resolved')}
                          className="shrink-0 px-2.5 py-1 rounded-lg bg-amber-600 text-white text-[11px] font-bold hover:bg-amber-700"
                        >
                          Resolve
                        </button>
                      </div>
                    ))}
                    {delayedOrders.length === 0 && requests.length === 0 && (
                      <div className="py-10 text-center text-xs text-ink-400">
                        <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto mb-2" />
                        Operations running smoothly — zero escalations!
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Quick Operational Flags */}
              <div className="grid sm:grid-cols-3 gap-4">
                <StatCard label="Open Complaints" value={kpis.open_complaints || 0} icon={MessageSquareWarning} tone="rose" onClick={() => setTab('complaints')} />
                <StatCard label="86'd Menu Items" value={kpis.unavailable_items || 0} icon={Ban} tone="orange" onClick={() => setTab('menu')} />
                <StatCard label="Low Stock Alerts" value={kpis.low_stock_count || 0} icon={AlertTriangle} tone="amber" />
              </div>
            </div>
          )}

          {/* LIVE FLOOR PLAN */}
          {tab === 'floor' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-ink-700">Click any table to assign a waiter or adjust status</h3>
                <button
                  onClick={() => setAddTableModal(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-ink-900 hover:bg-brand-600 text-white text-xs font-bold"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Table
                </button>
              </div>
              <FloorPlan
                tables={tables}
                currency={currency}
                onSelectTable={(t) => {
                  setTableModal(t);
                  setAssignWaiterId(t.assigned_waiter_id || '');
                }}
              />
            </div>
          )}

          {/* ACTIVE & DELAYED ORDERS */}
          {tab === 'orders' && (
            <div className="space-y-4">
              {delayedOrders.length > 0 && (
                <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 text-rose-800">
                    <AlertTriangle className="w-5 h-5 shrink-0" />
                    <span className="text-sm font-bold">{delayedOrders.length} order(s) exceeding the {kpis.warn_minutes}m SLA target</span>
                  </div>
                </div>
              )}

              <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
                {orders.map((ord) => {
                  const mins = elapsedMinutes(ord.created_at);
                  const isDelayed = mins >= Number(kpis.warn_minutes || 15);
                  return (
                    <div
                      key={ord.id}
                      className={`bg-white border rounded-2xl p-5 shadow-card space-y-3 ${isDelayed ? 'border-rose-300 ring-2 ring-rose-100' : 'border-cream-200'}`}
                    >
                      <div className="flex items-start justify-between">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="px-2.5 py-1 rounded-lg bg-ink-900 text-white text-sm font-extrabold">{ord.table_number}</span>
                            <button
                              type="button"
                              onClick={() => setInspectOrderId(ord.id)}
                              className="text-xs font-bold text-brand-600 underline decoration-dotted hover:text-brand-700"
                            >
                              {ord.order_code}
                            </button>
                            {ord.priority === 'urgent' && (
                              <span className="px-1.5 py-0.5 rounded bg-rose-500 text-white text-[10px] font-bold uppercase">URGENT</span>
                            )}
                          </div>
                          <p className="text-[11px] text-ink-400 mt-1">Waiter: {ord.waiter_name} • {mins}m elapsed</p>
                        </div>
                        <span className="text-sm font-extrabold">{formatCurrency(ord.total_amount, currency)}</span>
                      </div>
                      <div className="space-y-1.5 border-t border-cream-200 pt-2.5">
                        {(ord.items || []).map((it) => (
                          <div key={it.id} className="flex items-center justify-between text-xs">
                            <span className="truncate pr-2">{it.quantity}× {it.item_name}</span>
                            <span className={`shrink-0 px-2 py-0.5 rounded-full border text-[10px] font-bold ${ITEM_STATUS_META[it.status]?.pill}`}>
                              {ITEM_STATUS_META[it.status]?.short}
                            </span>
                          </div>
                        ))}
                      </div>
                      <div className="flex gap-2 pt-1">
                        {ord.priority !== 'urgent' && (
                          <button
                            onClick={() => escalateOrder(ord.id)}
                            className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-900 text-xs font-bold"
                          >
                            <Zap className="w-3.5 h-3.5" /> Escalate
                          </button>
                        )}
                        <button
                          onClick={() => setBillOrderId(ord.id)}
                          className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                        >
                          <Receipt className="w-3.5 h-3.5" /> Bill
                        </button>
                        <button
                          onClick={async () => {
                            await api(`/orders/${ord.id}`, { method: 'PATCH', body: { status: 'completed' } });
                            pushToast({ title: 'Order Closed', message: ord.order_code, severity: 'success' });
                          }}
                          className="flex-1 py-1.5 rounded-xl bg-ink-900 hover:bg-brand-600 text-white text-xs font-bold"
                        >
                          Close
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* BILLING & GST INVOICES */}
          {tab === 'billing' && <BillingPanel />}

          {/* MANAGER SUBSCRIPTION VIEW & PAY (Admin keeps full control) */}
          {tab === 'subscription' && <ManagerSubscriptionPanel />}

          {/* URGENT SERVICE REQUESTS */}
          {tab === 'requests' && (
            <div className="bg-white border border-cream-200 rounded-2xl shadow-card overflow-hidden">
              <div className="p-4 border-b border-cream-200">
                <h3 className="text-sm font-bold">Live Table Service Requests ({requests.length})</h3>
              </div>
              {requests.length === 0 ? (
                <div className="p-12 text-center text-sm text-ink-400">No pending service requests.</div>
              ) : (
                <div className="divide-y divide-cream-200">
                  {requests.map((r) => (
                    <div key={r.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded-lg bg-ink-900 text-white text-xs font-bold">Table {r.table_number}</span>
                          <span className="text-sm font-bold capitalize">{r.request_type.replace('_', ' ')}</span>
                          {r.priority === 'urgent' && (
                            <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 text-[10px] font-bold uppercase">Urgent</span>
                          )}
                        </div>
                        <p className="text-xs text-ink-500 mt-1">
                          Requested by {r.requested_by_name} • {formatRelativeTime(r.created_at)}
                          {r.message ? ` — "${r.message}"` : ''}
                        </p>
                      </div>
                      <div className="flex gap-2">
                        {r.status === 'open' && (
                          <button
                            onClick={() => handleRequestAction(r.id, 'acknowledged')}
                            className="px-3 py-1.5 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-900 text-xs font-bold"
                          >
                            Acknowledge
                          </button>
                        )}
                        <button
                          onClick={() => handleRequestAction(r.id, 'resolved')}
                          className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                        >
                          Mark Resolved
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* SALES & REPORTS */}
          {tab === 'reports' && (
            <div className="space-y-5">
              <div className="grid lg:grid-cols-12 gap-5">
                <div className="lg:col-span-7 bg-white border border-cream-200 rounded-2xl p-5 shadow-card">
                  <h3 className="text-sm font-bold mb-1">Hourly Revenue (Last 24 Hours)</h3>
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
                  <h3 className="text-sm font-bold mb-1">Sales by Category</h3>
                  <div className="h-72 mt-3">
                    {(() => {
                      const catData = (overview?.categorySales || [])
                        .map((c) => ({ ...c, revenue: Number(c.revenue || 0) }))
                        .filter((c) => c.revenue > 0);
                      if (!catData.length) {
                        return (
                          <div className="h-full flex items-center justify-center text-xs text-ink-400">
                            No category sales recorded yet.
                          </div>
                        );
                      }
                      return (
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                            <Pie
                              data={catData}
                              dataKey="revenue"
                              nameKey="category"
                              cx="50%"
                              cy="45%"
                              innerRadius={52}
                              outerRadius={86}
                              paddingAngle={3}
                            >
                              {catData.map((_, idx) => (
                                <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                              ))}
                            </Pie>
                            <Tooltip formatter={(val) => formatCurrency(val, currency)} />
                            <Legend wrapperStyle={{ fontSize: 11 }} />
                          </PieChart>
                        </ResponsiveContainer>
                      );
                    })()}
                  </div>
                </div>
              </div>

              <div className="bg-white border border-cream-200 rounded-2xl shadow-card overflow-hidden">
                <div className="p-4 border-b border-cream-200">
                  <h3 className="text-sm font-bold">Top Performing Dishes</h3>
                </div>
                <table className="w-full text-left text-xs">
                  <thead className="bg-cream-50 text-ink-500 uppercase text-[10px]">
                    <tr>
                      <th className="px-4 py-3">Dish</th>
                      <th className="px-4 py-3">Units Sold</th>
                      <th className="px-4 py-3">Gross Revenue</th>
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

          {/* MENU MANAGER */}
          {tab === 'menu' && (
            <div className="space-y-4">
              <div className="bg-white border border-cream-200 rounded-2xl p-4 shadow-card flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold">Menu & Categories ({menuItems.length} dishes)</h3>
                  <p className="text-xs text-ink-400">Add, edit, price, categorize, or pause dishes — updates Waiter & Kitchen instantly.</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="w-4 h-4 text-ink-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      value={menuSearch}
                      onChange={(e) => setMenuSearch(e.target.value)}
                      placeholder="Search dishes..."
                      className="pl-9 pr-3 py-2 rounded-xl border border-cream-300 bg-cream-50 text-xs w-48 outline-none focus:border-brand-500"
                    />
                  </div>
                  <button
                    onClick={() => {
                      setEditingCat(null);
                      setCatForm({ name: '', description: '', station: 'hot_kitchen', sort_order: categories.length + 1 });
                      setCatModal(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-cream-300 bg-cream-50 hover:bg-cream-100 text-xs font-bold text-ink-800"
                  >
                    <FolderPlus className="w-4 h-4" /> Categories
                  </button>
                  <button
                    onClick={() => openMenuModal(null)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-ink-900 hover:bg-brand-600 text-white text-xs font-bold"
                  >
                    <Plus className="w-4 h-4" /> Add Dish
                  </button>
                </div>
              </div>

              {/* Category filter pills */}
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => setMenuCatFilter('all')}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors ${
                    menuCatFilter === 'all' ? 'bg-ink-900 text-white' : 'bg-white border border-cream-200 text-ink-600 hover:bg-cream-100'
                  }`}
                >
                  All ({menuItems.length})
                </button>
                {categories.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => setMenuCatFilter(String(c.id))}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors ${
                      menuCatFilter === String(c.id) ? 'bg-ink-900 text-white' : 'bg-white border border-cream-200 text-ink-600 hover:bg-cream-100'
                    }`}
                  >
                    {c.name} ({menuItems.filter((m) => m.category_id === c.id).length})
                  </button>
                ))}
                <button
                  onClick={() => setMenuCatFilter('unavailable')}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors ${
                    menuCatFilter === 'unavailable' ? 'bg-rose-600 text-white' : 'bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100'
                  }`}
                >
                  86 / Unavailable ({menuItems.filter((m) => !m.is_available).length})
                </button>
              </div>

              <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
                {menuItems
                  .filter((item) => {
                    const catOk =
                      menuCatFilter === 'all' ||
                      (menuCatFilter === 'unavailable' ? !item.is_available : String(item.category_id) === menuCatFilter);
                    const q = menuSearch.trim().toLowerCase();
                    const searchOk =
                      !q ||
                      item.name.toLowerCase().includes(q) ||
                      (item.description || '').toLowerCase().includes(q) ||
                      (item.category_name || '').toLowerCase().includes(q);
                    return catOk && searchOk;
                  })
                  .map((item) => (
                    <div key={item.id} className="bg-white border border-cream-200 rounded-2xl p-4 shadow-card hover-lift flex gap-3.5">
                      <img
                        src={item.image_url || '/images/pasta.jpg'}
                        alt={item.name}
                        className={`w-20 h-20 rounded-xl object-cover shrink-0 ${!item.is_available ? 'grayscale opacity-60' : ''}`}
                      />
                      <div className="min-w-0 flex-1 flex flex-col">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h4 className="text-sm font-bold truncate">{item.name}</h4>
                            <p className="text-[11px] text-ink-400">
                              {item.category_name} • {item.prep_time_minutes}m • {String(item.station || '').replace('_', ' ')}
                            </p>
                          </div>
                          <span className="text-sm font-extrabold shrink-0">{formatCurrency(item.price, currency)}</span>
                        </div>
                        {item.description && (
                          <p className="text-[11px] text-ink-500 mt-1 line-clamp-2">{item.description}</p>
                        )}
                        {Array.isArray(item.dietary_tags) && item.dietary_tags.length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-1.5">
                            {item.dietary_tags.map((tag) => (
                              <span key={tag} className="px-1.5 py-0.5 rounded bg-cream-100 text-[9px] font-bold uppercase text-ink-600">
                                {tag}
                              </span>
                            ))}
                          </div>
                        )}
                        <div className="mt-auto pt-2.5 flex items-center justify-between gap-1">
                          <button
                            onClick={() => toggleItemAvail(item)}
                            className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border ${
                              item.is_available
                                ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                : 'bg-rose-50 border-rose-200 text-rose-700'
                            }`}
                          >
                            {item.is_available ? 'In Stock' : '86 / Off'}
                          </button>
                          <div className="flex gap-1">
                            <button
                              onClick={() => openMenuModal(item)}
                              className="p-1.5 rounded-lg hover:bg-cream-100 text-ink-600"
                              title="Edit dish"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => deleteMenuItem(item)}
                              className="p-1.5 rounded-lg hover:bg-rose-50 text-rose-600"
                              title="Remove dish"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          )}

          {/* STAFF & PERMISSIONS */}
          {tab === 'staff' && (
            <div className="bg-white border border-cream-200 rounded-2xl shadow-card overflow-hidden">
              <div className="p-4 border-b border-cream-200 flex items-center justify-between">
                <h3 className="text-sm font-bold">Restaurant Staff Directory ({staff.length})</h3>
                <button
                  onClick={() => {
                    setEditingStaff(null);
                    setStaffForm({ name: '', email: '', password: '', role: 'waiter', phone: '', station: 'all', permissions: {} });
                    setStaffModal(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-ink-900 hover:bg-brand-600 text-white text-xs font-bold"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Staff
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-cream-50 text-ink-500 uppercase text-[10px]">
                    <tr>
                      <th className="px-4 py-3">Member</th>
                      <th className="px-4 py-3">Role</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Phone</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-cream-200">
                    {staff.map((m) => (
                      <tr key={m.id}>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2.5">
                            <span className="w-8 h-8 rounded-full bg-cream-200 text-ink-800 text-[11px] font-bold flex items-center justify-center">
                              {m.avatar_initials}
                            </span>
                            <div>
                              <p className="font-bold text-ink-900 flex items-center gap-1.5">
                                {m.name}
                                {m.is_online && <span className="w-2 h-2 rounded-full bg-emerald-500" title="Online now" />}
                              </p>
                              <p className="text-[11px] text-ink-400">{m.email}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 capitalize font-semibold">{m.role}</td>
                        <td className="px-4 py-3">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${m.is_active ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-rose-50 text-rose-700 border-rose-200'}`}>
                            {m.is_active ? 'Active' : 'Disabled'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-ink-500">{m.phone || '—'}</td>
                        <td className="px-4 py-3 text-right space-x-2">
                          <button
                            onClick={() => {
                              setEditingStaff(m);
                              setStaffForm({
                                name: m.name,
                                email: m.email,
                                password: '',
                                role: m.role,
                                phone: m.phone || '',
                                station: m.station || 'all',
                                permissions: m.permissions || {},
                              });
                              setStaffModal(true);
                            }}
                            className="px-2.5 py-1 rounded-lg bg-cream-100 hover:bg-cream-200 font-bold"
                          >
                            Edit / Perms
                          </button>
                          {m.id !== user.id && m.role !== 'admin' && (
                            <button
                              onClick={() => toggleStaffActive(m)}
                              className="px-2.5 py-1 rounded-lg border border-cream-300 hover:bg-rose-50 hover:text-rose-600 font-bold"
                            >
                              {m.is_active ? 'Disable' : 'Enable'}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* CUSTOMER COMPLAINTS */}
          {tab === 'complaints' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold">Customer Complaints & Recovery</h3>
                <button
                  onClick={() => setCompModal(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-ink-900 hover:bg-brand-600 text-white text-xs font-bold"
                >
                  <Plus className="w-3.5 h-3.5" /> Log Complaint
                </button>
              </div>
              <div className="grid md:grid-cols-2 gap-4">
                {complaints.map((c) => (
                  <div key={c.id} className="bg-white border border-cream-200 rounded-2xl p-5 shadow-card space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-sm font-bold">{c.customer_name || 'Guest'}</span>
                        {c.table_number && <span className="ml-2 px-2 py-0.5 rounded bg-cream-100 text-[11px] font-bold">Table {c.table_number}</span>}
                        <p className="text-[11px] text-ink-400 mt-0.5">{c.category} • Reported {formatRelativeTime(c.created_at)}</p>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          c.status === 'resolved'
                            ? 'bg-emerald-50 text-emerald-700'
                            : c.severity === 'critical' || c.severity === 'high'
                            ? 'bg-rose-100 text-rose-700'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {c.status === 'resolved' ? 'Resolved' : c.severity}
                      </span>
                    </div>
                    <p className="text-xs text-ink-700 leading-relaxed">{c.description}</p>
                    {c.resolution_notes && (
                      <p className="text-[11px] text-emerald-700 bg-emerald-50 rounded-lg p-2">Resolution: {c.resolution_notes}</p>
                    )}
                    {c.status !== 'resolved' && (
                      <button
                        onClick={() => {
                          setResolveTarget(c);
                          setResolveNotes('');
                        }}
                        className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                      >
                        Resolve Complaint
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ANNOUNCEMENTS */}
          {tab === 'broadcast' && (
            <div className="grid lg:grid-cols-12 gap-5">
              <form onSubmit={sendAnnouncement} className="lg:col-span-5 bg-white border border-cream-200 rounded-2xl p-5 shadow-card space-y-4">
                <h3 className="text-sm font-bold flex items-center gap-2">
                  <Megaphone className="w-4 h-4 text-brand-500" /> Broadcast Real-Time Announcement
                </h3>
                <div>
                  <label className="block text-xs font-semibold mb-1">Target Audience</label>
                  <select
                    value={annForm.target_role}
                    onChange={(e) => setAnnForm({ ...annForm, target_role: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm bg-cream-50"
                  >
                    <option value="all">All Restaurant Staff</option>
                    <option value="waiter">Waiters Only</option>
                    <option value="kitchen">Kitchen Staff Only</option>
                    <option value="manager">Managers Only</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Priority</label>
                  <select
                    value={annForm.priority}
                    onChange={(e) => setAnnForm({ ...annForm, priority: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm bg-cream-50"
                  >
                    <option value="normal">Normal</option>
                    <option value="important">Important</option>
                    <option value="urgent">Urgent Alert</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Headline</label>
                  <input
                    required
                    value={annForm.title}
                    onChange={(e) => setAnnForm({ ...annForm, title: e.target.value })}
                    placeholder="e.g., VIP Party Arriving in 10 mins"
                    className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Message</label>
                  <textarea
                    required
                    rows={4}
                    value={annForm.message}
                    onChange={(e) => setAnnForm({ ...annForm, message: e.target.value })}
                    placeholder="Clear instructions for the team..."
                    className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm resize-none"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-sm font-bold"
                >
                  <Send className="w-4 h-4" /> Send Broadcast Now
                </button>
              </form>

              <div className="lg:col-span-7 bg-white border border-cream-200 rounded-2xl p-5 shadow-card space-y-3">
                <h3 className="text-sm font-bold">Recent Broadcasts</h3>
                <div className="space-y-2.5">
                  {announcements.map((a) => (
                    <div key={a.id} className="p-3.5 rounded-xl bg-cream-50 border border-cream-200">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold">{a.title}</span>
                        <span className="px-2 py-0.5 rounded-full bg-white border border-cream-200 text-[10px] font-bold uppercase">
                          To: {a.target_role}
                        </span>
                      </div>
                      <p className="text-xs text-ink-600 mt-1">{a.message}</p>
                      <p className="text-[10px] text-ink-400 mt-1.5">
                        {a.author_name} • {formatRelativeTime(a.created_at)}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* ASSIGN WAITER TO TABLE MODAL */}
      <Modal
        open={Boolean(tableModal)}
        onClose={() => setTableModal(null)}
        title={tableModal ? `Manage Table ${tableModal.table_number}` : ''}
        subtitle="Reassign waiter or monitor live table status"
        size="sm"
      >
        {tableModal && (
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-semibold mb-1">Assigned Waiter</label>
              <select
                value={assignWaiterId}
                onChange={(e) => setAssignWaiterId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm"
              >
                <option value="">Unassigned</option>
                {waiters.map((w) => (
                  <option key={w.id} value={w.id}>{w.name} ({w.role})</option>
                ))}
              </select>
            </div>
            <button
              onClick={assignWaiterToTable}
              className="w-full py-2.5 rounded-xl bg-ink-900 text-white text-xs font-bold hover:bg-brand-600"
            >
              Save Assignment
            </button>
          </div>
        )}
      </Modal>

      {/* MENU ITEM MODAL */}
      <Modal
        open={menuModal}
        onClose={() => setMenuModal(false)}
        title={editingItem ? 'Edit Menu Dish' : 'Add New Menu Dish'}
        size="md"
      >
        <form onSubmit={saveMenuItem} className="space-y-3.5">
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">Dish Name</label>
              <input required value={itemForm.name} onChange={(e) => setItemForm({ ...itemForm, name: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Category</label>
              <select required value={itemForm.category_id} onChange={(e) => setItemForm({ ...itemForm, category_id: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm">
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
          </div>
          <div className="grid sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">Price ({currency})</label>
              <input required type="number" step="0.01" min="0" value={itemForm.price} onChange={(e) => setItemForm({ ...itemForm, price: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Prep (min)</label>
              <input required type="number" min="1" value={itemForm.prep_time_minutes} onChange={(e) => setItemForm({ ...itemForm, prep_time_minutes: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Station</label>
              <select value={itemForm.station} onChange={(e) => setItemForm({ ...itemForm, station: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm">
                {STATIONS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Description</label>
            <textarea rows={2} value={itemForm.description} onChange={(e) => setItemForm({ ...itemForm, description: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Dietary & Highlight Tags</label>
            <div className="flex flex-wrap gap-1.5">
              {DIETARY_TAG_OPTIONS.map((tag) => {
                const active = (itemForm.dietary_tags || []).includes(tag);
                return (
                  <button
                    type="button"
                    key={tag}
                    onClick={() => toggleDietaryTag(tag)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold capitalize border ${
                      active ? 'bg-brand-500 text-white border-brand-500' : 'bg-cream-50 border-cream-300 text-ink-600'
                    }`}
                  >
                    {tag}
                  </button>
                );
              })}
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Dish Image (preset or URL)</label>
            <div className="flex flex-wrap gap-1.5 mb-2">
              {IMAGE_PRESETS.map((p) => (
                <button
                  type="button"
                  key={p.url}
                  onClick={() => setItemForm({ ...itemForm, image_url: p.url })}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${itemForm.image_url === p.url ? 'bg-ink-900 text-white border-ink-900' : 'bg-cream-50 border-cream-300 text-ink-600'}`}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-3">
              <img
                src={itemForm.image_url || '/images/pasta.jpg'}
                alt="Preview"
                className="w-12 h-12 rounded-xl object-cover border border-cream-200 shrink-0"
              />
              <input
                value={itemForm.image_url}
                onChange={(e) => setItemForm({ ...itemForm, image_url: e.target.value })}
                placeholder="/images/pasta.jpg or https://..."
                className="flex-1 px-3 py-2 rounded-xl border border-cream-300 text-xs"
              />
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(itemForm.is_available)}
              onChange={(e) => setItemForm({ ...itemForm, is_available: e.target.checked })}
              className="w-4 h-4 accent-brand-500"
            />
            <span>Available for ordering</span>
          </label>
          {!itemForm.is_available && (
            <input
              value={itemForm.unavailable_reason}
              onChange={(e) => setItemForm({ ...itemForm, unavailable_reason: e.target.value })}
              placeholder="Reason unavailable (shown to waiters)..."
              className="w-full px-3 py-2 rounded-xl border border-rose-300 bg-rose-50 text-xs"
            />
          )}
          <button type="submit" className="w-full py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-sm font-bold">
            {editingItem ? 'Save Changes' : 'Create Dish'}
          </button>
        </form>
      </Modal>

      {/* MANAGE CATEGORIES MODAL */}
      <Modal
        open={catModal}
        onClose={() => {
          setCatModal(false);
          setEditingCat(null);
        }}
        title={editingCat ? `Edit Category: ${editingCat.name}` : 'Manage Menu Categories'}
        subtitle="Create or edit sections shown across Waiter & Kitchen menus"
        size="md"
      >
        <div className="space-y-5">
          <form onSubmit={saveCategory} className="space-y-3 p-4 rounded-xl bg-cream-50 border border-cream-200">
            <p className="text-xs font-bold text-ink-700">{editingCat ? 'Update Selected Category' : 'Add New Category'}</p>
            <div className="grid sm:grid-cols-2 gap-2.5">
              <input
                required
                placeholder="Category name (e.g., Wood-Fired Sides)"
                value={catForm.name}
                onChange={(e) => setCatForm({ ...catForm, name: e.target.value })}
                className="px-3 py-2 rounded-xl border border-cream-300 text-xs"
              />
              <select
                value={catForm.station}
                onChange={(e) => setCatForm({ ...catForm, station: e.target.value })}
                className="px-3 py-2 rounded-xl border border-cream-300 text-xs"
              >
                {STATIONS.map((s) => (
                  <option key={s.value} value={s.value}>{s.label}</option>
                ))}
              </select>
            </div>
            <input
              placeholder="Short description..."
              value={catForm.description}
              onChange={(e) => setCatForm({ ...catForm, description: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-cream-300 text-xs"
            />
            <div className="flex gap-2">
              {editingCat && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingCat(null);
                    setCatForm({ name: '', description: '', station: 'hot_kitchen', sort_order: categories.length + 1 });
                  }}
                  className="px-3 py-2 rounded-xl border border-cream-300 text-xs font-bold"
                >
                  Cancel Edit
                </button>
              )}
              <button type="submit" className="flex-1 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-bold">
                {editingCat ? 'Save Category' : 'Add Category'}
              </button>
            </div>
          </form>

          <div className="space-y-2 max-h-60 overflow-y-auto scrollbar-thin">
            {categories.map((c) => (
              <div key={c.id} className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border border-cream-200 bg-white">
                <div className="min-w-0">
                  <p className="text-xs font-bold truncate">{c.name}</p>
                  <p className="text-[10px] text-ink-400">
                    {String(c.station || '').replace('_', ' ')} • {menuItems.filter((m) => m.category_id === c.id).length} dishes
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setEditingCat(c);
                    setCatForm({ name: c.name, description: c.description || '', station: c.station, sort_order: c.sort_order });
                  }}
                  className="px-2.5 py-1 rounded-lg bg-cream-100 hover:bg-cream-200 text-[11px] font-bold"
                >
                  Edit
                </button>
              </div>
            ))}
          </div>
        </div>
      </Modal>

      {/* STAFF & PERMISSIONS MODAL */}
      <Modal
        open={staffModal}
        onClose={() => setStaffModal(false)}
        title={editingStaff ? `Edit Staff: ${editingStaff.name}` : 'Create Staff Account'}
        size="md"
      >
        <form onSubmit={saveStaff} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">Full Name</label>
              <input required value={staffForm.name} onChange={(e) => setStaffForm({ ...staffForm, name: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Phone</label>
              <input value={staffForm.phone} onChange={(e) => setStaffForm({ ...staffForm, phone: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm" />
            </div>
          </div>
          {!editingStaff && (
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Email</label>
                <input required type="email" value={staffForm.email} onChange={(e) => setStaffForm({ ...staffForm, email: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Initial Password</label>
                <input required type="password" minLength={6} value={staffForm.password} onChange={(e) => setStaffForm({ ...staffForm, password: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm" />
              </div>
            </div>
          )}
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">Role</label>
              <select disabled={Boolean(editingStaff)} value={staffForm.role} onChange={(e) => setStaffForm({ ...staffForm, role: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm disabled:opacity-60">
                <option value="waiter">Waiter</option>
                <option value="kitchen">Kitchen Staff</option>
                {user?.role === 'admin' && <option value="manager">Manager</option>}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Station</label>
              <select value={staffForm.station} onChange={(e) => setStaffForm({ ...staffForm, station: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm">
                <option value="all">All Stations</option>
                {STATIONS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
              </select>
            </div>
          </div>
          {editingStaff && (
            <div className="space-y-2 border-t border-cream-200 pt-3">
              <p className="text-xs font-bold uppercase tracking-wider text-ink-500">Granular Permissions</p>
              <div className="grid sm:grid-cols-2 gap-2">
                {Object.entries(PERMISSION_LABELS).map(([k, label]) => (
                  <label key={k} className="flex items-center gap-2 text-xs p-2 rounded-lg bg-cream-50 border border-cream-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(staffForm.permissions?.[k])}
                      onChange={(e) =>
                        setStaffForm({ ...staffForm, permissions: { ...staffForm.permissions, [k]: e.target.checked } })
                      }
                      className="rounded accent-brand-500"
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </div>
          )}
          <button type="submit" className="w-full py-2.5 rounded-xl bg-ink-900 hover:bg-brand-600 text-white text-sm font-bold">
            Save Staff Member
          </button>
        </form>
      </Modal>

      {/* LOG COMPLAINT MODAL */}
      <Modal open={compModal} onClose={() => setCompModal(false)} title="Log Customer Complaint" size="sm">
        <form onSubmit={createComplaint} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <select value={compForm.table_id} onChange={(e) => setCompForm({ ...compForm, table_id: e.target.value })} className="px-3 py-2 rounded-xl border border-cream-300 text-xs">
              <option value="">Table (optional)</option>
              {tables.map((t) => <option key={t.id} value={t.id}>{t.table_number}</option>)}
            </select>
            <select value={compForm.severity} onChange={(e) => setCompForm({ ...compForm, severity: e.target.value })} className="px-3 py-2 rounded-xl border border-cream-300 text-xs">
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="critical">Critical</option>
            </select>
          </div>
          <input value={compForm.customer_name} onChange={(e) => setCompForm({ ...compForm, customer_name: e.target.value })} placeholder="Customer name" className="w-full px-3 py-2 rounded-xl border border-cream-300 text-xs" />
          <input value={compForm.category} onChange={(e) => setCompForm({ ...compForm, category: e.target.value })} placeholder="Category (e.g., Wait Time, Food Quality)" className="w-full px-3 py-2 rounded-xl border border-cream-300 text-xs" />
          <textarea required rows={3} value={compForm.description} onChange={(e) => setCompForm({ ...compForm, description: e.target.value })} placeholder="Describe issue..." className="w-full px-3 py-2 rounded-xl border border-cream-300 text-xs" />
          <button type="submit" className="w-full py-2.5 rounded-xl bg-rose-600 text-white text-xs font-bold">Submit Complaint</button>
        </form>
      </Modal>

      {/* Add Table Modal */}
      <Modal open={addTableModal} onClose={() => setAddTableModal(false)} title="Add Restaurant Table" size="sm">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              await api('/tables', { method: 'POST', body: newTableForm });
              setAddTableModal(false);
              setNewTableForm({ table_number: '', label: '', zone: 'Main Dining', capacity: 4 });
              pushToast({ title: 'Table added', message: 'Synced to all floor plans.', severity: 'success' });
            } catch (err) {
              pushToast({ title: 'Error', message: err.message, severity: 'urgent' });
            }
          }}
          className="space-y-3"
        >
          <div className="grid grid-cols-2 gap-2">
            <input required placeholder="Table # (e.g., T13)" value={newTableForm.table_number} onChange={(e) => setNewTableForm({ ...newTableForm, table_number: e.target.value })} className="px-3 py-2 rounded-xl border border-cream-300 text-sm" />
            <input required type="number" min={1} max={30} placeholder="Seats" value={newTableForm.capacity} onChange={(e) => setNewTableForm({ ...newTableForm, capacity: Number(e.target.value) })} className="px-3 py-2 rounded-xl border border-cream-300 text-sm" />
          </div>
          <input placeholder="Label (e.g., Patio Corner)" value={newTableForm.label} onChange={(e) => setNewTableForm({ ...newTableForm, label: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm" />
          <select value={newTableForm.zone} onChange={(e) => setNewTableForm({ ...newTableForm, zone: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm">
            <option value="Main Dining">Main Dining</option>
            <option value="Terrace">Terrace</option>
            <option value="Private Lounge">Private Lounge</option>
          </select>
          <button type="submit" className="w-full py-2.5 rounded-xl bg-brand-500 text-white text-sm font-bold">Add Table</button>
        </form>
      </Modal>

      {/* Order Detail & Audit Modal */}
      <OrderDetailModal orderId={inspectOrderId} onClose={() => setInspectOrderId(null)} />
      <BillingModal orderId={billOrderId} onClose={() => setBillOrderId(null)} />

      {/* RESOLVE COMPLAINT MODAL */}
      <Modal open={Boolean(resolveTarget)} onClose={() => setResolveTarget(null)} title="Resolve Complaint" size="sm">
        <div className="space-y-3">
          <textarea
            rows={3}
            value={resolveNotes}
            onChange={(e) => setResolveNotes(e.target.value)}
            placeholder="Resolution taken (e.g., complimentary dessert, apology)..."
            className="w-full px-3 py-2 rounded-xl border border-cream-300 text-xs"
          />
          <button onClick={resolveComplaint} className="w-full py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold">
            Confirm Resolved
          </button>
        </div>
      </Modal>
    </AppShell>
  );
}
