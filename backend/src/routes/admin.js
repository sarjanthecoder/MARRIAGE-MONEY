import express from 'express';
import { db, FieldValue } from '../config/firebase.js';
import paths from '../services/firestore/paths.js';
import { authenticate } from '../middleware/auth.js';
import { requireSuperAdmin } from '../middleware/authorize.js';
import { writeOrgAuditLog, writePlatformAuditLog } from '../services/firestore/audit.js';
import { getRazorpayCapabilityStatus } from '../services/razorpay/client.js';
import { generatePrefixedId } from '../utils/tokens.js';
import { badRequest, notFound, unauthorized } from '../utils/errors.js';
import { verifyPassword } from './auth.js';
import {
  getEffectiveFinanceConfig,
  saveVersionedFinanceConfig,
  getPlatformSettlementAccount,
  savePlatformSettlementAccount,
  verifyMandapamLinkedAccount,
} from '../services/finance/serviceChargeAndPayoutService.js';
import { getProviderCapabilities } from '../services/providers/paymentProviderAdapter.js';

const router = express.Router();

// All routes under /api/admin require Innovation Hacks Platform Super Admin role
router.use(authenticate, requireSuperAdmin);

// GET /api/admin/overview — Nationwide Innovation Hacks Super Admin Portal Metrics (Section 27)
router.get('/overview', async (_req, res, next) => {
  try {
    const [orgsSnap, eventsSnap, ticketsSnap, settingsSnap, auditSnap] = await Promise.all([
      paths.organizations().get(),
      db.collectionGroup('events').get(),
      paths.supportTickets().get(),
      paths.platformSettingsGeneral().get(),
      paths.platformAuditLogs().limit(40).get(),
    ]);

    const orgs = orgsSnap.docs.map((d) => d.data());
    const events = eventsSnap.docs.map((d) => d.data());
    const tickets = ticketsSnap.docs.map((d) => d.data());

    const stateDist = {};
    let approvedOrgs = 0;
    let pendingOrgs = 0;
    let suspendedOrgs = 0;
    let fixedEventRevenuePaise = 0;
    let commissionRevenuePaise = 0;
    let subscriptionRevenuePaise = 0;
    let kioskRentalRevenuePaise = 0;

    for (const o of orgs) {
      if (o.status === 'approved') approvedOrgs += 1;
      else if (o.status === 'pending') pendingOrgs += 1;
      else if (o.status === 'suspended') suspendedOrgs += 1;

      const st = o.state || 'Other';
      stateDist[st] = (stateDist[st] || 0) + 1;

      const billingSnap = await paths.billing(o.organizationId).get();
      for (const bDoc of billingSnap.docs) {
        const b = bDoc.data();
        const amt = Number(b.amountPaise || 0);
        if (b.type === 'event_plan_fee') fixedEventRevenuePaise += amt;
        else if (b.type === 'commission') commissionRevenuePaise += amt;
        else if (b.type === 'subscription') subscriptionRevenuePaise += amt;
        else if (b.type === 'kiosk_rental') kioskRentalRevenuePaise += amt;
      }
    }

    let totalVerifiedVolumePaise = 0;
    let pendingSettlementsPaise = 0;
    let failedSettlementsCount = 0;
    let activeEventsCount = 0;

    for (const ev of events) {
      if (ev.status === 'active') activeEventsCount += 1;
      const sumSnap = await paths.eventStatsSummary(ev.organizationId, ev.eventId).get();
      if (sumSnap.exists) {
        const s = sumSnap.data();
        totalVerifiedVolumePaise += Number(s.totalVerifiedUpiPaise || 0);
        pendingSettlementsPaise += Number(s.pendingSettlementPaise || 0);
      }
      const stSnap = await paths.settlements(ev.organizationId, ev.eventId).where('status', '==', 'failed').get();
      failedSettlementsCount += stSnap.size;
    }

    const alerts = auditSnap.docs
      .map((d) => d.data())
      .filter((a) => ['warning', 'high', 'critical'].includes(a.severity));

    res.json({
      success: true,
      metrics: {
        totalRegisteredMandapams: orgs.length,
        approvedOrganizations: approvedOrgs,
        pendingOrganizations: pendingOrgs,
        suspendedOrganizations: suspendedOrgs,
        activeEventsIndia: activeEventsCount,
        totalEventsIndia: events.length,
        totalVerifiedPaymentVolumePaise: totalVerifiedVolumePaise, // Strictly separate from platform revenue!
        platformRevenuePaise:
          fixedEventRevenuePaise + commissionRevenuePaise + subscriptionRevenuePaise + kioskRentalRevenuePaise,
        fixedEventRevenuePaise,
        commissionRevenuePaise,
        subscriptionRevenuePaise,
        kioskRentalRevenuePaise,
        pendingSettlementsPaise,
        failedSettlementsCount,
        openSupportTickets: tickets.filter((t) => t.status === 'open').length,
        reconciliationAlertsCount: alerts.length,
      },
      stateDistribution: Object.entries(stateDist).map(([state, count]) => ({ state, count })),
      razorpayStatus: getRazorpayCapabilityStatus(),
      platformSettings: settingsSnap.exists ? settingsSnap.data() : {},
      recentAlerts: alerts.slice(0, 10),
    });
  } catch (err) {
    next(err);
  }
});

