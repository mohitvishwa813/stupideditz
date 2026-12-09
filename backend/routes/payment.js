import express from 'express';
import crypto from 'crypto';
import Razorpay from 'razorpay';
import { db } from '../db.js';

const router = express.Router();

// Initialize Razorpay conditionally so the server doesn't crash if keys are missing initially
const getRazorpayInstance = () => {
  const key_id = process.env.RAZORPAY_KEY_ID;
  const key_secret = process.env.RAZORPAY_KEY_SECRET;
  
  if (!key_id || !key_secret) {
    throw new Error('Razorpay keys not configured in .env');
  }
  
  return new Razorpay({
    key_id,
    key_secret
  });
};

// Helper to validate a coupon code against Turso DB
async function evaluateCoupon(rawCode, itemType, baseAmount) {
  const cleanCode = String(rawCode || '').trim().toUpperCase();
  if (!cleanCode) {
    return { valid: false, message: 'Please enter a coupon code.' };
  }

  const res = await db.execute({
    sql: `SELECT * FROM coupons WHERE UPPER(code) = ? LIMIT 1`,
    args: [cleanCode]
  });

  if (res.rows.length === 0) {
    return { valid: false, message: 'Invalid coupon code.' };
  }

  const c = res.rows[0];
  if (Number(c.is_active) !== 1) {
    return { valid: false, message: 'This coupon is currently inactive.' };
  }

  if (c.expires_at) {
    const exp = new Date(String(c.expires_at));
    if (!isNaN(exp.getTime()) && exp.getTime() < Date.now()) {
      return { valid: false, message: 'This coupon has expired.' };
    }
  }

  if (c.max_uses !== null && c.max_uses !== undefined && Number(c.used_count || 0) >= Number(c.max_uses)) {
    return { valid: false, message: 'This coupon has reached its usage limit.' };
  }

  const appliesTo = String(c.applies_to || 'all');
  if (appliesTo !== 'all' && itemType && appliesTo !== itemType) {
    const labelMap = { course: 'courses', bundle: 'bundles', asset: 'assets' };
    return { valid: false, message: `This coupon only applies to ${labelMap[appliesTo] || appliesTo}.` };
  }

  const discountType = String(c.discount_type || 'percent');
  const discountValue = Number(c.discount_value || 0);
  const amountNum = Number(baseAmount || 0);

  let discountAmount = 0;
  if (discountType === 'flat') {
    discountAmount = Math.min(amountNum, Math.round(discountValue));
  } else {
    discountAmount = Math.round(amountNum * (Math.min(100, Math.max(0, discountValue)) / 100));
  }

  const finalAmount = Math.max(1, amountNum - discountAmount);

  return {
    valid: true,
    coupon: {
      id: String(c.id),
      code: String(c.code),
      discountType,
      discountValue,
      appliesTo,
      discountAmount,
      finalAmount
    }
  };
}

// ----------------------------------------------------------------------
// 0. VALIDATE COUPON CODE
// ----------------------------------------------------------------------
router.post('/validate-coupon', async (req, res) => {
  try {
    const { code, itemType = 'all', amount = 0 } = req.body;
    const evaluation = await evaluateCoupon(code, itemType, amount);

    if (!evaluation.valid) {
      return res.status(400).json({ success: false, message: evaluation.message });
    }

    return res.json({
      success: true,
      message: 'Coupon applied!',
      coupon: evaluation.coupon
    });
  } catch (err) {
    console.error('Validate Coupon Error:', err);
    return res.status(500).json({ success: false, message: 'Failed to validate coupon.' });
  }
});

