import React, { useCallback, useEffect, useState } from 'react';
import {
  Crown,
  CheckCircle2,
  CreditCard,
  Smartphone,
  Landmark,
  Banknote,
  Printer,
  ShieldCheck,
  Building2,
  IndianRupee,
  Settings2,
  Plus,
  Trash2,
  Clock,
  AlertTriangle,
} from 'lucide-react';
import StatCard from './StatCard';
import Modal from './Modal';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useRealtime } from '../context/RealtimeContext';
import { formatCurrency } from '../lib/constants';

const PAY_METHODS = [
  { id: 'upi', label: 'UPI / QR', icon: Smartphone },
  { id: 'cash', label: 'Cash', icon: Banknote },
  { id: 'card', label: 'Card', icon: CreditCard },
  { id: 'bank', label: 'Net Banking', icon: Landmark },
];

const STATUS_BADGES = {
  active: 'bg-emerald-50 border-emerald-200 text-emerald-700',
  trial: 'bg-amber-50 border-amber-200 text-amber-800',
  expired: 'bg-rose-50 border-rose-200 text-rose-700',
  cancelled: 'bg-slate-100 border-slate-200 text-slate-600',
};

export default function SubscriptionPanel() {
  const { settings } = useAuth();
  const { pushToast, subscribe } = useRealtime();

  const [overview, setOverview] = useState(null);
  const [loading, setLoading] = useState(true);

  // Manage branch modal
  const [editTarget, setEditTarget] = useState(null);
  const [editForm, setEditForm] = useState({
    plan_name: 'TableSync Pro',
    price_inr: 100,
    status: 'active',
    auto_renew: true,
    expires_at: '',
  });

  // Record payment modal + live UPI QR
  const [payTarget, setPayTarget] = useState(null);
  const [payQr, setPayQr] = useState(null);
  const [payForm, setPayForm] = useState({
    amount_inr: 100,
    duration_days: 30,
    payment_method: 'upi',
    reference_id: '',
    auto_renew: true,
  });

  // Global price input
  const [globalPrice, setGlobalPrice] = useState(100);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await api('/subscriptions/all');
      setOverview(res);
      if (res.branches?.[0]?.price_inr !== undefined) {
        setGlobalPrice(res.branches[0].price_inr);
      }
    } catch (err) {
      pushToast({ title: 'Subscription error', message: err.message, severity: 'urgent' });
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    return subscribe('subscription:updated', load);
  }, [subscribe, load]);

  useEffect(() => {
    if (!payTarget || payForm.payment_method !== 'upi' || Number(payForm.amount_inr) <= 0) {
      setPayQr(null);
      return;
    }
    api(`/payments/upi-qr?amount=${encodeURIComponent(Number(payForm.amount_inr).toFixed(2))}&note=${encodeURIComponent(`TableSync Sub ${payTarget.code}`)}`)
      .then(setPayQr)
      .catch(() => setPayQr(null));
  }, [payTarget, payForm.payment_method, payForm.amount_inr]);

  const openManage = (b) => {
    setEditTarget(b);
    setEditForm({
      plan_name: b.plan_name || 'TableSync Pro',
      price_inr: Number(b.price_inr ?? 100),
      status: b.status || 'trial',
      auto_renew: Boolean(b.auto_renew),
      expires_at: b.expires_at ? new Date(b.expires_at).toISOString().slice(0, 10) : '',
    });
  };

  const saveBranchControl = async (e) => {
    e.preventDefault();
    if (!editTarget || saving) return;
    setSaving(true);
    try {
      await api(`/subscriptions/branch/${editTarget.branch_id}`, {
        method: 'PATCH',
        body: {
          plan_name: editForm.plan_name,
          price_inr: Number(editForm.price_inr),
          status: editForm.status,
          auto_renew: editForm.auto_renew,
          ...(editForm.expires_at ? { expires_at: new Date(`${editForm.expires_at}T23:59:59Z`).toISOString() } : {}),
        },
      });
      pushToast({
        title: `Updated ${editTarget.branch_name}`,
        message: `Status: ${editForm.status.toUpperCase()} • ₹${editForm.price_inr}/mo`,
        severity: 'success',
      });
      setEditTarget(null);
      load();
    } catch (err) {
      pushToast({ title: 'Update failed', message: err.message, severity: 'urgent' });
    } finally {
      setSaving(false);
    }
  };

  const quickExtend = async (branchId, days, status = 'active') => {
    try {
      await api(`/subscriptions/branch/${branchId}`, {
        method: 'PATCH',
        body: { extend_days: days, status },
      });
      pushToast({ title: 'Subscription extended', message: `Added +${days} days.`, severity: 'success' });
      load();
    } catch (err) {
      pushToast({ title: 'Failed', message: err.message, severity: 'urgent' });
    }
  };

  const quickStatus = async (b, status) => {
    try {
      await api(`/subscriptions/branch/${b.branch_id}`, {
        method: 'PATCH',
        body: { status },
      });
      pushToast({ title: `${b.branch_name} → ${status.toUpperCase()}`, message: 'Updated immediately.', severity: status === 'active' ? 'success' : 'warning' });
      load();
    } catch (err) {
      pushToast({ title: 'Failed', message: err.message, severity: 'urgent' });
    }
  };

  const openRecordPayment = (b) => {
    setPayTarget(b);
    setPayForm({
      amount_inr: Number(b.price_inr ?? 100),
      duration_days: 30,
      payment_method: 'upi',
      reference_id: '',
      auto_renew: true,
    });
  };

  const submitPayment = async (e) => {
    e.preventDefault();
    if (!payTarget || saving) return;
    setSaving(true);
    try {
      const res = await api(`/subscriptions/branch/${payTarget.branch_id}/record-payment`, {
        method: 'POST',
        body: {
          amount_inr: Number(payForm.amount_inr),
          duration_days: Number(payForm.duration_days),
          payment_method: payForm.payment_method,
          reference_id: payForm.reference_id,
          auto_renew: payForm.auto_renew,
        },
      });
      pushToast({
        title: `Payment Recorded — ₹${payForm.amount_inr}`,
        message: `${payTarget.branch_name} active until ${new Date(res.subscription.expires_at).toLocaleDateString('en-IN')}.`,
        severity: 'success',
      });
      setPayTarget(null);
      load();
    } catch (err) {
      pushToast({ title: 'Payment failed', message: err.message, severity: 'urgent' });
    } finally {
      setSaving(false);
    }
  };

  const applyGlobalPrice = async (e) => {
    e.preventDefault();
    try {
      await api('/subscriptions/set-global-price', {
        method: 'POST',
        body: { price_inr: Number(globalPrice) },
      });
      pushToast({ title: 'Global Price Updated', message: `All branches set to ₹${globalPrice} / month.`, severity: 'success' });
      load();
    } catch (err) {
      pushToast({ title: 'Failed', message: err.message, severity: 'urgent' });
    }
  };

  const deletePayment = async (p) => {
    if (!window.confirm(`Delete payment record ${p.reference_id} (₹${p.total_amount})?`)) return;
    try {
      await api(`/subscriptions/payments/${p.id}`, { method: 'DELETE' });
      pushToast({ title: 'Payment deleted', message: p.reference_id, severity: 'info' });
      load();
    } catch (err) {
      pushToast({ title: 'Error', message: err.message, severity: 'urgent' });
    }
  };

  const printReceipt = (p) => {
    const win = window.open('', '_blank', 'width=420,height=600');
    if (!win) return;
    win.document.write(`
      <html>
        <head>
          <title>Subscription Receipt ${p.reference_id}</title>
          <style>
            body { font-family: monospace; max-width: 340px; margin: 20px auto; color: #111; font-size: 12px; }
            h2, p { margin: 2px 0; text-align: center; }
            hr { border: none; border-top: 1px dashed #444; margin: 10px 0; }
            .row { display: flex; justify-content: space-between; margin: 4px 0; }
            .total { font-size: 15px; font-weight: bold; }
          </style>
        </head>
        <body>
          <h2>TableSync Subscription</h2>
          <p>${p.branch_name || ''} • ${settings?.restaurant_name || ''}</p>
          <p>TAX RECEIPT (GST INCLUSIVE)</p>
          <hr />
          <div class="row"><span>Ref ID</span><span>${p.reference_id}</span></div>
          <div class="row"><span>Plan</span><span>${p.plan_name}</span></div>
          <div class="row"><span>Date</span><span>${new Date(p.paid_at).toLocaleString('en-IN')}</span></div>
          <hr />
          <div class="row"><span>Base Price</span><span>${formatCurrency(p.amount_inr, '₹')}</span></div>
          <div class="row"><span>GST (18% incl.)</span><span>${formatCurrency(p.gst_amount, '₹')}</span></div>
          <div class="row total"><span>Total Paid</span><span>${formatCurrency(p.total_amount, '₹')}</span></div>
          <div class="row"><span>Payment Mode</span><span style="text-transform:uppercase">${p.payment_method}</span></div>
          <hr />
          <p style="margin-top:12px;">Issued by TableSync Owner Portal</p>
          <script>window.onload = function(){ window.print(); };</script>
        </body>
      </html>
    `);
    win.document.close();
  };

  if (loading || !overview) {
    return <div className="py-16 text-center text-sm text-ink-400">Loading subscription controls...</div>;
  }

  const stats = overview.stats || {};
  const branches = overview.branches || [];
  const payments = overview.payments || [];

  return (
    <div className="space-y-6">
      {/* Owner KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Monthly Recurring (MRR)" value={formatCurrency(stats.mrr, '₹')} sublabel={`${stats.activeCount || 0} active branch(es)`} icon={Crown} tone="green" />
        <StatCard label="Total Collected" value={formatCurrency(stats.totalRevenue, '₹')} sublabel={`${stats.paymentCount || 0} recorded payments`} icon={IndianRupee} tone="brand" />
        <StatCard label="On Trial" value={stats.trialCount || 0} sublabel="Awaiting activation" icon={Clock} tone="amber" />
        <StatCard label="Expired / Cancelled" value={stats.expiredCount || 0} sublabel="Suspended plans" icon={AlertTriangle} tone="rose" />
      </div>

      {/* Global Monthly Pricing Bar */}
      <form
        onSubmit={applyGlobalPrice}
        className="bg-white border border-cream-200 rounded-2xl p-4 sm:p-5 shadow-card flex flex-wrap items-center justify-between gap-4"
      >
        <div>
          <h3 className="text-sm font-bold flex items-center gap-2">
            <Settings2 className="w-4 h-4 text-brand-500" /> Default Monthly Subscription Price
          </h3>
          <p className="text-xs text-ink-400 mt-0.5">
            Update the standard monthly rate applied across every restaurant branch (currently ₹100 / month default).
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-ink-500">₹</span>
            <input
              type="number"
              min={0}
              step="1"
              value={globalPrice}
              onChange={(e) => setGlobalPrice(e.target.value)}
              className="w-28 pl-7 pr-3 py-2 rounded-xl border border-cream-300 text-sm font-extrabold"
            />
          </div>
          <span className="text-xs text-ink-500 font-semibold">/ month</span>
          <button
            type="submit"
            className="px-4 py-2 rounded-xl bg-ink-900 hover:bg-brand-600 text-white text-xs font-bold"
          >
            Apply to All
          </button>
        </div>
      </form>

      {/* All Branches Control Table */}
      <div className="bg-white border border-cream-200 rounded-2xl shadow-card overflow-hidden">
        <div className="p-4 border-b border-cream-200 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold flex items-center gap-2">
              <Building2 className="w-4 h-4 text-brand-500" /> Branch Subscriptions Control ({branches.length})
            </h3>
            <p className="text-xs text-ink-400">Activate, suspend, change pricing, extend expiry, or record payments for any branch.</p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-cream-50 text-ink-500 uppercase text-[10px]">
              <tr>
                <th className="px-4 py-3">Branch</th>
                <th className="px-4 py-3">Plan & Rate</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Expires</th>
                <th className="px-4 py-3">Auto-Renew</th>
                <th className="px-4 py-3 text-right">Owner Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-cream-200">
              {branches.map((b) => (
                <tr key={b.branch_id} className="hover:bg-cream-50/70">
                  <td className="px-4 py-3">
                    <p className="font-bold text-ink-900">{b.branch_name}</p>
                    <p className="text-[10px] text-ink-400">{b.code}</p>
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-bold">{b.plan_name || 'TableSync Pro'}</p>
                    <p className="text-[11px] font-extrabold text-brand-600">{formatCurrency(b.price_inr, '₹')} / month</p>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase border ${STATUS_BADGES[b.status] || STATUS_BADGES.trial}`}>
                      {b.status}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-semibold">{b.expires_at ? new Date(b.expires_at).toLocaleDateString('en-IN') : '—'}</p>
                    <p className="text-[10px] text-ink-400">{b.days_remaining} day(s) left</p>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`text-[11px] font-bold ${b.auto_renew ? 'text-emerald-600' : 'text-ink-400'}`}>
                      {b.auto_renew ? 'ON' : 'OFF'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap space-x-1.5">
                    <button
                      onClick={() => openRecordPayment(b)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold"
                    >
                      <Plus className="w-3 h-3" /> Record Pay
                    </button>
                    <button
                      onClick={() => quickExtend(b.branch_id, 30, 'active')}
                      className="inline-flex items-center px-2.5 py-1.5 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 hover:bg-blue-100 text-[11px] font-bold"
                      title="Extend 30 days & activate"
                    >
                      +30d
                    </button>
                    {b.status === 'active' ? (
                      <button
                        onClick={() => quickStatus(b, 'expired')}
                        className="inline-flex items-center px-2.5 py-1.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100 text-[11px] font-bold"
                      >
                        Suspend
                      </button>
                    ) : (
                      <button
                        onClick={() => quickStatus(b, 'active')}
                        className="inline-flex items-center px-2.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 hover:bg-emerald-100 text-[11px] font-bold"
                      >
                        Activate
                      </button>
                    )}
                    <button
                      onClick={() => openManage(b)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-cream-100 hover:bg-cream-200 text-ink-800 text-[11px] font-bold"
                    >
                      <Settings2 className="w-3 h-3" /> Manage
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* All Branch Payments Ledger */}
      <div className="bg-white border border-cream-200 rounded-2xl shadow-card overflow-hidden">
        <div className="p-4 border-b border-cream-200">
          <h4 className="text-sm font-bold">Subscription Payment History ({payments.length})</h4>
        </div>
        {payments.length === 0 ? (
          <div className="p-10 text-center text-xs text-ink-400">
            No subscription payments recorded yet. Click <strong>+ Record Pay</strong> on any branch to log a ₹100 payment & receipt.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-cream-50 text-ink-500 uppercase text-[10px]">
                <tr>
                  <th className="px-4 py-3">Ref ID</th>
                  <th className="px-4 py-3">Branch</th>
                  <th className="px-4 py-3">Mode</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3">Paid On</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-cream-200">
                {payments.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3 font-bold text-brand-600">{p.reference_id}</td>
                    <td className="px-4 py-3 font-semibold">{p.branch_name}</td>
                    <td className="px-4 py-3 uppercase font-semibold">{p.payment_method}</td>
                    <td className="px-4 py-3 font-extrabold">{formatCurrency(p.total_amount, '₹')}</td>
                    <td className="px-4 py-3 text-ink-500">{new Date(p.paid_at).toLocaleString('en-IN')}</td>
                    <td className="px-4 py-3 text-right space-x-1">
                      <button
                        onClick={() => printReceipt(p)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cream-100 hover:bg-cream-200 font-bold"
                      >
                        <Printer className="w-3.5 h-3.5" /> Receipt
                      </button>
                      <button
                        onClick={() => deletePayment(p)}
                        className="inline-flex p-1.5 rounded-lg hover:bg-rose-50 text-rose-600"
                        title="Delete record"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Manage Branch Subscription Modal */}
      <Modal
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title={editTarget ? `Manage Subscription · ${editTarget.branch_name}` : ''}
        subtitle="Full owner control over pricing, status, expiry date & renewal"
        size="sm"
      >
        {editTarget && (
          <form onSubmit={saveBranchControl} className="space-y-3.5">
            <div>
              <label className="block text-xs font-semibold mb-1">Plan Name</label>
              <input
                required
                value={editForm.plan_name}
                onChange={(e) => setEditForm({ ...editForm, plan_name: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Price (₹ / month)</label>
                <input
                  required
                  type="number"
                  min={0}
                  step="1"
                  value={editForm.price_inr}
                  onChange={(e) => setEditForm({ ...editForm, price_inr: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm font-bold"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Status</label>
                <select
                  value={editForm.status}
                  onChange={(e) => setEditForm({ ...editForm, status: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm font-semibold"
                >
                  <option value="trial">Trial</option>
                  <option value="active">Active</option>
                  <option value="expired">Expired / Suspended</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Expiry Date</label>
              <input
                type="date"
                value={editForm.expires_at}
                onChange={(e) => setEditForm({ ...editForm, expires_at: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm"
              />
            </div>
            <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(editForm.auto_renew)}
                onChange={(e) => setEditForm({ ...editForm, auto_renew: e.target.checked })}
                className="w-4 h-4 accent-brand-500"
              />
              <span>Auto-renew enabled</span>
            </label>
            <button
              type="submit"
              disabled={saving}
              className="w-full py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-sm font-bold flex items-center justify-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4" /> Save Control Changes
            </button>
          </form>
        )}
      </Modal>

      {/* Record Payment Modal */}
      <Modal
        open={Boolean(payTarget)}
        onClose={() => setPayTarget(null)}
        title={payTarget ? `Record Payment · ${payTarget.branch_name}` : ''}
        subtitle="Logs payment receipt, activates plan & extends expiry"
        size="sm"
      >
        {payTarget && (
          <form onSubmit={submitPayment} className="space-y-3.5">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Amount (₹)</label>
                <input
                  required
                  type="number"
                  min={0}
                  step="1"
                  value={payForm.amount_inr}
                  onChange={(e) => setPayForm({ ...payForm, amount_inr: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm font-bold"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Extend Days</label>
                <input
                  required
                  type="number"
                  min={1}
                  value={payForm.duration_days}
                  onChange={(e) => setPayForm({ ...payForm, duration_days: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-cream-300 text-sm font-bold"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-ink-500 mb-1.5">Payment Mode</label>
              <div className="grid grid-cols-2 gap-2">
                {PAY_METHODS.map((pm) => {
                  const Icon = pm.icon;
                  return (
                    <button
                      type="button"
                      key={pm.id}
                      onClick={() => setPayForm({ ...payForm, payment_method: pm.id })}
                      className={`flex items-center gap-2 p-2.5 rounded-xl border text-xs font-bold ${
                        payForm.payment_method === pm.id
                          ? 'bg-brand-50 border-brand-500 text-brand-700 ring-1 ring-brand-500/30'
                          : 'bg-white border-cream-200 text-ink-700'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{pm.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            {payForm.payment_method === 'upi' && payQr?.qrDataUrl && (
              <div className="p-3 rounded-xl bg-cream-50 border border-cream-200 text-center space-y-1.5">
                <img src={payQr.qrDataUrl} alt="Subscription UPI QR" className="w-36 h-36 mx-auto rounded-xl bg-white p-1 border border-cream-200" />
                <p className="text-[11px] font-bold">Scan to pay ₹{payForm.amount_inr} via UPI</p>
                <p className="text-[10px] font-mono text-ink-500">{payQr.upiId}</p>
              </div>
            )}
            <div>
              <label className="block text-xs font-semibold mb-1">UPI / UTR / Ref ID (optional)</label>
              <input
                value={payForm.reference_id}
                onChange={(e) => setPayForm({ ...payForm, reference_id: e.target.value })}
                placeholder="Auto-generated if left blank"
                className="w-full px-3 py-2 rounded-xl border border-cream-300 text-xs"
              />
            </div>
            <button
              type="submit"
              disabled={saving}
              className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold flex items-center justify-center gap-2"
            >
              <ShieldCheck className="w-4 h-4" /> Confirm ₹{payForm.amount_inr} & Activate
            </button>
          </form>
        )}
      </Modal>
    </div>
  );
}
