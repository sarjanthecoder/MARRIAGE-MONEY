import { db, FieldValue } from '../../config/firebase.js';
import paths from '../firestore/paths.js';
import { verifyWebhookSignature } from './verification.js';
import { createReceiptAndPrintJobInTx, dispatchPrintJobToBridge } from '../receiptService.js';
import { writeOrgAuditLog, writePlatformAuditLog } from '../firestore/audit.js';
import { formatReceiptNumber, generatePrefixedId, generateSecureToken, hashToken, generateUniqueMemberId, formatISTDateAndTime } from '../../utils/tokens.js';
import { unauthorized } from '../../utils/errors.js';
import {
  finalizeServiceChargePayment,
  handleSettlementWebhook,
  appendFinancialLedgerEntry,
} from '../finance/serviceChargeAndPayoutService.js';

/**
 * Authoritatively settles a captured Razorpay payment into Firestore exactly once
 * using an atomic transaction. Used by both verified webhooks and server-side
 * checkout/reconciliation verification.
 */
export async function finalizeCapturedPayment({
  organizationId,
  eventId,
  contributionId,
  razorpayPaymentId,
  razorpayOrderId = null,
  razorpayQrId = null,
  paidAmountPaise,
  currency = 'INR',
  method = 'upi',
  vpa = null,
  acquirerData = {},
  sourceTrigger = 'webhook',
  webhookEventId = null,
}) {
  const [orgSnap, eventSnap] = await Promise.all([
    paths.organization(organizationId).get(),
    paths.event(organizationId, eventId).get(),
  ]);
  const org = orgSnap.exists ? orgSnap.data() : { mandapamName: 'MandapamPro' };
  const event = eventSnap.exists ? eventSnap.data() : { eventName: 'Event', status: 'active' };

  const result = await db.runTransaction(async (tx) => {
    // 1. Payment-level idempotency check
    const payRefDoc = paths.razorpayPaymentReference(razorpayPaymentId);
    const payRefSnap = await tx.get(payRefDoc);
    if (payRefSnap.exists && payRefSnap.data().processed === true) {
      return { alreadyProcessed: true, existing: payRefSnap.data() };
    }

    const contribRef = paths.contribution(organizationId, eventId, contributionId);
    const contribSnap = await tx.get(contribRef);
    if (!contribSnap.exists) {
      return { notFound: true };
    }
    const contrib = contribSnap.data();

    if (contrib.paymentStatus === 'captured') {
      return { alreadyProcessed: true, contribution: contrib };
    }

    // 2. Validate exact amount & INR currency (never credit mismatched payments!)
    const expectedPaise = Number(contrib.expectedOnlineAmountPaise || contrib.onlineAmountPaise || 0);
    if (String(currency).toUpperCase() !== 'INR' || Number(paidAmountPaise) !== expectedPaise) {
      tx.update(contribRef, {
        paymentStatus: 'amount_mismatch',
        razorpayPaymentId,
        actualPaidPaise: Number(paidAmountPaise),
        mismatchReason: `Expected ${expectedPaise} INR paise, received ${paidAmountPaise} ${currency}`,
        updatedAt: FieldValue.serverTimestamp(),
      });
      tx.set(payRefDoc, {
        razorpayPaymentId,
        organizationId,
        eventId,
        contributionId,
        status: 'amount_mismatch',
        expectedPaise,
        paidAmountPaise: Number(paidAmountPaise),
        currency,
        processed: true,
        updatedAt: FieldValue.serverTimestamp(),
      });
      return {
        amountMismatch: true,
        expectedPaise,
        paidAmountPaise: Number(paidAmountPaise),
      };
    }

    // 3. Allocate sequential serial number & update event summary atomically
    const summaryRef = paths.eventStatsSummary(organizationId, eventId);
    const summarySnap = await tx.get(summaryRef);
    const currentSummary = summarySnap.exists ? summarySnap.data() : { lastSerialNumber: 0 };
    const serialNumber = contrib.serialNumber || Number(currentSummary.lastSerialNumber || 0) + 1;
    const uniqueMemberId = contrib.uniqueMemberId || generateUniqueMemberId(serialNumber);
    const { paymentDate, paymentTimestamp, paymentTimestampDisplay } = formatISTDateAndTime();
    const utrNumber = acquirerData?.rrn || acquirerData?.upi_transaction_id || razorpayPaymentId;
    const receiptNumber = contrib.receiptNumber || formatReceiptNumber(serialNumber);
    const receiptId = contrib.receiptId || generatePrefixedId('RCT');
    const publicReceiptToken = generateSecureToken(20);
    const publicReceiptTokenHash = hashToken(publicReceiptToken);

    const lateArrival =
      event.status === 'ended' ||
      event.status === 'archived' ||
      contrib.paymentStatus === 'expired';

    const wasPending = contrib.paymentStatus === 'pending';
    const wasFailed = contrib.paymentStatus === 'failed';

    tx.update(contribRef, {
      serialNumber,
      uniqueMemberId,
      utrNumber,
      paymentDate,
      paymentTimestamp,
      paymentTimestampDisplay,
      receiptId,
      receiptNumber,
      publicReceiptToken,
      onlineAmountPaise: Number(paidAmountPaise),
      paymentStatus: 'captured',
      razorpayPaymentId,
      razorpayOrderId: razorpayOrderId || contrib.razorpayOrderId || null,
      razorpayQrId: razorpayQrId || contrib.razorpayQrId || null,
      paymentMethod: method,
      payerVpa: vpa,
      providerReference: utrNumber,
      verifiedVia: sourceTrigger,
      latePaymentFlag: lateArrival,
      capturedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    // Lock beneficiary on the event once first verified payment is recorded
    tx.update(paths.event(organizationId, eventId), {
      beneficiaryLocked: true,
      updatedAt: FieldValue.serverTimestamp(),
    });

    // Update event aggregate summary document exactly once
    tx.set(
      summaryRef,
      {
        lastSerialNumber: Math.max(Number(currentSummary.lastSerialNumber || 0), serialNumber),
        totalContributionEntries: FieldValue.increment(1),
        totalVerifiedUpiPaise: FieldValue.increment(Number(paidAmountPaise)),
        totalProviderManagedMoiPaise: FieldValue.increment(Number(paidAmountPaise)),
        pendingPaymentCount: wasPending ? FieldValue.increment(-1) : FieldValue.increment(0),
        failedPaymentCount: wasFailed ? FieldValue.increment(-1) : FieldValue.increment(0),
        pendingSettlementPaise: FieldValue.increment(Number(paidAmountPaise)),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

    // Append immutable entry to financialLedger (Section 13)
    appendFinancialLedgerEntry(
      {
        eventId,
        mandapamId: organizationId,
        clientId: event.clientUid || null,
        transactionId: razorpayPaymentId,
        paymentOrderId: razorpayOrderId || contrib.razorpayOrderId || null,
        providerPaymentId: razorpayPaymentId,
        amountInPaise: Number(paidAmountPaise),
        currency: 'INR',
        paymentStatus: 'captured',
        settlementStatus: 'pending_payout',
        entryType: 'provider_managed_moi_captured',
        direction: 'credit',
        description: `Provider-managed digital Moi captured from ${contrib.guestName} (${contrib.nativePlace})`,
        metadata: { contributionId, utrNumber, sourceTrigger, webhookEventId },
      },
      tx
    );

    // Record transaction entry
    tx.set(paths.transactions(organizationId, eventId).doc(razorpayPaymentId), {
      transactionId: razorpayPaymentId,
      type: 'payment_captured',
      organizationId,
      eventId,
      contributionId,
      razorpayPaymentId,
      razorpayOrderId: razorpayOrderId || contrib.razorpayOrderId || null,
      razorpayQrId: razorpayQrId || contrib.razorpayQrId || null,
      amountPaise: Number(paidAmountPaise),
      currency: 'INR',
      method,
      vpa,
      acquirerData,
      latePaymentFlag: lateArrival,
      webhookEventId,
      createdAt: FieldValue.serverTimestamp(),
    });

    // Update payment order or dynamic QR status
    if (razorpayOrderId || contrib.razorpayOrderId) {
      const oid = razorpayOrderId || contrib.razorpayOrderId;
      tx.set(
        paths.paymentOrder(organizationId, eventId, oid),
        {
          status: 'paid',
          razorpayPaymentId,
          capturedAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
    }
    if (razorpayQrId || contrib.razorpayQrId) {
      const qid = razorpayQrId || contrib.razorpayQrId;
      tx.set(
        paths.paymentQRCode(organizationId, eventId, qid),
        {
          status: 'paid',
          razorpayPaymentId,
          capturedAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
    }

    // Update public payment status token if present
    if (contrib.publicPaymentTokenHash) {
      tx.set(
        paths.publicPaymentToken(contrib.publicPaymentTokenHash),
        {
          status: 'captured',
          razorpayPaymentId,
          uniqueMemberId,
          utrNumber,
          paymentDate,
          paymentTimestamp,
          paymentTimestampDisplay,
          receiptId,
          receiptNumber,
          publicReceiptToken,
          serialNumber,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
    }

    // Register public receipt token
    tx.set(paths.publicReceiptToken(publicReceiptTokenHash), {
      tokenHash: publicReceiptTokenHash,
      organizationId,
      eventId,
      contributionId,
      receiptId,
      createdAt: FieldValue.serverTimestamp(),
    });

    // Create receipt + automatic print job inside the transaction (exactly once!)
    const autoPrint = event?.contributionSettings?.autoReceiptPrinting === true;
    const { receiptDoc, printJob } = createReceiptAndPrintJobInTx(tx, {
      organizationId,
      eventId,
      mandapamName: org.mandapamName,
      eventName: event.eventName,
      eventDate: event.eventDate,
      receiptId,
      receiptNumber,
      serialNumber,
      uniqueMemberId,
      utrNumber,
      paymentDate,
      paymentTimestamp,
      paymentTimestampDisplay,
      contributionId,
      guestName: contrib.guestName,
      nativePlace: contrib.nativePlace,
      cashAmountPaise: Number(contrib.cashAmountPaise || 0),
      onlineAmountPaise: Number(paidAmountPaise),
      externalUpiAmountPaise: 0,
      gifts: contrib.gifts || [],
      paymentStatus: 'CONFIRMED',
      providerReference: utrNumber,
      language: contrib.language || org.preferredLanguage || 'en',
      autoPrint,
      deviceId: contrib.deviceId || null,
    });

    // Mark payment reference as processed (idempotency lock)
    tx.set(payRefDoc, {
      razorpayPaymentId,
      organizationId,
      eventId,
      contributionId,
      receiptId,
      receiptNumber,
      status: 'captured',
      amountPaise: Number(paidAmountPaise),
      latePaymentFlag: lateArrival,
      processed: true,
      processedAt: FieldValue.serverTimestamp(),
    });

    return {
      alreadyProcessed: false,
      lateArrival,
      serialNumber,
      receiptId,
      receiptNumber,
      publicReceiptToken,
      receiptDoc,
      printJob,
    };
  });

  if (result.amountMismatch) {
    await writePlatformAuditLog({
      organizationId,
      action: 'RAZORPAY_AMOUNT_MISMATCH',
      severity: 'critical',
      targetType: 'contribution',
      targetId: contributionId,
      metadata: { eventId, razorpayPaymentId, ...result },
    });
    return result;
  }

  if (!result.alreadyProcessed && !result.notFound) {
    await writeOrgAuditLog(organizationId, {
      actorUid: 'razorpay_webhook',
      actorRole: 'system',
      action: result.lateArrival ? 'LATE_PAYMENT_CAPTURED_RECONCILED' : 'ONLINE_PAYMENT_VERIFIED',
      targetType: 'contribution',
      targetId: contributionId,
      metadata: {
        eventId,
        razorpayPaymentId,
        amountPaise: paidAmountPaise,
        receiptNumber: result.receiptNumber,
        sourceTrigger,
      },
    });

    // Fire-and-forget dispatch to local thermal printer bridge (never rolls back payment!)
    if (result.printJob) {
      dispatchPrintJobToBridge(organizationId, eventId, result.printJob).catch(() => {});
    }
  }

  return result;
}

/**
 * Processes verified Razorpay webhooks (`POST /api/webhooks/razorpay`).
 */
export async function processRazorpayWebhook({ rawBody, signature, eventIdHeader = null }) {
  // 1. Validate signature against original raw body
  const valid = verifyWebhookSignature(rawBody, signature);
  if (!valid) {
    await writePlatformAuditLog({
      action: 'RAZORPAY_WEBHOOK_INVALID_SIGNATURE',
      severity: 'high',
      metadata: { eventIdHeader },
    });
    throw unauthorized('Invalid Razorpay webhook signature', 'INVALID_WEBHOOK_SIGNATURE');
  }

  const payload = typeof rawBody === 'string' ? JSON.parse(rawBody) : JSON.parse(rawBody.toString('utf8'));
  const eventName = payload.event;
  const providerEventId =
    eventIdHeader ||
    payload.id ||
    `${eventName}_${payload.created_at || Date.now()}_${
      payload.payload?.payment?.entity?.id ||
      payload.payload?.qr_code?.entity?.id ||
      payload.payload?.transfer?.entity?.id ||
      payload.payload?.refund?.entity?.id ||
      payload.payload?.settlement?.entity?.id ||
      'evt'
    }`;

  // 2. Atomic Webhook Event Idempotency Check
  const webhookRef = paths.razorpayWebhookEvent(providerEventId);
  const idempotency = await db.runTransaction(async (tx) => {
    const snap = await tx.get(webhookRef);
    if (snap.exists && snap.data().status === 'processed') {
      return { duplicate: true };
    }
    tx.set(
      webhookRef,
      {
        eventId: providerEventId,
        eventName,
        status: 'processing',
        receivedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
    return { duplicate: false };
  });

  if (idempotency.duplicate) {
    return { ok: true, duplicate: true, eventId: providerEventId, eventName };
  }

  let outcome = { handled: false, eventName };

  try {
    if (eventName === 'payment.captured' || eventName === 'qr_code.credited') {
      const paymentEntity = payload.payload?.payment?.entity;
      const qrEntity = payload.payload?.qr_code?.entity;
      const paymentId = paymentEntity?.id;
      const orderId = paymentEntity?.order_id || null;
      const qrId = qrEntity?.id || paymentEntity?.notes?.razorpayQrId || null;

      let refData = null;
      if (orderId) {
        const orderRefSnap = await paths.razorpayOrderReference(orderId).get();
        if (orderRefSnap.exists) refData = orderRefSnap.data();
      }
      if (!refData && qrId) {
        const qrRefSnap = await paths.razorpayQRReference(qrId).get();
        if (qrRefSnap.exists) refData = qrRefSnap.data();
      }
      if (!refData && paymentEntity?.notes?.purpose === 'event_service_charge' && paymentEntity?.notes?.serviceChargePaymentId) {
        refData = {
          purpose: 'event_service_charge',
          serviceChargePaymentId: paymentEntity.notes.serviceChargePaymentId,
          organizationId: paymentEntity.notes.organizationId,
          eventId: paymentEntity.notes.eventId,
        };
      }
      if (!refData && paymentEntity?.notes?.organizationId && paymentEntity?.notes?.eventId && paymentEntity?.notes?.contributionId) {
        refData = {
          organizationId: paymentEntity.notes.organizationId,
          eventId: paymentEntity.notes.eventId,
          contributionId: paymentEntity.notes.contributionId,
        };
      }

      if (!refData) {
        await writePlatformAuditLog({
          action: 'RAZORPAY_WEBHOOK_UNKNOWN_REFERENCE',
          severity: 'warning',
          metadata: { providerEventId, eventName, paymentId, orderId, qrId },
        });
        outcome = { handled: true, unknownReference: true };
      } else if (refData.purpose === 'event_service_charge' && refData.serviceChargePaymentId) {
        // Route ₹400 fixed event service charge confirmation to dedicated service charge + 60:40 commission workflow
        outcome = await finalizeServiceChargePayment({
          serviceChargePaymentId: refData.serviceChargePaymentId,
          providerPaymentId: paymentId,
          providerOrderId: orderId,
          providerQrId: qrId,
          paidAmountPaise: Number(paymentEntity?.amount || 0),
          currency: paymentEntity?.currency || 'INR',
          actualGatewayFeePaise:
            paymentEntity?.fee !== undefined && paymentEntity?.fee !== null
              ? Number(paymentEntity.fee) - Number(paymentEntity.tax || 0)
              : null,
          actualGatewayGstPaise:
            paymentEntity?.tax !== undefined && paymentEntity?.tax !== null ? Number(paymentEntity.tax) : null,
          sourceTrigger: `webhook:${eventName}`,
          webhookEventId: providerEventId,
        });
      } else {
        outcome = await finalizeCapturedPayment({
          organizationId: refData.organizationId,
          eventId: refData.eventId,
          contributionId: refData.contributionId,
          razorpayPaymentId: paymentId,
          razorpayOrderId: orderId,
          razorpayQrId: qrId,
          paidAmountPaise: Number(paymentEntity?.amount || 0),
          currency: paymentEntity?.currency || 'INR',
          method: paymentEntity?.method || 'upi',
          vpa: paymentEntity?.vpa || null,
          acquirerData: paymentEntity?.acquirer_data || {},
          sourceTrigger: `webhook:${eventName}`,
          webhookEventId: providerEventId,
        });
      }
    } else if (eventName === 'payment.failed') {
      const paymentEntity = payload.payload?.payment?.entity;
      const orderId = paymentEntity?.order_id;
      let refData = null;
      if (orderId) {
        const snap = await paths.razorpayOrderReference(orderId).get();
        if (snap.exists) refData = snap.data();
      }
      if (refData) {
        const contribRef = paths.contribution(refData.organizationId, refData.eventId, refData.contributionId);
        await db.runTransaction(async (tx) => {
          const snap = await tx.get(contribRef);
          if (!snap.exists || snap.data().paymentStatus === 'captured') return;
          const wasPending = snap.data().paymentStatus === 'pending';
          tx.update(contribRef, {
            paymentStatus: 'failed',
            failureReason: paymentEntity?.error_description || 'Payment failed',
            razorpayPaymentId: paymentEntity?.id || null,
            updatedAt: FieldValue.serverTimestamp(),
          });
          tx.set(
            paths.eventStatsSummary(refData.organizationId, refData.eventId),
            {
              pendingPaymentCount: wasPending ? FieldValue.increment(-1) : FieldValue.increment(0),
              failedPaymentCount: FieldValue.increment(1),
              updatedAt: FieldValue.serverTimestamp(),
            },
            { merge: true }
          );
          if (snap.data().publicPaymentTokenHash) {
            tx.set(
              paths.publicPaymentToken(snap.data().publicPaymentTokenHash),
              { status: 'failed', failureReason: paymentEntity?.error_description || 'Payment failed' },
              { merge: true }
            );
          }
        });
      }
      outcome = { handled: true, status: 'failed_recorded' };
    } else if (eventName === 'qr_code.closed') {
      const qrEntity = payload.payload?.qr_code?.entity;
      if (qrEntity?.id) {
        const refSnap = await paths.razorpayQRReference(qrEntity.id).get();
        if (refSnap.exists) {
          const { organizationId, eventId } = refSnap.data();
          await paths.paymentQRCode(organizationId, eventId, qrEntity.id).set(
            {
              providerClosed: true,
              providerStatus: 'closed',
              closeReason: qrEntity.close_reason || 'closed',
              closedAt: FieldValue.serverTimestamp(),
              updatedAt: FieldValue.serverTimestamp(),
            },
            { merge: true }
          );
        }
      }
      outcome = { handled: true, status: 'qr_closed' };
    } else if (eventName.startsWith('transfer.')) {
      const tr = payload.payload?.transfer?.entity;
      let financeOutcome = null;
      if (tr?.id) {
        financeOutcome = await handleSettlementWebhook({
          eventName,
          transferEntity: tr,
          webhookEventId: providerEventId,
        });
        const refSnap = await paths.razorpayTransferReference(tr.id).get();
        if (refSnap.exists && !refSnap.data().purpose) {
          const { organizationId, eventId } = refSnap.data();
          const mappedStatus =
            eventName === 'transfer.settled'
              ? 'settled'
              : eventName === 'transfer.failed'
              ? 'failed'
              : 'processed';
          await paths.transfer(organizationId, eventId, tr.id).set(
            {
              status: mappedStatus,
              recipientSettlementId: tr.recipient_settlement_id || null,
              failureReason: tr.error?.description || null,
              updatedAt: FieldValue.serverTimestamp(),
            },
            { merge: true }
          );
        }
      }
      outcome = { handled: true, status: eventName, financeOutcome };
    } else if (eventName === 'settlement.processed') {
      const st = payload.payload?.settlement?.entity;
      let financeOutcome = null;
      if (st?.id) {
        financeOutcome = await handleSettlementWebhook({
          eventName,
          settlementEntity: st,
          webhookEventId: providerEventId,
        });
      }
      if (st?.id && st.notes?.organizationId && st.notes?.eventId) {
        await paths.settlement(st.notes.organizationId, st.notes.eventId, st.id).set(
          {
            settlementId: st.id,
            organizationId: st.notes.organizationId,
            eventId: st.notes.eventId,
            netSettlementPaise: Number(st.amount || 0),
            utr: st.utr || null,
            status: 'settled',
            settledAt: FieldValue.serverTimestamp(),
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
      }
      outcome = { handled: true, status: 'settlement_processed', financeOutcome };
    } else if (eventName === 'payment.reversed' || eventName === 'payment.dispute.created') {
      const paymentEntity = payload.payload?.payment?.entity;
      const financeOutcome = await handleSettlementWebhook({
        eventName,
        paymentEntity,
        webhookEventId: providerEventId,
      });
      outcome = { handled: true, status: eventName, financeOutcome };
    } else if (eventName.startsWith('refund.')) {
      const rf = payload.payload?.refund?.entity;
      const financeOutcome = await handleSettlementWebhook({
        eventName,
        refundEntity: rf,
        webhookEventId: providerEventId,
      });
      if (rf?.payment_id) {
        const payRefSnap = await paths.razorpayPaymentReference(rf.payment_id).get();
        if (payRefSnap.exists && payRefSnap.data().contributionId) {
          const { organizationId, eventId, contributionId } = payRefSnap.data();
          await paths.transactions(organizationId, eventId).doc(rf.id).set(
            {
              transactionId: rf.id,
              type: 'refund',
              razorpayRefundId: rf.id,
              razorpayPaymentId: rf.payment_id,
              contributionId,
              amountPaise: Number(rf.amount || 0),
              status: rf.status || eventName.split('.')[1],
              updatedAt: FieldValue.serverTimestamp(),
            },
            { merge: true }
          );
        }
      }
      outcome = { handled: true, status: eventName, financeOutcome };
    }

    await webhookRef.set(
      {
        status: 'processed',
        outcome,
        processedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

    return { ok: true, duplicate: false, eventId: providerEventId, eventName, outcome };
  } catch (err) {
    await webhookRef.set(
      {
        status: 'error',
        errorMessage: err.message,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
    throw err;
  }
}
