import { getRazorpayClient } from './client.js';
import { ensurePositivePaise } from '../../utils/money.js';

/**
 * Creates a server-side Razorpay Order (official SDK: razorpay.orders.create)
 * mapped strictly to an organization, event, and pending contribution record.
 */
export async function createRazorpayOrder({
  amountPaise,
  receipt,
  organizationId,
  eventId,
  contributionId,
  guestName,
  nativePlace,
  notes = {},
}) {
  const amount = ensurePositivePaise(amountPaise);
  const client = getRazorpayClient();

  const payload = {
    amount,
    currency: 'INR',
    receipt: String(receipt).slice(0, 40),
    notes: {
      organizationId,
      eventId,
      contributionId,
      guestName: String(guestName || '').slice(0, 80),
      nativePlace: String(nativePlace || '').slice(0, 80),
      ...notes,
    },
  };

  return client.orders.create(payload);
}

export async function fetchRazorpayOrder(orderId) {
  const client = getRazorpayClient();
  return client.orders.fetch(orderId);
}

export async function fetchOrderPayments(orderId) {
  const client = getRazorpayClient();
  return client.orders.fetchPayments(orderId);
}
