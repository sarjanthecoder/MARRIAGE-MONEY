import express from 'express';
import { db, FieldValue } from '../config/firebase.js';
import paths from '../services/firestore/paths.js';
import { authenticate } from '../middleware/auth.js';
import { hashPassword } from './auth.js';
import {
  getEffectiveFinanceConfig,
  listEventBeneficiaries,
  registerEventBeneficiaries,
  verifyEventBeneficiary,
  createServiceChargeOrder,
  createServiceChargeQRCode,
  finalizeServiceChargePayment,
  initiateClientPayout,
  retryEligibleFailedTransfer,
  reconcileTransactions,
  getEventSettlementDashboard,
  generateSettlementReportData,
} from '../services/finance/serviceChargeAndPayoutService.js';
import { generateSettlementPdfBuffer, generateSettlementExcelBuffer } from '../services/finance/settlementReports.js';
import { generateEventPdfBuffer } from '../services/pdfService.js';
import {
  getPaymentProviderAdapter,
  getProviderCapabilities,
} from '../services/providers/paymentProviderAdapter.js';
import { writeOrgAuditLog } from '../services/firestore/audit.js';
import { generatePrefixedId } from '../utils/tokens.js';
import { badRequest, forbidden, notFound, unauthorized } from '../utils/errors.js';

const router = express.Router();

/**
 * Resolves an event across organizations (or within a requested organizationId)
 * and enforces strict role-based authorization for:
 * - Super Admin (Innovation Hacks)
 * - Mandapam Owner (and optionally Operator when allowOperator=true)
 * - Event Client (strictly matching event.clientUid or event.clientEmail when allowClient=true)
 */
async function resolveAuthorizedEvent(req, { allowClient = true, allowOperator = false } = {}) {
  const { eventId } = req.params;
  const requestedOrgId = req.query.organizationId || req.body?.organizationId || null;

  let event = null;
  let organizationId = requestedOrgId;

  if (organizationId) {
    const evSnap = await paths.event(organizationId, eventId).get();
    if (!evSnap.exists) throw notFound('Event not found', 'EVENT_NOT_FOUND');
    event = evSnap.data();
  } else {
    // Allow Event Client or Super Admin to look up their event cleanly by eventId
    const evGroup = await db.collectionGroup('events').where('eventId', '==', eventId).limit(1).get();
    if (evGroup.empty) throw notFound('Event not found', 'EVENT_NOT_FOUND');
    event = evGroup.docs[0].data();
    organizationId = event.organizationId;
  }

  // 1. Super Admin
  if (req.user.platformRole === 'super_admin') {
    return { organizationId, event, actorRole: 'super_admin' };
  }

  // 2. Mandapam Organization Member (Owner / Operator)
  const memberSnap = await paths.member(organizationId, req.user.uid).get();
  if (memberSnap.exists && memberSnap.data().status === 'active') {
    const memberRole = memberSnap.data().role;
    if (memberRole === 'owner') {
      return { organizationId, event, actorRole: 'owner' };
    }
    if (memberRole === 'operator') {
      if (!allowOperator) {
        throw forbidden(
          'Counter operators are not authorized to perform payout or beneficiary settlement actions.',
          'UNAUTHORIZED_PAYOUT_REQUEST'
        );
      }
      if (!memberSnap.data().allEventsAccess && !(memberSnap.data().assignedEventIds || []).includes(eventId)) {
        throw forbidden('Operator is not assigned to this event.', 'EVENT_ASSIGNMENT_REQUIRED');
      }
      return { organizationId, event, actorRole: 'operator' };
    }
  }

  // 3. Authorized Event Client
  const isEventClient =
    (event.clientUid && event.clientUid === req.user.uid) ||
    (event.clientEmail &&
      req.user.email &&
      String(event.clientEmail).toLowerCase() === String(req.user.email).toLowerCase());

  if (allowClient && isEventClient) {
    return { organizationId, event, actorRole: 'event_client' };
  }

  throw forbidden(
    'Access denied: you are not authorized to access financial or payout controls for this event.',
    'CROSS_ORG_DENIED'
  );
}

