import express from 'express';
import { db, FieldValue } from '../config/firebase.js';
import env from '../config/env.js';
import paths from '../services/firestore/paths.js';
import { authenticate } from '../middleware/auth.js';
import { requireOrgAccess } from '../middleware/authorize.js';
import { validateBody } from '../middleware/validate.js';
import { createEventSchema } from '../utils/validation.js';
import { initialEventSummary } from '../services/firestore/transactions.js';
import { generateEventWebsiteQRDataUrl, closeDynamicUpiQR } from '../services/razorpay/qr.js';
import { writeOrgAuditLog } from '../services/firestore/audit.js';
import { generateEventId, generateSecureToken, hashToken, generatePrefixedId } from '../utils/tokens.js';
import { badRequest, notFound, forbidden } from '../utils/errors.js';
import { registerEventBeneficiaries } from '../services/finance/serviceChargeAndPayoutService.js';
import { PAYOUT_STATES } from '../services/finance/payoutStateMachine.js';

const router = express.Router();

// POST /api/events/create — Multi-step Event Creation Wizard backend
router.post(
  '/create',
  authenticate,
  requireOrgAccess({ roles: ['owner'], requireApproved: true }),
  validateBody(createEventSchema),
  async (req, res, next) => {
    try {
      const data = req.validatedBody;
      const orgId = req.organizationId;

      if (new Date(data.endAt).getTime() <= new Date(data.startAt).getTime()) {
        throw badRequest('Event end time must be after start time', 'INVALID_EVENT_TIMING');
      }
      if (new Date(data.qrExpiresAt).getTime() <= new Date(data.qrActiveAt).getTime()) {
        throw badRequest('QR expiry time must be after QR activation time', 'INVALID_QR_TIMING');
      }

      // Resolve beneficiary if selected
      let razorpayLinkedAccountId = null;
      if (data.beneficiaryId) {
        const benSnap = await paths.beneficiary(orgId, data.beneficiaryId).get();
        if (!benSnap.exists) {
          throw badRequest('Selected beneficiary not found in this organization', 'BENEFICIARY_NOT_FOUND');
        }
        razorpayLinkedAccountId = benSnap.data().razorpayLinkedAccountId || null;
      }

      // Snapshot pricing plan at creation/activation
      const planSnap = await paths.pricingPlan(data.pricingPlanId).get();
      const pricingSnapshot = planSnap.exists
        ? { ...planSnap.data(), commissionOptIn: Boolean(data.commissionOptIn) }
        : {
            planId: data.pricingPlanId,
            name: 'Standard Event Plan',
            fixedFeePaise: data.pricingPlanId === 'plan_basic_300' ? 30000 : data.pricingPlanId === 'plan_premium_1000' ? 100000 : 50000,
            commissionBps: data.commissionOptIn ? 100 : 0,
            commissionOptIn: Boolean(data.commissionOptIn),
            indicativeGatewayFeeBps: 200,
          };

      const eventId = generateEventId(new Date(data.eventDate));
      const publicToken = generateSecureToken(24);
      const publicTokenHash = hashToken(publicToken);
      const publicUrl = `${env.appUrl.replace(/\/$/, '')}/event/${publicToken}`;
      const qrDataUrl = await generateEventWebsiteQRDataUrl(publicUrl);

      const initialStatus = data.activateImmediately ? 'active' : 'scheduled';

      const eventDoc = {
        eventId,
        organizationId: orgId,
        eventName: data.eventName,
        eventCategory: data.eventCategory,
        hostName: data.hostName,
        hostPhone: data.hostPhone,
        clientName: data.clientName || data.hostName,
        clientMobile: data.clientMobile || data.hostPhone,
        clientEmail: data.clientEmail ? String(data.clientEmail).trim().toLowerCase() : '',
        clientUid: null,
        eventDate: data.eventDate,
        branchId: data.branchId,
        hallId: data.hallId,
        expectedGuests: data.expectedGuests,
        notes: data.notes,
        status: initialStatus,
        serviceChargeStatus: 'unpaid',
        payoutWorkflowStatus: initialStatus === 'active' ? PAYOUT_STATES.EVENT_ACTIVE : PAYOUT_STATES.EVENT_ACTIVE,
        startAt: data.startAt,
        endAt: data.endAt,
        qrActiveAt: data.qrActiveAt,
        qrExpiresAt: data.qrExpiresAt,
        dynamicQrValiditySeconds: data.dynamicQrValiditySeconds,
        timezone: data.timezone || 'Asia/Kolkata',
        publicToken,
        publicTokenHash,
        publicUrl,
        beneficiaryId: data.beneficiaryId || null,
        razorpayLinkedAccountId,
        beneficiaryLocked: false,
        contributionSettings: data.contributionSettings,
        pricingSnapshot,
        createdBy: req.user.uid,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
        endedAt: null,
        endedBy: null,
      };

      const billingId = generatePrefixedId('BIL');

      let allocatedEventSerialNo = 1;

      await db.runTransaction(async (tx) => {
        const orgRef = paths.organization(orgId);
        const orgSnap = await tx.get(orgRef);
        const currentLastEventNo = orgSnap.exists ? Number(orgSnap.data().lastEventSerialNo || 0) : 0;
        allocatedEventSerialNo = currentLastEventNo + 1;
        eventDoc.eventSerialNo = allocatedEventSerialNo;

        tx.set(orgRef, { lastEventSerialNo: allocatedEventSerialNo, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
        tx.set(paths.event(orgId, eventId), eventDoc);
        tx.set(paths.eventStatsSummary(orgId, eventId), initialEventSummary(orgId, eventId));
        tx.set(paths.publicEventToken(publicTokenHash), {
          tokenHash: publicTokenHash,
          organizationId: orgId,
          eventId,
          revoked: false,
          createdAt: FieldValue.serverTimestamp(),
        });
        // Platform billing invoice record (kept completely separate from guest moi volume!)
        tx.set(paths.billing(orgId).doc(billingId), {
          billingId,
          organizationId: orgId,
          eventId,
          eventName: data.eventName,
          type: 'event_plan_fee',
          planId: pricingSnapshot.planId,
          planName: pricingSnapshot.name,
          amountPaise: Number(pricingSnapshot.fixedFeePaise || 0),
          status: 'invoiced',
          createdAt: FieldValue.serverTimestamp(),
        });
      });

      let configuredBeneficiaries = [];
      if (Array.isArray(data.eventBeneficiaries) && data.eventBeneficiaries.length > 0) {
        configuredBeneficiaries = await registerEventBeneficiaries({
          organizationId: orgId,
          eventId,
          beneficiaries: data.eventBeneficiaries,
          actor: { ...req.user, role: req.membership.role },
        });
      }

      await writeOrgAuditLog(orgId, {
        actorUid: req.user.uid,
        actorEmail: req.user.email,
        actorRole: req.membership.role,
        action: 'EVENT_CREATED',
        targetType: 'event',
        targetId: eventId,
        metadata: {
          eventName: data.eventName,
          status: initialStatus,
          planId: pricingSnapshot.planId,
          eventBeneficiariesCount: configuredBeneficiaries.length,
        },
      });

      const refreshedEvent = (await paths.event(orgId, eventId).get()).data() || eventDoc;

      res.status(201).json({
        success: true,
        event: refreshedEvent,
        beneficiaries: configuredBeneficiaries,
        qrDataUrl,
        summary: initialEventSummary(orgId, eventId),
      });
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/events/activate — Activate a draft/scheduled/paused event
router.post(
  '/activate',
  authenticate,
  requireOrgAccess({ roles: ['owner'], requireApproved: true }),
  async (req, res, next) => {
    try {
      const { eventId } = req.body || {};
      if (!eventId) throw badRequest('eventId is required');

      const ref = paths.event(req.organizationId, eventId);
      const snap = await ref.get();
      if (!snap.exists) throw notFound('Event not found');
      const ev = snap.data();

      if (['ended', 'cancelled', 'archived'].includes(ev.status)) {
        throw forbidden(`Cannot activate an event with status '${ev.status}'`, 'INVALID_STATE_TRANSITION');
      }

      await ref.update({
        status: 'active',
        activatedAt: FieldValue.serverTimestamp(),
        activatedBy: req.user.uid,
        updatedAt: FieldValue.serverTimestamp(),
      });

      await writeOrgAuditLog(req.organizationId, {
        actorUid: req.user.uid,
        actorEmail: req.user.email,
        actorRole: req.membership.role,
        action: 'EVENT_ACTIVATED',
        targetType: 'event',
        targetId: eventId,
      });

      res.json({ success: true, event: (await ref.get()).data() });
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/events/pause — Temporarily pause an active event
router.post(
  '/pause',
  authenticate,
  requireOrgAccess({ roles: ['owner'] }),
  async (req, res, next) => {
    try {
      const { eventId, reason = '' } = req.body || {};
      if (!eventId) throw badRequest('eventId is required');

      const ref = paths.event(req.organizationId, eventId);
      const snap = await ref.get();
      if (!snap.exists) throw notFound('Event not found');
      if (snap.data().status !== 'active') {
        throw badRequest('Only active events can be paused');
      }

      await ref.update({
        status: 'paused',
        pauseReason: reason,
        updatedAt: FieldValue.serverTimestamp(),
      });

      await writeOrgAuditLog(req.organizationId, {
        actorUid: req.user.uid,
        actorEmail: req.user.email,
        actorRole: req.membership.role,
        action: 'EVENT_PAUSED',
        targetType: 'event',
        targetId: eventId,
        metadata: { reason },
      });

      res.json({ success: true, event: (await ref.get()).data() });
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/events/end — Atomic Manual End Event (Section 9 — 12-step closure protocol)
router.post(
  '/end',
  authenticate,
  requireOrgAccess({ roles: ['owner'] }),
  async (req, res, next) => {
    try {
      const { eventId, reason = 'Manual event closure by administrator' } = req.body || {};
      if (!eventId) throw badRequest('eventId is required');
      const orgId = req.organizationId;

      const eventRef = paths.event(orgId, eventId);

      // 1-3. Atomically transition status to 'ended', record ending timestamp & actor
      const endedEvent = await db.runTransaction(async (tx) => {
        const snap = await tx.get(eventRef);
        if (!snap.exists) throw notFound('Event not found');
        const current = snap.data();
        if (current.status === 'ended' || current.status === 'archived') {
          return current;
        }
        const nowIso = new Date().toISOString();
        tx.update(eventRef, {
          status: 'ended',
          payoutWorkflowStatus:
            current.payoutWorkflowStatus === PAYOUT_STATES.COMPLETED
              ? PAYOUT_STATES.COMPLETED
              : PAYOUT_STATES.EVENT_CLOSED,
          endedAt: nowIso,
          endedBy: req.user.uid,
          endReason: reason,
          updatedAt: FieldValue.serverTimestamp(),
        });
        return { ...current, status: 'ended', endedAt: nowIso, endedBy: req.user.uid };
      });

      // 6. Close outstanding unpaid Razorpay dynamic QR codes where supported
      const openQrsSnap = await paths
        .paymentQRCodes(orgId, eventId)
        .where('status', '==', 'active')
        .get();

      let closedQrCount = 0;
      const qrCloseErrors = [];

      for (const qrDoc of openQrsSnap.docs) {
        const qr = qrDoc.data();
        try {
          const closed = await closeDynamicUpiQR(qr.razorpayQrId);
          await qrDoc.ref.set(
            {
              status: 'closed_on_event_end',
              providerClosed: closed.providerClosed,
              providerStatus: closed.providerStatus,
              closedAt: FieldValue.serverTimestamp(),
              updatedAt: FieldValue.serverTimestamp(),
            },
            { merge: true }
          );
          if (closed.providerClosed) closedQrCount += 1;
        } catch (err) {
          await qrDoc.ref.set(
            {
              status: 'closed_app_pending_provider',
              providerClosed: false,
              lastCloseError: err.message,
              updatedAt: FieldValue.serverTimestamp(),
            },
            { merge: true }
          );
          qrCloseErrors.push({ razorpayQrId: qr.razorpayQrId, error: err.message });
        }
      }

      await writeOrgAuditLog(orgId, {
        actorUid: req.user.uid,
        actorEmail: req.user.email,
        actorRole: req.membership.role,
        action: 'EVENT_ENDED',
        targetType: 'event',
        targetId: eventId,
        metadata: { reason, closedQrCount, qrCloseErrorsCount: qrCloseErrors.length },
      });

      res.json({
        success: true,
        event: endedEvent,
        closureSummary: {
          newPaymentsDisabled: true,
          closedDynamicQRs: closedQrCount,
          qrCloseErrors,
          reconciliationContinues: true,
          historicalRecordsPreserved: true,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/events/quick-create — Fast 1-step Event creation (S.NO + Event Name + Date) for Mandapam Owners
router.post(
  '/quick-create',
  authenticate,
  requireOrgAccess({ roles: ['owner'], requireApproved: true }),
  async (req, res, next) => {
    try {
      const orgId = req.organizationId;
      const {
        eventName,
        eventCategory = 'Wedding',
        hostName = 'Host Family',
        hostPhone = req.organization.mobileNumber || '+919999999999',
        eventDate = new Date().toISOString().slice(0, 10),
      } = req.body || {};

      if (!eventName || String(eventName).trim().length < 2) {
        throw badRequest('Event name is required');
      }

      const [branchesSnap, hallsSnap, bensSnap] = await Promise.all([
        paths.branches(orgId).limit(1).get(),
        paths.halls(orgId).limit(1).get(),
        paths.beneficiaries(orgId).limit(1).get(),
      ]);

      const branchId = branchesSnap.docs[0]?.data()?.branchId || 'BRN-MAIN';
      const hallId = hallsSnap.docs[0]?.data()?.hallId || 'HLL-MAIN';
      const hallName = hallsSnap.docs[0]?.data()?.name || 'Main Hall';
      const beneficiary = bensSnap.docs[0]?.data() || null;

      const eventId = generateEventId(new Date(eventDate));
      const publicToken = generateSecureToken(24);
      const publicTokenHash = hashToken(publicToken);
      const publicUrl = `${env.appUrl.replace(/\/$/, '')}/e/${publicToken}`;
      const qrDataUrl = await generateEventWebsiteQRDataUrl(publicUrl);

      const startIso = new Date().toISOString();
      const endIso = new Date(Date.now() + 48 * 3600 * 1000).toISOString();

      let eventDoc;
      await db.runTransaction(async (tx) => {
        const orgRef = paths.organization(orgId);
        const orgSnap = await tx.get(orgRef);
        const eventSerialNo = (orgSnap.exists ? Number(orgSnap.data().lastEventSerialNo || 0) : 0) + 1;

        eventDoc = {
          eventSerialNo,
          eventId,
          organizationId: orgId,
          eventName: String(eventName).trim(),
          eventCategory,
          hostName: String(hostName).trim() || 'Host Family',
          hostPhone: String(hostPhone).trim(),
          eventDate,
          branchId,
          hallId,
          hallName,
          expectedGuests: 500,
          notes: '',
          status: 'active',
          startAt: startIso,
          endAt: endIso,
          qrActiveAt: startIso,
          qrExpiresAt: endIso,
          dynamicQrValiditySeconds: 300,
          timezone: 'Asia/Kolkata',
          publicToken,
          publicTokenHash,
          publicUrl,
          beneficiaryId: beneficiary?.beneficiaryId || null,
          razorpayLinkedAccountId: beneficiary?.razorpayLinkedAccountId || null,
          beneficiaryLocked: false,
          contributionSettings: {
            cashEnabled: true,
            upiEnabled: true,
            giftsEnabled: true,
            cashPlusGiftsEnabled: true,
            upiPlusGiftsEnabled: true,
            expenseSponsorshipEnabled: true,
            selfServiceGuestPayment: true,
            kioskModeEnabled: true,
            autoReceiptPrinting: false,
          },
          pricingSnapshot: {
            planId: 'plan_standard_500',
            name: 'Standard Event Plan',
            fixedFeePaise: 50000,
            commissionBps: 0,
            commissionOptIn: false,
            indicativeGatewayFeeBps: 200,
          },
          createdBy: req.user.uid,
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
          endedAt: null,
          endedBy: null,
        };

        tx.set(orgRef, { lastEventSerialNo: eventSerialNo, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
        tx.set(paths.event(orgId, eventId), eventDoc);
        tx.set(paths.eventStatsSummary(orgId, eventId), initialEventSummary(orgId, eventId));
        tx.set(paths.publicEventToken(publicTokenHash), {
          tokenHash: publicTokenHash,
          organizationId: orgId,
          eventId,
          revoked: false,
          createdAt: FieldValue.serverTimestamp(),
        });
      });

      await writeOrgAuditLog(orgId, {
        actorUid: req.user.uid,
        actorEmail: req.user.email,
        actorRole: req.membership.role,
        action: 'EVENT_QUICK_CREATED',
        targetType: 'event',
        targetId: eventId,
        metadata: { eventSerialNo: eventDoc.eventSerialNo, eventName: eventDoc.eventName, eventDate },
      });

      res.status(201).json({ success: true, event: eventDoc, qrDataUrl });
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/events — List events for an organization (supports status, category, branch, exact date, year, search)
router.get('/', authenticate, requireOrgAccess({ roles: ['owner', 'operator'] }), async (req, res, next) => {
  try {
    const orgId = req.organizationId;
    const { status, category, branchId, date, year, search, historyOnly } = req.query;

    const snap = await paths.events(orgId).get();
    let events = snap.docs.map((d) => d.data());

    // Enforce operator event assignment visibility
    if (req.membership.role === 'operator' && !req.membership.allEventsAccess) {
      const assigned = new Set(req.membership.assignedEventIds || []);
      events = events.filter((e) => assigned.has(e.eventId));
    }

    if (historyOnly === 'true') {
      events = events.filter((e) => ['ended', 'cancelled', 'archived'].includes(e.status));
    }
    if (status && status !== 'all') {
      events = events.filter((e) => e.status === status);
    }
    if (category && category !== 'all') {
      events = events.filter((e) => e.eventCategory === category);
    }
    if (branchId && branchId !== 'all') {
      events = events.filter((e) => e.branchId === branchId);
    }
    if (date) {
      const targetDate = String(date).trim();
      events = events.filter((e) => String(e.eventDate || '').slice(0, 10) === targetDate);
    }
    if (year) {
      events = events.filter((e) => String(e.eventDate || '').startsWith(String(year)));
    }
    if (search) {
      const q = String(search).toLowerCase();
      events = events.filter(
        (e) =>
          String(e.eventName || '').toLowerCase().includes(q) ||
          String(e.hostName || '').toLowerCase().includes(q) ||
          String(e.eventId || '').toLowerCase().includes(q) ||
          String(e.eventDate || '').toLowerCase().includes(q) ||
          String(e.eventSerialNo || '') === q
      );
    }

    const enriched = await Promise.all(
      events.map(async (ev) => {
        const sSnap = await paths.eventStatsSummary(orgId, ev.eventId).get();
        const s = sSnap.exists ? sSnap.data() : {};
        return {
          ...ev,
          summary: {
            ...s,
            totalMoneyPaise:
              Number(s.totalCashPaise || 0) +
              Number(s.totalVerifiedUpiPaise || 0) +
              Number(s.totalExternalUpiPaise || 0),
          },
        };
      })
    );

    enriched.sort((a, b) => new Date(b.eventDate || b.createdAt || 0) - new Date(a.eventDate || a.createdAt || 0));

    res.json({ success: true, events: enriched });
  } catch (err) {
    next(err);
  }
});

// GET /api/events/:eventId — Single event live dashboard detail with summary, QR, active kiosks
router.get(
  '/:eventId',
  authenticate,
  requireOrgAccess({ roles: ['owner', 'operator'], checkEventAssignment: true }),
  async (req, res, next) => {
    try {
      const orgId = req.organizationId;
      const { eventId } = req.params;

      const [evSnap, sumSnap, kiosksSnap, membersSnap, dynamicQrSnap] = await Promise.all([
        paths.event(orgId, eventId).get(),
        paths.eventStatsSummary(orgId, eventId).get(),
        paths.kiosks(orgId).where('assignedEventId', '==', eventId).get(),
        paths.members(orgId).get(),
        paths.paymentQRCodes(orgId, eventId).get(),
      ]);

      if (!evSnap.exists) throw notFound('Event not found');
      const event = evSnap.data();
      const summary = sumSnap.exists ? sumSnap.data() : initialEventSummary(orgId, eventId);

      const qrDataUrl = event.publicUrl ? await generateEventWebsiteQRDataUrl(event.publicUrl) : null;

      let beneficiary = null;
      if (event.beneficiaryId) {
        const bSnap = await paths.beneficiary(orgId, event.beneficiaryId).get();
        if (bSnap.exists) beneficiary = bSnap.data();
      }

      res.json({
        success: true,
        event,
        summary: {
          ...summary,
          totalMonetaryContributionsPaise:
            Number(summary.totalCashPaise || 0) +
            Number(summary.totalVerifiedUpiPaise || 0) +
            Number(summary.totalExternalUpiPaise || 0),
        },
        qrDataUrl,
        beneficiary,
        kiosks: kiosksSnap.docs.map((d) => d.data()),
        connectedOperators: membersSnap.docs
          .map((d) => d.data())
          .filter((m) => m.status === 'active' && (m.allEventsAccess || (m.assignedEventIds || []).includes(eventId)))
          .length,
        dynamicQRCodes: dynamicQrSnap.docs.map((d) => d.data()).slice(0, 30),
      });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
