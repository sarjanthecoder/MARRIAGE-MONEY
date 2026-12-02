import env from '../../config/env.js';

/**
 * Constructs safe Razorpay Checkout options for the frontend browser SDK.
 * NEVER includes RAZORPAY_KEY_SECRET or RAZORPAY_WEBHOOK_SECRET.
 */
export function buildCheckoutOptions({
  orderId,
  amountPaise,
  eventName,
  mandapamName,
  guestName,
  guestPhone = '',
  nativePlace = '',
  publicPaymentToken,
}) {
  return {
    key: env.razorpay.publicKeyId || env.razorpay.keyId || '',
    amount: amountPaise,
    currency: 'INR',
    name: mandapamName || 'MandapamPro',
    description: `${eventName} — Moi Contribution`,
    order_id: orderId,
    prefill: {
      name: guestName,
      contact: guestPhone || undefined,
    },
    notes: {
      nativePlace,
      publicPaymentToken,
    },
    theme: {
      color: '#800020',
    },
    method: {
      upi: true,
      netbanking: true,
      card: true,
      wallet: false,
      emi: false,
      paylater: false,
    },
  };
}