// GET /api/finance/capabilities — Non-secret provider capabilities & current default finance config
router.get('/capabilities', async (_req, res, next) => {
  try {
    const config = await getEffectiveFinanceConfig();
    res.json({
      success: true,
      capabilities: getProviderCapabilities(),
      financeConfig: {
        version: config.version,
        serviceChargePaise: config.serviceChargePaise,
        companySharePct: config.companySharePct,
        mandapamSharePct: config.mandapamSharePct,
        providerManagedMoiFeeBps: config.providerManagedMoiFeeBps,
        providerManagedMoiGstBps: config.providerManagedMoiGstBps,
      },
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/finance/client/my-events — Lists ONLY events owned by the signed-in Event Client
router.get('/client/my-events', authenticate, async (req, res, next) => {
  try {
    const allEventsSnap = await db.collectionGroup('events').get();
    const userEmail = String(req.user.email || '').toLowerCase();

    const matched = allEventsSnap.docs
      .map((d) => d.data())
      .filter(
        (ev) =>
          (ev.clientUid && ev.clientUid === req.user.uid) ||
          (ev.clientEmail && userEmail && String(ev.clientEmail).toLowerCase() === userEmail)
      );

    const enriched = await Promise.all(
      matched.map(async (ev) => {
        const [orgSnap, dash] = await Promise.all([
          paths.organization(ev.organizationId).get(),
          getEventSettlementDashboard({ organizationId: ev.organizationId, eventId: ev.eventId }),
        ]);
        return {
          eventId: ev.eventId,
          organizationId: ev.organizationId,
          eventName: ev.eventName,
          eventDate: ev.eventDate,
          eventCategory: ev.eventCategory,
          status: ev.status,
          mandapamName: orgSnap.exists ? orgSnap.data().mandapamName : '',
          publicUrl: ev.publicUrl,
          metrics: dash.metrics,
          workflow: dash.workflow,
          beneficiaries: dash.beneficiaries,
        };
      })
    );

    enriched.sort((a, b) => new Date(b.eventDate || 0) - new Date(a.eventDate || 0));
    res.json({ success: true, events: enriched });
  } catch (err) {
    next(err);
  }
});

// GET /api/finance/events/:eventId/settlement-dashboard — Complete Section 12 Settlement Dashboard
router.get('/events/:eventId/settlement-dashboard', authenticate, async (req, res, next) => {
  try {
    const { organizationId, actorRole } = await resolveAuthorizedEvent(req, {
      allowClient: true,
      allowOperator: false,
    });
    const dashboard = await getEventSettlementDashboard({
      organizationId,
      eventId: req.params.eventId,
    });
    res.json({ success: true, viewerRole: actorRole, ...dashboard });
  } catch (err) {
    next(err);
  }
});

// GET /api/finance/events/:eventId/beneficiaries
router.get('/events/:eventId/beneficiaries', authenticate, async (req, res, next) => {
  try {
    const { organizationId } = await resolveAuthorizedEvent(req, { allowClient: true, allowOperator: false });
    const beneficiaries = await listEventBeneficiaries(organizationId, req.params.eventId);
    res.json({ success: true, beneficiaries });
  } catch (err) {
    next(err);
  }
});

// POST /api/finance/events/:eventId/beneficiaries — Register single or multi-beneficiary (100% split)
router.post('/events/:eventId/beneficiaries', authenticate, async (req, res, next) => {
  try {
    const { organizationId, actorRole } = await resolveAuthorizedEvent(req, {
      allowClient: true,
      allowOperator: false,
    });
    const { beneficiaries = [], reverifyApproved = false } = req.body || {};
    const saved = await registerEventBeneficiaries({
      organizationId,
      eventId: req.params.eventId,
      beneficiaries,
      actor: { ...req.user, role: actorRole },
      reverifyApproved: Boolean(reverifyApproved),
    });
    res.status(201).json({ success: true, beneficiaries: saved });
  } catch (err) {
    next(err);
  }
});

// POST /api/finance/events/:eventId/beneficiaries/:beneficiaryId/verify
router.post('/events/:eventId/beneficiaries/:beneficiaryId/verify', authenticate, async (req, res, next) => {
  try {
    const { organizationId, actorRole } = await resolveAuthorizedEvent(req, {
      allowClient: false, // Event clients cannot self-verify their own bank details!
      allowOperator: false,
    });
    const {
      status = 'verified',
      providerLinkedAccountId = null,
      providerVerificationRef = null,
      notes = '',
    } = req.body || {};

    const beneficiary = await verifyEventBeneficiary({
      organizationId,
      eventId: req.params.eventId,
      beneficiaryId: req.params.beneficiaryId,
      status,
      providerLinkedAccountId,
      providerVerificationRef,
      notes,
      actor: { ...req.user, role: actorRole },
    });
    res.json({ success: true, beneficiary });
  } catch (err) {
    next(err);
  }
});

// POST /api/finance/events/:eventId/service-charge/create-order — Separate ₹400 Razorpay Checkout Order
router.post('/events/:eventId/service-charge/create-order', authenticate, async (req, res, next) => {
  try {
    const { organizationId, actorRole } = await resolveAuthorizedEvent(req, {
      allowClient: true,
      allowOperator: false,
    });
    const order = await createServiceChargeOrder({
      organizationId,
      eventId: req.params.eventId,
      actor: { ...req.user, role: actorRole },
    });
    res.status(201).json({ success: true, serviceChargePayment: order });
  } catch (err) {
    next(err);
  }
});

// POST /api/finance/events/:eventId/service-charge/create-qr — Separate ₹400 Provider-Generated Service Charge QR
router.post('/events/:eventId/service-charge/create-qr', authenticate, async (req, res, next) => {
  try {
    const { organizationId, actorRole } = await resolveAuthorizedEvent(req, {
      allowClient: true,
      allowOperator: false,
    });
    const qrOrder = await createServiceChargeQRCode({
      organizationId,
      eventId: req.params.eventId,
      actor: { ...req.user, role: actorRole },
    });
    res.status(201).json({ success: true, serviceChargePayment: qrOrder });
  } catch (err) {
    next(err);
  }
});

// POST /api/finance/events/:eventId/service-charge/verify — Authoritative HMAC + Provider API verification
router.post('/events/:eventId/service-charge/verify', authenticate, async (req, res, next) => {
  try {
    const { organizationId } = await resolveAuthorizedEvent(req, {
      allowClient: true,
      allowOperator: false,
    });
    const {
      serviceChargePaymentId,
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
    } = req.body || {};

    if (!serviceChargePaymentId || !razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      throw badRequest(
        'serviceChargePaymentId, razorpay_order_id, razorpay_payment_id, and razorpay_signature are required'
      );
    }

    const scSnap = await paths.serviceChargePayment(serviceChargePaymentId).get();
    if (!scSnap.exists) throw notFound('Service charge order not found', 'SERVICE_CHARGE_NOT_FOUND');
    const sc = scSnap.data();

    if (sc.eventId !== req.params.eventId || sc.organizationId !== organizationId) {
      throw forbidden('Service charge order does not belong to this event', 'EVENT_MISMATCH');
    }
    if (sc.providerOrderId !== razorpay_order_id) {
      throw badRequest('Order ID does not match service charge record', 'ORDER_MISMATCH');
    }

    const adapter = getPaymentProviderAdapter();
    const sigValid = adapter.verifyCheckoutSignature({
      orderId: razorpay_order_id,
      paymentId: razorpay_payment_id,
      signature: razorpay_signature,
    });
    if (!sigValid) {
      throw unauthorized('Invalid Razorpay checkout signature', 'INVALID_PAYMENT_SIGNATURE');
    }

    const check = await adapter.fetchAndVerifyPayment(razorpay_payment_id, sc.amountInPaise);
    if (!check.currencyValid || !check.amountMatches) {
      throw badRequest('Service charge amount or currency mismatch', 'AMOUNT_MISMATCH');
    }
    if (!check.isCaptured) {
      return res.status(202).json({
        success: true,
        verified: false,
        status: check.status,
        message: 'Service charge payment authorized; awaiting provider capture confirmation.',
      });
    }

    const actualFee =
      check.payment?.fee !== undefined && check.payment?.fee !== null
        ? Number(check.payment.fee) - Number(check.payment.tax || 0)
        : null;
    const actualGst =
      check.payment?.tax !== undefined && check.payment?.tax !== null ? Number(check.payment.tax) : null;

    const outcome = await finalizeServiceChargePayment({
      serviceChargePaymentId,
      providerPaymentId: razorpay_payment_id,
      providerOrderId: razorpay_order_id,
      paidAmountPaise: check.actualAmountPaise,
      currency: check.payment.currency || 'INR',
      actualGatewayFeePaise: actualFee,
      actualGatewayGstPaise: actualGst,
      sourceTrigger: 'server_checkout_verify',
    });

    res.json({ success: true, verified: true, ...outcome });
  } catch (err) {
    next(err);
  }
});

// POST /api/finance/events/:eventId/request-payout — Initiates eligible client payout (Provider-Managed Moi ONLY)
router.post('/events/:eventId/request-payout', authenticate, async (req, res, next) => {
  try {
    const { organizationId, actorRole } = await resolveAuthorizedEvent(req, {
      allowClient: true,
      allowOperator: false,
    });
    const { idempotencyKey = null } = req.body || {};
    const result = await initiateClientPayout({
      organizationId,
      eventId: req.params.eventId,
      actor: { ...req.user, role: actorRole },
      idempotencyKey,
    });
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
});

// POST /api/finance/events/:eventId/retry-transfer — Retries failed Mandapam commission or Client payout
router.post('/events/:eventId/retry-transfer', authenticate, async (req, res, next) => {
  try {
    const { organizationId, actorRole } = await resolveAuthorizedEvent(req, {
      allowClient: false,
      allowOperator: false,
    });
    const { type, targetId } = req.body || {};
    const result = await retryEligibleFailedTransfer({
      type,
      targetId,
      organizationId,
      eventId: req.params.eventId,
      actor: { ...req.user, role: actorRole },
    });
    res.json({ success: true, result });
  } catch (err) {
    next(err);
  }
});

// POST /api/finance/events/:eventId/reconcile — Runs financial reconciliation report for an event
router.post('/events/:eventId/reconcile', authenticate, async (req, res, next) => {
  try {
    const { organizationId, actorRole } = await resolveAuthorizedEvent(req, {
      allowClient: false,
      allowOperator: false,
    });
    const report = await reconcileTransactions({
      organizationId,
      eventId: req.params.eventId,
      actor: { ...req.user, role: actorRole },
    });
    res.json({ success: true, report });
  } catch (err) {
    next(err);
  }
});

// POST /api/finance/events/:eventId/client-access — Assigns or creates an authorized Event Client account
router.post('/events/:eventId/client-access', authenticate, async (req, res, next) => {
  try {
    const { organizationId, actorRole } = await resolveAuthorizedEvent(req, {
      allowClient: false,
      allowOperator: false,
    });
    const { clientName, clientEmail, clientMobile = '', password = '' } = req.body || {};
    if (!clientName || !clientEmail) {
      throw badRequest('clientName and clientEmail are required');
    }
    const normalizedEmail = String(clientEmail).trim().toLowerCase();
    const existingSnap = await paths.users().where('email', '==', normalizedEmail).limit(1).get();
    let clientUid;

    if (!existingSnap.empty) {
      clientUid = existingSnap.docs[0].data().uid;
    } else {
      clientUid = generatePrefixedId('CLT');
      await paths.user(clientUid).set({
        uid: clientUid,
        name: String(clientName).trim(),
        email: normalizedEmail,
        phone: String(clientMobile).trim(),
        platformRole: 'event_client',
        organizationIds: [],
        defaultOrganizationId: null,
        passwordHash: hashPassword(password || 'Mandapam@123'),
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
    }

    await paths.event(organizationId, req.params.eventId).set(
      {
        clientUid,
        clientName: String(clientName).trim(),
        clientEmail: normalizedEmail,
        clientMobile: String(clientMobile).trim(),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

    await writeOrgAuditLog(organizationId, {
      actorUid: req.user.uid,
      actorEmail: req.user.email,
      actorRole,
      action: 'EVENT_CLIENT_ACCESS_GRANTED',
      targetType: 'event',
      targetId: req.params.eventId,
      metadata: { clientUid, clientEmail: normalizedEmail },
    });

    res.json({
      success: true,
      clientAccess: {
        clientUid,
        clientName: String(clientName).trim(),
        clientEmail: normalizedEmail,
        clientMobile: String(clientMobile).trim(),
      },
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/finance/events/:eventId/report/:format — Admin settlement & commission report (pdf | excel) or client Tamil Moi PDF (moi-pdf)
router.get('/events/:eventId/report/:format', authenticate, async (req, res, next) => {
  try {
    const { organizationId } = await resolveAuthorizedEvent(req, { allowClient: true, allowOperator: false });
    const { eventId, format } = req.params;
    const data = await generateSettlementReportData({ organizationId, eventId });

    if (format === 'pdf') {
      const buf = await generateSettlementPdfBuffer(data);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${eventId}_settlement_commission.pdf"`);
      return res.send(buf);
    }
    if (format === 'excel') {
      const buf = await generateSettlementExcelBuffer(data);
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="${eventId}_settlement_commission.xlsx"`);
      return res.send(Buffer.from(buf));
    }
    if (format === 'moi-pdf') {
      const orgSnap = await paths.organization(organizationId).get();
      const buf = await generateEventPdfBuffer({
        organization: orgSnap.data(),
        event: data.event,
        summary: {
          totalCashPaise: data.metrics.cashMoiPaise,
          totalVerifiedUpiPaise: data.metrics.providerManagedDigitalMoiPaise,
          totalExternalUpiPaise: data.metrics.directToClientUpiMoiPaise,
        },
        contributions: data.contributions,
        reportType: 'traditional',
        language: String(req.query.lang || 'bilingual'),
      });
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${eventId}_moi_ledger.pdf"`);
      return res.send(buf);
    }
    throw badRequest('format must be pdf, excel or moi-pdf');
  } catch (err) {
    next(err);
  }
});

export default router;
