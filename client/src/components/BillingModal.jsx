import React, { useEffect, useMemo, useState } from 'react';
import {
  Receipt,
  Printer,
  CheckCircle2,
  Banknote,
  Smartphone,
  CreditCard,
  Split,
  Percent,
  IndianRupee,
  ExternalLink,
  AlertCircle,
} from 'lucide-react';
import Modal from './Modal';
import { api } from '../lib/api';
import { formatCurrency } from '../lib/constants';
import { useAuth } from '../context/AuthContext';
import { useRealtime } from '../context/RealtimeContext';

const PAY_METHODS = [
  { id: 'upi', label: 'UPI / QR', icon: Smartphone },
  { id: 'cash', label: 'Cash', icon: Banknote },
  { id: 'card', label: 'Card', icon: CreditCard },
  { id: 'split', label: 'Split', icon: Split },
];

export default function BillingModal({ orderId, onClose, onSettled }) {
  const { currency, settings, branch } = useAuth();
  const { pushToast } = useRealtime();

  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [discountType, setDiscountType] = useState('none');
  const [discountValue, setDiscountValue] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState('upi');
  const [paymentRef, setPaymentRef] = useState('');
  const [cashTendered, setCashTendered] = useState('');
  const [cardLast4, setCardLast4] = useState('');
  const [splitAmounts, setSplitAmounts] = useState({ cash: '', upi: '', card: '' });
  const [clearTable, setClearTable] = useState(true);
  const [qrInfo, setQrInfo] = useState(null);

  useEffect(() => {
    if (!orderId) {
      setOrder(null);
      setQrInfo(null);
      return;
    }
    setLoading(true);
    api(`/orders/${orderId}`)
      .then((res) => {
        const o = res.order;
        setOrder(o);
        setDiscountType(o.discount_type || 'none');
        setDiscountValue(Number(o.discount_value || 0));
        setPaymentMethod(o.payment_method || 'upi');
        setPaymentRef(o.payment_ref || '');
        setCashTendered('');
        setCardLast4('');
        setSplitAmounts({ cash: '', upi: '', card: '' });
      })
      .catch((err) => pushToast({ title: 'Could not load bill', message: err.message, severity: 'urgent' }))
      .finally(() => setLoading(false));
  }, [orderId, pushToast]);

  const activeItems = useMemo(
    () => (order?.items || []).filter((i) => i.status !== 'cancelled'),
    [order]
  );

  const calc = useMemo(() => {
    const subtotal = activeItems.reduce((s, i) => s + Number(i.unit_price) * i.quantity, 0);
    const val = Math.max(0, Number(discountValue) || 0);
    let discountAmount = 0;
    if (discountType === 'percent') {
      discountAmount = Math.min(subtotal, (subtotal * Math.min(100, val)) / 100);
    } else if (discountType === 'flat') {
      discountAmount = Math.min(subtotal, val);
    }
    const taxable = Math.max(0, subtotal - discountAmount);
    const taxRate = Number(order?.tax_rate ?? settings?.tax_rate ?? 5);
    const cgst = (taxable * (taxRate / 2)) / 100;
    const sgst = (taxable * (taxRate / 2)) / 100;
    const totalTax = cgst + sgst;
    const grandTotal = Number((taxable + totalTax).toFixed(2));
    const tenderedNum = Number(cashTendered) || 0;
    const changeReturn = Math.max(0, tenderedNum - grandTotal);
    const sCash = Number(splitAmounts.cash) || 0;
    const sUpi = Number(splitAmounts.upi) || 0;
    const sCard = Number(splitAmounts.card) || 0;
    const splitSum = Number((sCash + sUpi + sCard).toFixed(2));
    const splitRemaining = Number((grandTotal - splitSum).toFixed(2));
    return {
      subtotal,
      discountAmount,
      taxable,
      taxRate,
      cgst,
      sgst,
      totalTax,
      grandTotal,
      tenderedNum,
      changeReturn,
      sCash,
      sUpi,
      sCard,
      splitSum,
      splitRemaining,
    };
  }, [activeItems, discountType, discountValue, order?.tax_rate, settings?.tax_rate, cashTendered, splitAmounts]);

  const isPaid = order?.payment_status === 'paid';

  // Fetch genuine scannable NPCI UPI QR code whenever UPI or Split-with-UPI amount changes
  useEffect(() => {
    if (!order || isPaid) return;
    const amt = paymentMethod === 'upi' ? calc.grandTotal : paymentMethod === 'split' ? calc.sUpi : 0;
    if (amt <= 0) {
      setQrInfo(null);
      return;
    }
    const timer = setTimeout(() => {
      api(`/payments/upi-qr?amount=${encodeURIComponent(amt.toFixed(2))}&note=${encodeURIComponent(`Bill ${order.order_code} Table ${order.table_number}`)}`)
        .then(setQrInfo)
        .catch(() => setQrInfo(null));
    }, 150);
    return () => clearTimeout(timer);
  }, [order, isPaid, paymentMethod, calc.grandTotal, calc.sUpi]);

  const validationError = useMemo(() => {
    if (isPaid) return '';
    if (paymentMethod === 'cash' && cashTendered !== '' && calc.tenderedNum + 0.01 < calc.grandTotal) {
      return `Cash tendered must be at least ${formatCurrency(calc.grandTotal, currency)}.`;
    }
    if (paymentMethod === 'split' && Math.abs(calc.splitRemaining) > 0.5) {
      return calc.splitRemaining > 0
        ? `Allocate remaining ${formatCurrency(calc.splitRemaining, currency)} across Cash / UPI / Card.`
        : `Split total exceeds bill by ${formatCurrency(Math.abs(calc.splitRemaining), currency)}.`;
    }
    return '';
  }, [isPaid, paymentMethod, cashTendered, calc.tenderedNum, calc.grandTotal, calc.splitRemaining, currency]);

  const handleSettle = async () => {
    if (!order || saving || validationError) return;
    setSaving(true);
    try {
      const details =
        paymentMethod === 'cash'
          ? {
              cash_tendered: cashTendered ? calc.tenderedNum : calc.grandTotal,
              change_returned: cashTendered ? calc.changeReturn : 0,
            }
          : paymentMethod === 'card'
          ? { card_last4: cardLast4.trim() }
          : paymentMethod === 'split'
          ? { cash: calc.sCash, upi: calc.sUpi, card: calc.sCard }
          : {};

      const res = await api(`/orders/${order.id}/settle`, {
        method: 'POST',
        body: {
          discount_type: discountType,
          discount_value: discountType === 'none' ? 0 : Number(discountValue) || 0,
          payment_method: paymentMethod,
          payment_ref: paymentRef.trim(),
          payment_details: details,
          clear_table: clearTable,
        },
      });
      setOrder(res.order);
      pushToast({
        title: `Payment Collected — ${res.order.invoice_number}`,
        message: `${formatCurrency(res.order.total_amount, currency)} settled via ${paymentMethod.toUpperCase()}.`,
        severity: 'success',
      });
      onSettled?.(res.order);
    } catch (err) {
      pushToast({ title: 'Settlement failed', message: err.message, severity: 'urgent' });
    } finally {
      setSaving(false);
    }
  };

  const printInvoice = () => {
    if (!order) return;
    const win = window.open('', '_blank', 'width=420,height=740');
    if (!win) return;
    const rows = activeItems
      .map(
        (i) =>
          `<tr>
            <td style="padding:4px 0;">${i.quantity}x ${i.item_name}</td>
            <td style="text-align:right;padding:4px 0;">${formatCurrency(Number(i.unit_price) * i.quantity, currency)}</td>
          </tr>`
      )
      .join('');

    const invNo = order.invoice_number || `DRAFT-${order.order_code}`;
    const pd = order.payment_details || {};
    const splitLine =
      order.payment_method === 'split'
        ? `<div class="row"><span>Split</span><span>Cash ${formatCurrency(pd.cash || 0, currency)} / UPI ${formatCurrency(pd.upi || 0, currency)} / Card ${formatCurrency(pd.card || 0, currency)}</span></div>`
        : '';

    win.document.write(`
      <html>
        <head>
          <title>GST Invoice ${invNo}</title>
          <style>
            body { font-family: monospace; max-width: 340px; margin: 18px auto; color: #111; font-size: 12px; }
            h2, p { margin: 2px 0; text-align: center; }
            hr { border: none; border-top: 1px dashed #444; margin: 8px 0; }
            table { width: 100%; border-collapse: collapse; margin: 6px 0; }
            .row { display: flex; justify-content: space-between; margin: 3px 0; gap: 8px; }
            .total { font-size: 15px; font-weight: bold; }
          </style>
        </head>
        <body>
          <h2>${settings?.restaurant_name || 'TableSync Bistro'}</h2>
          <p>${branch?.name || ''}</p>
          <p>${branch?.address || ''}</p>
          ${settings?.gstin ? `<p>GSTIN: ${settings.gstin}</p>` : ''}
          <p>TAX INVOICE (GST)</p>
          <hr />
          <div class="row"><span>Invoice: ${invNo}</span><span>Table: ${order.table_number}</span></div>
          <div class="row"><span>Order: ${order.order_code}</span><span>Waiter: ${order.waiter_name}</span></div>
          <div class="row"><span>Date: ${new Date(order.billed_at || order.created_at).toLocaleString('en-IN')}</span></div>
          <hr />
          <table>${rows}</table>
          <hr />
          <div class="row"><span>Subtotal</span><span>${formatCurrency(calc.subtotal, currency)}</span></div>
          ${calc.discountAmount > 0 ? `<div class="row"><span>Discount</span><span>- ${formatCurrency(calc.discountAmount, currency)}</span></div>` : ''}
          <div class="row"><span>Taxable Amount</span><span>${formatCurrency(calc.taxable, currency)}</span></div>
          <div class="row"><span>CGST (${(calc.taxRate / 2).toFixed(2)}%)</span><span>${formatCurrency(calc.cgst, currency)}</span></div>
          <div class="row"><span>SGST (${(calc.taxRate / 2).toFixed(2)}%)</span><span>${formatCurrency(calc.sgst, currency)}</span></div>
          <hr />
          <div class="row total"><span>GRAND TOTAL</span><span>${formatCurrency(calc.grandTotal, currency)}</span></div>
          <div class="row"><span>Payment Status</span><span style="text-transform:uppercase">${order.payment_status} (${(order.payment_method || paymentMethod).toUpperCase()})</span></div>
          ${order.payment_ref ? `<div class="row"><span>Ref / UTR</span><span>${order.payment_ref}</span></div>` : ''}
          ${splitLine}
          <hr />
          <p style="margin-top:10px;">${settings?.receipt_footer || 'Thank you for dining with us!'}</p>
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
      title={order ? (isPaid ? `GST Invoice · ${order.invoice_number || order.order_code}` : `Generate Bill · Table ${order.table_number}`) : 'Billing'}
      subtitle={order ? `${order.order_code} • Waiter: ${order.waiter_name} • ${order.guest_count} guests` : ''}
      size="lg"
    >
      {loading || !order ? (
        <div className="py-10 text-center text-sm text-ink-400">Loading bill details...</div>
      ) : (
        <div className="grid md:grid-cols-12 gap-5">
          {/* Left: Itemized Bill & GST */}
          <div className="md:col-span-6 space-y-3">
            <div className="border border-cream-200 rounded-xl overflow-hidden">
              <div className="px-4 py-2.5 bg-cream-50 border-b border-cream-200 flex items-center justify-between">
                <span className="text-xs font-bold flex items-center gap-1.5">
                  <Receipt className="w-3.5 h-3.5 text-brand-500" /> Itemized Summary ({activeItems.length})
                </span>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${isPaid ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-800'}`}>
                  {isPaid ? 'Paid' : 'Unpaid'}
                </span>
              </div>
              <div className="divide-y divide-cream-200 max-h-56 overflow-y-auto scrollbar-thin">
                {activeItems.map((it) => (
                  <div key={it.id} className="px-4 py-2.5 flex items-center justify-between text-xs">
                    <div>
                      <p className="font-bold">{it.quantity}× {it.item_name}</p>
                      <p className="text-[10px] text-ink-400">{formatCurrency(it.unit_price, currency)} each</p>
                    </div>
                    <span className="font-bold">{formatCurrency(Number(it.unit_price) * it.quantity, currency)}</span>
                  </div>
                ))}
              </div>
              <div className="px-4 py-3 bg-cream-50 border-t border-cream-200 space-y-1.5 text-xs">
                <div className="flex justify-between text-ink-600">
                  <span>Subtotal</span>
                  <span>{formatCurrency(calc.subtotal, currency)}</span>
                </div>
                {calc.discountAmount > 0 && (
                  <div className="flex justify-between text-emerald-600 font-semibold">
                    <span>Discount ({discountType === 'percent' ? `${discountValue}%` : 'Flat'})</span>
                    <span>− {formatCurrency(calc.discountAmount, currency)}</span>
                  </div>
                )}
                <div className="flex justify-between text-ink-500">
                  <span>CGST ({(calc.taxRate / 2).toFixed(2)}%)</span>
                  <span>{formatCurrency(calc.cgst, currency)}</span>
                </div>
                <div className="flex justify-between text-ink-500">
                  <span>SGST ({(calc.taxRate / 2).toFixed(2)}%)</span>
                  <span>{formatCurrency(calc.sgst, currency)}</span>
                </div>
                <div className="flex justify-between text-base font-extrabold text-ink-900 pt-2 border-t border-cream-200">
                  <span>Grand Total</span>
                  <span className="text-brand-600">{formatCurrency(calc.grandTotal, currency)}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Right: Discount, Live Payment Modes (UPI QR, Cash, Card, Split), Settle & Print */}
          <div className="md:col-span-6 space-y-3.5">
            {!isPaid ? (
              <>
                {/* Discount */}
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-ink-500">Discount</label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {[
                      { id: 'none', label: 'None' },
                      { id: 'percent', label: '% Off', icon: Percent },
                      { id: 'flat', label: '₹ Off', icon: IndianRupee },
                    ].map((d) => (
                      <button
                        type="button"
                        key={d.id}
                        onClick={() => {
                          setDiscountType(d.id);
                          if (d.id === 'none') setDiscountValue(0);
                        }}
                        className={`py-1.5 rounded-xl border text-xs font-bold ${
                          discountType === d.id
                            ? 'bg-ink-900 text-white border-ink-900'
                            : 'bg-cream-50 border-cream-300 text-ink-700'
                        }`}
                      >
                        {d.label}
                      </button>
                    ))}
                  </div>
                  {discountType !== 'none' && (
                    <input
                      type="number"
                      min={0}
                      max={discountType === 'percent' ? 100 : calc.subtotal}
                      value={discountValue}
                      onChange={(e) => setDiscountValue(e.target.value)}
                      placeholder={discountType === 'percent' ? 'e.g., 10 (%)' : 'e.g., 100 (₹)'}
                      className="w-full px-3 py-1.5 rounded-xl border border-cream-300 text-xs font-bold"
                    />
                  )}
                </div>

                {/* Payment Mode */}
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-ink-500">Payment Mode</label>
                  <div className="grid grid-cols-4 gap-1.5">
                    {PAY_METHODS.map((pm) => {
                      const Icon = pm.icon;
                      return (
                        <button
                          type="button"
                          key={pm.id}
                          onClick={() => setPaymentMethod(pm.id)}
                          className={`flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-xl border text-[11px] font-bold ${
                            paymentMethod === pm.id
                              ? 'bg-brand-50 border-brand-500 text-brand-700 ring-1 ring-brand-500/30'
                              : 'bg-white border-cream-200 text-ink-700 hover:bg-cream-50'
                          }`}
                        >
                          <Icon className="w-4 h-4 shrink-0" />
                          <span>{pm.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* UPI / QR live scannable code */}
                {paymentMethod === 'upi' && (
                  <div className="p-3.5 rounded-xl bg-cream-50 border border-cream-200 space-y-2.5 text-center">
                    {qrInfo?.qrDataUrl ? (
                      <>
                        <img
                          src={qrInfo.qrDataUrl}
                          alt="Scan UPI QR to pay"
                          className="w-40 h-40 mx-auto rounded-xl border border-cream-200 bg-white p-1.5 shadow-sm"
                        />
                        <p className="text-[11px] font-bold text-ink-800">
                          Scan with GPay / PhonePe / Paytm / BHIM
                        </p>
                        <p className="text-[10px] text-ink-500 font-mono">{qrInfo.upiId} • {formatCurrency(calc.grandTotal, currency)}</p>
                        <a
                          href={qrInfo.upiUri}
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-brand-600 hover:underline"
                        >
                          <ExternalLink className="w-3 h-3" /> Open UPI App
                        </a>
                      </>
                    ) : (
                      <p className="text-xs text-ink-400 py-4">Generating UPI QR...</p>
                    )}
                    <input
                      value={paymentRef}
                      onChange={(e) => setPaymentRef(e.target.value)}
                      placeholder="UTR / UPI Ref # (optional)"
                      className="w-full px-3 py-1.5 rounded-lg border border-cream-300 text-xs"
                    />
                  </div>
                )}

                {/* Cash tendered + Change calculator */}
                {paymentMethod === 'cash' && (
                  <div className="p-3 rounded-xl bg-cream-50 border border-cream-200 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-[11px] font-bold text-ink-600">Cash Tendered (₹)</label>
                      <div className="flex gap-1">
                        {[
                          { label: 'Exact', val: calc.grandTotal.toFixed(2) },
                          { label: '₹500', val: '500' },
                          { label: '₹1k', val: '1000' },
                          { label: '₹2k', val: '2000' },
                        ].map((q) => (
                          <button
                            key={q.label}
                            type="button"
                            onClick={() => setCashTendered(q.val)}
                            className="px-2 py-0.5 rounded bg-white border border-cream-300 text-[10px] font-bold hover:bg-cream-100"
                          >
                            {q.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={cashTendered}
                      onChange={(e) => setCashTendered(e.target.value)}
                      placeholder={`Enter amount (min ₹${calc.grandTotal.toFixed(2)})`}
                      className="w-full px-3 py-1.5 rounded-lg border border-cream-300 text-xs font-bold"
                    />
                    {Number(cashTendered) >= calc.grandTotal && cashTendered !== '' && (
                      <p className="text-xs font-bold text-emerald-600">
                        Change to return: {formatCurrency(calc.changeReturn, currency)}
                      </p>
                    )}
                  </div>
                )}

                {/* Card POS capture */}
                {paymentMethod === 'card' && (
                  <div className="p-3 rounded-xl bg-cream-50 border border-cream-200 space-y-2">
                    <input
                      maxLength={4}
                      value={cardLast4}
                      onChange={(e) => setCardLast4(e.target.value.replace(/\D/g, ''))}
                      placeholder="Card last 4 digits (optional)"
                      className="w-full px-3 py-1.5 rounded-lg border border-cream-300 text-xs font-mono"
                    />
                    <input
                      value={paymentRef}
                      onChange={(e) => setPaymentRef(e.target.value)}
                      placeholder="POS Approval / Auth Code (optional)"
                      className="w-full px-3 py-1.5 rounded-lg border border-cream-300 text-xs"
                    />
                  </div>
                )}

                {/* Split Payment allocator */}
                {paymentMethod === 'split' && (
                  <div className="p-3 rounded-xl bg-cream-50 border border-cream-200 space-y-2">
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="block text-[10px] font-bold text-ink-500 mb-0.5">Cash (₹)</label>
                        <input
                          type="number"
                          min={0}
                          value={splitAmounts.cash}
                          onChange={(e) => setSplitAmounts({ ...splitAmounts, cash: e.target.value })}
                          placeholder="0"
                          className="w-full px-2 py-1.5 rounded-lg border border-cream-300 text-xs font-bold"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-ink-500 mb-0.5">UPI (₹)</label>
                        <input
                          type="number"
                          min={0}
                          value={splitAmounts.upi}
                          onChange={(e) => setSplitAmounts({ ...splitAmounts, upi: e.target.value })}
                          placeholder="0"
                          className="w-full px-2 py-1.5 rounded-lg border border-cream-300 text-xs font-bold"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-ink-500 mb-0.5">Card (₹)</label>
                        <input
                          type="number"
                          min={0}
                          value={splitAmounts.card}
                          onChange={(e) => setSplitAmounts({ ...splitAmounts, card: e.target.value })}
                          placeholder="0"
                          className="w-full px-2 py-1.5 rounded-lg border border-cream-300 text-xs font-bold"
                        />
                      </div>
                    </div>
                    <div className="flex items-center justify-between text-[11px] font-bold">
                      <span>Allocated: {formatCurrency(calc.splitSum, currency)}</span>
                      <span className={Math.abs(calc.splitRemaining) <= 0.5 ? 'text-emerald-600' : 'text-rose-600'}>
                        {Math.abs(calc.splitRemaining) <= 0.5 ? 'Matched!' : `Left: ${formatCurrency(calc.splitRemaining, currency)}`}
                      </span>
                    </div>
                    {qrInfo?.qrDataUrl && calc.sUpi > 0 && (
                      <div className="flex items-center gap-3 pt-1 border-t border-cream-200">
                        <img src={qrInfo.qrDataUrl} alt="Split UPI QR" className="w-16 h-16 rounded-lg bg-white border border-cream-200 p-0.5" />
                        <p className="text-[10px] text-ink-600">
                          Scan for UPI portion: <strong>{formatCurrency(calc.sUpi, currency)}</strong><br />
                          <span className="font-mono">{qrInfo.upiId}</span>
                        </p>
                      </div>
                    )}
                  </div>
                )}

                {validationError && (
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-rose-600">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" /> {validationError}
                  </p>
                )}

                <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={clearTable}
                    onChange={(e) => setClearTable(e.target.checked)}
                    className="w-4 h-4 accent-brand-500"
                  />
                  <span>Clear Table {order.table_number} & mark Available</span>
                </label>

                <button
                  disabled={saving || Boolean(validationError)}
                  onClick={handleSettle}
                  className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold disabled:opacity-50"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {saving ? 'Settling...' : `Collect ${formatCurrency(calc.grandTotal, currency)} & Settle`}
                </button>
              </>
            ) : (
              <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 space-y-1.5">
                <p className="text-sm font-extrabold flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" /> Payment Collected
                </p>
                <p className="text-xs">Invoice: <strong>{order.invoice_number || order.order_code}</strong></p>
                <p className="text-xs">Method: <strong className="uppercase">{order.payment_method || 'cash'}</strong></p>
                {order.payment_ref && <p className="text-xs">Ref / UTR: <strong className="font-mono">{order.payment_ref}</strong></p>}
                {order.payment_method === 'split' && order.payment_details && (
                  <p className="text-xs">
                    Split: Cash <strong>{formatCurrency(order.payment_details.cash || 0, currency)}</strong> • UPI{' '}
                    <strong>{formatCurrency(order.payment_details.upi || 0, currency)}</strong> • Card{' '}
                    <strong>{formatCurrency(order.payment_details.card || 0, currency)}</strong>
                  </p>
                )}
                <p className="text-xs">Paid: <strong>{formatCurrency(order.amount_paid || order.total_amount, currency)}</strong></p>
              </div>
            )}

            <button
              onClick={printInvoice}
              className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-ink-900 hover:bg-brand-600 text-white text-xs font-bold"
            >
              <Printer className="w-4 h-4" /> Print GST Invoice
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
