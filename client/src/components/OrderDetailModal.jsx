import React, { useEffect, useState } from 'react';
import { Clock, Printer, Receipt, History, CheckCircle2, XCircle, ChefHat, Utensils } from 'lucide-react';
import Modal from './Modal';
import { api } from '../lib/api';
import { ITEM_STATUS_META, formatCurrency } from '../lib/constants';
import { useAuth } from '../context/AuthContext';

export default function OrderDetailModal({ orderId, onClose, dark = false }) {
  const { currency, settings, branch } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!orderId) {
      setData(null);
      return;
    }
    setLoading(true);
    setError('');
    api(`/orders/${orderId}`)
      .then((res) => setData(res))
      .catch((err) => setError(err.message || 'Could not load order details'))
      .finally(() => setLoading(false));
  }, [orderId]);

  const order = data?.order;
  const events = data?.events || [];

  const handlePrint = () => {
    if (!order) return;
    const win = window.open('', '_blank', 'width=420,height=680');
    if (!win) return;
    const itemsHtml = (order.items || [])
      .filter((i) => i.status !== 'cancelled')
      .map(
        (i) =>
          `<tr>
            <td style="padding:4px 0;">${i.quantity}x ${i.item_name}${i.seat_label ? ` <small>(${i.seat_label})</small>` : ''}</td>
            <td style="text-align:right;padding:4px 0;">${formatCurrency(Number(i.unit_price) * i.quantity, currency)}</td>
          </tr>`
      )
      .join('');

    win.document.write(`
      <html>
        <head>
          <title>Receipt ${order.order_code}</title>
          <style>
            body { font-family: monospace; max-width: 340px; margin: 20px auto; color: #111; }
            h2, p { margin: 2px 0; text-align: center; }
            table { width: 100%; border-collapse: collapse; margin: 12px 0; font-size: 13px; }
            hr { border: none; border-top: 1px dashed #666; margin: 10px 0; }
            .row { display: flex; justify-content: space-between; font-size: 13px; margin: 3px 0; }
            .total { font-weight: bold; font-size: 15px; }
          </style>
        </head>
        <body>
          <h2>${settings?.restaurant_name || 'TableSync Bistro'}</h2>
          <p>${branch?.name || ''} ${branch?.phone ? `• ${branch.phone}` : ''}</p>
          <hr />
          <div class="row"><span>Order: ${order.order_code}</span><span>Table: ${order.table_number}</span></div>
          <div class="row"><span>Waiter: ${order.waiter_name}</span><span>Guests: ${order.guest_count}</span></div>
          <div class="row"><span>Date: ${new Date(order.created_at).toLocaleString()}</span></div>
          <hr />
          <table>${itemsHtml}</table>
          <hr />
          <div class="row"><span>Subtotal</span><span>${formatCurrency(order.subtotal, currency)}</span></div>
          <div class="row"><span>Tax / GST (${order.tax_rate}%)</span><span>${formatCurrency(order.tax_amount, currency)}</span></div>
          <div class="row total"><span>Total</span><span>${formatCurrency(order.total_amount, currency)}</span></div>
          <div class="row"><span>Payment Status</span><span style="text-transform:uppercase">${order.payment_status}</span></div>
          <hr />
          <p style="margin-top:12px;font-size:12px;">${settings?.receipt_footer || 'Thank you for dining with us!'}</p>
          <script>window.onload = function(){ window.print(); };</script>
        </body>
      </html>
    `);
    win.document.close();
  };

  return (
    <Modal
      open={Boolean(orderId)}
      onClose={onClose}
      title={order ? `${order.order_code} — Table ${order.table_number}` : 'Order Details'}
      subtitle={order ? `Waiter: ${order.waiter_name} • ${order.table_zone} • ${new Date(order.created_at).toLocaleString()}` : ''}
      size="lg"
      dark={dark}
    >
      {loading ? (
        <div className={`py-10 text-center text-sm ${dark ? 'text-slate-400' : 'text-ink-400'}`}>Loading order details...</div>
      ) : error ? (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs">{error}</div>
      ) : order ? (
        <div className="space-y-5">
          {/* Summary strip */}
          <div className={`grid grid-cols-2 sm:grid-cols-4 gap-3 p-3.5 rounded-xl border ${dark ? 'bg-kitchen-elevated border-kitchen-border' : 'bg-cream-50 border-cream-200'}`}>
            <div>
              <p className={`text-[10px] font-bold uppercase ${dark ? 'text-slate-400' : 'text-ink-400'}`}>Status</p>
              <p className="text-sm font-extrabold capitalize mt-0.5">{order.status}</p>
            </div>
            <div>
              <p className={`text-[10px] font-bold uppercase ${dark ? 'text-slate-400' : 'text-ink-400'}`}>Priority</p>
              <p className="text-sm font-extrabold capitalize mt-0.5">{order.priority}</p>
            </div>
            <div>
              <p className={`text-[10px] font-bold uppercase ${dark ? 'text-slate-400' : 'text-ink-400'}`}>Payment</p>
              <p className="text-sm font-extrabold capitalize mt-0.5">{order.payment_status}</p>
            </div>
            <div>
              <p className={`text-[10px] font-bold uppercase ${dark ? 'text-slate-400' : 'text-ink-400'}`}>Total</p>
              <p className="text-sm font-extrabold text-brand-500 mt-0.5">{formatCurrency(order.total_amount, currency)}</p>
            </div>
          </div>

          {order.notes && (
            <div className={`px-3.5 py-2.5 rounded-xl text-xs border ${dark ? 'bg-amber-500/10 border-amber-500/30 text-amber-200' : 'bg-amber-50 border-amber-200 text-amber-900'}`}>
              <strong>Order Notes:</strong> {order.notes}
            </div>
          )}

          {/* Items table */}
          <div className={`border rounded-xl overflow-hidden ${dark ? 'border-kitchen-border' : 'border-cream-200'}`}>
            <div className={`px-4 py-2.5 flex items-center justify-between border-b ${dark ? 'bg-kitchen-elevated border-kitchen-border' : 'bg-cream-50 border-cream-200'}`}>
              <span className="text-xs font-bold flex items-center gap-1.5">
                <Receipt className="w-3.5 h-3.5" /> Ordered Dishes ({order.items?.length || 0})
              </span>
              <button
                onClick={handlePrint}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-ink-900 hover:bg-brand-600 text-white text-[11px] font-bold transition-colors"
              >
                <Printer className="w-3.5 h-3.5" /> Print Receipt
              </button>
            </div>
            <div className={`divide-y ${dark ? 'divide-kitchen-border' : 'divide-cream-200'}`}>
              {(order.items || []).map((it) => {
                const st = ITEM_STATUS_META[it.status] || ITEM_STATUS_META.received;
                return (
                  <div key={it.id} className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <p className={`font-bold ${it.status === 'cancelled' ? 'line-through opacity-60' : ''}`}>
                        {it.quantity}× {it.item_name}
                        <span className={`ml-2 px-1.5 py-0.5 rounded text-[10px] font-semibold ${dark ? 'bg-slate-700 text-slate-200' : 'bg-cream-100 text-ink-600'}`}>
                          {it.seat_label || 'Shared'}
                        </span>
                      </p>
                      {it.special_instructions && (
                        <p className="text-[11px] text-rose-500 mt-0.5">Note: {it.special_instructions}</p>
                      )}
                      {it.cancel_reason && (
                        <p className="text-[11px] text-rose-500 mt-0.5">Cancelled: {it.cancel_reason}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${dark ? st.darkPill : st.pill}`}>
                        {st.short}
                      </span>
                      <span className="font-bold w-16 text-right">
                        {formatCurrency(Number(it.unit_price) * it.quantity, currency)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
            <div className={`px-4 py-3 space-y-1 text-xs border-t ${dark ? 'bg-kitchen-elevated border-kitchen-border' : 'bg-cream-50 border-cream-200'}`}>
              <div className="flex justify-between opacity-75">
                <span>Subtotal</span>
                <span>{formatCurrency(order.subtotal, currency)}</span>
              </div>
              <div className="flex justify-between opacity-75">
                <span>Tax / GST ({order.tax_rate}%)</span>
                <span>{formatCurrency(order.tax_amount, currency)}</span>
              </div>
              <div className="flex justify-between text-sm font-extrabold pt-1 border-t border-black/10">
                <span>Grand Total</span>
                <span>{formatCurrency(order.total_amount, currency)}</span>
              </div>
            </div>
          </div>

          {/* Audit Timeline */}
          <div className="space-y-2">
            <h4 className={`text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 ${dark ? 'text-slate-400' : 'text-ink-500'}`}>
              <History className="w-3.5 h-3.5" /> Order Communication Timeline
            </h4>
            {events.length === 0 ? (
              <p className={`text-xs ${dark ? 'text-slate-400' : 'text-ink-400'}`}>No audit events recorded.</p>
            ) : (
              <div className="space-y-2 max-h-48 overflow-y-auto scrollbar-thin pr-1">
                {events.map((ev) => {
                  const p = ev.payload || {};
                  let desc = ev.event_type.replace(/_/g, ' ');
                  let Icon = Clock;
                  if (ev.event_type === 'item_status_changed') {
                    desc = `${p.item}: ${p.from} → ${p.to}${p.reason ? ` (${p.reason})` : ''}`;
                    Icon = p.to === 'cancelled' ? XCircle : p.to === 'completed' ? CheckCircle2 : ChefHat;
                  } else if (ev.event_type === 'order_created') {
                    desc = `Sent ${p.items || ''} dish(es) to kitchen${p.priority && p.priority !== 'normal' ? ` [${p.priority}]` : ''}`;
                    Icon = Utensils;
                  } else if (ev.event_type === 'items_added') {
                    desc = `Added ${p.count || ''} additional dish(es)`;
                    Icon = Utensils;
                  } else if (ev.event_type === 'order_bumped') {
                    desc = `Bulk updated active dishes to ${p.target}`;
                    Icon = ChefHat;
                  }

                  return (
                    <div
                      key={ev.id}
                      className={`flex items-start gap-2.5 px-3 py-2 rounded-xl border text-xs ${dark ? 'bg-kitchen-elevated border-kitchen-border' : 'bg-white border-cream-200'}`}
                    >
                      <Icon className="w-3.5 h-3.5 mt-0.5 text-brand-500 shrink-0" />
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold capitalize">{desc}</p>
                        <p className={`text-[10px] mt-0.5 ${dark ? 'text-slate-400' : 'text-ink-400'}`}>
                          {ev.actor_name} • {new Date(ev.created_at).toLocaleTimeString()}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : null}
    </Modal>
  );
}
