import express from 'express';
import paths from '../services/firestore/paths.js';
import { hashToken } from '../utils/tokens.js';
import { publicPaymentLimiter } from '../middleware/rateLimit.js';
import { notFound, forbidden, badRequest } from '../utils/errors.js';
import { getProviderCapabilities } from '../services/providers/paymentProviderAdapter.js';
import { getEffectiveFinanceConfig } from '../services/finance/serviceChargeAndPayoutService.js';
import { getPublicDirectUpiDetails, recordDirectUpiMoi } from '../services/finance/directUpiService.js';

const router = express.Router();

// POST /api/public/events/:token/direct-upi — Guest submits Direct-to-Client UPI Moi (pending verification)
router.post('/events/:token/direct-upi', publicPaymentLimiter, async (req, res, next) => {
  try {
    const tokenSnap = await paths.publicEventToken(hashToken(req.params.token)).get();
    if (!tokenSnap.exists) throw notFound('Event QR link is invalid', 'INVALID_EVENT_TOKEN');
    const { organizationId, eventId, revoked } = tokenSnap.data();
    if (revoked) throw forbidden('This event QR is inactive. Moi is no longer accepted.', 'EVENT_TOKEN_REVOKED');

    const direct = await getPublicDirectUpiDetails(organizationId, eventId);
    if (!direct.enabled) throw badRequest(direct.reason, 'DIRECT_UPI_NOT_AVAILABLE');

    const { guestName, nativePlace, amountPaise, guestPhone = '', payerUpiRef = '' } = req.body || {};
    const contribution = await recordDirectUpiMoi({
      organizationId,
      eventId,
      guestName,
      nativePlace,
      amountPaise,
      guestPhone,
      payerUpiRef,
      source: 'guest_website',
    });
    res.status(201).json({
      success: true,
      status: 'pending_verification',
      contributionId: contribution.contributionId,
      message:
        'Thank you! Your Moi is recorded as pending. The event organizer will confirm it against the actual UPI receipt before issuing a receipt.',
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/public/events/:token — Mobile-first zero-login guest event lookup
// NEVER exposes other guests' records, bank details, or private ledgers!
router.get('/events/:token', publicPaymentLimiter, async (req, res, next) => {
  try {
    const tokenHash = hashToken(req.params.token);
    const tokenSnap = await paths.publicEventToken(tokenHash).get();
    if (!tokenSnap.exists) {
      throw notFound('Event QR link is invalid or does not exist', 'INVALID_EVENT_TOKEN');
    }

    const { organizationId, eventId, revoked } = tokenSnap.data();
    const [orgSnap, eventSnap] = await Promise.all([
      paths.organization(organizationId).get(),
      paths.event(organizationId, eventId).get(),
    ]);

    if (!orgSnap.exists || !eventSnap.exists) {
      throw notFound('Event not found');
    }

    const org = orgSnap.data();
    const ev = eventSnap.data();
    const nowMs = Date.now();
    const qrActiveMs = ev.qrActiveAt ? new Date(ev.qrActiveAt).getTime() : 0;
    const qrExpiresMs = ev.qrExpiresAt ? new Date(ev.qrExpiresAt).getTime() : 0;
    const endMs = ev.endAt ? new Date(ev.endAt).getTime() : 0;

    let acceptingContributions = true;
    let statusMessage = null;
    let statusCode = 'OPEN';

    if (revoked || ev.status === 'ended' || ev.status === 'archived') {
      acceptingContributions = false;
      statusCode = 'ENDED';
      statusMessage = 'This event has ended. Contributions are no longer accepted.';
    } else if (ev.status === 'cancelled') {
      acceptingContributions = false;
      statusCode = 'CANCELLED';
      statusMessage = 'This event has been cancelled. Contributions are no longer accepted.';
    } else if (ev.status === 'paused') {
      acceptingContributions = false;
      statusCode = 'PAUSED';
      statusMessage = 'Contributions for this event are temporarily paused.';
    } else if (org.status !== 'approved') {
      acceptingContributions = false;
      statusCode = 'ORG_UNAPPROVED';
      statusMessage = 'Online contributions are not yet active for this venue.';
    } else if (ev.status !== 'active') {
      acceptingContributions = false;
      statusCode = 'NOT_ACTIVE';
      statusMessage = 'This event is not open for contributions yet.';
    } else if (qrActiveMs && nowMs < qrActiveMs) {
      acceptingContributions = false;
      statusCode = 'NOT_STARTED';
      statusMessage = 'Event contributions have not started yet.';
    } else if ((qrExpiresMs && nowMs > qrExpiresMs) || (endMs && nowMs > endMs)) {
      acceptingContributions = false;
      statusCode = 'ENDED';
      statusMessage = 'This event has ended. Contributions are no longer accepted.';
    } else if (ev.contributionSettings?.upiEnabled === false || ev.contributionSettings?.selfServiceGuestPayment === false) {
      acceptingContributions = false;
      statusCode = 'UPI_DISABLED';
      statusMessage = 'Online self-service UPI payments are disabled for this event.';
    }

    const caps = getProviderCapabilities();
    const financeCfg = await getEffectiveFinanceConfig();
    const direct = await getPublicDirectUpiDetails(organizationId, eventId);
    const eventOpen = acceptingContributions;

    res.json({
      success: true,
      event: {
        eventId: ev.eventId,
        eventName: ev.eventName,
        eventCategory: ev.eventCategory,
        hostName: ev.hostName,
        eventDate: ev.eventDate,
        mandapamName: org.mandapamName,
        mandapamLocation: `${org.district || ''}${org.state ? `, ${org.state}` : ''}`,
        preferredLanguage: org.preferredLanguage || 'en',
        status: ev.status,
        acceptingContributions,
        statusCode,
        statusMessage,
        quickAmountsPaise: [10100, 20100, 50100, 100100, 200100, 500100],
        cashMoiEnabled: eventOpen,
        directUpiEnabled: eventOpen && direct.enabled,
        directUpiDetails: eventOpen && direct.enabled ? { upiId: direct.upiId, payeeName: direct.payeeName } : null,
        directUpiNotice:
          'Direct UPI Moi goes straight to the event client. Innovation Hacks deducts no commission. It is confirmed only after the organizer matches the actual UPI receipt.',
        directUpiDisabledReason: direct.enabled ? null : direct.reason,
        providerManagedMoiEnabled: eventOpen && caps.providerManagedMoiEnabled,
        providerManagedDisabledReason: caps.providerManagedMoiEnabled ? null : caps.providerManagedDisabledReason,
        providerManagedFeeDisclosure: caps.providerManagedMoiEnabled
          ? `Provider-managed digital Moi carries a ${(financeCfg.providerManagedMoiFeeBps / 100).toFixed(2)}% payment processing fee + ${(financeCfg.providerManagedMoiGstBps / 100).toFixed(0)}% GST on that fee, disclosed before payment and reconciled against actual provider charges at settlement.`
          : null,
      },
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/public/receipts/:token — Guest accesses ONLY their own digital receipt
router.get('/receipts/:token', publicPaymentLimiter, async (req, res, next) => {
  try {
    const tokenHash = hashToken(req.params.token);
    const tokSnap = await paths.publicReceiptToken(tokenHash).get();
    if (!tokSnap.exists) {
      throw notFound('Receipt not found or link expired', 'RECEIPT_NOT_FOUND');
    }
    const { organizationId, eventId, receiptId } = tokSnap.data();
    const [receiptSnap, orgSnap, eventSnap] = await Promise.all([
      paths.receipt(organizationId, eventId, receiptId).get(),
      paths.organization(organizationId).get(),
      paths.event(organizationId, eventId).get(),
    ]);

    if (!receiptSnap.exists) throw notFound('Receipt document not found');
    const receipt = receiptSnap.data();

    res.json({
      success: true,
      receipt: {
        receiptId: receipt.receiptId,
        receiptNumber: receipt.receiptNumber,
        serialNumber: receipt.serialNumber,
        uniqueMemberId: receipt.uniqueMemberId || `MEM-${receipt.receiptNumber}`,
        utrNumber: receipt.utrNumber || receipt.providerReference,
        paymentDate: receipt.paymentDate || (receipt.createdAt ? String(receipt.createdAt).slice(0, 10) : ''),
        paymentTimestamp: receipt.paymentTimestamp || receipt.createdAt,
        paymentTimestampDisplay: receipt.paymentTimestampDisplay || '',
        guestName: receipt.guestName,
        nativePlace: receipt.nativePlace,
        cashAmountPaise: receipt.cashAmountPaise || 0,
        onlineAmountPaise: receipt.onlineAmountPaise || 0,
        totalMoneyPaise: receipt.totalMoneyPaise || 0,
        gifts: receipt.gifts || [],
        paymentStatus: receipt.paymentStatus,
        providerReference: receipt.providerReference,
        language: receipt.language,
        payload: receipt.payload,
        createdAt: receipt.createdAt,
        mandapamName: orgSnap.exists ? orgSnap.data().mandapamName : 'MandapamPro',
        mandapamLocation: orgSnap.exists ? `${orgSnap.data().district || ''}, ${orgSnap.data().state || ''}` : '',
        eventName: eventSnap.exists ? eventSnap.data().eventName : 'Event',
        eventDate: eventSnap.exists ? eventSnap.data().eventDate : '',
      },
    });
  } catch (err) {
    next(err);
  }
});

export default router;
