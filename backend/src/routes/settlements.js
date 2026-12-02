import express from 'express';
import { FieldValue } from '../config/firebase.js';
import paths from '../services/firestore/paths.js';
import { authenticate } from '../middleware/auth.js';
import { requireOrgAccess } from '../middleware/authorize.js';
import { createPaymentTransfer } from '../services/razorpay/transfers.js';
import { computeEventSettlementOverview } from '../services/razorpay/settlements.js';
import { initiatePaymentRefund } from '../services/razorpay/refunds.js';
import { reconcileEventPayments, reconcilePendingTransfers } from '../services/razorpay/reconciliation.js';
import { writeOrgAuditLog } from '../services/firestore/audit.js';
import { badRequest, notFound, forbidden } from '../utils/errors.js';

const router = express.Router();

// POST /api/transfers/create — Initiate an approved Razorpay Route transfer to event's verified beneficiary
// Strictly owner/super-admin authorized (never callable by operators or guests!)
router.post('/transfers/create', authenticate, requireOrgAccess({ roles: ['owner'], requireApproved: true }), async (req, res, next) => {
  try {
    const { eventId, contributionId, onHold = false, onHoldUntil = null } = req.body || {};
    if (!eventId || !contributionId) throw badRequest('eventId and contributionId are required');

    const orgId = req.organizationId;
    const [eventSnap, contribSnap] = await Promise.all([
      paths.event(orgId, eventId).get(),
      paths.contribution(orgId, eventId, contributionId).get(),
    ]);

    if (!eventSnap.exists) throw notFound('Event not found');
    if (!contribSnap.exists) throw notFound('Contribution not found');

    const event = eventSnap.data();
    const contrib = contribSnap.data();

    if (contrib.paymentStatus !== 'captured' || !contrib.razorpayPaymentId) {
      throw badRequest('Transfers can only be created for Razorpay-verified captured payments', 'PAYMENT_NOT_CAPTURED');
    }

    if (!event.beneficiaryId) {
      throw forbidden('Event has no configured beneficiary', 'BENEFICIARY_MISSING');
    }
    const benSnap = await paths.beneficiary(orgId, event.beneficiaryId).get();
    if (!benSnap.exists || benSnap.data().status !== 'verified' || !benSnap.data().razorpayLinkedAccountId) {
      throw forbidden('Event beneficiary must have a verified Razorpay Route Linked Account ID', 'LINKED_ACCOUNT_REQUIRED');
    }

    const pricing = event.pricingSnapshot || {};
    const commissionBps = pricing.commissionOptIn ? Number(pricing.commissionBps || 100) : 0;
    const grossPaise = Number(contrib.onlineAmountPaise || 0);
    const commissionPaise = Math.round((grossPaise * commissionBps) / 10000);
    const transferAmountPaise = Math.max(100, grossPaise - commissionPaise);

    const onHoldUntilUnix = onHold && onHoldUntil ? Math.floor(new Date(onHoldUntil).getTime() / 1000) : null;

    const providerResp = await createPaymentTransfer({
      razorpayPaymentId: contrib.razorpayPaymentId,
      linkedAccountId: benSnap.data().razorpayLinkedAccountId,
      amountPaise: transferAmountPaise,
      onHold,
      onHoldUntilUnix,
      notes: { organizationId: orgId, eventId, contributionId },
    });

    const transferEntity = providerResp?.items?.[0] || providerResp;
    const transferId = transferEntity?.id || `trf_${Date.now()}`;

    const transferDoc = {
      transferId,
      razorpayTransferId: transferId,
      organizationId: orgId,
      eventId,
      contributionId,
      razorpayPaymentId: contrib.razorpayPaymentId,
      linkedAccountId: benSnap.data().razorpayLinkedAccountId,
      grossAmountPaise: grossPaise,
      commissionPaise,
      transferAmountPaise,
      status: transferEntity?.on_hold ? 'on_hold' : transferEntity?.status || 'processing',
      recipientSettlementId: transferEntity?.recipient_settlement_id || null,
      initiatedBy: req.user.uid,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    };

    await paths.transfer(orgId, eventId, transferId).set(transferDoc);
    await paths.razorpayTransferReference(transferId).set({
      razorpayTransferId: transferId,
      organizationId: orgId,
      eventId,
      contributionId,
      createdAt: FieldValue.serverTimestamp(),
    });

    await writeOrgAuditLog(orgId, {
      actorUid: req.user.uid,
      actorEmail: req.user.email,
      actorRole: req.membership.role,
      action: 'ROUTE_TRANSFER_INITIATED',
      targetType: 'transfer',
      targetId: transferId,
      metadata: { eventId, contributionId, transferAmountPaise, linkedAccountId: benSnap.data().razorpayLinkedAccountId },
    });

    res.status(201).json({ success: true, transfer: transferDoc });
  } catch (err) {
    next(err);
  }
});

// GET /api/settlements/:eventId — Event-wise Razorpay Route settlement overview
router.get('/settlements/:eventId', authenticate, requireOrgAccess({ roles: ['owner'] }), async (req, res, next) => {
  try {
    const overview = await computeEventSettlementOverview(req.organizationId, req.params.eventId);
    if (!overview) throw notFound('Event not found');
    res.json({ success: true, settlement: overview });
  } catch (err) {
    next(err);
  }
});

// GET /api/settlements — Organization-wide settlements across all events
router.get('/settlements', authenticate, requireOrgAccess({ roles: ['owner'] }), async (req, res, next) => {
  try {
    const eventsSnap = await paths.events(req.organizationId).get();
    const list = [];
    for (const d of eventsSnap.docs) {
      const ov = await computeEventSettlementOverview(req.organizationId, d.data().eventId);
      if (ov) list.push(ov);
    }
    res.json({ success: true, settlements: list });
  } catch (err) {
    next(err);
  }
});

// POST /api/settlements/:eventId/reconcile — On-demand reconciliation against Razorpay APIs
router.post('/settlements/:eventId/reconcile', authenticate, requireOrgAccess({ roles: ['owner'] }), async (req, res, next) => {
  try {
    const [paymentReport, transferReport] = await Promise.all([
      reconcileEventPayments(req.organizationId, req.params.eventId),
      reconcilePendingTransfers(req.organizationId, req.params.eventId),
    ]);
    res.json({ success: true, paymentReport, transferReport });
  } catch (err) {
    next(err);
  }
});

// POST /api/refunds/create — Authorized Razorpay Refund API initiation (owner / super_admin only)
router.post('/refunds/create', authenticate, requireOrgAccess({ roles: ['owner'] }), async (req, res, next) => {
  try {
    const { eventId, contributionId, amountPaise = null, reason = 'Requested by mandapam owner' } = req.body || {};
    if (!eventId || !contributionId) throw badRequest('eventId and contributionId are required');

    const result = await initiatePaymentRefund({
      organizationId: req.organizationId,
      eventId,
      contributionId,
      amountPaise,
      reason,
      actor: { uid: req.user.uid, email: req.user.email, role: req.membership.role },
    });

    res.status(201).json({ success: true, refund: result });
  } catch (err) {
    next(err);
  }
});

export default router;