// Organizations Approval / Rejection / Suspension
router.get('/organizations', async (req, res, next) => {
  try {
    const status = req.query.status || 'all';
    const snap = await paths.organizations().get();
    let orgs = snap.docs.map((d) => d.data());
    if (status !== 'all') orgs = orgs.filter((o) => o.status === status);
    orgs.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    res.json({ success: true, organizations: orgs });
  } catch (err) {
    next(err);
  }
});

router.post('/organizations/:organizationId/status', async (req, res, next) => {
  try {
    const { status, reason = '' } = req.body || {};
    if (!['approved', 'rejected', 'suspended', 'pending'].includes(status)) {
      throw badRequest('Invalid status. Allowed: approved, rejected, suspended, pending');
    }

    const ref = paths.organization(req.params.organizationId);
    const snap = await ref.get();
    if (!snap.exists) throw notFound('Organization not found');

    const patch = {
      status,
      statusReason: reason,
      updatedAt: FieldValue.serverTimestamp(),
    };
    if (status === 'approved') {
      patch.approvedAt = FieldValue.serverTimestamp();
      patch.approvedBy = req.user.uid;
    } else if (status === 'suspended') {
      patch.suspendedAt = FieldValue.serverTimestamp();
      patch.suspendedBy = req.user.uid;
    }

    await ref.set(patch, { merge: true });

    await Promise.all([
      writeOrgAuditLog(req.params.organizationId, {
        actorUid: req.user.uid,
        actorEmail: req.user.email,
        actorRole: 'super_admin',
        action: `ORGANIZATION_${status.toUpperCase()}`,
        targetType: 'organization',
        targetId: req.params.organizationId,
        metadata: { reason },
      }),
      writePlatformAuditLog({
        actorUid: req.user.uid,
        actorEmail: req.user.email,
        actorRole: 'super_admin',
        organizationId: req.params.organizationId,
        action: `ORGANIZATION_${status.toUpperCase()}`,
        severity: status === 'suspended' ? 'high' : 'info',
        targetType: 'organization',
        targetId: req.params.organizationId,
        metadata: { mandapamName: snap.data().mandapamName, reason },
      }),
    ]);

    res.json({ success: true, organization: (await ref.get()).data() });
  } catch (err) {
    next(err);
  }
});

// Nationwide Event Monitoring
router.get('/events', async (req, res, next) => {
  try {
    const snap = await db.collectionGroup('events').get();
    const events = [];
    for (const d of snap.docs) {
      const ev = d.data();
      const [orgSnap, sumSnap] = await Promise.all([
        paths.organization(ev.organizationId).get(),
        paths.eventStatsSummary(ev.organizationId, ev.eventId).get(),
      ]);
      events.push({
        ...ev,
        mandapamName: orgSnap.exists ? orgSnap.data().mandapamName : ev.organizationId,
        state: orgSnap.exists ? orgSnap.data().state : '',
        summary: sumSnap.exists ? sumSnap.data() : {},
      });
    }
    res.json({ success: true, events });
  } catch (err) {
    next(err);
  }
});

