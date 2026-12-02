import { db, FieldValue } from '../../config/firebase.js';
import paths from '../firestore/paths.js';
import { fetchOrderPayments } from './orders.js';
import { fetchQRPayments, closeDynamicUpiQR } from './qr.js';
import { fetchTransfer } from './transfers.js';
import { finalizeCapturedPayment } from './webhooks.js';

/**
 * Reconciles pending payment orders and dynamic UPI QRs for an event against
 * Razorpay's authoritative server APIs (handling missed/delayed webhooks and
 * late payments arriving after QR expiry or event closure).
 */
export async function reconcileEventPayments(organizationId, eventId) {
  const report = {
    checkedOrders: 0,
    reconciledOrders: 0,
    checkedQRs: 0,
    reconciledQRs: 0,
    closedExpiredQRs: 0,
    errors: [],
  };

  // 1. Reconcile pending orders
  const pendingOrdersSnap = await paths
    .paymentOrders(organizationId, eventId)
    .where('status', '==', 'created')
    .get();

  for (const doc of pendingOrdersSnap.docs) {
    const order = doc.data();
    report.checkedOrders += 1;
    try {
      const resp = await fetchOrderPayments(order.razorpayOrderId);
      const items = resp?.items || [];
      const captured = items.find((p) => p.status === 'captured');
      if (captured) {
        const res = await finalizeCapturedPayment({
          organizationId,
          eventId,
          contributionId: order.contributionId,
          razorpayPaymentId: captured.id,
          razorpayOrderId: order.razorpayOrderId,
          paidAmountPaise: Number(captured.amount),
          currency: captured.currency || 'INR',
          method: captured.method || 'upi',
          vpa: captured.vpa || null,
          acquirerData: captured.acquirer_data || {},
          sourceTrigger: 'reconciliation_api',
        });
        if (!res.alreadyProcessed) report.reconciledOrders += 1;
      }
    } catch (err) {
      report.errors.push({ type: 'order', id: order.razorpayOrderId, message: err.message });
    }
  }

  // 2. Reconcile active/expired QRs (including late payments!)
  const qrsSnap = await paths.paymentQRCodes(organizationId, eventId).get();
  const nowMs = Date.now();

  for (const doc of qrsSnap.docs) {
    const qr = doc.data();
    if (qr.status === 'paid') continue;
    report.checkedQRs += 1;

    try {
      const resp = await fetchQRPayments(qr.razorpayQrId);
      const items = resp?.items || [];
      const captured = items.find((p) => p.status === 'captured');
      if (captured) {
        const res = await finalizeCapturedPayment({
          organizationId,
          eventId,
          contributionId: qr.contributionId,
          razorpayPaymentId: captured.id,
          razorpayQrId: qr.razorpayQrId,
          paidAmountPaise: Number(captured.amount),
          currency: captured.currency || 'INR',
          method: captured.method || 'upi',
          vpa: captured.vpa || null,
          acquirerData: captured.acquirer_data || {},
          sourceTrigger: 'reconciliation_qr_api',
        });
        if (!res.alreadyProcessed) report.reconciledQRs += 1;
        continue;
      }

      // Close expired unpaid QR at provider
      const expMs = qr.expiresAt ? new Date(qr.expiresAt).getTime() : 0;
      if (expMs && nowMs > expMs && !qr.providerClosed) {
        const closed = await closeDynamicUpiQR(qr.razorpayQrId);
        await doc.ref.set(
          {
            status: 'expired',
            providerClosed: closed.providerClosed,
            providerStatus: closed.providerStatus,
            closedAt: FieldValue.serverTimestamp(),
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
        if (closed.providerClosed) report.closedExpiredQRs += 1;
      }
    } catch (err) {
      report.errors.push({ type: 'qr', id: qr.razorpayQrId, message: err.message });
    }
  }

  return report;
}

export async function reconcilePendingTransfers(organizationId, eventId) {
  const snap = await paths.transfers(organizationId, eventId).get();
  let updated = 0;
  for (const doc of snap.docs) {
    const tr = doc.data();
    if (tr.status === 'settled' || tr.status === 'failed') continue;
    try {
      const fresh = await fetchTransfer(tr.razorpayTransferId);
      const nextStatus =
        fresh.settlement_status === 'settled'
          ? 'settled'
          : fresh.status === 'failed'
          ? 'failed'
          : fresh.on_hold
          ? 'on_hold'
          : fresh.status || tr.status;
      if (nextStatus !== tr.status) {
        await doc.ref.set(
          {
            status: nextStatus,
            recipientSettlementId: fresh.recipient_settlement_id || tr.recipientSettlementId || null,
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
        updated += 1;
      }
    } catch {
      // Keep current state until next scheduled pass
    }
  }
  return { checked: snap.size, updated };
}
