import { db, FieldValue } from '../../config/firebase.js';
import { getRazorpayClient } from './client.js';
import paths from '../firestore/paths.js';
import { writeOrgAuditLog } from '../firestore/audit.js';
import { ensurePositivePaise } from '../../utils/money.js';
import { badRequest, notFound } from '../../utils/errors.js';

/**
 * Initiates a server-side Razorpay Refund (`POST /v1/payments/:id/refund`)
 * and atomically updates the contribution & event summary refund totals.
 */
export async function initiatePaymentRefund({
  organizationId,
  eventId,
  contributionId,
  amountPaise = null,
  reason = 'Requested by mandapam owner',
  actor,
}) {
  const contribRef = paths.contribution(organizationId, eventId, contributionId);
  const contribSnap = await contribRef.get();
  if (!contribSnap.exists) {
    throw notFound('Contribution record not found', 'CONTRIBUTION_NOT_FOUND');
  }
  const contrib = contribSnap.data();

  if (!contrib.razorpayPaymentId || contrib.paymentStatus !== 'captured') {
    throw badRequest(
      'Only Razorpay-captured online contributions can be refunded via Razorpay Refund API.',
      'REFUND_NOT_ELIGIBLE'
    );
  }

  const maxRefundable = Number(contrib.onlineAmountPaise || 0) - Number(contrib.refundedAmountPaise || 0);
  const refundAmount = amountPaise ? ensurePositivePaise(amountPaise) : maxRefundable;
  if (refundAmount <= 0 || refundAmount > maxRefundable) {
    throw badRequest('Refund amount exceeds remaining refundable balance', 'INVALID_REFUND_AMOUNT');
  }

  const client = getRazorpayClient();
  const providerRefund = await client.payments.refund(contrib.razorpayPaymentId, {
    amount: refundAmount,
    speed: 'normal',
    notes: {
      organizationId,
      eventId,
      contributionId,
      reason: String(reason).slice(0, 200),
    },
  });

  const isFullRefund = refundAmount >= maxRefundable;

  await db.runTransaction(async (tx) => {
    const snap = await tx.get(contribRef);
    const current = snap.data();
    const nextRefunded = Number(current.refundedAmountPaise || 0) + refundAmount;

    tx.update(contribRef, {
      refundedAmountPaise: nextRefunded,
      paymentStatus: isFullRefund ? 'refunded' : 'partially_refunded',
      lastRefundId: providerRefund.id,
      refundReason: reason,
      updatedAt: FieldValue.serverTimestamp(),
    });

    tx.set(
      paths.eventStatsSummary(organizationId, eventId),
      {
        totalRefundPaise: FieldValue.increment(refundAmount),
        pendingSettlementPaise: FieldValue.increment(-refundAmount),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

    tx.set(paths.transactions(organizationId, eventId).doc(providerRefund.id), {
      transactionId: providerRefund.id,
      type: 'refund',
      organizationId,
      eventId,
      contributionId,
      razorpayPaymentId: contrib.razorpayPaymentId,
      razorpayRefundId: providerRefund.id,
      amountPaise: refundAmount,
      status: providerRefund.status || 'processed',
      reason,
      initiatedBy: actor?.uid || 'system',
      createdAt: FieldValue.serverTimestamp(),
    });
  });

  await writeOrgAuditLog(organizationId, {
    actorUid: actor?.uid,
    actorEmail: actor?.email,
    actorRole: actor?.role || 'owner',
    action: 'PAYMENT_REFUND_INITIATED',
    targetType: 'contribution',
    targetId: contributionId,
    metadata: {
      eventId,
      razorpayPaymentId: contrib.razorpayPaymentId,
      razorpayRefundId: providerRefund.id,
      refundAmountPaise: refundAmount,
      reason,
    },
  });

  return {
    refundId: providerRefund.id,
    status: providerRefund.status || 'processed',
    amountPaise: refundAmount,
    isFullRefund,
  };
}
