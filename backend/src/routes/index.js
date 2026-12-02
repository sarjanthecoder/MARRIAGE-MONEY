import express from 'express';
import paths from '../services/firestore/paths.js';
import { dbMode } from '../config/firebase.js';
import { getRazorpayCapabilityStatus } from '../services/razorpay/client.js';

import authRoutes from './auth.js';
import organizationRoutes from './organizations.js';
import eventRoutes from './events.js';
import publicEventRoutes from './publicEvents.js';
import contributionRoutes from './contributions.js';
import paymentRoutes from './payments.js';
import webhookRoutes from './webhooks.js';
import beneficiaryRoutes from './beneficiaries.js';
import settlementRoutes from './settlements.js';
import kioskRoutes from './kiosks.js';
import receiptRoutes from './receipts.js';
import reportRoutes from './reports.js';
import familyLedgerRoutes from './familyLedger.js';
import supportRoutes from './support.js';
import adminRoutes from './admin.js';
import financeRoutes from './finance.js';
import razorpayStandardRoutes from './razorpayStandard.js';

const router = express.Router();

router.get('/health', (_req, res) => {
  res.json({
    success: true,
    service: 'MandapamPro Express API',
    vendor: 'Innovation Hacks',
    dbMode,
    razorpay: getRazorpayCapabilityStatus(),
    serverTime: new Date().toISOString(),
  });
});

// Active Pricing Plans readable by signed-in owners during Event Creation Wizard
router.get('/pricing-plans', async (_req, res, next) => {
  try {
    const snap = await paths.pricingPlans().get();
    const plans = snap.docs
      .map((d) => d.data())
      .filter((p) => p.active !== false)
      .sort((a, b) => Number(a.fixedFeePaise || 0) - Number(b.fixedFeePaise || 0));
    res.json({ success: true, plans });
  } catch (err) {
    next(err);
  }
});

router.use('/auth', authRoutes);
router.use('/organizations', organizationRoutes);
router.use('/events', eventRoutes);
router.use('/public', publicEventRoutes);
router.use('/contributions', contributionRoutes);
router.use('/payments', paymentRoutes);
router.use('/webhooks', webhookRoutes);
router.use('/beneficiaries', beneficiaryRoutes);
router.use('/', settlementRoutes); // Mounts /transfers/create, /settlements/:eventId, /refunds/create
router.use('/kiosks', kioskRoutes);
router.use('/receipts', receiptRoutes);
router.use('/reports', reportRoutes);
router.use('/family-ledger', familyLedgerRoutes);
router.use('/support', supportRoutes);
router.use('/admin', adminRoutes);
router.use('/finance', financeRoutes);
router.use('/', razorpayStandardRoutes); // Mounts /api/create-order & /api/verify-payment

export default router;
