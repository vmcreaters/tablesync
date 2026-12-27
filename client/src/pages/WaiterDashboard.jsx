import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  LayoutGrid,
  ClipboardList,
  BellRing,
  History,
  Plus,
  Minus,
  Send,
  Search,
  ShoppingBag,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Droplets,
  Utensils,
  FileText,
  Receipt,
  Sparkles,
  Megaphone,
  ChefHat,
  Ban,
  Trash2,
  Users,
} from 'lucide-react';
import AppShell from '../components/AppShell';
import FloorPlan from '../components/FloorPlan';
import Modal from '../components/Modal';
import OrderDetailModal from '../components/OrderDetailModal';
import BillingModal from '../components/BillingModal';
import { useAuth } from '../context/AuthContext';
import { useRealtime } from '../context/RealtimeContext';
import { api } from '../lib/api';
import {
  ITEM_STATUS_META,
  REQUEST_TYPES,
  TABLE_STATUS_META,
  elapsedMinutes,
  formatCurrency,
  formatRelativeTime,
} from '../lib/constants';

const REQ_ICONS = {
  water: Droplets,
  extra_plates: Utensils,
  tissues: FileText,
  bill: Receipt,
  cleaning: Sparkles,
  assistance: BellRing,
};

export default function WaiterDashboard() {
  const { user, currency, settings } = useAuth();
  const { subscribe, pushToast, announcements } = useRealtime();

  const [tab, setTab] = useState('floor');
  const [tables, setTables] = useState([]);
  const [categories, setCategories] = useState([]);
  const [menuItems, setMenuItems] = useState([]);
  const [activeOrders, setActiveOrders] = useState([]);
  const [completedOrders, setCompletedOrders] = useState([]);
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);

  // Selected table drawer/modal
  const [selectedTable, setSelectedTable] = useState(null);
  const [tableDetail, setTableDetail] = useState(null);
  const [reserveName, setReserveName] = useState('');
  const [guestInput, setGuestInput] = useState(2);

  // Order builder state
  const [orderingTable, setOrderingTable] = useState(null);
  const [appendOrderId, setAppendOrderId] = useState(null);
  const [activeCat, setActiveCat] = useState('all');
  const [menuSearch, setMenuSearch] = useState('');
  const [cart, setCart] = useState([]); // { key, menu_item_id, name, price, quantity, seat_label, special_instructions, image_url }
  const [orderPriority, setOrderPriority] = useState('normal');
  const [orderNotes, setOrderNotes] = useState('');
  const [submittingOrder, setSubmittingOrder] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());
  const [dupWarning, setDupWarning] = useState(null);

  // Serve confirmation modal (prevent serving wrong table)
  const [serveConfirm, setServeConfirm] = useState(null); // { order, item }

  // Service request modal
  const [reqModalTable, setReqModalTable] = useState(null);
  const [reqNote, setReqNote] = useState('');

  // History search & receipt modal
  const [historySearch, setHistorySearch] = useState('');
  const [inspectOrderId, setInspectOrderId] = useState(null);
  const [billOrderId, setBillOrderId] = useState(null);
  const [complaintModalTable, setComplaintModalTable] = useState(null);
  const [complaintForm, setComplaintForm] = useState({ customer_name: '', category: 'Food Quality', severity: 'medium', description: '' });

  const loadAll = useCallback(async () => {
    try {
      const [tRes, mRes, oActive, oDone, rRes] = await Promise.all([
        api('/tables'),
        api('/menu'),
        api('/orders?status=active'),
        api('/orders?status=completed&limit=60'),
        api('/requests?status=active'),
      ]);
      setTables(tRes.tables || []);
      setCategories(mRes.categories || []);
      setMenuItems(mRes.items || []);
      setActiveOrders(oActive.orders || []);
      setCompletedOrders(oDone.orders || []);
      setRequests(rRes.requests || []);
    } catch (err) {
      pushToast({ title: 'Load error', message: err.message, severity: 'urgent' });
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  const loadTableDetail = useCallback(async (tableId) => {
    try {
      const data = await api(`/tables/${tableId}`);
      setTableDetail(data);
      setGuestInput(data.table.guest_count || 2);
      setSelectedTable(data.table);
    } catch (err) {
      pushToast({ title: 'Table error', message: err.message, severity: 'warning' });
    }
  }, [pushToast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // Real-time Socket.IO sync
  useEffect(() => {
    const unsubs = [
      subscribe('table:updated', (tbl) => {
        setTables((prev) => {
          const exists = prev.some((t) => t.id === tbl.id);
          return exists ? prev.map((t) => (t.id === tbl.id ? tbl : t)) : [...prev, tbl];
        });
        setSelectedTable((curr) => (curr?.id === tbl.id ? tbl : curr));
      }),
      subscribe('order:created', (ord) => {
        setActiveOrders((prev) => [ord, ...prev.filter((o) => o.id !== ord.id)]);
        if (selectedTable?.id === ord.table_id) loadTableDetail(ord.table_id);
      }),
      subscribe('order:updated', (ord) => {
        if (ord.status === 'open') {
          setActiveOrders((prev) => {
            const exists = prev.some((o) => o.id === ord.id);
            return exists ? prev.map((o) => (o.id === ord.id ? ord : o)) : [ord, ...prev];
          });
        } else {
          setActiveOrders((prev) => prev.filter((o) => o.id !== ord.id));
          if (ord.status === 'completed') {
            setCompletedOrders((prev) => [ord, ...prev.filter((o) => o.id !== ord.id)]);
          }
        }
        if (selectedTable?.id === ord.table_id) loadTableDetail(ord.table_id);
      }),
      subscribe('order:item:updated', ({ order }) => {
        if (!order) return;
        if (order.status === 'open') {
          setActiveOrders((prev) => prev.map((o) => (o.id === order.id ? order : o)));
        }
        if (selectedTable?.id === order.table_id) loadTableDetail(order.table_id);
      }),
      subscribe('menu:availability', (item) => {
        setMenuItems((prev) => prev.map((m) => (m.id === item.id ? item : m)));
        if (!item.is_available) {
          setCart((prev) => prev.filter((c) => c.menu_item_id !== item.id));
        }
      }),
      subscribe('menu:updated', () => {
        api('/menu').then((r) => {
          setCategories(r.categories || []);
          setMenuItems(r.items || []);
        }).catch(() => {});
      }),
      subscribe('request:created', (req) => {
        setRequests((prev) => [req, ...prev.filter((r) => r.id !== req.id)]);
      }),
      subscribe('request:updated', (req) => {
        setRequests((prev) =>
          req.status === 'resolved' ? prev.filter((r) => r.id !== req.id) : prev.map((r) => (r.id === req.id ? req : r))
        );
      }),
    ];
    return () => unsubs.forEach((fn) => fn());
  }, [subscribe, selectedTable?.id, loadTableDetail]);

  const readyDishes = useMemo(() => {
    const list = [];
    for (const o of activeOrders) {
      for (const it of o.items || []) {
        if (it.status === 'ready') list.push({ order: o, item: it });
      }
    }
    return list;
  }, [activeOrders]);

  const filteredMenu = useMemo(() => {
    return menuItems.filter((m) => {
      const catOk = activeCat === 'all' || String(m.category_id) === String(activeCat);
      const q = menuSearch.trim().toLowerCase();
      const searchOk = !q || m.name.toLowerCase().includes(q) || m.description.toLowerCase().includes(q);
      return catOk && searchOk;
    });
  }, [menuItems, activeCat, menuSearch]);

  const cartSubtotal = useMemo(() => cart.reduce((s, c) => s + Number(c.price) * c.quantity, 0), [cart]);
  const taxRate = Number(settings?.tax_rate ?? 5);
  const cartTax = (cartSubtotal * taxRate) / 100;
  const cartTotal = cartSubtotal + cartTax;

  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    if (!q) return completedOrders;
    return completedOrders.filter(
      (o) =>
        o.order_code.toLowerCase().includes(q) ||
        o.table_number.toLowerCase().includes(q) ||
        o.waiter_name.toLowerCase().includes(q)
    );
  }, [completedOrders, historySearch]);

  const startOrderForTable = (table, existingOrder = null) => {
    setOrderingTable(table);
    setAppendOrderId(existingOrder?.id || null);
    setGuestInput(table.guest_count || existingOrder?.guest_count || 2);
    setCart([]);
    setOrderNotes('');
    setOrderPriority('normal');
    setIdempotencyKey(crypto.randomUUID());
    setDupWarning(null);
    setSelectedTable(null);
    setTab('order');
  };

  const addToCart = (item) => {
    if (!item.is_available) return;
    setCart((prev) => {
      const idx = prev.findIndex((c) => c.menu_item_id === item.id && !c.special_instructions && c.seat_label === 'Shared');
      if (idx >= 0) {
        return prev.map((c, i) => (i === idx ? { ...c, quantity: c.quantity + 1 } : c));
      }
      return [
        ...prev,
        {
          key: `${item.id}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          menu_item_id: item.id,
          name: item.name,
          price: Number(item.price),
          image_url: item.image_url,
          quantity: 1,
          seat_label: 'Shared',
          special_instructions: '',
        },
      ];
    });
  };

  const updateCartItem = (key, patch) => {
    setCart((prev) =>
      prev
        .map((c) => (c.key === key ? { ...c, ...patch } : c))
        .filter((c) => c.quantity > 0)
    );
  };

  const submitOrder = async (forceDuplicate = false) => {
    if (!orderingTable || !cart.length || submittingOrder) return;
    setSubmittingOrder(true);
    try {
      const payloadItems = cart.map((c) => ({
        menu_item_id: c.menu_item_id,
        quantity: c.quantity,
        seat_label: c.seat_label || 'Shared',
        special_instructions: c.special_instructions || '',
      }));

      if (appendOrderId) {
        const res = await api(`/orders/${appendOrderId}/items`, {
          method: 'POST',
          body: { batch_id: idempotencyKey, force_duplicate: forceDuplicate, items: payloadItems },
        });
        pushToast({
          title: `Dishes added to ${res.order.order_code}`,
          message: `Sent straight to kitchen for Table ${orderingTable.table_number}.`,
          severity: 'success',
        });
      } else {
        const res = await api('/orders', {
          method: 'POST',
          body: {
            table_id: orderingTable.id,
            guest_count: Number(guestInput) || 2,
            priority: orderPriority,
            notes: orderNotes,
            idempotency_key: idempotencyKey,
            force_duplicate: forceDuplicate,
            items: payloadItems,
          },
        });
        pushToast({
          title: res.deduplicated ? 'Order already sent' : `Order ${res.order.order_code} sent!`,
          message: `Kitchen received Table ${orderingTable.table_number} order immediately.`,
          severity: 'success',
        });
      }

      setCart([]);
      setDupWarning(null);
      setOrderNotes('');
      setAppendOrderId(null);
      setIdempotencyKey(crypto.randomUUID());
      setTab('active');
    } catch (err) {
      if (err.code === 'POSSIBLE_DUPLICATE') {
        setDupWarning(err.message);
      } else {
        pushToast({ title: 'Order failed', message: err.message, severity: 'urgent' });
      }
    } finally {
      setSubmittingOrder(false);
    }
  };

  const handleTableStatus = async (tableId, status, extra = {}) => {
    try {
      await api(`/tables/${tableId}`, { method: 'PATCH', body: { status, ...extra } });
      await loadTableDetail(tableId);
      pushToast({ title: 'Table updated', message: `Marked as ${TABLE_STATUS_META[status]?.label}`, severity: 'info' });
    } catch (err) {
      pushToast({ title: 'Update failed', message: err.message, severity: 'warning' });
    }
  };

  const markItemServed = async (order, item) => {
    try {
      await api(`/orders/${order.id}/items/${item.id}/status`, {
        method: 'PATCH',
        body: { status: 'completed' },
      });
      setServeConfirm(null);
      pushToast({
        title: `Served to Table ${order.table_number}`,
        message: `${item.quantity}x ${item.item_name} marked Completed.`,
        severity: 'success',
      });
    } catch (err) {
      pushToast({ title: 'Action failed', message: err.message, severity: 'urgent' });
    }
  };

  const sendServiceRequest = async (tableId, requestType) => {
    try {
      await api('/requests', {
        method: 'POST',
        body: {
          table_id: tableId,
          request_type: requestType,
          priority: requestType === 'assistance' ? 'urgent' : 'normal',
          message: reqNote,
        },
      });
      setReqNote('');
      setReqModalTable(null);
      pushToast({
        title: requestType === 'assistance' ? 'Manager Alerted!' : 'Request sent',
        message: `Table request dispatched in real time.`,
        severity: requestType === 'assistance' ? 'warning' : 'success',
      });
    } catch (err) {
      pushToast({ title: 'Request failed', message: err.message, severity: 'urgent' });
    }
  };

  const navItems = [
    { id: 'floor', label: 'Floor Plan', icon: LayoutGrid, badge: readyDishes.length || 0, badgeTone: 'orange' },
    { id: 'order', label: orderingTable ? `Order · ${orderingTable.table_number}` : 'Take Order', icon: ShoppingBag, badge: cart.reduce((s, c) => s + c.quantity, 0) },
    { id: 'active', label: 'Live Orders', icon: ClipboardList, badge: activeOrders.length },
    { id: 'ready', label: 'Ready to Serve', icon: BellRing, badge: readyDishes.length, badgeTone: 'orange' },
    { id: 'history', label: 'Order History', icon: History },
  ];

  return (
    <AppShell
      title="Waiter Station"
      subtitle={`Welcome, ${user?.name} • Tap a table to seat guests, order, or serve`}
      navItems={navItems}
      activeTab={tab}
      onTabChange={setTab}
      headerActions={
        readyDishes.length > 0 && (
          <button
            onClick={() => setTab('ready')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold shadow-sm animate-pulse"
          >
            <BellRing className="w-3.5 h-3.5" />
            {readyDishes.length} Ready!
          </button>
        )
      }
    >
      {/* Latest Announcement Banner */}
      {announcements.length > 0 && (
        <div className="mb-5 flex items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-brand-50 border border-brand-200 text-brand-900">
          <div className="flex items-center gap-2.5 min-w-0">
            <Megaphone className="w-4 h-4 text-brand-600 shrink-0" />
            <div className="min-w-0">
              <span className="text-xs font-bold">{announcements[0].title}:</span>{' '}
              <span className="text-xs text-brand-800">{announcements[0].message}</span>
            </div>
          </div>
          <span className="text-[10px] font-semibold text-brand-600 shrink-0">{formatRelativeTime(announcements[0].created_at)}</span>
        </div>
      )}

      {loading ? (
        <div className="py-20 text-center text-ink-400 text-sm">Loading restaurant floor plan...</div>
      ) : (
        <>
          {/* FLOOR PLAN TAB */}
          {tab === 'floor' && (
            <FloorPlan
              tables={tables}
              selectedTableId={selectedTable?.id}
              currency={currency}
              onSelectTable={(t) => loadTableDetail(t.id)}
            />
          )}

          {/* TAKE ORDER / MENU TAB */}
          {tab === 'order' && (
            <div className="grid lg:grid-cols-12 gap-5 items-start">
              {/* Menu Column */}
              <div className="lg:col-span-8 space-y-4">
                <div className="bg-white border border-cream-200 rounded-2xl p-4 shadow-card flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <label className="text-xs font-bold text-ink-500 uppercase tracking-wider">Table:</label>
                    <select
                      value={orderingTable?.id || ''}
                      onChange={(e) => {
                        const found = tables.find((t) => t.id === Number(e.target.value));
                        setOrderingTable(found || null);
                        setAppendOrderId(found?.active_order?.id || null);
                        if (found) setGuestInput(found.guest_count || 2);
                      }}
                      className="px-3 py-1.5 rounded-xl border border-cream-300 bg-cream-50 text-sm font-bold text-ink-900 outline-none focus:border-brand-500"
                    >
                      <option value="">Select a table...</option>
                      {tables.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.table_number} — {t.zone} ({TABLE_STATUS_META[t.status]?.short})
                        </option>
                      ))}
                    </select>
                    {appendOrderId && (
                      <span className="px-2.5 py-1 rounded-full bg-blue-50 border border-blue-200 text-blue-700 text-xs font-semibold">
                        Adding to open order #{orderingTable?.active_order?.order_code}
                      </span>
                    )}
                  </div>

                  <div className="relative flex-1 min-w-[200px] max-w-xs">
                    <Search className="w-4 h-4 text-ink-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      value={menuSearch}
                      onChange={(e) => setMenuSearch(e.target.value)}
                      placeholder="Search menu dishes..."
                      className="w-full pl-9 pr-3 py-1.5 rounded-xl border border-cream-300 bg-cream-50 text-sm outline-none focus:border-brand-500"
                    />
                  </div>
                </div>

                {/* Category pills */}
                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() => setActiveCat('all')}
                    className={`shrink-0 px-4 py-2 rounded-xl text-xs font-bold transition-colors ${
                      activeCat === 'all' ? 'bg-ink-900 text-white' : 'bg-white border border-cream-200 text-ink-600 hover:bg-cream-200/50'
                    }`}
                  >
                    All Dishes
                  </button>
                  {categories.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => setActiveCat(c.id)}
                      className={`shrink-0 px-4 py-2 rounded-xl text-xs font-bold transition-colors ${
                        activeCat === c.id ? 'bg-ink-900 text-white' : 'bg-white border border-cream-200 text-ink-600 hover:bg-cream-200/50'
                      }`}
                    >
                      {c.name}
                    </button>
                  ))}
                </div>

                {/* Food Grid */}
                <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
                  {filteredMenu.map((item, idx) => {
                    const qtyInCart = cart.filter((c) => c.menu_item_id === item.id).reduce((s, c) => s + c.quantity, 0);
                    return (
                      <div
                        key={item.id}
                        style={{ animationDelay: `${Math.min(idx * 35, 280)}ms` }}
                        className={`group bg-white border rounded-2xl overflow-hidden shadow-card flex flex-col animate-card-pop hover-lift ${
                          item.is_available ? 'border-cream-200 hover:border-brand-400' : 'border-rose-200 opacity-75'
                        }`}
                      >
                        <div className="relative h-40 bg-cream-200 overflow-hidden">
                          <img
                            src={item.image_url || '/images/pasta.jpg'}
                            alt={item.name}
                            className={`w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-105 ${!item.is_available ? 'grayscale' : ''}`}
                          />
                          <div className="absolute top-2.5 right-2.5 px-2.5 py-1 rounded-full bg-white/95 text-ink-900 text-xs font-extrabold shadow">
                            {formatCurrency(item.price, currency)}
                          </div>
                          {!item.is_available && (
                            <div className="absolute inset-0 bg-ink-900/60 flex flex-col items-center justify-center p-3 text-center">
                              <Ban className="w-6 h-6 text-rose-400 mb-1" />
                              <span className="text-xs font-bold text-white uppercase tracking-wider">Unavailable (86)</span>
                              {item.unavailable_reason && (
                                <span className="text-[10px] text-white/80 mt-0.5">{item.unavailable_reason}</span>
                              )}
                            </div>
                          )}
                          {qtyInCart > 0 && (
                            <div className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-full bg-brand-500 text-white text-xs font-bold shadow">
                              {qtyInCart} in order
                            </div>
                          )}
                        </div>
                        <div className="p-4 flex-1 flex flex-col">
                          <div className="flex items-start justify-between gap-2">
                            <h4 className="font-bold text-sm text-ink-900 leading-snug">{item.name}</h4>
                          </div>
                          <p className="text-xs text-ink-500 mt-1 line-clamp-2 flex-1">{item.description}</p>
                          <div className="mt-3 flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-ink-400">
                              <Clock className="w-3 h-3" /> {item.prep_time_minutes}m
                            </span>
                            <button
                              disabled={!item.is_available || !orderingTable}
                              onClick={() => addToCart(item)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-ink-900 hover:bg-brand-600 text-white text-xs font-bold transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                              <Plus className="w-3.5 h-3.5" /> Add
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Sticky Order Ticket Sidebar */}
              <div className="lg:col-span-4 lg:sticky lg:top-20 bg-white border border-cream-200 rounded-2xl shadow-card overflow-hidden flex flex-col max-h-[calc(100vh-6.5rem)]">
                <div className="px-5 py-4 bg-ink-900 text-white flex items-center justify-between">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-widest text-orange-300">
                      {appendOrderId ? 'Append to Open Order' : 'New Kitchen Ticket'}
                    </p>
                    <h3 className="text-lg font-extrabold font-display">
                      {orderingTable ? `Table ${orderingTable.table_number}` : 'Select a Table'}
                    </h3>
                  </div>
                  {orderingTable && !appendOrderId && (
                    <div className="flex items-center gap-1.5 bg-white/10 px-2.5 py-1 rounded-lg">
                      <Users className="w-3.5 h-3.5" />
                      <input
                        type="number"
                        min={1}
                        max={20}
                        value={guestInput}
                        onChange={(e) => setGuestInput(Number(e.target.value))}
                        className="w-10 bg-transparent text-xs font-bold text-center outline-none"
                      />
                    </div>
                  )}
                </div>

                <div className="flex-1 overflow-y-auto scrollbar-thin p-4 space-y-3">
                  {!orderingTable ? (
                    <div className="py-10 text-center text-sm text-ink-400">
                      Pick a table first to avoid sending dishes to the wrong table.
                    </div>
                  ) : cart.length === 0 ? (
                    <div className="py-10 text-center text-sm text-ink-400">
                      Tap dishes from the menu to build the order.
                    </div>
                  ) : (
                    cart.map((line) => (
                      <div key={line.key} className="p-3 rounded-xl bg-cream-50 border border-cream-200 space-y-2 animate-slide-in">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-ink-900 truncate">{line.name}</p>
                            <p className="text-[11px] text-ink-500">{formatCurrency(line.price * line.quantity, currency)}</p>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              onClick={() => updateCartItem(line.key, { quantity: line.quantity - 1 })}
                              className="w-6 h-6 rounded-lg bg-white border border-cream-300 flex items-center justify-center hover:bg-cream-200"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="w-6 text-center text-xs font-bold">{line.quantity}</span>
                            <button
                              onClick={() => updateCartItem(line.key, { quantity: line.quantity + 1 })}
                              className="w-6 h-6 rounded-lg bg-white border border-cream-300 flex items-center justify-center hover:bg-cream-200"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                            <button
                              onClick={() => updateCartItem(line.key, { quantity: 0 })}
                              className="p-1 text-rose-500 hover:bg-rose-50 rounded-lg ml-0.5"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-3 gap-2">
                          <select
                            value={line.seat_label}
                            onChange={(e) => updateCartItem(line.key, { seat_label: e.target.value })}
                            className="col-span-1 text-[11px] px-2 py-1 rounded-lg border border-cream-300 bg-white outline-none"
                          >
                            <option value="Shared">Shared</option>
                            {Array.from({ length: Math.max(4, guestInput) }).map((_, i) => (
                              <option key={i} value={`Seat ${i + 1}`}>
                                Seat {i + 1}
                              </option>
                            ))}
                          </select>
                          <input
                            value={line.special_instructions}
                            onChange={(e) => updateCartItem(line.key, { special_instructions: e.target.value })}
                            placeholder="Special instructions..."
                            className="col-span-2 text-[11px] px-2 py-1 rounded-lg border border-cream-300 bg-white outline-none focus:border-brand-500"
                          />
                        </div>
                      </div>
                    ))
                  )}

                  {cart.length > 0 && !appendOrderId && (
                    <div className="space-y-2 pt-2 border-t border-cream-200">
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-bold text-ink-500">Priority:</span>
                        {['normal', 'high', 'urgent'].map((p) => (
                          <button
                            key={p}
                            type="button"
                            onClick={() => setOrderPriority(p)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold capitalize border ${
                              orderPriority === p
                                ? p === 'urgent'
                                  ? 'bg-rose-500 text-white border-rose-500'
                                  : p === 'high'
                                  ? 'bg-amber-500 text-white border-amber-500'
                                  : 'bg-ink-900 text-white border-ink-900'
                                : 'bg-white border-cream-300 text-ink-600'
                            }`}
                          >
                            {p}
                          </button>
                        ))}
                      </div>
                      <textarea
                        rows={2}
                        value={orderNotes}
                        onChange={(e) => setOrderNotes(e.target.value)}
                        placeholder="Table notes / allergies for the kitchen..."
                        className="w-full text-xs p-2.5 rounded-xl border border-cream-300 bg-cream-50 outline-none focus:border-brand-500 resize-none"
                      />
                    </div>
                  )}
                </div>

                {cart.length > 0 && (
                  <div className="p-4 border-t border-cream-200 bg-cream-50 space-y-2.5">
                    <div className="text-xs space-y-1">
                      <div className="flex justify-between text-ink-500">
                        <span>Subtotal</span>
                        <span>{formatCurrency(cartSubtotal, currency)}</span>
                      </div>
                      <div className="flex justify-between text-ink-500">
                        <span>Tax / GST ({taxRate}%)</span>
                        <span>{formatCurrency(cartTax, currency)}</span>
                      </div>
                      <div className="flex justify-between text-sm font-extrabold text-ink-900 pt-1 border-t border-cream-200">
                        <span>Total</span>
                        <span>{formatCurrency(cartTotal, currency)}</span>
                      </div>
                    </div>

                    <button
                      disabled={!orderingTable || submittingOrder}
                      onClick={() => submitOrder(false)}
                      className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-sm font-bold transition-colors disabled:opacity-50"
                    >
                      <Send className="w-4 h-4" />
                      {submittingOrder
                        ? 'Sending to Kitchen...'
                        : appendOrderId
                        ? 'Add Dishes to Order'
                        : `Send Order · Table ${orderingTable?.table_number}`}
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* LIVE ORDERS TAB */}
          {tab === 'active' && (
            <div className="space-y-4">
              {activeOrders.length === 0 ? (
                <div className="bg-white border border-cream-200 rounded-2xl p-12 text-center text-ink-400">
                  No active orders right now. Select a table from the floor plan to take an order.
                </div>
              ) : (
                <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
                  {activeOrders.map((ord) => {
                    const mins = elapsedMinutes(ord.created_at);
                    const delayed = mins >= Number(settings?.delay_warning_minutes || 15);
                    return (
                      <div
                        key={ord.id}
                        className={`bg-white border rounded-2xl p-5 shadow-card flex flex-col gap-3 ${
                          delayed ? 'border-rose-300 ring-2 ring-rose-100' : 'border-cream-200'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="px-2.5 py-1 rounded-lg bg-ink-900 text-white text-sm font-extrabold font-display">
                                {ord.table_number}
                              </span>
                              <span className="text-xs font-bold text-ink-600">{ord.order_code}</span>
                            </div>
                            <p className="text-[11px] text-ink-400 mt-1">Waiter: {ord.waiter_name} • {ord.guest_count} guests</p>
                          </div>
                          <div className="text-right">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold ${
                                delayed ? 'bg-rose-100 text-rose-700' : 'bg-cream-100 text-ink-600'
                              }`}
                            >
                              <Clock className="w-3 h-3" /> {mins}m
                            </span>
                            <p className="text-xs font-extrabold mt-1">{formatCurrency(ord.total_amount, currency)}</p>
                          </div>
                        </div>

                        <div className="space-y-2 border-t border-cream-200 pt-3 flex-1">
                          {(ord.items || []).map((it) => {
                            const st = ITEM_STATUS_META[it.status] || ITEM_STATUS_META.received;
                            return (
                              <div key={it.id} className="flex items-center justify-between gap-2 text-xs">
                                <div className="min-w-0">
                                  <p className="font-semibold text-ink-900 truncate">
                                    {it.quantity}× {it.item_name}
                                  </p>
                                  <p className="text-[10px] text-ink-400 truncate">
                                    {it.seat_label}{it.special_instructions ? ` • ${it.special_instructions}` : ''}
                                  </p>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  {it.status === 'ready' ? (
                                    <button
                                      onClick={() => setServeConfirm({ order: ord, item: it })}
                                      className="px-2.5 py-1 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-[11px] font-bold"
                                    >
                                      Serve
                                    </button>
                                  ) : (
                                    <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${st.pill}`}>
                                      {st.short}
                                    </span>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        <div className="pt-2 border-t border-cream-200 flex items-center gap-2">
                          <button
                            onClick={() => {
                              const tbl = tables.find((t) => t.id === ord.table_id);
                              if (tbl) startOrderForTable(tbl, ord);
                            }}
                            className="flex-1 inline-flex items-center justify-center gap-1 py-2 rounded-xl bg-cream-100 hover:bg-cream-200 text-ink-900 text-xs font-bold"
                          >
                            <Plus className="w-3.5 h-3.5" /> Add
                          </button>
                          <button
                            onClick={() => setBillOrderId(ord.id)}
                            className="flex-1 inline-flex items-center justify-center gap-1 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                          >
                            <Receipt className="w-3.5 h-3.5" /> Bill
                          </button>
                          <button
                            onClick={() => {
                              const tbl = tables.find((t) => t.id === ord.table_id);
                              if (tbl) setReqModalTable(tbl);
                            }}
                            className="px-3 py-2 rounded-xl border border-cream-300 hover:bg-cream-100 text-ink-700 text-xs font-bold"
                          >
                            Request
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* READY TO SERVE QUEUE */}
          {tab === 'ready' && (
            <div className="space-y-4">
              {readyDishes.length === 0 ? (
                <div className="bg-white border border-cream-200 rounded-2xl p-12 text-center text-ink-400">
                  <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto mb-2" />
                  <p className="font-semibold text-ink-700">Pass is clear!</p>
                  <p className="text-xs mt-1">Dishes marked Ready to Serve by the kitchen appear here instantly.</p>
                </div>
              ) : (
                <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
                  {readyDishes.map(({ order, item }, idx) => (
                    <div
                      key={item.id}
                      style={{ animationDelay: `${idx * 55}ms` }}
                      className="bg-orange-50 border-2 border-orange-400 rounded-2xl p-5 shadow-md space-y-3 animate-card-pop animate-pulse-danger"
                    >
                      <div className="flex items-start justify-between">
                        <div>
                          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-orange-500 text-white text-lg font-extrabold font-display">
                            Table {order.table_number}
                          </span>
                          <p className="text-[11px] font-semibold text-orange-800 mt-1.5">
                            {order.order_code} • {item.seat_label || 'Shared'} • Waiter: {order.waiter_name}
                          </p>
                        </div>
                        <ChefHat className="w-6 h-6 text-orange-500" />
                      </div>
                      <div className="bg-white rounded-xl p-3 border border-orange-200">
                        <p className="text-sm font-extrabold text-ink-900">
                          {item.quantity}× {item.item_name}
                        </p>
                        {item.special_instructions && (
                          <p className="text-xs text-rose-600 font-medium mt-1">Note: {item.special_instructions}</p>
                        )}
                      </div>
                      <button
                        onClick={() => setServeConfirm({ order, item })}
                        className="w-full py-2.5 rounded-xl bg-ink-900 hover:bg-emerald-600 text-white text-xs font-bold transition-colors flex items-center justify-center gap-1.5"
                      >
                        <CheckCircle2 className="w-4 h-4" /> Confirm Served to Table {order.table_number}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* COMPLETED ORDER HISTORY */}
          {tab === 'history' && (
            <div className="bg-white border border-cream-200 rounded-2xl shadow-card overflow-hidden">
              <div className="p-4 border-b border-cream-200 flex flex-wrap items-center justify-between gap-3">
                <h3 className="font-bold text-sm">Previously Completed Orders ({filteredHistory.length})</h3>
                <div className="relative w-full sm:w-64">
                  <Search className="w-4 h-4 text-ink-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    value={historySearch}
                    onChange={(e) => setHistorySearch(e.target.value)}
                    placeholder="Filter order ID, table, waiter..."
                    className="w-full pl-9 pr-3 py-1.5 rounded-xl border border-cream-300 bg-cream-50 text-xs outline-none focus:border-brand-500"
                  />
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-cream-50 text-ink-500 uppercase tracking-wider text-[10px]">
                    <tr>
                      <th className="px-4 py-3">Order</th>
                      <th className="px-4 py-3">Table</th>
                      <th className="px-4 py-3">Dishes</th>
                      <th className="px-4 py-3">Waiter</th>
                      <th className="px-4 py-3">Total</th>
                      <th className="px-4 py-3">Completed</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-cream-200">
                    {filteredHistory.map((o) => (
                      <tr
                        key={o.id}
                        onClick={() => setInspectOrderId(o.id)}
                        className="hover:bg-cream-50 cursor-pointer transition-colors"
                      >
                        <td className="px-4 py-3 font-bold text-brand-600 underline decoration-dotted">{o.order_code}</td>
                        <td className="px-4 py-3 font-semibold">{o.table_number}</td>
                        <td className="px-4 py-3 text-ink-600 max-w-xs truncate">
                          {(o.items || []).map((i) => `${i.quantity}× ${i.item_name}`).join(', ')}
                        </td>
                        <td className="px-4 py-3">{o.waiter_name}</td>
                        <td className="px-4 py-3 font-bold">{formatCurrency(o.total_amount, currency)}</td>
                        <td className="px-4 py-3 text-ink-500">{formatRelativeTime(o.completed_at || o.updated_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {/* TABLE DETAILS MODAL */}
      <Modal
        open={Boolean(selectedTable && tableDetail)}
        onClose={() => {
          setSelectedTable(null);
          setTableDetail(null);
        }}
        title={selectedTable ? `Table ${selectedTable.table_number}${selectedTable.label ? ` · ${selectedTable.label}` : ''}` : ''}
        subtitle={selectedTable ? `${selectedTable.zone} • Capacity: ${selectedTable.capacity} guests • Waiter: ${selectedTable.assigned_waiter_name || 'Unassigned'}` : ''}
        size="lg"
      >
        {tableDetail && (
          <div className="space-y-5">
            {/* Status controls */}
            <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl bg-cream-50 border border-cream-200">
              <div className="flex flex-wrap items-center gap-2">
                {['available', 'occupied', 'reserved'].map((st) => (
                  <button
                    key={st}
                    onClick={() => handleTableStatus(tableDetail.table.id, st, { guest_count: st === 'occupied' ? guestInput : 0, reserved_for: st === 'reserved' ? reserveName || 'Guest Party' : null })}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                      tableDetail.table.status === st
                        ? TABLE_STATUS_META[st].badge + ' ring-2 ring-offset-1 ring-ink-900/10'
                        : 'bg-white border-cream-300 text-ink-600 hover:bg-cream-100'
                    }`}
                  >
                    {TABLE_STATUS_META[st].label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <label className="text-xs font-semibold text-ink-500">Guests:</label>
                <input
                  type="number"
                  min={1}
                  max={tableDetail.table.capacity}
                  value={guestInput}
                  onChange={(e) => setGuestInput(Number(e.target.value))}
                  className="w-16 px-2 py-1 rounded-lg border border-cream-300 text-xs font-bold text-center"
                />
                <input
                  value={reserveName}
                  onChange={(e) => setReserveName(e.target.value)}
                  placeholder="Reservation name..."
                  className="w-36 px-2.5 py-1 rounded-lg border border-cream-300 text-xs"
                />
              </div>
            </div>

            {/* Active order details */}
            {tableDetail.activeOrders?.length > 0 ? (
              tableDetail.activeOrders.map((ord) => (
                <div key={ord.id} className="border border-cream-200 rounded-xl overflow-hidden">
                  <div className="px-4 py-3 bg-cream-50 flex items-center justify-between border-b border-cream-200">
                    <div>
                      <span className="text-sm font-extrabold">{ord.order_code}</span>
                      <span className="text-xs text-ink-500 ml-2">{elapsedMinutes(ord.created_at)}m elapsed</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-extrabold">{formatCurrency(ord.total_amount, currency)}</span>
                      <button
                        onClick={() => startOrderForTable(tableDetail.table, ord)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-brand-500 hover:bg-brand-600 text-white text-xs font-bold"
                      >
                        <Plus className="w-3.5 h-3.5" /> Add Dishes
                      </button>
                      <button
                        onClick={() => {
                          setSelectedTable(null);
                          setTableDetail(null);
                          setBillOrderId(ord.id);
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                      >
                        <Receipt className="w-3.5 h-3.5" /> Bill
                      </button>
                    </div>
                  </div>
                  <div className="divide-y divide-cream-200">
                    {ord.items.map((it) => {
                      const st = ITEM_STATUS_META[it.status] || ITEM_STATUS_META.received;
                      return (
                        <div key={it.id} className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
                          <div>
                            <p className="font-bold text-ink-900">
                              {it.quantity}× {it.item_name}
                              <span className="ml-2 px-1.5 py-0.5 rounded bg-cream-100 text-[10px] font-semibold text-ink-600">
                                {it.seat_label}
                              </span>
                            </p>
                            {it.special_instructions && (
                              <p className="text-rose-600 mt-0.5">Note: {it.special_instructions}</p>
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-ink-600">{formatCurrency(it.unit_price * it.quantity, currency)}</span>
                            {it.status === 'ready' ? (
                              <button
                                onClick={() => setServeConfirm({ order: ord, item: it })}
                                className="px-2.5 py-1 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-[11px] font-bold"
                              >
                                Mark Served
                              </button>
                            ) : (
                              <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${st.pill}`}>
                                {st.short}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))
            ) : (
              <div className="text-center py-6 border border-dashed border-cream-300 rounded-xl">
                <p className="text-sm text-ink-500 mb-3">No active order for Table {tableDetail.table.table_number}.</p>
                <button
                  onClick={() => startOrderForTable(tableDetail.table, null)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-sm font-bold"
                >
                  <Plus className="w-4 h-4" /> Take Customer Order
                </button>
              </div>
            )}

            {/* Quick Service Request Buttons */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs font-bold uppercase tracking-wider text-ink-500">Quick Service Requests</p>
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded bg-cream-100 text-[10px] font-mono text-ink-500" title="Future QR Self-Ordering Token">
                    QR: {tableDetail.table.qr_token}
                  </span>
                  <button
                    onClick={() => {
                      setComplaintModalTable(tableDetail.table);
                      setComplaintForm({ customer_name: '', category: 'Service', severity: 'medium', description: '' });
                    }}
                    className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-[11px] font-bold"
                  >
                    Report Issue
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {REQUEST_TYPES.map((rt) => {
                  const Icon = REQ_ICONS[rt.type] || BellRing;
                  return (
                    <button
                      key={rt.type}
                      onClick={() => sendServiceRequest(tableDetail.table.id, rt.type)}
                      className={`flex items-center gap-2 p-2.5 rounded-xl border text-left transition-colors ${
                        rt.type === 'assistance'
                          ? 'border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-800'
                          : 'border-cream-200 bg-white hover:bg-cream-50 text-ink-800'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-xs font-bold truncate">{rt.label}</p>
                        <p className="text-[10px] opacity-70 truncate">{rt.desc}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* QUICK REQUEST MODAL (from Active tab) */}
      <Modal
        open={Boolean(reqModalTable)}
        onClose={() => setReqModalTable(null)}
        title={reqModalTable ? `Service Request · Table ${reqModalTable.table_number}` : ''}
        subtitle="Instantly alerts managers and support staff without verbal calls"
        size="sm"
      >
        {reqModalTable && (
          <div className="space-y-4">
            <input
              value={reqNote}
              onChange={(e) => setReqNote(e.target.value)}
              placeholder="Optional note (e.g., still water, allergy check)..."
              className="w-full px-3.5 py-2 rounded-xl border border-cream-300 text-sm outline-none focus:border-brand-500"
            />
            <div className="grid grid-cols-2 gap-2.5">
              {REQUEST_TYPES.map((rt) => {
                const Icon = REQ_ICONS[rt.type] || BellRing;
                return (
                  <button
                    key={rt.type}
                    onClick={() => sendServiceRequest(reqModalTable.id, rt.type)}
                    className={`flex items-center gap-2 p-3 rounded-xl border text-left ${
                      rt.type === 'assistance'
                        ? 'border-rose-300 bg-rose-50 text-rose-800 hover:bg-rose-100'
                        : 'border-cream-200 bg-cream-50 hover:bg-cream-200/70'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span className="text-xs font-bold">{rt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </Modal>

      {/* WRONG-TABLE PREVENTION SERVE CONFIRMATION */}
      <Modal
        open={Boolean(serveConfirm)}
        onClose={() => setServeConfirm(null)}
        title="Confirm Table Delivery"
        subtitle="Double-check table number to prevent wrong-table service"
        size="sm"
      >
        {serveConfirm && (
          <div className="space-y-4">
            <div className="p-4 rounded-xl bg-orange-50 border border-orange-200 text-center">
              <p className="text-xs font-bold text-orange-700 uppercase tracking-wider">Deliver To</p>
              <p className="text-3xl font-extrabold font-display text-orange-950 mt-1">
                Table {serveConfirm.order.table_number}
              </p>
              <p className="text-sm font-semibold text-ink-800 mt-2">
                {serveConfirm.item.quantity}× {serveConfirm.item.item_name}
              </p>
              <p className="text-xs text-ink-500 mt-0.5">{serveConfirm.item.seat_label || 'Shared'}</p>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => setServeConfirm(null)}
                className="flex-1 py-2.5 rounded-xl border border-cream-300 text-xs font-bold text-ink-700 hover:bg-cream-100"
              >
                Cancel
              </button>
              <button
                onClick={() => markItemServed(serveConfirm.order, serveConfirm.item)}
                className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
              >
                Confirm Served
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* DUPLICATE ORDER PROTECTION MODAL */}
      <Modal
        open={Boolean(dupWarning)}
        onClose={() => setDupWarning(null)}
        title="Possible Duplicate Order Detected"
        size="sm"
      >
        <div className="space-y-4">
          <div className="flex items-start gap-3 p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900">
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <p className="text-xs leading-relaxed">{dupWarning}</p>
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => setDupWarning(null)}
              className="flex-1 py-2.5 rounded-xl border border-cream-300 text-xs font-bold text-ink-700 hover:bg-cream-100"
            >
              Cancel (Avoid Duplicate)
            </button>
            <button
              onClick={() => submitOrder(true)}
              className="flex-1 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-bold"
            >
              Yes, Send Anyway
            </button>
          </div>
        </div>
      </Modal>

      {/* Order Receipt & Audit Modal */}
      <OrderDetailModal orderId={inspectOrderId} onClose={() => setInspectOrderId(null)} />
      <BillingModal orderId={billOrderId} onClose={() => setBillOrderId(null)} />

      {/* Quick Customer Complaint Modal */}
      <Modal
        open={Boolean(complaintModalTable)}
        onClose={() => setComplaintModalTable(null)}
        title={complaintModalTable ? `Report Issue · Table ${complaintModalTable.table_number}` : ''}
        subtitle="Logs immediately to the Manager recovery queue"
        size="sm"
      >
        {complaintModalTable && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await api('/complaints', {
                  method: 'POST',
                  body: {
                    ...complaintForm,
                    table_id: complaintModalTable.id,
                    order_id: complaintModalTable.active_order?.id || null,
                  },
                });
                setComplaintModalTable(null);
                pushToast({ title: 'Issue Reported', message: 'Manager notified immediately.', severity: 'warning' });
              } catch (err) {
                pushToast({ title: 'Failed', message: err.message, severity: 'urgent' });
              }
            }}
            className="space-y-3"
          >
            <input
              value={complaintForm.customer_name}
              onChange={(e) => setComplaintForm({ ...complaintForm, customer_name: e.target.value })}
              placeholder="Guest name (optional)"
              className="w-full px-3 py-2 rounded-xl border border-cream-300 text-xs"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={complaintForm.category}
                onChange={(e) => setComplaintForm({ ...complaintForm, category: e.target.value })}
                className="px-3 py-2 rounded-xl border border-cream-300 text-xs"
              >
                <option value="Service">Service</option>
                <option value="Food Quality">Food Quality</option>
                <option value="Wait Time">Wait Time</option>
                <option value="Wrong Item">Wrong Item</option>
                <option value="Billing">Billing</option>
              </select>
              <select
                value={complaintForm.severity}
                onChange={(e) => setComplaintForm({ ...complaintForm, severity: e.target.value })}
                className="px-3 py-2 rounded-xl border border-cream-300 text-xs"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="critical">Critical</option>
              </select>
            </div>
            <textarea
              required
              rows={3}
              value={complaintForm.description}
              onChange={(e) => setComplaintForm({ ...complaintForm, description: e.target.value })}
              placeholder="Describe the guest's concern..."
              className="w-full px-3 py-2 rounded-xl border border-cream-300 text-xs resize-none"
            />
            <button type="submit" className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold">
              Alert Manager Now
            </button>
          </form>
        )}
      </Modal>

      {/* Open requests subtle pill summary */}
      {requests.length > 0 && tab === 'floor' && (
        <div className="mt-6 bg-white border border-cream-200 rounded-2xl p-4 shadow-card">
          <h4 className="text-xs font-bold uppercase tracking-wider text-ink-500 mb-2">
            Active Table Requests ({requests.length})
          </h4>
          <div className="flex flex-wrap gap-2">
            {requests.map((r) => (
              <span
                key={r.id}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border ${
                  r.priority === 'urgent'
                    ? 'bg-rose-50 border-rose-200 text-rose-700'
                    : 'bg-amber-50 border-amber-200 text-amber-800'
                }`}
              >
                Table {r.table_number}: {r.request_type.replace('_', ' ')} ({r.status})
              </span>
            ))}
          </div>
        </div>
      )}
    </AppShell>
  );
}
