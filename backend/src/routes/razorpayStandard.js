import express from 'express';
import { getRazorpayClient, getRazorpayCapabilityStatus } from '../services/razorpay/client.js';
import { verifyCheckoutSignature } from '../services/razorpay/verification.js';
import { publicPaymentLimiter } from '../middleware/rateLimit.js';

const router = express.Router();

/**
 * POST /api/create-order
 * Razorpay Standard Web Checkout — Order Creation Endpoint
 * Calls Razorpay Orders API (`POST https://api.razorpay.com/v1/orders`) via official SDK.
 */
router.post('/create-order', publicPaymentLimiter, async (req, res) => {
  try {
    const { amount, currency = 'INR', receipt, notes = {} } = req.body || {};
    const amountPaise = Math.round(Number(amount));

    if (!Number.isInteger(amountPaise) || amountPaise < 100) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_AMOUNT',
          message: 'Amount must be an integer of at least 100 paise (₹1.00).',
        },
      });
    }

    const safeCurrency = String(currency || 'INR').trim().toUpperCase();
    const safeReceipt = String(receipt || `rcpt_${Date.now()}`).slice(0, 40);

    const client = getRazorpayClient();
    const order = await client.orders.create({
      amount: amountPaise,
      currency: safeCurrency,
      receipt: safeReceipt,
      notes: typeof notes === 'object' && notes !== null ? notes : {},
    });

    const caps = getRazorpayCapabilityStatus();
    return res.status(201).json({
      success: true,
      order_id: order.id,
      amount: order.amount,
      currency: order.currency,
      receipt: order.receipt,
      key_id: caps.publicKeyId,
    });
  } catch (err) {
    const statusCode = Number(err?.statusCode || err?.status || 500);
    const providerDesc = err?.error?.description || err?.message || 'Failed to create Razorpay order';

    // Handle Razorpay authentication failures cleanly (401)
    if (statusCode === 401 || /authentication failed/i.test(providerDesc)) {
      return res.status(401).json({
        success: false,
        error: {
          code: 'RAZORPAY_AUTH_FAILED',
          message: 'Razorpay authentication failed. Verify RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET.',
        },
      });
    }

    return res.status(500).json({
      success: false,
      error: {
        code: err?.error?.code || err?.code || 'RAZORPAY_ORDER_FAILED',
        message: providerDesc,
      },
    });
  }
});

/**
 * POST /api/verify-payment
 * Razorpay Standard Web Checkout — HMAC-SHA256 Signature Verification Endpoint
 * Algorithm: HMAC-SHA256(razorpay_order_id + "|" + razorpay_payment_id, RAZORPAY_KEY_SECRET)
 */
router.post('/verify-payment', publicPaymentLimiter, (req, res) => {
  try {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body || {};

    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return res.status(400).json({
        success: false,
        verified: false,
        error: {
          code: 'MISSING_PAYMENT_FIELDS',
          message: 'razorpay_order_id, razorpay_payment_id, and razorpay_signature are required.',
        },
      });
    }

    const isValid = verifyCheckoutSignature({
      orderId: String(razorpay_order_id),
      paymentId: String(razorpay_payment_id),
      signature: String(razorpay_signature),
    });

    if (!isValid) {
      return res.status(400).json({
        success: false,
        verified: false,
        error: {
          code: 'INVALID_PAYMENT_SIGNATURE',
          message: 'Payment signature verification failed. Payment has NOT been marked as paid.',
        },
      });
    }

    return res.status(200).json({
      success: true,
      verified: true,
      order_id: String(razorpay_order_id),
      payment_id: String(razorpay_payment_id),
      message: 'Razorpay payment signature verified successfully.',
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      verified: false,
      error: {
        code: err?.code || 'VERIFICATION_ERROR',
        message: err?.message || 'Unable to verify payment signature.',
      },
    });
  }
});

export default router;
