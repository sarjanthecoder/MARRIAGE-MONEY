import express from 'express';
import { db, FieldValue } from '../config/firebase.js';
import paths from '../services/firestore/paths.js';
import { authenticate } from '../middleware/auth.js';
import { requireOrgAccess } from '../middleware/authorize.js';
import { validateBody } from '../middleware/validate.js';
import { createOrganizationSchema } from '../utils/validation.js';
import { writeOrgAuditLog, writePlatformAuditLog } from '../services/firestore/audit.js';
import { generatePrefixedId } from '../utils/tokens.js';
import { badRequest, notFound } from '../utils/errors.js';
import { hashPassword } from './auth.js';
import { registerMandapamLinkedAccount } from '../services/finance/serviceChargeAndPayoutService.js';
import { BANK_ACCOUNT_STATUSES } from '../services/finance/payoutStateMachine.js';

const router = express.Router();

// POST /api/organizations/create — Register a new Mandapam Organization (status starts as 'pending')
router.post('/create', authenticate, validateBody(createOrganizationSchema), async (req, res, next) => {
  try {
    const data = req.validatedBody;
    const organizationId = generatePrefixedId('ORG');
    const mainBranchId = generatePrefixedId('BRN');
    const mainHallId = generatePrefixedId('HLL');

    const orgDoc = {
      organizationId,
      ownerUid: req.user.uid,
      ownerName: data.ownerName,
      mandapamName: data.mandapamName,
      email: data.email.toLowerCase(),
      mobileNumber: data.mobileNumber,
      businessAddress: data.businessAddress,
      state: data.state,
      district: data.district,
      pinCode: data.pinCode,
      numberOfHalls: data.numberOfHalls,
      preferredLanguage: data.preferredLanguage,
      gstNumber: data.gstNumber || '',
      panNumber: data.panNumber || '',
      businessVerificationNotes: data.businessVerificationNotes || '',
      status: 'pending', // Unapproved organizations CANNOT activate live payment collection
      payoutBankStatus: BANK_ACCOUNT_STATUSES.NOT_CONFIGURED,
      payoutAccount: null,
      subscriptionPlan: 'starter',
      subscriptionStatus: 'trial',
      printerConfig: {
        bridgeUrl: 'http://127.0.0.1:9100',
        paperWidthMm: 80,
        autoPrintVerifiedPayments: true,
        autoPrintCashReceipts: true,
      },
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    };

    await db.runTransaction(async (tx) => {
      tx.set(paths.organization(organizationId), orgDoc);

      tx.set(paths.member(organizationId, req.user.uid), {
        memberId: req.user.uid,
        uid: req.user.uid,
        organizationId,
        name: data.ownerName,
        email: req.user.email || data.email.toLowerCase(),
        phone: data.mobileNumber,
        role: 'owner',
        status: 'active',
        allEventsAccess: true,
        assignedEventIds: [],
        createdAt: FieldValue.serverTimestamp(),
      });

      tx.set(paths.branch(organizationId, mainBranchId), {
        branchId: mainBranchId,
        organizationId,
        name: `${data.mandapamName} — Main Branch`,
        city: data.district,
        state: data.state,
        address: data.businessAddress,
        isDefault: true,
        createdAt: FieldValue.serverTimestamp(),
      });

      tx.set(paths.hall(organizationId, mainHallId), {
        hallId: mainHallId,
        organizationId,
        branchId: mainBranchId,
        name: 'Main Hall',
        capacity: 1000,
        createdAt: FieldValue.serverTimestamp(),
      });

      tx.set(
        paths.user(req.user.uid),
        {
          uid: req.user.uid,
          name: data.ownerName,
          email: req.user.email || data.email.toLowerCase(),
          organizationIds: FieldValue.arrayUnion(organizationId),
          defaultOrganizationId: organizationId,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
    });

    await writeOrgAuditLog(organizationId, {
      actorUid: req.user.uid,
      actorEmail: req.user.email,
      actorRole: 'owner',
      action: 'ORGANIZATION_REGISTERED',
      targetType: 'organization',
      targetId: organizationId,
      metadata: { mandapamName: data.mandapamName, state: data.state, district: data.district },
    });

    await writePlatformAuditLog({
      actorUid: req.user.uid,
      actorEmail: req.user.email,
      actorRole: 'owner',
      organizationId,
      action: 'MANDAPAM_REGISTRATION_SUBMITTED',
      targetType: 'organization',
      targetId: organizationId,
      metadata: { mandapamName: data.mandapamName, status: 'pending' },
    });

    let payoutAccount = null;
    if (data.payoutBank) {
      payoutAccount = await registerMandapamLinkedAccount({
        organizationId,
        payload: {
          mandapamName: data.mandapamName,
          ownerLegalName: data.payoutBank.ownerLegalName || data.ownerName,
          accountHolderName: data.payoutBank.accountHolderName,
          bankName: data.payoutBank.bankName,
          accountNumber: data.payoutBank.accountNumber,
          confirmAccountNumber: data.payoutBank.confirmAccountNumber,
          ifscCode: data.payoutBank.ifscCode,
          registeredMobileNumber: data.payoutBank.registeredMobileNumber || data.mobileNumber,
          email: data.payoutBank.email || data.email,
          upiId: data.payoutBank.upiId || '',
          kycPan: data.payoutBank.kycPan || data.panNumber || '',
        },
        actor: { ...req.user, role: 'owner' },
      });
    }

    const latestOrg = (await paths.organization(organizationId).get()).data() || orgDoc;

    res.status(201).json({
      success: true,
      organization: latestOrg,
      payoutAccount,
      defaultBranchId: mainBranchId,
      defaultHallId: mainHallId,
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/organizations/:organizationId/dashboard — Complete Mandapam Owner Dashboard metrics
router.get('/:organizationId/dashboard', authenticate, requireOrgAccess({ roles: ['owner', 'operator'] }), async (req, res, next) => {
  try {
    const orgId = req.organizationId;
    const branchIdFilter = req.query.branchId || '';

    const [eventsSnap, branchesSnap, hallsSnap, kiosksSnap] = await Promise.all([
      paths.events(orgId).get(),
      paths.branches(orgId).get(),
      paths.halls(orgId).get(),
      paths.kiosks(orgId).get(),
    ]);

    let events = eventsSnap.docs.map((d) => d.data());
    if (branchIdFilter) {
      events = events.filter((e) => e.branchId === branchIdFilter);
    }

    // Read aggregate summary docs (never scan all contribution rows for dashboard totals!)
    const summaries = await Promise.all(
      events.map(async (ev) => {
        const sSnap = await paths.eventStatsSummary(orgId, ev.eventId).get();
        return { event: ev, summary: sSnap.exists ? sSnap.data() : {} };
      })
    );

    let totalCashPaise = 0;
    let totalVerifiedUpiPaise = 0;
    let totalExternalUpiPaise = 0;
    let totalGiftItems = 0;
    let estimatedGiftValuePaise = 0;
    let sponsoredExpensesPaise = 0;
    let pendingSettlementPaise = 0;
    let settledAmountPaise = 0;
    let activeEventsCount = 0;
    let upcomingEventsCount = 0;
    let completedEventsCount = 0;
    let cancelledEventsCount = 0;

    const monthlyMap = new Map();
    const enrichedEvents = [];

    for (const { event, summary } of summaries) {
      const cash = Number(summary.totalCashPaise || 0);
      const vUpi = Number(summary.totalVerifiedUpiPaise || 0);
      const eUpi = Number(summary.totalExternalUpiPaise || 0);
      const giftCount = Number(summary.totalGiftItems || 0);
      const estGift = Number(summary.estimatedGiftValuePaise || 0);
      const expPaise = Number(summary.sponsoredExpensesPaise || 0);
      const pendSettle = Number(summary.pendingSettlementPaise || 0);
      const doneSettle = Number(summary.settledAmountPaise || 0);

      totalCashPaise += cash;
      totalVerifiedUpiPaise += vUpi;
      totalExternalUpiPaise += eUpi;
      totalGiftItems += giftCount;
      estimatedGiftValuePaise += estGift;
      sponsoredExpensesPaise += expPaise;
      pendingSettlementPaise += pendSettle;
      settledAmountPaise += doneSettle;

      if (event.status === 'active') activeEventsCount += 1;
      else if (event.status === 'scheduled' || event.status === 'draft') upcomingEventsCount += 1;
      else if (event.status === 'ended' || event.status === 'archived') completedEventsCount += 1;
      else if (event.status === 'cancelled') cancelledEventsCount += 1;

      // Monthly collection bucket (strictly money only — excludes estimated gift value)
      const dt = new Date(event.eventDate || event.startAt || Date.now());
      const monthKey = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
      const monthLabel = dt.toLocaleDateString('en-IN', { month: 'short' });
      const prev = monthlyMap.get(monthKey) || {
        key: monthKey,
        month: monthLabel,
        cashPaise: 0,
        verifiedUpiPaise: 0,
        totalMoneyPaise: 0,
      };
      prev.cashPaise += cash;
      prev.verifiedUpiPaise += vUpi;
      prev.totalMoneyPaise += cash + vUpi + eUpi;
      monthlyMap.set(monthKey, prev);

      enrichedEvents.push({
        ...event,
        summary: {
          totalContributionEntries: summary.totalContributionEntries || 0,
          totalCashPaise: cash,
          totalVerifiedUpiPaise: vUpi,
          totalExternalUpiPaise: eUpi,
          totalMoneyPaise: cash + vUpi + eUpi,
          totalGiftItems: giftCount,
          estimatedGiftValuePaise: estGift,
          sponsoredExpensesPaise: expPaise,
          pendingSettlementPaise: pendSettle,
          settledAmountPaise: doneSettle,
        },
      });
    }

    enrichedEvents.sort((a, b) => new Date(b.eventDate || b.createdAt || 0) - new Date(a.eventDate || a.createdAt || 0));

    const currentEvent =
      enrichedEvents.find((e) => e.status === 'active') ||
      enrichedEvents.find((e) => e.status === 'scheduled') ||
      enrichedEvents[0] ||
      null;

    const monthlyTrend = Array.from(monthlyMap.values())
      .sort((a, b) => a.key.localeCompare(b.key))
      .slice(-6);

    res.json({
      success: true,
      organization: req.organization,
      branches: branchesSnap.docs.map((d) => d.data()),
      halls: hallsSnap.docs.map((d) => d.data()),
      activeKiosks: kiosksSnap.docs.map((d) => d.data()).filter((k) => k.onlineStatus === 'online').length,
      kpis: {
        totalEvents: events.length,
        activeEvents: activeEventsCount,
        upcomingEvents: upcomingEventsCount,
        completedEvents: completedEventsCount,
        cancelledEvents: cancelledEventsCount,
        confirmedCashPaise: totalCashPaise,
        verifiedUpiPaise: totalVerifiedUpiPaise,
        externalUpiPaise: totalExternalUpiPaise,
        totalMonetaryContributionsPaise: totalCashPaise + totalVerifiedUpiPaise + totalExternalUpiPaise,
        totalGiftItems,
        estimatedGiftValuePaise, // Strictly separate from monetary contributions
        sponsoredExpensesPaise,
        pendingSettlementPaise,
        completedSettlementPaise: settledAmountPaise,
      },
      currentEvent,
      recentEvents: enrichedEvents.slice(0, 8),
      monthlyTrend,
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/organizations/:organizationId — Organization details, branches, halls, staff
router.get('/:organizationId', authenticate, requireOrgAccess({ roles: ['owner', 'operator'] }), async (req, res, next) => {
  try {
    const orgId = req.organizationId;
    const [branchesSnap, hallsSnap, membersSnap, billingSnap, subSnap] = await Promise.all([
      paths.branches(orgId).get(),
      paths.halls(orgId).get(),
      paths.members(orgId).get(),
      paths.billing(orgId).get(),
      paths.subscriptions(orgId).get(),
    ]);

    res.json({
      success: true,
      organization: req.organization,
      branches: branchesSnap.docs.map((d) => d.data()),
      halls: hallsSnap.docs.map((d) => d.data()),
      staff: membersSnap.docs.map((d) => d.data()),
      billing: billingSnap.docs.map((d) => d.data()),
      subscriptions: subSnap.docs.map((d) => d.data()),
    });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/organizations/:organizationId/settings — Owner updates mandapam settings (cannot self-approve!)
router.patch('/:organizationId/settings', authenticate, requireOrgAccess({ roles: ['owner'] }), async (req, res, next) => {
  try {
    const allowed = [
      'mandapamName',
      'mobileNumber',
      'businessAddress',
      'state',
      'district',
      'pinCode',
      'preferredLanguage',
      'gstNumber',
      'printerConfig',
      'logoUrl',
    ];
    const patch = {};
    for (const key of allowed) {
      if (req.body[key] !== undefined) patch[key] = req.body[key];
    }
    patch.updatedAt = FieldValue.serverTimestamp();
    await paths.organization(req.organizationId).set(patch, { merge: true });

    await writeOrgAuditLog(req.organizationId, {
      actorUid: req.user.uid,
      actorEmail: req.user.email,
      actorRole: 'owner',
      action: 'ORGANIZATION_SETTINGS_UPDATED',
      targetType: 'organization',
      targetId: req.organizationId,
      metadata: { fields: Object.keys(patch) },
    });

    const updated = (await paths.organization(req.organizationId).get()).data();
    res.json({ success: true, organization: updated });
  } catch (err) {
    next(err);
  }
});

// Branches & Halls CRUD
router.post('/:organizationId/branches', authenticate, requireOrgAccess({ roles: ['owner'] }), async (req, res, next) => {
  try {
    const { name, city, state, address } = req.body || {};
    if (!name) throw badRequest('Branch name is required');
    const branchId = generatePrefixedId('BRN');
    const doc = {
      branchId,
      organizationId: req.organizationId,
      name: String(name).trim(),
      city: String(city || req.organization.district || '').trim(),
      state: String(state || req.organization.state || '').trim(),
      address: String(address || '').trim(),
      createdAt: FieldValue.serverTimestamp(),
    };
    await paths.branch(req.organizationId, branchId).set(doc);
    res.status(201).json({ success: true, branch: doc });
  } catch (err) {
    next(err);
  }
});

router.post('/:organizationId/halls', authenticate, requireOrgAccess({ roles: ['owner'] }), async (req, res, next) => {
  try {
    const { branchId, name, capacity = 500 } = req.body || {};
    if (!branchId || !name) throw badRequest('branchId and hall name are required');
    const hallId = generatePrefixedId('HLL');
    const doc = {
      hallId,
      organizationId: req.organizationId,
      branchId,
      name: String(name).trim(),
      capacity: Number(capacity) || 500,
      createdAt: FieldValue.serverTimestamp(),
    };
    await paths.hall(req.organizationId, hallId).set(doc);
    res.status(201).json({ success: true, hall: doc });
  } catch (err) {
    next(err);
  }
});

// Staff Management (Counter Operators)
router.post('/:organizationId/staff', authenticate, requireOrgAccess({ roles: ['owner'] }), async (req, res, next) => {
  try {
    const { name, email, phone = '', role = 'operator', allEventsAccess = true, assignedEventIds = [], password } = req.body || {};
    if (!name || !email) throw badRequest('Staff name and email are required');
    if (!['operator', 'owner'].includes(role)) throw badRequest('Role must be operator or owner');

    const normalizedEmail = String(email).trim().toLowerCase();
    const existingSnap = await paths.users().where('email', '==', normalizedEmail).limit(1).get();
    let uid;
    if (!existingSnap.empty) {
      uid = existingSnap.docs[0].data().uid;
      await paths.user(uid).set(
        {
          organizationIds: FieldValue.arrayUnion(req.organizationId),
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
    } else {
      uid = generatePrefixedId('USR');
      await paths.user(uid).set({
        uid,
        name: String(name).trim(),
        email: normalizedEmail,
        phone: String(phone).trim(),
        platformRole: 'user',
        organizationIds: [req.organizationId],
        defaultOrganizationId: req.organizationId,
        passwordHash: hashPassword(password || 'Mandapam@123'),
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
    }

    const memberDoc = {
      memberId: uid,
      uid,
      organizationId: req.organizationId,
      name: String(name).trim(),
      email: normalizedEmail,
      phone: String(phone).trim(),
      role,
      status: 'active',
      allEventsAccess: Boolean(allEventsAccess),
      assignedEventIds: Array.isArray(assignedEventIds) ? assignedEventIds : [],
      createdBy: req.user.uid,
      createdAt: FieldValue.serverTimestamp(),
    };
    await paths.member(req.organizationId, uid).set(memberDoc);

    await writeOrgAuditLog(req.organizationId, {
      actorUid: req.user.uid,
      actorEmail: req.user.email,
      actorRole: 'owner',
      action: 'STAFF_ADDED',
      targetType: 'member',
      targetId: uid,
      metadata: { email: normalizedEmail, role },
    });

    res.status(201).json({ success: true, staffMember: memberDoc });
  } catch (err) {
    next(err);
  }
});

router.patch('/:organizationId/staff/:memberId', authenticate, requireOrgAccess({ roles: ['owner'] }), async (req, res, next) => {
  try {
    const ref = paths.member(req.organizationId, req.params.memberId);
    const snap = await ref.get();
    if (!snap.exists) throw notFound('Staff member not found');

    const { status, assignedEventIds, allEventsAccess, role } = req.body || {};
    const patch = { updatedAt: FieldValue.serverTimestamp() };
    if (status && ['active', 'suspended'].includes(status)) patch.status = status;
    if (Array.isArray(assignedEventIds)) patch.assignedEventIds = assignedEventIds;
    if (allEventsAccess !== undefined) patch.allEventsAccess = Boolean(allEventsAccess);
    if (role && ['operator', 'owner'].includes(role)) patch.role = role;

    await ref.set(patch, { merge: true });
    res.json({ success: true, staffMember: (await ref.get()).data() });
  } catch (err) {
    next(err);
  }
});

// Organization-wide global search (guests, events, receipts)
router.get('/:organizationId/search', authenticate, requireOrgAccess({ roles: ['owner', 'operator'] }), async (req, res, next) => {
  try {
    const q = String(req.query.q || '').trim().toLowerCase();
    if (!q) return res.json({ success: true, events: [], contributions: [] });

    const eventsSnap = await paths.events(req.organizationId).get();
    const allEvents = eventsSnap.docs.map((d) => d.data());
    const matchedEvents = allEvents.filter(
      (e) =>
        String(e.eventName || '').toLowerCase().includes(q) ||
        String(e.hostName || '').toLowerCase().includes(q) ||
        String(e.eventId || '').toLowerCase().includes(q)
    );

    const matchedContributions = [];
    for (const ev of allEvents.slice(0, 20)) {
      const cSnap = await paths.contributions(req.organizationId, ev.eventId).limit(100).get();
      for (const d of cSnap.docs) {
        const c = d.data();
        if (
          String(c.guestName || '').toLowerCase().includes(q) ||
          String(c.nativePlace || '').toLowerCase().includes(q) ||
          String(c.receiptNumber || '').toLowerCase().includes(q) ||
          String(c.guestPhone || '').toLowerCase().includes(q)
        ) {
          matchedContributions.push({ ...c, eventName: ev.eventName });
          if (matchedContributions.length >= 25) break;
        }
      }
      if (matchedContributions.length >= 25) break;
    }

    res.json({ success: true, events: matchedEvents.slice(0, 10), contributions: matchedContributions });
  } catch (err) {
    next(err);
  }
});

// GET /api/organizations/:organizationId/payout-account — Mandapam owner's commission settlement bank status
router.get(
  '/:organizationId/payout-account',
  authenticate,
  requireOrgAccess({ roles: ['owner'] }),
  async (req, res, next) => {
    try {
      const org = req.organization;
      res.json({
        success: true,
        payoutBankStatus: org.payoutAccount?.verificationStatus || org.payoutBankStatus || BANK_ACCOUNT_STATUSES.NOT_CONFIGURED,
        payoutAccount: org.payoutAccount || null,
      });
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/organizations/:organizationId/payout-account — Mandapam owner commission bank onboarding (Section 4)
router.post(
  '/:organizationId/payout-account',
  authenticate,
  requireOrgAccess({ roles: ['owner'] }),
  async (req, res, next) => {
    try {
      const payoutAccount = await registerMandapamLinkedAccount({
        organizationId: req.organizationId,
        payload: req.body || {},
        actor: { ...req.user, role: req.membership?.role || 'owner' },
      });
      res.status(201).json({
        success: true,
        payoutBankStatus: payoutAccount.verificationStatus,
        payoutAccount,
      });
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/organizations/:organizationId/commissions — Mandapam owner's earned 40% commissions & settlement status
router.get(
  '/:organizationId/commissions',
  authenticate,
  requireOrgAccess({ roles: ['owner'] }),
  async (req, res, next) => {
    try {
      const snap = await paths.commissionLedger().where('mandapamId', '==', req.organizationId).get();
      const commissions = snap.docs
        .map((d) => d.data())
        .sort((a, b) => String(b.createdAtIso || '').localeCompare(String(a.createdAtIso || '')));

      let totalEarnedPaise = 0;
      let totalSettledPaise = 0;
      let totalPendingPaise = 0;
      let failedCount = 0;

      for (const c of commissions) {
        const share = Number(c.mandapamOwnerSharePaise || 0);
        totalEarnedPaise += share;
        if (c.mandapamTransferStatus === 'settled') totalSettledPaise += share;
        else if (c.mandapamTransferStatus === 'failed') failedCount += 1;
        else totalPendingPaise += share;
      }

      res.json({
        success: true,
        payoutBankStatus:
          req.organization.payoutAccount?.verificationStatus ||
          req.organization.payoutBankStatus ||
          BANK_ACCOUNT_STATUSES.NOT_CONFIGURED,
        summary: {
          totalEventsWithCommission: commissions.length,
          totalEarnedPaise,
          totalSettledPaise,
          totalPendingPaise,
          failedCount,
        },
        commissions,
      });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
