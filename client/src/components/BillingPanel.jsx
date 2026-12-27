import React, { useCallback, useEffect, useState } from 'react';
import { Receipt, IndianRupee, Clock, Percent, Download, Smartphone, Banknote, CreditCard, Split, Printer } from 'lucide-react';
import StatCard from './StatCard';
import BillingModal from './BillingModal';
import { api, downloadWithAuth } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useRealtime } from '../context/RealtimeContext';
import { formatCurrency, formatRelativeTime } from '../lib/constants';

export default function BillingPanel() {
  const { currency } = useAuth();
  const { subscribe, pushToast } = useRealtime();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeOrderId, setActiveOrderId] = useState(null);
  const [view, setView] = useState('open'); // 'open' | 'paid'

  const load = useCallback(async () => {
    try {
      const res = await api('/orders/billing/summary');
      setData(res);
    } catch (err) {
      pushToast({ title: 'Billing error', message: err.message, severity: 'urgent' });
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const unsubs = [
      subscribe('order:created', load),
      subscribe('order:updated', load),
    ];
    return () => unsubs.forEach((fn) => fn());
  }, [subscribe, load]);

  if (loading) {
    return <div className="py-16 text-center text-sm text-ink-400">Loading billing ledger...</div>;
  }

  const s = data?.stats || {};
  const openBills = data?.openBills || [];
  const paidInvoices = data?.paidInvoices || [];

  return (
    <div className="space-y-5">
      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Total Collected" value={formatCurrency(s.total_billed, currency)} sublabel={`${s.paid_count || 0} paid invoices`} icon={IndianRupee} tone="green" />
        <StatCard label="Open Unpaid Bills" value={formatCurrency(s.unpaid_total, currency)} sublabel={`${s.unpaid_count || 0} tables pending`} icon={Clock} tone="orange" onClick={() => setView('open')} />
        <StatCard label="GST Collected" value={formatCurrency(s.total_gst, currency)} sublabel="CGST + SGST split" icon={Receipt} tone="blue" />
        <StatCard label="Discounts Given" value={formatCurrency(s.total_discount, currency)} sublabel="Approved offers" icon={Percent} tone="amber" />
      </div>

      {/* Payment Mode Breakdown */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: 'UPI / QR', val: s.upi_total, icon: Smartphone },
          { label: 'Cash', val: s.cash_total, icon: Banknote },
          { label: 'Card', val: s.card_total, icon: CreditCard },
          { label: 'Split', val: s.split_total, icon: Split },
        ].map((m) => {
          const Icon = m.icon;
          return (
            <div key={m.label} className="bg-white border border-cream-200 rounded-xl p-3.5 shadow-card flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-cream-100 text-brand-600 flex items-center justify-center shrink-0">
                <Icon className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase text-ink-400">{m.label}</p>
                <p className="text-sm font-extrabold truncate">{formatCurrency(m.val, currency)}</p>
              </div>
            </div>
          );
        })}
      </div>

      {/* Bills Switcher & Table */}
      <div className="bg-white border border-cream-200 rounded-2xl shadow-card overflow-hidden">
        <div className="p-4 border-b border-cream-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setView('open')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold ${view === 'open' ? 'bg-ink-900 text-white' : 'bg-cream-100 text-ink-700'}`}
            >
              Open Unpaid Bills ({openBills.length})
            </button>
            <button
              onClick={() => setView('paid')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold ${view === 'paid' ? 'bg-ink-900 text-white' : 'bg-cream-100 text-ink-700'}`}
            >
              Settled GST Invoices ({paidInvoices.length})
            </button>
          </div>
          <button
            onClick={() => downloadWithAuth('/orders/export/csv', 'tablesync-invoices.csv')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-cream-300 bg-cream-50 hover:bg-cream-100 text-xs font-bold"
          >
            <Download className="w-3.5 h-3.5" /> Export CSV
          </button>
        </div>

        <div className="overflow-x-auto">
          {view === 'open' ? (
            openBills.length === 0 ? (
              <div className="p-12 text-center text-sm text-ink-400">All open tables are billed and settled!</div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="bg-cream-50 text-ink-500 uppercase text-[10px]">
                  <tr>
                    <th className="px-4 py-3">Table</th>
                    <th className="px-4 py-3">Order</th>
                    <th className="px-4 py-3">Waiter</th>
                    <th className="px-4 py-3">Dishes</th>
                    <th className="px-4 py-3">Est. Total</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-cream-200">
                  {openBills.map((o) => (
                    <tr key={o.id} className="hover:bg-cream-50/70">
                      <td className="px-4 py-3 font-extrabold text-sm">{o.table_number}</td>
                      <td className="px-4 py-3 font-bold">{o.order_code}</td>
                      <td className="px-4 py-3">{o.waiter_name}</td>
                      <td className="px-4 py-3">{o.item_count} item(s)</td>
                      <td className="px-4 py-3 font-extrabold text-brand-600">{formatCurrency(o.total_amount, currency)}</td>
                      <td className="px-4 py-3 text-right">
                        <button
                          onClick={() => setActiveOrderId(o.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                        >
                          <Receipt className="w-3.5 h-3.5" /> Generate Bill
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="bg-cream-50 text-ink-500 uppercase text-[10px]">
                <tr>
                  <th className="px-4 py-3">Invoice #</th>
                  <th className="px-4 py-3">Table</th>
                  <th className="px-4 py-3">Mode</th>
                  <th className="px-4 py-3">GST</th>
                  <th className="px-4 py-3">Total</th>
                  <th className="px-4 py-3">Settled</th>
                  <th className="px-4 py-3 text-right">Invoice</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-cream-200">
                {paidInvoices.map((o) => (
                  <tr key={o.id} className="hover:bg-cream-50/70">
                    <td className="px-4 py-3 font-bold text-brand-600">{o.invoice_number || o.order_code}</td>
                    <td className="px-4 py-3 font-semibold">{o.table_number}</td>
                    <td className="px-4 py-3 uppercase font-semibold">{o.payment_method || 'cash'}</td>
                    <td className="px-4 py-3 text-ink-500">{formatCurrency(o.tax_amount, currency)}</td>
                    <td className="px-4 py-3 font-extrabold">{formatCurrency(o.total_amount, currency)}</td>
                    <td className="px-4 py-3 text-ink-500">{formatRelativeTime(o.billed_at || o.completed_at)}</td>
                    <td className="px-4 py-3 text-right">
                      <button
                        onClick={() => setActiveOrderId(o.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cream-100 hover:bg-cream-200 font-bold"
                      >
                        <Printer className="w-3.5 h-3.5" /> View / Print
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      <BillingModal orderId={activeOrderId} onClose={() => setActiveOrderId(null)} onSettled={load} />
    </div>
  );
}
