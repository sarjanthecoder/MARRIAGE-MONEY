import crypto from 'crypto';
import env from '../../config/env.js';
import { getRazorpayClient } from './client.js';
import { timingSafeEqualHex } from '../../utils/tokens.js';
import { badRequest, unauthorized } from '../../utils/errors.js';

/**
 * Verifies Razorpay Checkout signature server-side:
 * expected = HMAC_SHA256(razorpay_order_id + "|" + razorpay_payment_id, RAZORPAY_KEY_SECRET)
 */
export function verifyCheckoutSignature({ orderId, paymentId, signature, secretOverride = null }) {
  const secret = secretOverride || process.env.RAZORPAY_KEY_SECRET || env.razorpay.keySecret;
  if (!secret) {
    throw unauthorized('Razorpay Key Secret is not configured for signature verification', 'RAZORPAY_SECRET_MISSING');
  }
  const body = `${orderId}|${paymentId}`;
  const expected = crypto.createHmac('sha256', secret).update(body).digest('hex');
  return timingSafeEqualHex(expected, signature);
}

/**
 * Verifies Razorpay Webhook signature against the ORIGINAL RAW request body buffer/string.
 */
export function verifyWebhookSignature(rawBody, signatureHeader, secretOverride = null) {
  const secret = secretOverride || process.env.RAZORPAY_WEBHOOK_SECRET || env.razorpay.webhookSecret;
  if (!secret) {
    throw unauthorized('Razorpay Webhook Secret is not configured', 'WEBHOOK_SECRET_MISSING');
  }
  if (!rawBody || !signatureHeader) {
    return false;
  }
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  return timingSafeEqualHex(expected, signatureHeader);
}

/**
 * Performs authoritative server-side payment verification via Razorpay Payments API.
 * Confirms payment exists, currency === 'INR', exact amount matches expectedPaise,
 * and status === 'captured'.
 */
export async function fetchAndVerifyPayment(paymentId, expectedAmountPaise) {
  const client = getRazorpayClient();
  const payment = await client.payments.fetch(paymentId);

  if (!payment || !payment.id) {
    throw badRequest('Unable to retrieve payment from Razorpay', 'PAYMENT_FETCH_FAILED');
  }

  const currencyValid = String(payment.currency || '').toUpperCase() === 'INR';
  const amountMatches = Number(payment.amount) === Number(expectedAmountPaise);
  const isCaptured = payment.status === 'captured';

  return {
    payment,
    verified: currencyValid && amountMatches && isCaptured,
    currencyValid,
    amountMatches,
    isCaptured,
    actualAmountPaise: Number(payment.amount || 0),
    status: payment.status,
    method: payment.method || 'upi',
    vpa: payment.vpa || null,
    acquirerData: payment.acquirer_data || {},
  };
}
