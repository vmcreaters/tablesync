import React, { useCallback, useEffect, useState } from 'react';
import {
  Crown,
  CheckCircle2,
  Calendar,
  CreditCard,
  Smartphone,
  Landmark,
  Banknote,
  Printer,
  ShieldCheck,
  ExternalLink,
} from 'lucide-react';
import Modal from './Modal';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useRealtime } from '../context/RealtimeContext';
import { formatCurrency } from '../lib/constants';

const PAY_METHODS = [
  { id: 'upi', label: 'UPI / QR', icon: Smartphone },
  { id: 'card', label: 'Card', icon: CreditCard },
  { id: 'bank', label: 'Net Banking', icon: Landmark },
  { id: 'cash', label: 'Cash', icon: Banknote },
];

const STATUS_BADGES = {
  active: 'bg-emerald-50 border-emerald-200 text-emerald-700',
  trial: 'bg-amber-50 border-amber-200 text-amber-800',
  expired: 'bg-rose-50 border-rose-200 text-rose-700',
  cancelled: 'bg-slate-100 border-slate-200 text-slate-600',
};

export default function ManagerSubscriptionPanel() {
  const { branch, settings } = useAuth();
  const { pushToast, subscribe } = useRealtime();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [openPay, setOpenPay] = useState(false);
  const [payMethod, setPayMethod] = useState('upi');
  const [refId, setRefId] = useState('');
  const [qrInfo, setQrInfo] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await api('/subscriptions/current');
      setData(res);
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

  const sub = data?.subscription;
  const price = Number(sub?.price_inr ?? 100);

  // Live scannable UPI QR code for Manager to pay Vishnu's configured UPI ID
  useEffect(() => {
    if (!openPay || payMethod !== 'upi' || price <= 0) {
      setQrInfo(null);
      return;
    }
    api(`/payments/upi-qr?amount=${encodeURIComponent(price.toFixed(2))}&note=${encodeURIComponent(`TableSync Sub ${branch?.code || ''}`)}`)
      .then(setQrInfo)
      .catch(() => setQrInfo(null));
  }, [openPay, payMethod, price, branch?.code]);

  const handlePay = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    try {
      const res = await api('/subscriptions/subscribe', {
        method: 'POST',
        body: {
          payment_method: payMethod,
          reference_id: refId.trim(),
          auto_renew: true,
        },
      });
      pushToast({
        title: `Subscription Active — ₹${price}!`,
        message: `Valid until ${new Date(res.subscription.expires_at).toLocaleDateString('en-IN')}. Ref: ${res.payment.reference_id}`,
        severity: 'success',
      });
      setOpenPay(false);
      setRefId('');
      load();
    } catch (err) {
      pushToast({ title: 'Payment failed', message: err.message, severity: 'urgent' });
    } finally {
      setSubmitting(false);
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
          <p>${settings?.restaurant_name || ''} • ${branch?.name || ''}</p>
          <p>TAX RECEIPT (GST INCLUSIVE)</p>
          <hr />
          <div class="row"><span>Ref ID</span><span>${p.reference_id}</span></div>
          <div class="row"><span>Plan</span><span>${p.plan_name}</span></div>
          <div class="row"><span>Date</span><span>${new Date(p.paid_at).toLocaleString('en-IN')}</span></div>
          <hr />
          <div class="row"><span>Base Price</span><span>${formatCurrency(p.amount_inr, '₹')}</span></div>
          <div class="row"><span>GST (18% incl.)</span><span>${formatCurrency(p.gst_amount, '₹')}</span></div>
          <div class="row total"><span>Total Paid</span><span>${formatCurrency(p.total_amount, '₹')}</span></div>
          <div class="row"><span>Mode</span><span style="text-transform:uppercase">${p.payment_method}</span></div>
          <hr />
          <p style="margin-top:12px;">Thank you for subscribing to TableSync!</p>
          <script>window.onload = function(){ window.print(); };</script>
        </body>
      </html>
    `);
    win.document.close();
  };

  if (loading || !sub) {
    return <div className="py-16 text-center text-sm text-ink-400">Loading subscription status...</div>;
  }

  const features = data.plans?.[0]?.features || [
    'Real-time Waiter, Kitchen KDS & Manager sync',
    'Unlimited tables, orders & digital menu dishes',
    'Billing & GST invoices (CGST + SGST + thermal print)',
    'Instant 86 unavailable alerts & SLA delay timers',
    'Inventory tracking, complaints & staff broadcasts',
    'CSV exports, analytics charts & DB backup',
  ];
  const payments = data.payments || [];

  return (
    <div className="space-y-6">
      {/* Status Banner */}
      <div className="bg-white border border-cream-200 rounded-2xl p-6 shadow-card flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 rounded-2xl bg-brand-50 border border-brand-200 text-brand-600 flex items-center justify-center shrink-0">
            <Crown className="w-6 h-6" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-lg font-extrabold font-display">{sub.plan_name}</h3>
              <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase border ${STATUS_BADGES[sub.status] || STATUS_BADGES.trial}`}>
                {sub.status}
              </span>
            </div>
            <p className="text-xs text-ink-500 mt-1 flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5" />
                Valid until: <strong>{new Date(sub.expires_at).toLocaleDateString('en-IN')}</strong> ({sub.days_remaining} day{sub.days_remaining === 1 ? '' : 's'} left)
              </span>
              <span>•</span>
              <span>Rate: <strong>{formatCurrency(price, '₹')} / month</strong></span>
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setOpenPay(true)}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-sm font-bold shadow-sm"
        >
          <Crown className="w-4 h-4" />
          {sub.status === 'active' ? `Renew ₹${price} / mo` : `Pay ₹${price} / mo`}
        </button>
      </div>

      {/* Single Monthly Plan Card */}
      <div className="max-w-2xl bg-white rounded-2xl p-6 shadow-card border-2 border-brand-500 ring-2 ring-brand-500/15 space-y-5 hover-lift">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h4 className="text-xl font-extrabold font-display">{sub.plan_name}</h4>
            <p className="text-xs text-emerald-600 font-semibold mt-0.5">Simple monthly billing — managed by Owner</p>
          </div>
          <span className="px-3 py-1 rounded-full text-xs font-extrabold uppercase bg-brand-500 text-white">
            ₹{price} / month
          </span>
        </div>

        <div className="flex items-baseline gap-1.5">
          <span className="text-5xl font-extrabold font-display text-ink-900">₹{price}</span>
          <span className="text-base font-semibold text-ink-400">/ month</span>
          <span className="ml-2 text-xs font-semibold text-ink-400">(18% GST inclusive • 30 days)</span>
        </div>

        <ul className="grid sm:grid-cols-2 gap-2.5 pt-3 border-t border-cream-200">
          {features.map((f) => (
            <li key={f} className="flex items-start gap-2 text-xs text-ink-700">
              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
              <span>{f}</span>
            </li>
          ))}
        </ul>

        <button
          onClick={() => setOpenPay(true)}
          className="w-full py-3.5 rounded-xl text-sm font-bold bg-brand-500 hover:bg-brand-600 text-white shadow-sm"
        >
          {sub.status === 'active' ? `Extend 30 Days — ₹${price}` : `Subscribe Now — ₹${price} / month`}
        </button>
      </div>

      {/* Payment History */}
      <div className="bg-white border border-cream-200 rounded-2xl shadow-card overflow-hidden">
        <div className="p-4 border-b border-cream-200">
          <h4 className="text-sm font-bold">My Branch Payment Receipts ({payments.length})</h4>
        </div>
        {payments.length === 0 ? (
          <div className="p-10 text-center text-xs text-ink-400">
            No subscription payments yet. Pay <strong>₹{price} / month</strong> above to receive your instant receipt.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-cream-50 text-ink-500 uppercase text-[10px]">
                <tr>
                  <th className="px-4 py-3">Ref ID</th>
                  <th className="px-4 py-3">Mode</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3">Paid On</th>
                  <th className="px-4 py-3 text-right">Receipt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-cream-200">
                {payments.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3 font-bold text-brand-600">{p.reference_id}</td>
                    <td className="px-4 py-3 uppercase font-semibold">{p.payment_method}</td>
                    <td className="px-4 py-3 font-extrabold">{formatCurrency(p.total_amount, '₹')}</td>
                    <td className="px-4 py-3 text-ink-500">{new Date(p.paid_at).toLocaleString('en-IN')}</td>
                    <td className="px-4 py-3 text-right">
                      <button
                        onClick={() => printReceipt(p)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cream-100 hover:bg-cream-200 font-bold"
                      >
                        <Printer className="w-3.5 h-3.5" /> Receipt
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Manager UPI QR Checkout Modal */}
      <Modal
        open={openPay}
        onClose={() => setOpenPay(false)}
        title={`Pay ${sub.plan_name} — ₹${price}`}
        subtitle="30 days full access • Instant activation & GST-inclusive receipt"
        size="sm"
      >
        <form onSubmit={handlePay} className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            {PAY_METHODS.map((pm) => {
              const Icon = pm.icon;
              return (
                <button
                  type="button"
                  key={pm.id}
                  onClick={() => setPayMethod(pm.id)}
                  className={`flex items-center gap-2 p-2.5 rounded-xl border text-xs font-bold ${
                    payMethod === pm.id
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

          {payMethod === 'upi' && qrInfo?.qrDataUrl && (
            <div className="p-3.5 rounded-xl bg-cream-50 border border-cream-200 text-center space-y-2">
              <img src={qrInfo.qrDataUrl} alt="Scan UPI QR" className="w-40 h-40 mx-auto rounded-xl bg-white p-1.5 border border-cream-200 shadow-sm" />
              <p className="text-[11px] font-bold">Scan with GPay / PhonePe / Paytm / BHIM</p>
              <p className="text-[10px] font-mono text-ink-500">{qrInfo.upiId} • ₹{price}.00</p>
              <a href={qrInfo.upiUri} className="inline-flex items-center gap-1 text-[11px] font-bold text-brand-600 hover:underline">
                <ExternalLink className="w-3 h-3" /> Open UPI App
              </a>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold mb-1">UTR / Transaction Reference (optional)</label>
            <input
              value={refId}
              onChange={(e) => setRefId(e.target.value)}
              placeholder="Auto-generated if left blank"
              className="w-full px-3 py-2 rounded-xl border border-cream-300 text-xs"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-60"
          >
            <ShieldCheck className="w-4 h-4" />
            {submitting ? 'Confirming...' : `Confirm & Pay ₹${price}`}
          </button>
        </form>
      </Modal>
    </div>
  );
}
