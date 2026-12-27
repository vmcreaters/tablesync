import { Router } from 'express';
import crypto from 'crypto';
import QRCode from 'qrcode';
import { z } from 'zod';
import { config } from '../config.js';
import { query } from '../db.js';
import { asyncHandler, requireAuth } from '../middleware/auth.js';

const router = Router();

function buildUpiUri({ upiId, payeeName, amount, note }) {
  const params = new URLSearchParams({
    pa: upiId,
    pn: payeeName,
    am: Number(amount || 0).toFixed(2),
    cu: 'INR',
    tn: note || 'TableSync Payment',
  });
  return `upi://pay?${params.toString()}`;
}

// Public payment capabilities for the authenticated branch
router.get(
  '/config',
  requireAuth,
  asyncHandler(async (req, res) => {
    const sRes = await query(
      'SELECT restaurant_name, upi_id, gstin, currency_symbol FROM restaurant_settings WHERE branch_id = $1',
      [req.branchId]
    );
    const s = sRes.rows[0] || {};
    const razorpayEnabled = Boolean(config.razorpayKeyId && config.razorpayKeySecret);
    res.json({
      upiId: s.upi_id || config.defaultUpiId || 'tablesync@upi',
      payeeName: s.restaurant_name || 'TableSync Bistro',
      gstin: s.gstin || '',
      razorpayEnabled,
      razorpayKeyId: razorpayEnabled ? config.razorpayKeyId : null,
    });
  })
);

// Generate a real scannable NPCI UPI QR code (works with GPay, PhonePe, Paytm, BHIM)
router.get(
  '/upi-qr',
  requireAuth,
  asyncHandler(async (req, res) => {
    const amount = Number(req.query.amount || 0);
    if (!Number.isFinite(amount) || amount <= 0) {
      return res.status(400).json({ error: 'Valid positive amount is required' });
    }
    const note = String(req.query.note || 'TableSync Bill').slice(0, 80);

    const sRes = await query(
      'SELECT restaurant_name, upi_id FROM restaurant_settings WHERE branch_id = $1',
      [req.branchId]
    );
    const s = sRes.rows[0] || {};
    const upiId = String(req.query.upiId || s.upi_id || config.defaultUpiId || 'tablesync@upi').trim();
    const payeeName = String(s.restaurant_name || 'TableSync Bistro').trim();

    const upiUri = buildUpiUri({ upiId, payeeName, amount, note });
    const qrDataUrl = await QRCode.toDataURL(upiUri, {
      errorCorrectionLevel: 'M',
      margin: 2,
      width: 280,
      color: { dark: '#111111', light: '#FFFFFF' },
    });

    res.json({
      upiId,
      payeeName,
      amount: Number(amount.toFixed(2)),
      upiUri,
      qrDataUrl,
    });
  })
);

// Real Razorpay order creation (when RAZORPAY_KEY_ID + RAZORPAY_KEY_SECRET are set)
router.post(
  '/razorpay/create-order',
  requireAuth,
  asyncHandler(async (req, res) => {
    if (!config.razorpayKeyId || !config.razorpayKeySecret) {
      return res.status(503).json({
        error: 'Razorpay keys not configured. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET to .env, or use UPI QR / Cash / Card POS.',
      });
    }
    const { amount_inr, receipt, notes } = z
      .object({
        amount_inr: z.coerce.number().min(1).max(10000000),
        receipt: z.string().trim().max(40).optional(),
        notes: z.record(z.string()).optional(),
      })
      .parse(req.body);

    const auth = Buffer.from(`${config.razorpayKeyId}:${config.razorpayKeySecret}`).toString('base64');
    const r = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: Math.round(amount_inr * 100), // paise
        currency: 'INR',
        receipt: receipt || `ts_${Date.now()}`,
        notes: notes || {},
      }),
    });

    const data = await r.json();
    if (!r.ok) {
      return res.status(r.status).json({ error: data?.error?.description || 'Razorpay order creation failed' });
    }
    res.json({ order: data, keyId: config.razorpayKeyId });
  })
);

// Real Razorpay HMAC-SHA256 payment signature verification
router.post(
  '/razorpay/verify',
  requireAuth,
  asyncHandler(async (req, res) => {
    if (!config.razorpayKeySecret) {
      return res.status(503).json({ error: 'Razorpay secret not configured.' });
    }
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = z
      .object({
        razorpay_order_id: z.string().min(4),
        razorpay_payment_id: z.string().min(4),
        razorpay_signature: z.string().min(8),
      })
      .parse(req.body);

    const expected = crypto
      .createHmac('sha256', config.razorpayKeySecret)
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest('hex');

    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(razorpay_signature, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return res.status(400).json({ verified: false, error: 'Invalid payment signature' });
    }
    res.json({ verified: true, reference_id: razorpay_payment_id });
  })
);

export default router;
