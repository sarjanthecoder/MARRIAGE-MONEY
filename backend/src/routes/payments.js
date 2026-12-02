import express from 'express';
import { db, FieldValue } from '../config/firebase.js';
import paths from '../services/firestore/paths.js';
import { optionalAuthenticate } from '../middleware/auth.js';
import { publicPaymentLimiter } from '../middleware/rateLimit.js';
import { validateBody } from '../middleware/validate.js';
import { createPaymentOrderSchema, createPaymentQRSchema, verifyPaymentSchema } from '../utils/validation.js';
import { validateEventPaymentEligibility } from '../services/eventEligibility.js';
import { createRazorpayOrder } from '../services/razorpay/orders.js';
import { buildCheckoutOptions } from '../services/razorpay/checkout.js';
import { createDynamicUpiQR, closeDynamicUpiQR } from '../services/razorpay/qr.js';
import { verifyCheckoutSignature, fetchAndVerifyPayment } from '../services/razorpay/verification.js';
import { finalizeCapturedPayment } from '../services/razorpay/webhooks.js';
import { getRazorpayCapabilityStatus } from '../services/razorpay/client.js';
import { getProviderCapabilities, isProviderManagedMoiEnabled } from '../services/providers/paymentProviderAdapter.js';
import { serviceUnavailable } from '../utils/errors.js';

function assertProviderManagedMoiEnabled() {
  if (!isProviderManagedMoiEnabled()) {
    throw serviceUnavailable(
      getProviderCapabilities().providerManagedDisabledReason,
      'PROVIDER_MANAGED_MOI_DISABLED',
      { alternatives: ['cash_moi', 'direct_upi_moi'] }
    );
  }
}
import { normalizeText } from '../utils/mask.js';
import { generatePrefixedId, generateSecureToken, hashToken } from '../utils/tokens.js';
import { badRequest, notFound, unauthorized, forbidden } from '../utils/errors.js';

const router = express.Router();

// GET /api/payments/capabilities — Exposes non-secret Razorpay mode & approval flags
router.get('/capabilities', (_req, res) => {
  res.json({ success: true, capabilities: getProviderCapabilities() });
});