// Nationwide Razorpay Payments & Webhook Monitoring
router.get('/payments', async (_req, res, next) => {
  try {
    const [payRefSnap, webhookSnap] = await Promise.all([
      paths.razorpayPaymentReferences().limit(100).get(),
      paths.razorpayWebhookEvents().limit(100).get(),
    ]);
    res.json({
      success: true,
      payments: payRefSnap.docs.map((d) => d.data()),
      webhookEvents: webhookSnap.docs.map((d) => d.data()),
    });
  } catch (err) {
    next(err);
  }
});

// Nationwide Settlements Monitoring
router.get('/settlements', async (_req, res, next) => {
  try {
    const [trSnap, stSnap] = await Promise.all([
      db.collectionGroup('transfers').get(),
      db.collectionGroup('settlements').get(),
    ]);
    res.json({
      success: true,
      transfers: trSnap.docs.map((d) => d.data()),
      settlements: stSnap.docs.map((d) => d.data()),
    });
  } catch (err) {
    next(err);
  }
});

// Pricing Plans & Feature Flags Management
router.get('/pricing', async (_req, res, next) => {
  try {
    const [plansSnap, settingsSnap] = await Promise.all([
      paths.pricingPlans().get(),
      paths.platformSettingsGeneral().get(),
    ]);
    res.json({
      success: true,
      plans: plansSnap.docs.map((d) => d.data()),
      settings: settingsSnap.exists ? settingsSnap.data() : {},
    });
  } catch (err) {
    next(err);
  }
});

router.post('/pricing', async (req, res, next) => {
  try {
    const { planId, name, type = 'fixed_event', fixedFeePaise = 0, commissionBps = 0, description = '', features = [], active = true } = req.body || {};
    if (!name) throw badRequest('Plan name is required');
    const id = planId || generatePrefixedId('PLN', 4);
    const doc = {
      planId: id,
      name: String(name).trim(),
      type,
      fixedFeePaise: Math.max(0, Math.round(Number(fixedFeePaise || 0))),
      commissionBps: Math.max(0, Math.round(Number(commissionBps || 0))),
      description: String(description).trim(),
      features: Array.isArray(features) ? features : [],
      active: Boolean(active),
      updatedBy: req.user.uid,
      updatedAt: FieldValue.serverTimestamp(),
    };
    await paths.pricingPlan(id).set(doc, { merge: true });
    await writePlatformAuditLog({
      actorUid: req.user.uid,
      actorEmail: req.user.email,
      actorRole: 'super_admin',
      action: 'PRICING_PLAN_SAVED',
      targetType: 'pricingPlan',
      targetId: id,
      metadata: { name: doc.name, fixedFeePaise: doc.fixedFeePaise, commissionBps: doc.commissionBps },
    });
    res.json({ success: true, plan: doc });
  } catch (err) {
    next(err);
  }
});

router.patch('/settings', async (req, res, next) => {
  try {
    const { featureFlags, announcements, defaultCommissionBps } = req.body || {};
    const patch = { updatedBy: req.user.uid, updatedAt: FieldValue.serverTimestamp() };
    if (featureFlags) patch.featureFlags = featureFlags;
    if (announcements) patch.announcements = announcements;
    if (defaultCommissionBps !== undefined) patch.defaultCommissionBps = Number(defaultCommissionBps);

    await paths.platformSettingsGeneral().set(patch, { merge: true });
    res.json({ success: true, settings: (await paths.platformSettingsGeneral().get()).data() });
  } catch (err) {
    next(err);
  }
});

// Support Tickets Queue
router.get('/support', async (_req, res, next) => {
  try {
    const snap = await paths.supportTickets().get();
    const tickets = snap.docs
      .map((d) => d.data())
      .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    res.json({ success: true, tickets });
  } catch (err) {
    next(err);
  }
});

