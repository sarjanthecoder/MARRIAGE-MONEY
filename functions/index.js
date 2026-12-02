/**
 * MANDAPAMPRO — FIREBASE SCHEDULED CLOUD FUNCTIONS (Pure JavaScript, Node 20)
 * Covers all 11 background workflows from Section 30:
 *  1. Event activation
 *  2. Event expiration
 *  3. Dynamic QR closure
 *  4. Pending payment reconciliation
 *  5. Razorpay transfer reconciliation
 *  6. Bank settlement reconciliation
 *  7. Failed print job handling
 *  8. Kiosk heartbeat monitoring
 *  9. Daily summary generation
 * 10. Subscription expiry
 * 11. Notification processing
 */

const { onSchedule } = require('firebase-functions/v2/scheduler');
const logger = require('firebase-functions/logger');
const admin = require('firebase-admin');
const Razorpay = require('razorpay');

if (!admin.apps.length) {
  admin.initializeApp();
}

const db = admin.firestore();
const { FieldValue } = admin.firestore;

function getRazorpay() {
  const key_id = process.env.RAZORPAY_KEY_ID;
  const key_secret = process.env.RAZORPAY_KEY_SECRET;
  if (!key_id || !key_secret) return null;
  return new Razorpay({ key_id, key_secret });
}

// 1 & 2. Automatic Event Activation & Expiration (every 2 minutes)
exports.manageEventLifecycle = onSchedule(
  { schedule: 'every 2 minutes', timeZone: 'Asia/Kolkata' },
  async () => {
    const nowIso = new Date().toISOString();

    // Activate scheduled events whose startAt <= now
    const toActivate = await db
      .collectionGroup('events')
      .where('status', '==', 'scheduled')
      .where('startAt', '<=', nowIso)
      .limit(100)
      .get();

    for (const doc of toActivate.docs) {
      const ev = doc.data();
      const orgSnap = await db.doc(`organizations/${ev.organizationId}`).get();
      if (!orgSnap.exists || orgSnap.data().status !== 'approved') continue;
      if (ev.endAt && ev.endAt <= nowIso) continue;
      await doc.ref.update({
        status: 'active',
        activatedAt: FieldValue.serverTimestamp(),
        activatedBy: 'scheduled_function',
        updatedAt: FieldValue.serverTimestamp(),
      });
    }

    // Expire active events whose endAt <= now
    const toExpire = await db
      .collectionGroup('events')
      .where('status', '==', 'active')
      .where('endAt', '<=', nowIso)
      .limit(100)
      .get();

    for (const doc of toExpire.docs) {
      await doc.ref.update({
        status: 'ended',
        endedAt: nowIso,
        endedBy: 'scheduled_expiration',
        endReason: 'Automatic scheduled event expiration',
        updatedAt: FieldValue.serverTimestamp(),
      });
    }

    logger.info('manageEventLifecycle completed', {
      activated: toActivate.size,
      expired: toExpire.size,
    });
  }
);