// ----------------------------------------------------------------------
// 1. CREATE PAYMENT ORDER
// ----------------------------------------------------------------------
router.post('/create-order', async (req, res) => {
  try {
    const { amount, currency = 'INR', itemType, itemId, userId, couponCode } = req.body;

    if (!amount || !userId) {
      return res.status(400).json({ success: false, message: 'Amount and User ID are required.' });
    }

    let finalAmount = Number(amount);
    let appliedCouponCode = null;

    if (couponCode && String(couponCode).trim()) {
      const evaluation = await evaluateCoupon(couponCode, itemType || 'all', finalAmount);
      if (!evaluation.valid) {
        return res.status(400).json({ success: false, message: evaluation.message });
      }
      finalAmount = evaluation.coupon.finalAmount;
      appliedCouponCode = evaluation.coupon.code;
    }

    const instance = getRazorpayInstance();

    const options = {
      amount: Math.round(finalAmount * 100), // Razorpay amount is in paise
      currency,
      receipt: `receipt_${Date.now()}_${Math.floor(Math.random() * 1000)}`
    };

    const order = await instance.orders.create(options);

    // Save order intent in DB
    const orderRecordId = `ord-${Date.now()}`;
    await db.execute({
      sql: `INSERT INTO payment_orders (id, user_id, razorpay_order_id, amount, currency, item_type, item_id, coupon_code)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [orderRecordId, userId, order.id, finalAmount, currency, itemType || 'course', itemId || '', appliedCouponCode]
    });

    return res.json({
      success: true,
      orderId: order.id,
      amount: options.amount,
      currency: options.currency
    });
  } catch (err) {
    console.error('Create Order Error:', err);
    return res.status(500).json({ success: false, message: 'Failed to create payment order.' });
  }
});

// ----------------------------------------------------------------------
// 2. VERIFY PAYMENT SIGNATURE
// ----------------------------------------------------------------------
router.post('/verify-signature', async (req, res) => {
  try {
    const { 
      razorpay_order_id, 
      razorpay_payment_id, 
      razorpay_signature,
      userId 
    } = req.body;

    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature || !userId) {
      return res.status(400).json({ success: false, message: 'Missing payment parameters.' });
    }

    const key_secret = process.env.RAZORPAY_KEY_SECRET;
    
    if (!key_secret) {
      return res.status(500).json({ success: false, message: 'Server configuration error.' });
    }

    const body = razorpay_order_id + "|" + razorpay_payment_id;
    const expectedSignature = crypto
      .createHmac('sha256', key_secret)
      .update(body.toString())
      .digest('hex');

    const isAuthentic = expectedSignature === razorpay_signature;

    if (isAuthentic) {
      // 1. Update Payment Order Status
      await db.execute({
        sql: `UPDATE payment_orders SET status = 'paid' WHERE razorpay_order_id = ?`,
        args: [razorpay_order_id]
      });

      // 1b. Increment coupon usage count if a coupon was applied
      try {
        const orderLookup = await db.execute({
          sql: `SELECT coupon_code FROM payment_orders WHERE razorpay_order_id = ? LIMIT 1`,
          args: [razorpay_order_id]
        });
        const usedCoupon = orderLookup.rows[0]?.coupon_code;
        if (usedCoupon) {
          await db.execute({
            sql: `UPDATE coupons SET used_count = COALESCE(used_count, 0) + 1 WHERE UPPER(code) = ?`,
            args: [String(usedCoupon).trim().toUpperCase()]
          });
        }
      } catch (couponErr) {
        console.warn('Coupon usage increment note:', couponErr);
      }

      // 2. Insert Payment Log
      const logId = `log-${Date.now()}`;
      await db.execute({
        sql: `INSERT INTO payment_logs (id, order_id, razorpay_payment_id, razorpay_signature, status, event_type)
              VALUES (?, ?, ?, ?, ?, ?)`,
        args: [logId, razorpay_order_id, razorpay_payment_id, razorpay_signature, 'success', 'verification_success']
      });

      // 3. Optional: Add a column for enrolled courses in users table, 
      // or for now just log it securely. The frontend will also update local state.
      // E.g., `UPDATE users SET is_enrolled = 1 WHERE id = ?` if we had that column.

      console.log(`✅ [Backend Payment] Payment verified successfully for user ${userId}. Order: ${razorpay_order_id}`);
      return res.json({ success: true, message: 'Payment verified successfully.' });
    } else {
      console.warn(`⚠️ [Backend Payment] Invalid signature detected for order ${razorpay_order_id}`);
      return res.status(400).json({ success: false, message: 'Invalid signature.' });
    }
  } catch (err) {
    console.error('Verify Signature Error:', err);
    return res.status(500).json({ success: false, message: 'Failed to verify payment.' });
  }
});

// ----------------------------------------------------------------------
// 3. WEBHOOK ENDPOINT
// ----------------------------------------------------------------------
router.post('/webhook', express.raw({ type: 'application/json' }), async (req, res) => {
  try {
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
    if (!secret) {
      return res.status(500).send('Webhook secret not configured');
    }

    const signature = req.headers['x-razorpay-signature'];
    if (!signature) {
      return res.status(400).send('Missing signature');
    }

    // req.body must be raw string for webhook verification, but express.json() might have parsed it if mounted globally
    // We should ensure it's a string. Since express.json() is likely used in server.js, we might need a workaround.
    const payload = JSON.stringify(req.body); 

    const expectedSignature = crypto
      .createHmac('sha256', secret)
      .update(payload)
      .digest('hex');

    if (expectedSignature === signature) {
      console.log('✅ [Razorpay Webhook] Event received:', req.body.event);
      
      const logId = `wh-${Date.now()}`;
      const paymentEntity = req.body.payload?.payment?.entity || {};
      
      await db.execute({
        sql: `INSERT INTO payment_logs (id, razorpay_payment_id, status, amount, method, event_type)
              VALUES (?, ?, ?, ?, ?, ?)`,
        args: [
          logId, 
          paymentEntity.id || '', 
          paymentEntity.status || req.body.event, 
          paymentEntity.amount || 0,
          paymentEntity.method || '',
          req.body.event
        ]
      });

      return res.status(200).send('OK');
    } else {
      console.warn('⚠️ [Razorpay Webhook] Invalid signature');
      return res.status(400).send('Invalid signature');
    }
  } catch (err) {
    console.error('Webhook Error:', err);
    return res.status(500).send('Server error');
  }
});

export default router;