router.patch('/support/:ticketId', async (req, res, next) => {
  try {
    const { status, reply } = req.body || {};
    const ref = paths.supportTicket(req.params.ticketId);
    const snap = await ref.get();
    if (!snap.exists) throw notFound('Ticket not found');
    const existing = snap.data();

    const patch = { updatedAt: FieldValue.serverTimestamp() };
    if (status && ['open', 'in_progress', 'resolved', 'closed'].includes(status)) patch.status = status;
    if (reply) {
      patch.replies = [
        ...(existing.replies || []),
        {
          replyId: generatePrefixedId('RPL', 4),
          authorUid: req.user.uid,
          authorEmail: req.user.email,
          authorRole: 'super_admin',
          message: String(reply).trim(),
          createdAt: new Date().toISOString(),
        },
      ];
    }

    await ref.set(patch, { merge: true });
    res.json({ success: true, ticket: (await ref.get()).data() });
  } catch (err) {
    next(err);
  }
});

// Platform Audit Logs
router.get('/audit-logs', async (_req, res, next) => {
  try {
    const snap = await paths.platformAuditLogs().get();
    const logs = snap.docs
      .map((d) => d.data())
      .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    res.json({ success: true, logs: logs.slice(0, 200) });
  } catch (err) {
    next(err);
  }
});

// ============================================================================
// Super Admin Finance, Platform Settlement Account & 60:40 Governance (Section 3, 4, 17)
// ============================================================================

// GET /api/admin/finance/platform-account — Masked Innovation Hacks settlement bank metadata
router.get('/finance/platform-account', async (_req, res, next) => {
  try {
    const account = await getPlatformSettlementAccount();
    res.json({ success: true, platformAccount: account, capabilities: getProviderCapabilities() });
  } catch (err) {
    next(err);
  }
});

// PUT /api/admin/finance/platform-account — Requires Super Admin password reauthentication & audit logging
router.put('/finance/platform-account', async (req, res, next) => {
  try {
    const { reauthPassword, ...payload } = req.body || {};
    const adminSnap = await paths.user(req.user.uid).get();
    const adminUser = adminSnap.exists ? adminSnap.data() : null;

    // Require explicit password reauthentication before mutating platform bank account configuration
    if (!adminUser?.passwordHash) {
      throw unauthorized(
        'Reauthentication requires a password-protected Super Admin account. Set a password before changing the platform settlement account.',
        'REAUTH_REQUIRED'
      );
    }
    if (!reauthPassword || !verifyPassword(String(reauthPassword), adminUser.passwordHash)) {
      throw unauthorized(
        'Super Admin password reauthentication failed. Confirm your current password to update the platform settlement account.',
        'REAUTH_REQUIRED'
      );
    }

    const saved = await savePlatformSettlementAccount({ payload, actor: req.user });
    res.json({ success: true, platformAccount: saved });
  } catch (err) {
    next(err);
  }
});

// GET /api/admin/finance/config — Versioned ₹400 / 60:40 / operational cost config
router.get('/finance/config', async (_req, res, next) => {
  try {
    const snap = await paths.platformSettingsFinance().get();
    const config = await getEffectiveFinanceConfig();
    const history = snap.exists && Array.isArray(snap.data().history) ? snap.data().history : [];
    res.json({ success: true, config, history, capabilities: getProviderCapabilities() });
  } catch (err) {
    next(err);
  }
});

// PUT /api/admin/finance/config — Save new version of finance config (never mutates historical event snapshots)
router.put('/finance/config', async (req, res, next) => {
  try {
    const config = await saveVersionedFinanceConfig({ updates: req.body || {}, actor: req.user });
    res.json({ success: true, config });
  } catch (err) {
    next(err);
  }
});

