import express from 'express';
import { FieldValue } from '../config/firebase.js';
import env from '../config/env.js';
import paths from '../services/firestore/paths.js';
import { authenticate } from '../middleware/auth.js';
import { requireOrgAccess } from '../middleware/authorize.js';
import { buildReceiptPayload, dispatchPrintJobToBridge } from '../services/receiptService.js';
import { writeOrgAuditLog } from '../services/firestore/audit.js';
import { generatePrefixedId } from '../utils/tokens.js';
import { badRequest, notFound } from '../utils/errors.js';

const router = express.Router();

// POST /api/receipts/print — Queue and dispatch an automatic/manual thermal receipt print job
router.post(
  '/print',
  authenticate,
  requireOrgAccess({ roles: ['owner', 'operator'], checkEventAssignment: true }),
  async (req, res, next) => {
    try {
      const { eventId, receiptId, paperWidthMm = 80, language, bridgeUrl } = req.body || {};
      if (!eventId || !receiptId) throw badRequest('eventId and receiptId are required');
      const orgId = req.organizationId;

      const receiptSnap = await paths.receipt(orgId, eventId, receiptId).get();
      if (!receiptSnap.exists) throw notFound('Receipt not found');
      const receipt = receiptSnap.data();

      const eventSnap = await paths.event(orgId, eventId).get();
      const event = eventSnap.exists ? eventSnap.data() : { eventName: 'Event' };

      const jobId = generatePrefixedId('PRJ');
      const payload = buildReceiptPayload({
        mandapamName: req.organization.mandapamName,
        eventName: event.eventName,
        eventDate: event.eventDate,
        receiptNumber: receipt.receiptNumber,
        serialNumber: receipt.serialNumber,
        guestName: receipt.guestName,
        nativePlace: receipt.nativePlace,
        cashAmountPaise: receipt.cashAmountPaise,
        onlineAmountPaise: receipt.onlineAmountPaise,
        externalUpiAmountPaise: receipt.externalUpiAmountPaise,
        gifts: receipt.gifts,
        paymentStatus: receipt.paymentStatus,
        providerReference: receipt.providerReference,
        language: language || receipt.language || 'en',
        isDuplicate: false,
        paperWidthMm,
      });

      const printJob = {
        jobId,
        organizationId: orgId,
        eventId,
        receiptId,
        receiptNumber: receipt.receiptNumber,
        contributionId: receipt.contributionId,
        isDuplicate: false,
        status: 'queued',
        attempts: 0,
        requestedBy: req.user.uid,
        payload,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      };

      await paths.printJob(orgId, eventId, jobId).set(printJob);
      await paths.receipt(orgId, eventId, receiptId).set(
        { printCount: FieldValue.increment(1), updatedAt: FieldValue.serverTimestamp() },
        { merge: true }
      );

      const bridgeResult = await dispatchPrintJobToBridge(orgId, eventId, printJob, {
        bridgeUrlOverride: bridgeUrl || req.organization?.printerConfig?.bridgeUrl,
      });

      res.status(201).json({
        success: true,
        printJob: (await paths.printJob(orgId, eventId, jobId).get()).data(),
        bridgeResult,
      });
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/receipts/reprint — Authorized reprint strictly marked as DUPLICATE COPY
router.post(
  '/reprint',
  authenticate,
  requireOrgAccess({ roles: ['owner', 'operator'], checkEventAssignment: true }),
  async (req, res, next) => {
    try {
      const { eventId, receiptId, reason = 'Guest requested copy', paperWidthMm = 80, language, bridgeUrl } = req.body || {};
      if (!eventId || !receiptId) throw badRequest('eventId and receiptId are required');
      const orgId = req.organizationId;

      const receiptSnap = await paths.receipt(orgId, eventId, receiptId).get();
      if (!receiptSnap.exists) throw notFound('Receipt not found');
      const receipt = receiptSnap.data();

      const eventSnap = await paths.event(orgId, eventId).get();
      const event = eventSnap.exists ? eventSnap.data() : { eventName: 'Event' };

      const jobId = generatePrefixedId('PRJ');
      const payload = buildReceiptPayload({
        mandapamName: req.organization.mandapamName,
        eventName: event.eventName,
        eventDate: event.eventDate,
        receiptNumber: receipt.receiptNumber,
        serialNumber: receipt.serialNumber,
        guestName: receipt.guestName,
        nativePlace: receipt.nativePlace,
        cashAmountPaise: receipt.cashAmountPaise,
        onlineAmountPaise: receipt.onlineAmountPaise,
        externalUpiAmountPaise: receipt.externalUpiAmountPaise,
        gifts: receipt.gifts,
        paymentStatus: receipt.paymentStatus,
        providerReference: receipt.providerReference,
        language: language || receipt.language || 'en',
        isDuplicate: true,
        paperWidthMm,
      });

      const printJob = {
        jobId,
        organizationId: orgId,
        eventId,
        receiptId,
        receiptNumber: receipt.receiptNumber,
        contributionId: receipt.contributionId,
        isDuplicate: true,
        reprintReason: reason,
        status: 'queued',
        attempts: 0,
        requestedBy: req.user.uid,
        payload,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      };

      await paths.printJob(orgId, eventId, jobId).set(printJob);
      await paths.receipt(orgId, eventId, receiptId).set(
        { printCount: FieldValue.increment(1), lastReprintedAt: FieldValue.serverTimestamp() },
        { merge: true }
      );

      await writeOrgAuditLog(orgId, {
        actorUid: req.user.uid,
        actorEmail: req.user.email,
        actorRole: req.membership.role,
        action: 'RECEIPT_REPRINTED',
        targetType: 'receipt',
        targetId: receiptId,
        metadata: { eventId, receiptNumber: receipt.receiptNumber, reason, jobId },
      });

      const bridgeResult = await dispatchPrintJobToBridge(orgId, eventId, printJob, {
        bridgeUrlOverride: bridgeUrl || req.organization?.printerConfig?.bridgeUrl,
      });

      res.status(201).json({
        success: true,
        printJob: (await paths.printJob(orgId, eventId, jobId).get()).data(),
        bridgeResult,
      });
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/receipts/jobs/:eventId — Print queue & print history
router.get(
  '/jobs/:eventId',
  authenticate,
  requireOrgAccess({ roles: ['owner', 'operator'], checkEventAssignment: true }),
  async (req, res, next) => {
    try {
      const snap = await paths.printJobs(req.organizationId, req.params.eventId).get();
      const jobs = snap.docs
        .map((d) => d.data())
        .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
      res.json({ success: true, printJobs: jobs });
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/receipts/retry/:eventId/:jobId — Retry a failed thermal print job
router.post(
  '/retry/:eventId/:jobId',
  authenticate,
  requireOrgAccess({ roles: ['owner', 'operator'], checkEventAssignment: true }),
  async (req, res, next) => {
    try {
      const { eventId, jobId } = req.params;
      const snap = await paths.printJob(req.organizationId, eventId, jobId).get();
      if (!snap.exists) throw notFound('Print job not found');
      const bridgeResult = await dispatchPrintJobToBridge(req.organizationId, eventId, snap.data());
      res.json({
        success: true,
        printJob: (await paths.printJob(req.organizationId, eventId, jobId).get()).data(),
        bridgeResult,
      });
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/receipts/printer-test — Checks connection to the local ESC/POS thermal printer bridge
router.post('/printer-test', authenticate, requireOrgAccess({ roles: ['owner', 'operator'] }), async (req, res) => {
  const url = (req.body?.bridgeUrl || req.organization?.printerConfig?.bridgeUrl || env.printerBridge.url).replace(/\/$/, '');
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    const resp = await fetch(`${url}/test`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Bridge-Token': env.printerBridge.token,
      },
      body: JSON.stringify({ mandapamName: req.organization.mandapamName }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    const data = await resp.json().catch(() => ({}));
    return res.json({ success: resp.ok, connected: resp.ok, bridgeResponse: data });
  } catch (err) {
    return res.json({
      success: false,
      connected: false,
      error: `Local thermal printer bridge unreachable at ${url}. Run 'npm run dev:printer' on the counter PC.`,
      detail: err.message,
    });
  }
});

export default router;
