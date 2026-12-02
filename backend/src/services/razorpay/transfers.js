import { assertRouteAllowed, getRazorpayClient, razorpayRestRequest } from './client.js';
import { ensurePositivePaise } from '../../utils/money.js';

/**
 * Initiates an event-wise Razorpay Route transfer from a captured payment
 * to the event's verified Razorpay Linked Account.
 * Tracks Payment -> Transfer -> Bank Settlement as separate lifecycle states.
 */
export async function createPaymentTransfer({
  razorpayPaymentId,
  linkedAccountId,
  amountPaise,
  onHold = false,
  onHoldUntilUnix = null,
  notes = {},
}) {
  assertRouteAllowed();
  const amount = ensurePositivePaise(amountPaise);

  const transferPayload = {
    transfers: [
      {
        account: linkedAccountId,
        amount,
        currency: 'INR',
        notes,
        linked_account_notes: ['eventId', 'organizationId'],
        on_hold: Boolean(onHold),
        ...(onHold && onHoldUntilUnix ? { on_hold_until: onHoldUntilUnix } : {}),
      },
    ],
  };

  const client = getRazorpayClient();
  if (client.payments && typeof client.payments.transfer === 'function') {
    return client.payments.transfer(razorpayPaymentId, transferPayload);
  }
  return razorpayRestRequest('POST', `/v1/payments/${razorpayPaymentId}/transfers`, transferPayload);
}

export async function fetchTransfer(transferId) {
  assertRouteAllowed();
  const client = getRazorpayClient();
  if (client.transfers && typeof client.transfers.fetch === 'function') {
    return client.transfers.fetch(transferId);
  }
  return razorpayRestRequest('GET', `/v1/transfers/${transferId}`);
}

export async function updateTransferHold(transferId, { onHold, onHoldUntilUnix = null }) {
  assertRouteAllowed();
  const body = {
    on_hold: Boolean(onHold),
    ...(onHold && onHoldUntilUnix ? { on_hold_until: onHoldUntilUnix } : {}),
  };
  return razorpayRestRequest('PATCH', `/v1/transfers/${transferId}`, body);
}
