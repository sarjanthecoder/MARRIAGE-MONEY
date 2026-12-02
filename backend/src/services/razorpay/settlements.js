import { getRazorpayClient, razorpayRestRequest } from './client.js';
import { calculateSettlementBreakdown } from '../../utils/money.js';
import paths from '../firestore/paths.js';

export async function fetchProviderSettlements(params = {}) {
  const client = getRazorpayClient();
  if (client.settlements && typeof client.settlements.all === 'function') {
    return client.settlements.all(params);
  }
  const qs = new URLSearchParams(params).toString();
  return razorpayRestRequest('GET', `/v1/settlements${qs ? `?${qs}` : ''}`);
}

export async function fetchProviderSettlementById(settlementId) {
  const client = getRazorpayClient();
  if (client.settlements && typeof client.settlements.fetch === 'function') {
    return client.settlements.fetch(settlementId);
  }
  return razorpayRestRequest('GET', `/v1/settlements/${settlementId}`);
}

/**
 * Computes an event's complete Razorpay Route settlement overview.
 * Strictly excludes cash collections, externally recorded UPI, and estimated gift values!
 */
export async function computeEventSettlementOverview(organizationId, eventId) {
  const [eventSnap, summarySnap, transfersSnap, settlementsSnap] = await Promise.all([
    paths.event(organizationId, eventId).get(),
    paths.eventStatsSummary(organizationId, eventId).get(),
    paths.transfers(organizationId, eventId).get(),
    paths.settlements(organizationId, eventId).get(),
  ]);

  if (!eventSnap.exists) return null;
  const event = eventSnap.data();
  const summary = summarySnap.exists ? summarySnap.data() : {};

  let beneficiary = null;
  if (event.beneficiaryId) {
    const benSnap = await paths.beneficiary(organizationId, event.beneficiaryId).get();
    if (benSnap.exists) beneficiary = benSnap.data();
  }

  const pricing = event.pricingSnapshot || {};
  const commissionBps = pricing.commissionOptIn ? Number(pricing.commissionBps || 100) : 0;

  const breakdown = calculateSettlementBreakdown({
    grossVerifiedOnlinePaise: summary.totalVerifiedUpiPaise || 0,
    refundPaise: summary.totalRefundPaise || 0,
    gatewayFeeBps: Number(pricing.indicativeGatewayFeeBps || 200),
    platformCommissionBps: commissionBps,
    gstBps: 1800,
  });

  const transfers = transfersSnap.docs.map((d) => d.data());
  const settlements = settlementsSnap.docs.map((d) => d.data());

  const settledAmountPaise = settlements
    .filter((s) => s.status === 'settled' || s.status === 'reconciled')
    .reduce((acc, s) => acc + Number(s.netSettlementPaise || 0), 0);

  const pendingSettlementPaise = Math.max(0, breakdown.netSettlementPaise - settledAmountPaise);

  const expectedDate = event.endAt
    ? new Date(new Date(event.endAt).getTime() + 24 * 60 * 60 * 1000).toISOString()
    : new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

  return {
    eventId,
    organizationId,
    eventName: event.eventName,
    eventStatus: event.status,
    beneficiaryLocked: Boolean(event.beneficiaryLocked),
    beneficiary: beneficiary
      ? {
          beneficiaryId: beneficiary.beneficiaryId,
          accountHolderName: beneficiary.accountHolderName,
          maskedAccountNumber: beneficiary.maskedAccountNumber,
          ifscCode: beneficiary.ifscCode,
          bankName: beneficiary.bankName,
          status: beneficiary.status,
          razorpayLinkedAccountId: beneficiary.razorpayLinkedAccountId || null,
        }
      : null,
    targetScheduleNote:
      'Target T+1 settlement subject to Razorpay Route approval and configured settlement schedule.',
    expectedSettlementDate: expectedDate,
    breakdown,
    settledAmountPaise,
    pendingSettlementPaise,
    excludedFromOnlineSettlement: {
      cashPaise: summary.totalCashPaise || 0,
      externalUpiPaise: summary.totalExternalUpiPaise || 0,
      estimatedGiftValuePaise: summary.estimatedGiftValuePaise || 0,
    },
    transfers,
    settlements,
  };
}
