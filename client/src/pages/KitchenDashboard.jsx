import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Flame,
  Clock,
  CheckCircle2,
  Ban,
  AlertTriangle,
  Volume2,
  VolumeX,
  Play,
  BellRing,
  XCircle,
  Search,
  RefreshCw,
  History,
  Check,
} from 'lucide-react';
import AppShell from '../components/AppShell';
import Modal from '../components/Modal';
import OrderDetailModal from '../components/OrderDetailModal';
import { useAuth } from '../context/AuthContext';
import { useRealtime } from '../context/RealtimeContext';
import { api } from '../lib/api';
import { ITEM_STATUS_META, STATIONS, elapsedMinutes } from '../lib/constants';
import { playAlertSound } from '../lib/sound';

export default function KitchenDashboard() {
  const { user, settings } = useAuth();
  const { subscribe, pushToast, soundOn, toggleSound } = useRealtime();

  const [tab, setTab] = useState('queue');
  const [orders, setOrders] = useState([]);
  const [completedOrders, setCompletedOrders] = useState([]);
  const [menuItems, setMenuItems] = useState([]);
  const [stationFilter, setStationFilter] = useState('all');
  const [sortBy, setSortBy] = useState('priority'); // 'priority' | 'oldest'
  const [newOrderIds, setNewOrderIds] = useState(() => new Set());
  const [tick, setTick] = useState(0); // updates elapsed timers every 15s
  const [loading, setLoading] = useState(true);
  const [inspectOrderId, setInspectOrderId] = useState(null);

  // Cancel dish modal
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelReason, setCancelReason] = useState('');

  // 86 reason modal
  const [unavailTarget, setUnavailTarget] = useState(null);
  const [unavailReason, setUnavailReason] = useState('');
  const [menuSearch, setMenuSearch] = useState('');

  const warnMins = Number(settings?.delay_warning_minutes || 15);
  const critMins = Number(settings?.delay_critical_minutes || 25);

  const loadData = useCallback(async () => {
    try {
      const [oRes, cRes, mRes] = await Promise.all([
        api('/orders?status=active'),
        api('/orders?status=completed&limit=40'),
        api('/menu'),
      ]);
      setOrders(oRes.orders || []);
      setCompletedOrders(cRes.orders || []);
      setMenuItems(mRes.items || []);
    } catch (err) {
      pushToast({ title: 'Load error', message: err.message, severity: 'urgent' });
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    loadData();
    const timer = setInterval(() => setTick((t) => t + 1), 15000);
    return () => clearInterval(timer);
  }, [loadData]);

  // Real-time Socket.IO events
  useEffect(() => {
    const unsubs = [
      subscribe('order:created', (ord) => {
        setOrders((prev) => [ord, ...prev.filter((o) => o.id !== ord.id)]);
        setNewOrderIds((prev) => new Set(prev).add(ord.id));
        playAlertSound('new_order');
        pushToast({
          title: `NEW TICKET · Table ${ord.table_number}`,
          message: `${ord.order_code} — ${ord.items?.reduce((s, i) => s + i.quantity, 0)} dish(es)`,
          severity: ord.priority === 'urgent' ? 'urgent' : 'info',
        });
      }),
      subscribe('order:updated', (ord) => {
        if (ord.status === 'open') {
          setOrders((prev) => {
            const exists = prev.some((o) => o.id === ord.id);
            return exists ? prev.map((o) => (o.id === ord.id ? ord : o)) : [ord, ...prev];
          });
        } else {
          setOrders((prev) => prev.filter((o) => o.id !== ord.id));
          if (ord.status === 'completed') {
            setCompletedOrders((prev) => [ord, ...prev.filter((o) => o.id !== ord.id)]);
          }
        }
      }),
      subscribe('order:item:updated', ({ order }) => {
        if (!order) return;
        setOrders((prev) =>
          order.status === 'open' ? prev.map((o) => (o.id === order.id ? order : o)) : prev.filter((o) => o.id !== order.id)
        );
      }),
      subscribe('order:delayed', (payload) => {
        playAlertSound('delayed');
        pushToast({
          title: `DELAY ALERT · Table ${payload.tableNumber}`,
          message: `${payload.orderCode} has been waiting ${payload.elapsedMinutes}m.`,
          severity: 'urgent',
        });
      }),
      subscribe('menu:availability', (item) => {
        setMenuItems((prev) => prev.map((m) => (m.id === item.id ? item : m)));
      }),
      subscribe('menu:updated', () => {
        api('/menu').then((r) => setMenuItems(r.items || [])).catch(() => {});
      }),
    ];
    return () => unsubs.forEach((fn) => fn());
  }, [subscribe, pushToast]);

  const sortedOrders = useMemo(() => {
    void tick;
    const priorityRank = { urgent: 0, high: 1, normal: 2 };
    return [...orders]
      .filter((o) => {
        if (stationFilter === 'all') return true;
        return (o.items || []).some((it) => it.station === stationFilter && it.status !== 'cancelled' && it.status !== 'completed');
      })
      .sort((a, b) => {
        if (sortBy === 'priority') {
          const pDiff = (priorityRank[a.priority] ?? 2) - (priorityRank[b.priority] ?? 2);
          if (pDiff !== 0) return pDiff;
        }
        return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
      });
  }, [orders, stationFilter, sortBy, tick]);

  const delayedCount = useMemo(
    () =>
      orders.filter(
        (o) =>
          elapsedMinutes(o.created_at) >= warnMins &&
          (o.items || []).some((i) => i.status === 'received' || i.status === 'preparing')
      ).length,
    [orders, warnMins, tick]
  );

  const unavailableItems = useMemo(() => menuItems.filter((m) => !m.is_available), [menuItems]);
  const filteredMenu = useMemo(() => {
    const q = menuSearch.trim().toLowerCase();
    return menuItems.filter((m) => !q || m.name.toLowerCase().includes(q) || m.category_name?.toLowerCase().includes(q));
  }, [menuItems, menuSearch]);

  const updateItemStatus = async (orderId, itemId, status, reason = '') => {
    try {
      await api(`/orders/${orderId}/items/${itemId}/status`, {
        method: 'PATCH',
        body: { status, reason },
      });
      setNewOrderIds((prev) => {
        const next = new Set(prev);
        next.delete(orderId);
        return next;
      });
      if (status === 'ready') {
        pushToast({ title: 'Waiter Notified', message: 'Dish marked Ready to Serve at the pass.', severity: 'success' });
      }
      setCancelTarget(null);
      setCancelReason('');
    } catch (err) {
      pushToast({ title: 'Update failed', message: err.message, severity: 'urgent' });
    }
  };

  const bumpOrder = async (orderId, target) => {
    try {
      await api(`/orders/${orderId}/bump`, { method: 'POST', body: { target } });
      setNewOrderIds((prev) => {
        const next = new Set(prev);
        next.delete(orderId);
        return next;
      });
      pushToast({
        title: target === 'ready' ? 'All Dishes Ready!' : 'Cooking Started',
        message: target === 'ready' ? 'Waiter notified immediately.' : 'Ticket moved to Preparing.',
        severity: 'success',
      });
    } catch (err) {
      pushToast({ title: 'Bump failed', message: err.message, severity: 'urgent' });
    }
  };

  const toggleAvailability = async (item, makeAvailable, reason = '') => {
    try {
      await api(`/menu/items/${item.id}/availability`, {
        method: 'PATCH',
        body: { is_available: makeAvailable, reason },
      });
      setUnavailTarget(null);
      setUnavailReason('');
      pushToast({
        title: makeAvailable ? `${item.name} Restored` : `86'd: ${item.name}`,
        message: 'All waiter dashboards updated immediately.',
        severity: makeAvailable ? 'success' : 'warning',
      });
    } catch (err) {
      pushToast({ title: 'Failed', message: err.message, severity: 'urgent' });
    }
  };

  const navItems = [
    { id: 'queue', label: 'Live KDS Queue', icon: Flame, badge: orders.length },
    { id: 'delayed', label: 'Delayed SLA', icon: AlertTriangle, badge: delayedCount, badgeTone: 'danger' },
    { id: 'completed', label: 'Completed Today', icon: History, badge: completedOrders.length },
    { id: 'stock', label: "86'd / Unavailable", icon: Ban, badge: unavailableItems.length, badgeTone: 'orange' },
  ];

  const displayedOrders =
    tab === 'delayed'
      ? sortedOrders.filter(
          (o) =>
            elapsedMinutes(o.created_at) >= warnMins &&
            (o.items || []).some((i) => i.status === 'received' || i.status === 'preparing')
        )
      : sortedOrders;

  return (
    <AppShell
      title="Kitchen Display System"
      subtitle={`Chef ${user?.name} • Real-time ticket queue • High-contrast dark mode`}
      navItems={navItems}
      activeTab={tab}
      onTabChange={setTab}
      dark
      headerActions={
        <div className="flex items-center gap-2">
          <button
            onClick={toggleSound}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition-colors ${
              soundOn
                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                : 'border-kitchen-border bg-kitchen-elevated text-slate-400'
            }`}
          >
            {soundOn ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{soundOn ? 'Sound On' : 'Muted'}</span>
          </button>
          <button
            onClick={loadData}
            className="p-2 rounded-xl border border-kitchen-border bg-kitchen-elevated text-slate-300 hover:text-white"
            title="Refresh tickets"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      }
    >
      {tab === 'completed' ? (
        <div className="bg-kitchen-surface border border-kitchen-border rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-kitchen-border flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-white">Recently Completed Orders ({completedOrders.length})</h3>
              <p className="text-xs text-slate-400">Click any ticket to review dishes, seat labels, and communication history.</p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-200">
              <thead className="bg-kitchen-elevated text-slate-400 uppercase text-[10px]">
                <tr>
                  <th className="px-4 py-3">Order</th>
                  <th className="px-4 py-3">Table</th>
                  <th className="px-4 py-3">Dishes</th>
                  <th className="px-4 py-3">Waiter</th>
                  <th className="px-4 py-3">Completed At</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-kitchen-border">
                {completedOrders.map((o) => (
                  <tr
                    key={o.id}
                    onClick={() => setInspectOrderId(o.id)}
                    className="hover:bg-kitchen-elevated/70 cursor-pointer"
                  >
                    <td className="px-4 py-3 font-bold text-orange-300 underline decoration-dotted">{o.order_code}</td>
                    <td className="px-4 py-3 font-extrabold text-white">{o.table_number}</td>
                    <td className="px-4 py-3 text-slate-300 max-w-md truncate">
                      {(o.items || []).map((i) => `${i.quantity}× ${i.item_name}`).join(', ')}
                    </td>
                    <td className="px-4 py-3">{o.waiter_name}</td>
                    <td className="px-4 py-3 text-slate-400">{new Date(o.completed_at || o.updated_at).toLocaleTimeString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : tab !== 'stock' ? (
        <div className="space-y-5">
          {/* Control Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-kitchen-surface border border-kitchen-border rounded-2xl p-3.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                onClick={() => setStationFilter('all')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                  stationFilter === 'all' ? 'bg-brand-500 text-white' : 'bg-kitchen-elevated text-slate-300 hover:text-white'
                }`}
              >
                All Stations
              </button>
              {STATIONS.map((st) => (
                <button
                  key={st.value}
                  onClick={() => setStationFilter(st.value)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                    stationFilter === st.value ? 'bg-brand-500 text-white' : 'bg-kitchen-elevated text-slate-300 hover:text-white'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 text-xs">
              <span className="text-slate-400">Sort:</span>
              <button
                onClick={() => setSortBy('priority')}
                className={`px-2.5 py-1 rounded-lg font-bold ${sortBy === 'priority' ? 'bg-slate-200 text-slate-900' : 'bg-kitchen-elevated text-slate-300'}`}
              >
                Priority
              </button>
              <button
                onClick={() => setSortBy('oldest')}
                className={`px-2.5 py-1 rounded-lg font-bold ${sortBy === 'oldest' ? 'bg-slate-200 text-slate-900' : 'bg-kitchen-elevated text-slate-300'}`}
              >
                Oldest First
              </button>
            </div>
          </div>

          {loading ? (
            <div className="py-20 text-center text-slate-400 text-sm">Loading kitchen tickets...</div>
          ) : displayedOrders.length === 0 ? (
            <div className="bg-kitchen-surface border border-kitchen-border rounded-2xl p-16 text-center">
              <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto mb-3" />
              <p className="text-lg font-bold text-white">
                {tab === 'delayed' ? 'No delayed orders!' : 'Kitchen queue is clear'}
              </p>
              <p className="text-xs text-slate-400 mt-1">
                Incoming waiter orders will appear here instantaneously with an audio chime.
              </p>
            </div>
          ) : (
            <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4 items-start">
              {displayedOrders.map((ord, idx) => {
                const mins = elapsedMinutes(ord.created_at);
                const hasPending = (ord.items || []).some((i) => i.status === 'received' || i.status === 'preparing');
                const isCritical = hasPending && mins >= critMins;
                const isWarning = hasPending && !isCritical && mins >= warnMins;
                const isNew = newOrderIds.has(ord.id);

                const borderCls = isCritical
                  ? 'border-rose-500 ring-2 ring-rose-500/40 animate-pulse-sla'
                  : isWarning
                  ? 'border-amber-400 ring-1 ring-amber-400/40'
                  : ord.priority === 'urgent'
                  ? 'border-rose-400'
                  : 'border-kitchen-border';

                const visibleItems = (ord.items || []).filter(
                  (it) => stationFilter === 'all' || it.station === stationFilter
                );

                return (
                  <div
                    key={ord.id}
                    style={{ animationDelay: `${Math.min(idx * 50, 300)}ms` }}
                    className={`bg-kitchen-surface border-2 rounded-2xl overflow-hidden flex flex-col transition-transform duration-200 hover:-translate-y-0.5 animate-card-pop ${borderCls} ${isNew ? 'animate-ticket-new' : ''}`}
                  >
                    {/* Ticket Header */}
                    <div
                      className={`px-4 py-3 flex items-center justify-between gap-2 border-b border-kitchen-border ${
                        isCritical
                          ? 'bg-rose-500/20'
                          : isWarning
                          ? 'bg-amber-500/15'
                          : ord.priority === 'urgent'
                          ? 'bg-rose-500/15'
                          : 'bg-kitchen-elevated'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <span className="px-3 py-1 rounded-xl bg-white text-slate-950 font-display text-xl font-extrabold leading-none">
                          {ord.table_number}
                        </span>
                        <div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setInspectOrderId(ord.id)}
                              className="text-xs font-bold text-slate-100 hover:text-orange-300 underline decoration-dotted"
                              title="Inspect full ticket & history"
                            >
                              {ord.order_code}
                            </button>
                            {isNew && (
                              <button
                                type="button"
                                onClick={() =>
                                  setNewOrderIds((prev) => {
                                    const next = new Set(prev);
                                    next.delete(ord.id);
                                    return next;
                                  })
                                }
                                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-brand-500 hover:bg-brand-400 text-white text-[9px] font-extrabold uppercase animate-pulse"
                                title="Click to acknowledge receipt"
                              >
                                <Check className="w-2.5 h-2.5" /> NEW · ACK
                              </button>
                            )}
                            {ord.priority !== 'normal' && (
                              <span className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase ${ord.priority === 'urgent' ? 'bg-rose-500 text-white' : 'bg-amber-500 text-slate-950'}`}>
                                {ord.priority}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-400">Waiter: {ord.waiter_name} • {ord.guest_count} guests</p>
                        </div>
                      </div>

                      <div className="text-right">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-sm font-extrabold font-mono ${
                            isCritical
                              ? 'bg-rose-500 text-white animate-pulse'
                              : isWarning
                              ? 'bg-amber-400 text-slate-950'
                              : 'bg-slate-700 text-slate-100'
                          }`}
                        >
                          <Clock className="w-3.5 h-3.5" />
                          {mins}m
                        </span>
                        {(isCritical || isWarning) && (
                          <p className={`text-[9px] font-bold uppercase mt-1 ${isCritical ? 'text-rose-400' : 'text-amber-300'}`}>
                            {isCritical ? 'CRITICAL SLA' : 'DELAYED'}
                          </p>
                        )}
                      </div>
                    </div>

                    {ord.notes && (
                      <div className="px-4 py-2 bg-amber-500/15 border-b border-amber-500/30 text-amber-200 text-xs font-semibold">
                        Order Note: {ord.notes}
                      </div>
                    )}

                    {/* Dish rows */}
                    <div className="p-3 space-y-2.5 flex-1">
                      {visibleItems.map((it) => {
                        const st = ITEM_STATUS_META[it.status] || ITEM_STATUS_META.received;
                        return (
                          <div
                            key={it.id}
                            className={`p-3 rounded-xl border transition-colors ${
                              it.status === 'ready'
                                ? 'bg-orange-500/15 border-orange-500/50'
                                : it.status === 'completed'
                                ? 'bg-emerald-500/5 border-emerald-500/20 opacity-60'
                                : it.status === 'cancelled'
                                ? 'bg-rose-500/5 border-rose-500/20 opacity-50'
                                : 'bg-kitchen-elevated border-kitchen-border'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className={`text-base font-extrabold leading-snug ${it.status === 'cancelled' ? 'line-through text-slate-400' : 'text-white'}`}>
                                  <span className="text-orange-400 mr-1.5">{it.quantity}×</span>
                                  {it.item_name}
                                </p>
                                <p className="text-[11px] text-slate-400 mt-0.5">
                                  {it.seat_label} • <span className="capitalize">{it.station?.replace('_', ' ')}</span>
                                </p>
                                {it.special_instructions && (
                                  <p className="mt-1.5 inline-block px-2 py-0.5 rounded bg-rose-500/20 border border-rose-500/40 text-rose-200 text-xs font-bold">
                                    ★ {it.special_instructions}
                                  </p>
                                )}
                              </div>
                              <span className={`shrink-0 px-2 py-0.5 rounded-full border text-[10px] font-bold ${st.darkPill}`}>
                                {st.short}
                              </span>
                            </div>

                            {/* Dish actions */}
                            {it.status !== 'completed' && it.status !== 'cancelled' && (
                              <div className="mt-2.5 flex items-center gap-1.5">
                                {it.status === 'received' && (
                                  <button
                                    onClick={() => updateItemStatus(ord.id, it.id, 'preparing')}
                                    className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition-colors"
                                  >
                                    <Play className="w-3.5 h-3.5" /> Start Preparing
                                  </button>
                                )}
                                {(it.status === 'received' || it.status === 'preparing') && (
                                  <button
                                    onClick={() => updateItemStatus(ord.id, it.id, 'ready')}
                                    className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 rounded-lg bg-orange-500 hover:bg-orange-400 text-slate-950 text-xs font-extrabold transition-colors"
                                  >
                                    <BellRing className="w-3.5 h-3.5" /> Ready to Serve
                                  </button>
                                )}
                                {it.status === 'ready' && (
                                  <button
                                    onClick={() => updateItemStatus(ord.id, it.id, 'completed')}
                                    className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold"
                                  >
                                    <CheckCircle2 className="w-3.5 h-3.5" /> Picked Up
                                  </button>
                                )}
                                <button
                                  onClick={() => {
                                    setCancelTarget({ order: ord, item: it });
                                    setCancelReason('');
                                  }}
                                  className="p-1.5 rounded-lg bg-kitchen-surface border border-kitchen-border text-rose-400 hover:bg-rose-500/20"
                                  title="Cancel dish"
                                >
                                  <XCircle className="w-4 h-4" />
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* Ticket quick bump actions */}
                    {hasPending && (
                      <div className="px-3 pb-3 flex gap-2">
                        {visibleItems.some((i) => i.status === 'received') && (
                          <button
                            onClick={() => bumpOrder(ord.id, 'preparing')}
                            className="flex-1 py-2 rounded-xl bg-slate-700 hover:bg-slate-600 text-white text-xs font-bold"
                          >
                            Start All
                          </button>
                        )}
                        <button
                          onClick={() => bumpOrder(ord.id, 'ready')}
                          className="flex-1 py-2 rounded-xl bg-brand-500 hover:bg-brand-400 text-white text-xs font-extrabold"
                        >
                          Mark All Ready
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* 86'D / UNAVAILABLE ITEMS TAB */
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-kitchen-surface border border-kitchen-border rounded-2xl p-4">
            <div>
              <h3 className="text-sm font-bold text-white">Dish Availability Control (86 List)</h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Toggling an item unavailable updates every Waiter dashboard instantly so it cannot be ordered.
              </p>
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={menuSearch}
                onChange={(e) => setMenuSearch(e.target.value)}
                placeholder="Search menu items..."
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-kitchen-elevated border border-kitchen-border text-xs text-white outline-none focus:border-brand-500"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {filteredMenu.map((item) => (
              <div
                key={item.id}
                className={`p-4 rounded-2xl border flex items-center justify-between gap-3 ${
                  item.is_available
                    ? 'bg-kitchen-surface border-kitchen-border'
                    : 'bg-rose-500/10 border-rose-500/50'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={item.image_url || '/images/pasta.jpg'}
                    alt={item.name}
                    className={`w-12 h-12 rounded-xl object-cover shrink-0 ${!item.is_available ? 'grayscale opacity-60' : ''}`}
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-white truncate">{item.name}</p>
                    <p className="text-[11px] text-slate-400">{item.category_name}</p>
                    {!item.is_available && item.unavailable_reason && (
                      <p className="text-[10px] text-rose-300 mt-0.5 truncate">{item.unavailable_reason}</p>
                    )}
                  </div>
                </div>
                {item.is_available ? (
                  <button
                    onClick={() => {
                      setUnavailTarget(item);
                      setUnavailReason('');
                    }}
                    className="shrink-0 px-3 py-1.5 rounded-xl bg-rose-500/20 border border-rose-500/40 text-rose-300 hover:bg-rose-500 hover:text-white text-xs font-bold transition-colors"
                  >
                    Mark 86
                  </button>
                ) : (
                  <button
                    onClick={() => toggleAvailability(item, true)}
                    className="shrink-0 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-colors"
                  >
                    Restore
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Order Audit & History Modal */}
      <OrderDetailModal orderId={inspectOrderId} onClose={() => setInspectOrderId(null)} dark />

      {/* Cancel Dish Modal */}
      <Modal
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        title="Cancel Dish from Kitchen"
        subtitle="Waiter and manager receive an immediate cancellation alert"
        size="sm"
        dark
      >
        {cancelTarget && (
          <div className="space-y-4">
            <p className="text-sm text-slate-200">
              Cancel <strong>{cancelTarget.item.quantity}× {cancelTarget.item.item_name}</strong> for{' '}
              <strong>Table {cancelTarget.order.table_number}</strong>?
            </p>
            <input
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Reason (e.g., out of ingredient, guest cancelled)"
              className="w-full px-3.5 py-2.5 rounded-xl bg-kitchen-elevated border border-kitchen-border text-sm text-white outline-none focus:border-brand-500"
            />
            <div className="flex gap-2">
              <button
                onClick={() => setCancelTarget(null)}
                className="flex-1 py-2.5 rounded-xl border border-kitchen-border text-xs font-bold text-slate-300 hover:bg-kitchen-elevated"
              >
                Keep Dish
              </button>
              <button
                onClick={() => updateItemStatus(cancelTarget.order.id, cancelTarget.item.id, 'cancelled', cancelReason || 'Cancelled by kitchen')}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold"
              >
                Confirm Cancel
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Mark Unavailable (86) Modal */}
      <Modal
        open={Boolean(unavailTarget)}
        onClose={() => setUnavailTarget(null)}
        title={unavailTarget ? `Mark Unavailable: ${unavailTarget.name}` : ''}
        subtitle="Broadcasts an instant 86 alert to every waiter dashboard"
        size="sm"
        dark
      >
        {unavailTarget && (
          <div className="space-y-4">
            <input
              value={unavailReason}
              onChange={(e) => setUnavailReason(e.target.value)}
              placeholder="Reason (e.g., sold out, next delivery at 7 PM)"
              className="w-full px-3.5 py-2.5 rounded-xl bg-kitchen-elevated border border-kitchen-border text-sm text-white outline-none focus:border-brand-500"
            />
            <div className="flex gap-2">
              <button
                onClick={() => setUnavailTarget(null)}
                className="flex-1 py-2.5 rounded-xl border border-kitchen-border text-xs font-bold text-slate-300"
              >
                Cancel
              </button>
              <button
                onClick={() => toggleAvailability(unavailTarget, false, unavailReason || 'Out of stock')}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold"
              >
                Alert All Waiters
              </button>
            </div>
          </div>
        )}
      </Modal>
    </AppShell>
  );
}