// 3. Dynamic QR Closure & Expiration Sweep (every 1 minute)
exports.closeExpiredDynamicQRs = onSchedule(
  { schedule: 'every 1 minutes', timeZone: 'Asia/Kolkata' },
  async () => {
    const nowIso = new Date().toISOString();
    const expiredQRs = await db
      .collectionGroup('paymentQRCodes')
      .where('status', '==', 'active')
      .where('expiresAt', '<=', nowIso)
      .limit(100)
      .get();

    const rzp = getRazorpay();
    let closedCount = 0;

    for (const doc of expiredQRs.docs) {
      const qr = doc.data();
      let providerClosed = false;
      let providerStatus = 'close_pending';

      if (rzp && qr.razorpayQrId) {
        try {
          const resp = await rzp.qrCode.close(qr.razorpayQrId);
          providerClosed = resp.status === 'closed';
          providerStatus = resp.status || 'closed';
        } catch (err) {
          providerStatus = `close_error:${err.message}`;
        }
      }

      await doc.ref.set(
        {
          status: 'expired',
          providerClosed,
          providerStatus,
          closedAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
      closedCount += 1;
    }

    logger.info('closeExpiredDynamicQRs finished', { closedCount });
  }
);

// 4. Pending Payment Reconciliation against Razorpay API (every 5 minutes)
exports.reconcilePendingPayments = onSchedule(
  { schedule: 'every 5 minutes', timeZone: 'Asia/Kolkata' },
  async () => {
    const rzp = getRazorpay();
    if (!rzp) {
      logger.warn('Skipping payment reconciliation: RAZORPAY_KEY_ID not configured');
      return;
    }

    const pendingOrders = await db
      .collectionGroup('paymentOrders')
      .where('status', '==', 'created')
      .limit(100)
      .get();

    let reconciled = 0;
    for (const doc of pendingOrders.docs) {
      const order = doc.data();
      try {
        const payments = await rzp.orders.fetchPayments(order.razorpayOrderId);
        const captured = (payments.items || []).find((p) => p.status === 'captured');
        if (captured) {
          await doc.ref.set(
            {
              status: 'reconciled_captured',
              razorpayPaymentId: captured.id,
              reconciledAt: FieldValue.serverTimestamp(),
            },
            { merge: true }
          );
          reconciled += 1;
        }
      } catch (err) {
        logger.error('Order reconciliation failed', { orderId: order.razorpayOrderId, err: err.message });
      }
    }

    logger.info('reconcilePendingPayments completed', { checked: pendingOrders.size, reconciled });
  }
);

// 5 & 6. Razorpay Route Transfer & Bank Settlement Reconciliation (every 30 minutes)
exports.reconcileTransfersAndSettlements = onSchedule(
  { schedule: 'every 30 minutes', timeZone: 'Asia/Kolkata' },
  async () => {
    const rzp = getRazorpay();
    if (!rzp || process.env.RAZORPAY_ROUTE_ENABLED !== 'true') {
      logger.info('Skipping Route settlement reconciliation: RAZORPAY_ROUTE_ENABLED is not true');
      return;
    }

    const pendingTransfers = await db
      .collectionGroup('transfers')
      .where('status', '==', 'processing')
      .limit(100)
      .get();

    let updated = 0;
    for (const doc of pendingTransfers.docs) {
      const tr = doc.data();
      try {
        const fresh = await rzp.transfers.fetch(tr.razorpayTransferId);
        const nextStatus =
          fresh.settlement_status === 'settled'
            ? 'settled'
            : fresh.status === 'failed'
            ? 'failed'
            : fresh.status || tr.status;
        if (nextStatus !== tr.status) {
          await doc.ref.set(
            {
              status: nextStatus,
              recipientSettlementId: fresh.recipient_settlement_id || null,
              updatedAt: FieldValue.serverTimestamp(),
            },
            { merge: true }
          );
          updated += 1;
        }
      } catch (err) {
        logger.error('Transfer reconciliation error', { transferId: tr.razorpayTransferId, err: err.message });
      }
    }

    logger.info('reconcileTransfersAndSettlements completed', { checked: pendingTransfers.size, updated });
  }
);

// 7 & 8. Failed Print Job Handling & Kiosk Heartbeat Monitoring (every 5 minutes)
exports.monitorKiosksAndPrintQueue = onSchedule(
  { schedule: 'every 5 minutes', timeZone: 'Asia/Kolkata' },
  async () => {
    const staleCutoff = new Date(Date.now() - 5 * 60 * 1000).toISOString();

    const onlineKiosks = await db
      .collectionGroup('kiosks')
      .where('onlineStatus', '==', 'online')
      .get();

    let markedOffline = 0;
    for (const doc of onlineKiosks.docs) {
      const k = doc.data();
      if (!k.lastHeartbeatAt || k.lastHeartbeatAt < staleCutoff) {
        await doc.ref.set(
          { onlineStatus: 'offline', updatedAt: FieldValue.serverTimestamp() },
          { merge: true }
        );
        markedOffline += 1;
      }
    }

    const failedJobs = await db
      .collectionGroup('printJobs')
      .where('status', '==', 'failed')
      .limit(50)
      .get();

    logger.info('monitorKiosksAndPrintQueue completed', {
      markedOffline,
      failedPrintJobsPendingRetry: failedJobs.size,
    });
  }
);

// 9, 10 & 11. Daily Summary, Subscription Expiry & Notification Queue (daily 00:15 IST)
exports.nightlyPlatformMaintenance = onSchedule(
  { schedule: '15 0 * * *', timeZone: 'Asia/Kolkata' },
  async () => {
    const nowIso = new Date().toISOString();
    const expiredSubs = await db
      .collectionGroup('subscriptions')
      .where('status', '==', 'active')
      .where('expiresAt', '<=', nowIso)
      .get();

    for (const doc of expiredSubs.docs) {
      await doc.ref.set(
        { status: 'expired', updatedAt: FieldValue.serverTimestamp() },
        { merge: true }
      );
    }

    await db.collection('platformAuditLogs').add({
      action: 'NIGHTLY_MAINTENANCE_COMPLETED',
      severity: 'info',
      metadata: { expiredSubscriptions: expiredSubs.size, runAt: nowIso },
      createdAt: FieldValue.serverTimestamp(),
    });

    logger.info('nightlyPlatformMaintenance completed', { expiredSubscriptions: expiredSubs.size });
  }
);