// POST /api/admin/organizations/:organizationId/payout-account/verify — Verify / Restrict / Disable Mandapam bank
router.post('/organizations/:organizationId/payout-account/verify', async (req, res, next) => {
  try {
    const { status, providerLinkedAccountId = null, verificationNotes = '' } = req.body || {};
    const payoutAccount = await verifyMandapamLinkedAccount({
      organizationId: req.params.organizationId,
      status,
      providerLinkedAccountId,
      verificationNotes,
      actor: { ...req.user, role: 'super_admin' },
    });
    res.json({ success: true, payoutAccount });
  } catch (err) {
    next(err);
  }
});

// GET /api/admin/finance/overview — Nationwide Service Charges, 60:40 Commissions, Payouts & Reconciliation
router.get('/finance/overview', async (_req, res, next) => {
  try {
    const [scSnap, comSnap, payoutSnap, recSnap, orgsSnap, financeConfig, platformAccount] = await Promise.all([
      paths.serviceChargePayments().get(),
      paths.commissionLedger().get(),
      paths.payouts().get(),
      paths.reconciliationReports().get(),
      paths.organizations().get(),
      getEffectiveFinanceConfig(),
      getPlatformSettlementAccount(),
    ]);

    const serviceCharges = scSnap.docs
      .map((d) => d.data())
      .sort((a, b) => String(b.createdAtIso || '').localeCompare(String(a.createdAtIso || '')));
    const commissions = comSnap.docs
      .map((d) => d.data())
      .sort((a, b) => String(b.createdAtIso || '').localeCompare(String(a.createdAtIso || '')));
    const payouts = payoutSnap.docs
      .map((d) => d.data())
      .sort((a, b) => String(b.createdAtIso || '').localeCompare(String(a.createdAtIso || '')));
    const reconciliations = recSnap.docs
      .map((d) => d.data())
      .sort((a, b) => String(b.createdAtIso || '').localeCompare(String(a.createdAtIso || '')));
    const orgs = orgsSnap.docs.map((d) => d.data());

    const paidServiceCharges = serviceCharges.filter((s) => s.paymentStatus === 'paid' || s.paymentStatus === 'captured');
    const grossServiceChargePaise = paidServiceCharges.reduce((acc, s) => acc + Number(s.amountInPaise || 0), 0);
    const innovationHacksNetSharePaise = commissions.reduce((acc, c) => acc + Number(c.innovationHacksSharePaise || 0), 0);
    const mandapamOwnerNetSharePaise = commissions.reduce((acc, c) => acc + Number(c.mandapamOwnerSharePaise || 0), 0);
    const failedCommissionTransfers = commissions.filter((c) => c.mandapamTransferStatus === 'failed');
    const failedClientPayouts = payouts.filter((p) => p.settlementStatus === 'failed');
    const manualReviewCommissions = commissions.filter((c) => c.requiresManualReview);

    res.json({
      success: true,
      summary: {
        paidServiceChargeCount: paidServiceCharges.length,
        grossServiceChargePaise,
        innovationHacksNetSharePaise,
        mandapamOwnerNetSharePaise,
        totalClientPayoutsCount: payouts.length,
        failedCommissionTransfersCount: failedCommissionTransfers.length,
        failedClientPayoutsCount: failedClientPayouts.length,
        manualReviewCount: manualReviewCommissions.length,
        pendingBankVerificationsCount: orgs.filter(
          (o) => (o.payoutAccount?.verificationStatus || o.payoutBankStatus) === 'verification_pending'
        ).length,
      },
      capabilities: getProviderCapabilities(),
      financeConfig,
      platformAccount,
      mandapamBankQueue: orgs.map((o) => ({
        organizationId: o.organizationId,
        mandapamName: o.mandapamName,
        ownerName: o.ownerName,
        state: o.state,
        district: o.district,
        orgStatus: o.status,
        payoutBankStatus: o.payoutAccount?.verificationStatus || o.payoutBankStatus || 'not_configured',
        payoutAccount: o.payoutAccount || null,
      })),
      serviceCharges: serviceCharges.slice(0, 100),
      commissions: commissions.slice(0, 100),
      payouts: payouts.slice(0, 100),
      reconciliations: reconciliations.slice(0, 50),
    });
  } catch (err) {
    next(err);
  }
});

export default router;