// POST /api/payments/create-order — Guest Website Checkout Order (Section 12)
router.post(
  '/create-order',
  publicPaymentLimiter,
  validateBody(createPaymentOrderSchema),
  async (req, res, next) => {
    try {
      assertProviderManagedMoiEnabled();
      const data = req.validatedBody;

      // 1. Authoritative server-side event, org, window & beneficiary eligibility validation
      const { org, event, beneficiary, organizationId, eventId } = await validateEventPaymentEligibility({
        publicToken: data.publicToken,
        amountPaise: data.amountPaise,
        requireUpi: true,
        requireSelfService: true,
      });

      const contributionId = generatePrefixedId('CNT');
      const publicPaymentToken = generateSecureToken(24);
      const publicPaymentTokenHash = hashToken(publicPaymentToken);

      // 2. Create server-side Razorpay Order BEFORE returning checkout payload
      const razorpayOrder = await createRazorpayOrder({
        amountPaise: data.amountPaise,
        receipt: contributionId,
        organizationId,
        eventId,
        contributionId,
        guestName: data.guestName,
        nativePlace: data.nativePlace,
      });

      // 3. Atomically persist pending contribution, order record, and reverse provider index
      await db.runTransaction(async (tx) => {
        tx.set(paths.contribution(organizationId, eventId, contributionId), {
          contributionId,
          organizationId,
          eventId,
          serialNumber: null, // Allocated strictly upon verified capture!
          guestName: data.guestName,
          normalizedGuestName: normalizeText(data.guestName),
          nativePlace: data.nativePlace,
          normalizedNativePlace: normalizeText(data.nativePlace),
          guestPhone: data.guestPhone || '',
          relationship: data.relationship || '',
          blessingMessage: data.blessingMessage || '',
          contributionType: 'upi_only',
          cashAmountPaise: 0,
          onlineAmountPaise: 0, // Zero until server-verified captured!
          expectedOnlineAmountPaise: data.amountPaise,
          externalUpiAmountPaise: 0,
          gifts: [],
          paymentStatus: 'pending',
          razorpayOrderId: razorpayOrder.id,
          razorpayQrId: null,
          razorpayPaymentId: null,
          receiptId: null,
          publicPaymentTokenHash,
          beneficiaryId: beneficiary?.beneficiaryId || null,
          razorpayLinkedAccountId: beneficiary?.razorpayLinkedAccountId || null,
          source: 'guest_website',
          language: data.language || 'en',
          recordedBy: 'guest_self_service',
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });

        tx.set(paths.paymentOrder(organizationId, eventId, razorpayOrder.id), {
          orderId: razorpayOrder.id,
          razorpayOrderId: razorpayOrder.id,
          organizationId,
          eventId,
          contributionId,
          amountPaise: data.amountPaise,
          currency: 'INR',
          status: 'created',
          publicPaymentTokenHash,
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });

        tx.set(paths.razorpayOrderReference(razorpayOrder.id), {
          razorpayOrderId: razorpayOrder.id,
          organizationId,
          eventId,
          contributionId,
          amountPaise: data.amountPaise,
          createdAt: FieldValue.serverTimestamp(),
        });

        tx.set(paths.publicPaymentToken(publicPaymentTokenHash), {
          tokenHash: publicPaymentTokenHash,
          organizationId,
          eventId,
          contributionId,
          razorpayOrderId: razorpayOrder.id,
          razorpayQrId: null,
          amountPaise: data.amountPaise,
          guestName: data.guestName,
          nativePlace: data.nativePlace,
          status: 'pending',
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });

        tx.set(
          paths.eventStatsSummary(organizationId, eventId),
          {
            pendingPaymentCount: FieldValue.increment(1),
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );

        // Lock event beneficiary once first online payment is initiated (Section 17)
        tx.update(paths.event(organizationId, eventId), {
          beneficiaryLocked: true,
          updatedAt: FieldValue.serverTimestamp(),
        });
      });

      const checkoutOptions = buildCheckoutOptions({
        orderId: razorpayOrder.id,
        amountPaise: data.amountPaise,
        eventName: event.eventName,
        mandapamName: org.mandapamName,
        guestName: data.guestName,
        guestPhone: data.guestPhone,
        nativePlace: data.nativePlace,
        publicPaymentToken,
      });

      res.status(201).json({
        success: true,
        contributionId,
        razorpayOrderId: razorpayOrder.id,
        publicPaymentToken,
        checkoutOptions,
      });
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/payments/create-qr — Razorpay Dynamic UPI QR (QR Type B for Kiosks & Counter Operators)
router.post(
  '/create-qr',
  publicPaymentLimiter,
  optionalAuthenticate,
  validateBody(createPaymentQRSchema),
  async (req, res, next) => {
    try {
      assertProviderManagedMoiEnabled();
      const data = req.validatedBody;
      let organizationId = data.organizationId;
      let eventId = data.eventId;
      let source = 'operator_counter';
      let deviceId = null;

      // Authenticate either via Kiosk Device Token OR Authenticated Org Staff/Owner
      const kioskToken = req.headers['x-kiosk-token'] || req.body.deviceToken;
      if (kioskToken && (data.deviceId || req.headers['x-kiosk-device-id'])) {
        const dId = data.deviceId || req.headers['x-kiosk-device-id'];
        const snap = await db.collectionGroup('kiosks').where('deviceId', '==', dId).limit(1).get();
        if (snap.empty) throw unauthorized('Unknown kiosk device');
        const kiosk = snap.docs[0].data();
        if (kiosk.authTokenHash !== hashToken(kioskToken)) {
          throw unauthorized('Invalid kiosk authorization token');
        }
        if (kiosk.status === 'disabled') throw forbidden('Kiosk disabled');
        organizationId = kiosk.organizationId;
        eventId = kiosk.assignedEventId;
        deviceId = kiosk.deviceId;
        source = 'kiosk_atm';
      } else if (req.user) {
        if (!organizationId || !eventId) {
          throw badRequest('organizationId and eventId are required');
        }
        const memberSnap = await paths.member(organizationId, req.user.uid).get();
        if (req.user.platformRole !== 'super_admin' && (!memberSnap.exists || memberSnap.data().status !== 'active')) {
          throw forbidden('Not authorized for this organization');
        }
      } else {
        throw unauthorized('Kiosk device token or staff authentication required to generate dynamic UPI QR');
      }

      const { event, beneficiary } = await validateEventPaymentEligibility({
        organizationId,
        eventId,
        amountPaise: data.amountPaise,
        requireUpi: true,
        requireKiosk: source === 'kiosk_atm',
      });

      const validitySeconds = data.validitySeconds || event.dynamicQrValiditySeconds || 300;
      const contributionId = generatePrefixedId('CNT');
      const publicPaymentToken = generateSecureToken(24);
      const publicPaymentTokenHash = hashToken(publicPaymentToken);

      const qrResult = await createDynamicUpiQR({
        amountPaise: data.amountPaise,
        organizationId,
        eventId,
        contributionId,
        eventName: event.eventName,
        guestName: data.guestName,
        nativePlace: data.nativePlace,
        validitySeconds,
      });

      await db.runTransaction(async (tx) => {
        tx.set(paths.contribution(organizationId, eventId, contributionId), {
          contributionId,
          organizationId,
          eventId,
          serialNumber: null,
          guestName: data.guestName,
          normalizedGuestName: normalizeText(data.guestName),
          nativePlace: data.nativePlace,
          normalizedNativePlace: normalizeText(data.nativePlace),
          guestPhone: data.guestPhone || '',
          contributionType: 'upi_only',
          cashAmountPaise: 0,
          onlineAmountPaise: 0,
          expectedOnlineAmountPaise: data.amountPaise,
          externalUpiAmountPaise: 0,
          gifts: [],
          paymentStatus: 'pending',
          razorpayOrderId: null, // Dynamic QR payments map via razorpayQrId, never assuming order_id!
          razorpayQrId: qrResult.razorpayQrId,
          razorpayPaymentId: null,
          receiptId: null,
          publicPaymentTokenHash,
          beneficiaryId: beneficiary?.beneficiaryId || null,
          razorpayLinkedAccountId: beneficiary?.razorpayLinkedAccountId || null,
          deviceId,
          source,
          language: data.language || 'en',
          recordedBy: deviceId || req.user?.uid || 'kiosk',
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });

        tx.set(paths.paymentQRCode(organizationId, eventId, qrResult.razorpayQrId), {
          qrId: qrResult.razorpayQrId,
          razorpayQrId: qrResult.razorpayQrId,
          organizationId,
          eventId,
          contributionId,
          deviceId,
          guestName: data.guestName,
          nativePlace: data.nativePlace,
          amountPaise: data.amountPaise,
          beneficiaryId: beneficiary?.beneficiaryId || null,
          imageUrl: qrResult.imageUrl,
          upiString: qrResult.upiString,
          status: 'active',
          providerClosed: false,
          nativeCloseByApplied: qrResult.nativeCloseByApplied,
          validitySeconds,
          expiresAt: qrResult.appExpiresAt,
          publicPaymentTokenHash,
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });

        tx.set(paths.razorpayQRReference(qrResult.razorpayQrId), {
          razorpayQrId: qrResult.razorpayQrId,
          organizationId,
          eventId,
          contributionId,
          amountPaise: data.amountPaise,
          expiresAt: qrResult.appExpiresAt,
          createdAt: FieldValue.serverTimestamp(),
        });

        tx.set(paths.publicPaymentToken(publicPaymentTokenHash), {
          tokenHash: publicPaymentTokenHash,
          organizationId,
          eventId,
          contributionId,
          razorpayOrderId: null,
          razorpayQrId: qrResult.razorpayQrId,
          amountPaise: data.amountPaise,
          guestName: data.guestName,
          nativePlace: data.nativePlace,
          status: 'pending',
          expiresAt: qrResult.appExpiresAt,
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });

        tx.set(
          paths.eventStatsSummary(organizationId, eventId),
          {
            pendingPaymentCount: FieldValue.increment(1),
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );

        tx.update(paths.event(organizationId, eventId), {
          beneficiaryLocked: true,
          updatedAt: FieldValue.serverTimestamp(),
        });
      });

      res.status(201).json({
        success: true,
        contributionId,
        razorpayQrId: qrResult.razorpayQrId,
        imageUrl: qrResult.imageUrl,
        upiString: qrResult.upiString,
        amountPaise: data.amountPaise,
        validitySeconds,
        expiresAt: qrResult.appExpiresAt,
        publicPaymentToken,
      });
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/payments/verify — Server-side Checkout Signature + Razorpay Payments API Verification
// NEVER trusts frontend success alone!
router.post('/verify', publicPaymentLimiter, validateBody(verifyPaymentSchema), async (req, res, next) => {
  try {
    const { publicPaymentToken, razorpay_order_id, razorpay_payment_id, razorpay_signature } =
      req.validatedBody;

    const tokenHash = hashToken(publicPaymentToken);
    const tokenSnap = await paths.publicPaymentToken(tokenHash).get();
    if (!tokenSnap.exists) {
      throw notFound('Payment session token not found', 'PAYMENT_TOKEN_NOT_FOUND');
    }
    const session = tokenSnap.data();

    if (session.razorpayOrderId !== razorpay_order_id) {
      throw badRequest('Order ID does not match payment session', 'ORDER_MISMATCH');
    }

    // 1. Verify HMAC-SHA256 checkout signature server-side
    const sigValid = verifyCheckoutSignature({
      orderId: razorpay_order_id,
      paymentId: razorpay_payment_id,
      signature: razorpay_signature,
    });
    if (!sigValid) {
      throw unauthorized('Invalid Razorpay checkout signature', 'INVALID_PAYMENT_SIGNATURE');
    }

    // 2. Verify authoritative payment state directly with Razorpay Payments API
    const check = await fetchAndVerifyPayment(razorpay_payment_id, session.amountPaise);
    if (!check.currencyValid || !check.amountMatches) {
      throw badRequest('Payment amount or currency mismatch with expected contribution', 'AMOUNT_MISMATCH');
    }

    if (!check.isCaptured) {
      return res.status(202).json({
        success: true,
        verified: false,
        status: check.status,
        message: 'Payment authorized but awaiting capture confirmation from Razorpay.',
      });
    }

    // 3. Atomically settle payment once
    const outcome = await finalizeCapturedPayment({
      organizationId: session.organizationId,
      eventId: session.eventId,
      contributionId: session.contributionId,
      razorpayPaymentId: razorpay_payment_id,
      razorpayOrderId: razorpay_order_id,
      paidAmountPaise: check.actualAmountPaise,
      currency: check.payment.currency || 'INR',
      method: check.method,
      vpa: check.vpa,
      acquirerData: check.acquirerData,
      sourceTrigger: 'server_checkout_verify',
    });

    res.json({
      success: true,
      verified: true,
      status: 'captured',
      alreadyProcessed: outcome.alreadyProcessed,
      serialNumber: outcome.serialNumber,
      receiptNumber: outcome.receiptNumber,
      publicReceiptToken: outcome.publicReceiptToken,
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/payments/close-qr — Closes an expired or cancelled Dynamic UPI QR via Razorpay API
router.post('/close-qr', publicPaymentLimiter, async (req, res, next) => {
  try {
    const { razorpayQrId, publicPaymentToken, reason = 'session_expired_or_cancelled' } = req.body || {};
    let qrId = razorpayQrId;

    if (!qrId && publicPaymentToken) {
      const tokSnap = await paths.publicPaymentToken(hashToken(publicPaymentToken)).get();
      if (tokSnap.exists) qrId = tokSnap.data().razorpayQrId;
    }
    if (!qrId) throw badRequest('razorpayQrId or publicPaymentToken is required');

    const refSnap = await paths.razorpayQRReference(qrId).get();
    if (!refSnap.exists) throw notFound('Dynamic QR record not found');
    const { organizationId, eventId, contributionId } = refSnap.data();

    const qrRef = paths.paymentQRCode(organizationId, eventId, qrId);
    const qrSnap = await qrRef.get();
    if (qrSnap.exists && qrSnap.data().status === 'paid') {
      return res.json({ success: true, alreadyPaid: true, providerClosed: true });
    }

    let providerClose = { providerClosed: false, providerStatus: 'close_requested' };
    try {
      providerClose = await closeDynamicUpiQR(qrId);
    } catch (err) {
      providerClose = { providerClosed: false, providerStatus: 'close_failed', error: err.message };
    }

    const finalState = reason.includes('cancel') ? 'cancelled' : 'expired';

    await db.runTransaction(async (tx) => {
      const cRef = paths.contribution(organizationId, eventId, contributionId);
      const cSnap = await tx.get(cRef);
      if (cSnap.exists && cSnap.data().paymentStatus === 'pending') {
        tx.update(cRef, {
          paymentStatus: finalState,
          updatedAt: FieldValue.serverTimestamp(),
        });
        tx.set(
          paths.eventStatsSummary(organizationId, eventId),
          {
            pendingPaymentCount: FieldValue.increment(-1),
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
        if (cSnap.data().publicPaymentTokenHash) {
          tx.set(
            paths.publicPaymentToken(cSnap.data().publicPaymentTokenHash),
            {
              status: finalState,
              providerClosed: providerClose.providerClosed,
              updatedAt: FieldValue.serverTimestamp(),
            },
            { merge: true }
          );
        }
      }
      tx.set(
        qrRef,
        {
          status: finalState,
          providerClosed: providerClose.providerClosed,
          providerStatus: providerClose.providerStatus,
          closeReason: reason,
          closedAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
    });

    res.json({
      success: true,
      razorpayQrId: qrId,
      status: finalState,
      providerClosed: providerClose.providerClosed,
      providerStatus: providerClose.providerStatus,
      reconciliationNote: providerClose.providerClosed
        ? 'Provider confirmed QR closure. Late initiated payments will still be reconciled.'
        : 'Application session closed; provider QR closure pending confirmation.',
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/payments/status/:token — Guest/Kiosk polling for server-verified payment status
router.get('/status/:token', publicPaymentLimiter, async (req, res, next) => {
  try {
    const tokenHash = hashToken(req.params.token);
    const snap = await paths.publicPaymentToken(tokenHash).get();
    if (!snap.exists) {
      throw notFound('Payment status token not found', 'PAYMENT_TOKEN_NOT_FOUND');
    }
    const data = snap.data();

    res.json({
      success: true,
      payment: {
        status: data.status,
        amountPaise: data.amountPaise,
        guestName: data.guestName,
        nativePlace: data.nativePlace,
        razorpayOrderId: data.razorpayOrderId || null,
        razorpayQrId: data.razorpayQrId || null,
        razorpayPaymentId: data.razorpayPaymentId || null,
        uniqueMemberId: data.uniqueMemberId || null,
        utrNumber: data.utrNumber || data.razorpayPaymentId || null,
        paymentDate: data.paymentDate || null,
        paymentTimestamp: data.paymentTimestamp || null,
        paymentTimestampDisplay: data.paymentTimestampDisplay || null,
        serialNumber: data.serialNumber || null,
        receiptNumber: data.receiptNumber || null,
        publicReceiptToken: data.publicReceiptToken || null,
        expiresAt: data.expiresAt || null,
        failureReason: data.failureReason || null,
      },
    });
  } catch (err) {
    next(err);
  }
});

export default router;
