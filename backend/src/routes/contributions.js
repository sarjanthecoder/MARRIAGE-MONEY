import express from 'express';
import { db, FieldValue } from '../config/firebase.js';
import paths from '../services/firestore/paths.js';
import { authenticate } from '../middleware/auth.js';
import { requireOrgAccess } from '../middleware/authorize.js';
import { validateBody } from '../middleware/validate.js';
import { cashContributionSchema, adjustmentSchema } from '../utils/validation.js';
import { summarizeGifts } from '../services/firestore/transactions.js';
import { createReceiptAndPrintJobInTx, dispatchPrintJobToBridge } from '../services/receiptService.js';
import { writeOrgAuditLog } from '../services/firestore/audit.js';
import { normalizeText } from '../utils/mask.js';
import { formatReceiptNumber, generatePrefixedId, generateSecureToken, hashToken, generateUniqueMemberId, formatISTDateAndTime } from '../utils/tokens.js';
import { badRequest, forbidden, notFound } from '../utils/errors.js';
import { recordDirectUpiMoi, confirmDirectUpiMoi } from '../services/finance/directUpiService.js';

const router = express.Router();

async function recordManualContribution(req, data, { requireGifts = false } = {}) {
  const orgId = req.organizationId;
  const { eventId } = data;

  const eventSnap = await paths.event(orgId, eventId).get();
  if (!eventSnap.exists) throw notFound('Event not found');
  const event = eventSnap.data();

  // Prevent unauthorized manual entries after event closure (owner override allowed only if active/scheduled/paused)
  if (['ended', 'cancelled', 'archived'].includes(event.status)) {
    throw forbidden('Event is closed. New manual contribution entries are disabled.', 'EVENT_CLOSED');
  }

  if (data.cashAmountPaise > 0 && !data.cashConfirmedReceived) {
    throw badRequest(
      'Operator must explicitly confirm cash was physically received.',
      'CASH_CONFIRMATION_REQUIRED'
    );
  }

  if (requireGifts && (!data.gifts || data.gifts.length === 0)) {
    throw badRequest('At least one gift item is required', 'GIFTS_REQUIRED');
  }

  if (
    data.cashAmountPaise === 0 &&
    data.externalUpiAmountPaise === 0 &&
    (!data.gifts || data.gifts.length === 0) &&
    !data.expenseSponsorship
  ) {
    throw badRequest('Enter a cash amount, external UPI amount, gift item, or expense sponsorship');
  }

  // Duplicate prevention for offline sync / idempotency using clientEntryId
  const contributionId = data.clientEntryId
    ? `CNT-${hashToken(`${orgId}:${eventId}:${data.clientEntryId}`).slice(0, 16).toUpperCase()}`
    : generatePrefixedId('CNT');

  const { totalGiftItems, estimatedGiftValuePaise } = summarizeGifts(data.gifts || []);
  const sponsoredPaise = data.expenseSponsorship ? Number(data.expenseSponsorship.amountPaise || 0) : 0;

  const txResult = await db.runTransaction(async (tx) => {
    const contribRef = paths.contribution(orgId, eventId, contributionId);
    const existingSnap = await tx.get(contribRef);
    if (existingSnap.exists) {
      return { duplicate: true, contribution: existingSnap.data() };
    }

    const summaryRef = paths.eventStatsSummary(orgId, eventId);
    const summarySnap = await tx.get(summaryRef);
    const currentSummary = summarySnap.exists ? summarySnap.data() : { lastSerialNumber: 0 };
    const serialNumber = Number(currentSummary.lastSerialNumber || 0) + 1;
    const uniqueMemberId = generateUniqueMemberId(serialNumber);
    const { paymentDate, paymentTimestamp, paymentTimestampDisplay } = formatISTDateAndTime();
    const receiptId = generatePrefixedId('RCT');
    const receiptNumber = formatReceiptNumber(serialNumber);
    const publicReceiptToken = generateSecureToken(20);
    const publicReceiptTokenHash = hashToken(publicReceiptToken);
    const utrNumber =
      data.externalUpiAmountPaise > 0
        ? (data.externalUpiReference || `UPI-${receiptNumber}`)
        : data.cashAmountPaise > 0
        ? `CASH-${receiptNumber}`
        : `GIFT-${receiptNumber}`;

    const contributionDoc = {
      contributionId,
      uniqueMemberId,
      clientEntryId: data.clientEntryId || null,
      organizationId: orgId,
      eventId,
      eventName: event.eventName,
      serialNumber,
      receiptId,
      receiptNumber,
      publicReceiptToken,
      guestName: data.guestName,
      normalizedGuestName: normalizeText(data.guestName),
      nativePlace: data.nativePlace,
      normalizedNativePlace: normalizeText(data.nativePlace),
      guestPhone: data.guestPhone || '',
      relationship: data.relationship || '',
      contributionType: data.contributionType,
      cashAmountPaise: Number(data.cashAmountPaise || 0),
      onlineAmountPaise: 0, // Strictly Razorpay-verified only! Never mixed with external UPI!
      externalUpiAmountPaise: Number(data.externalUpiAmountPaise || 0),
      externalUpiReference: data.externalUpiReference || '',
      utrNumber,
      paymentDate,
      paymentTimestamp,
      paymentTimestampDisplay,
      cashConfirmedReceived: Boolean(data.cashConfirmedReceived),
      gifts: data.gifts || [],
      totalGiftItems,
      estimatedGiftValuePaise,
      expenseSponsorship: data.expenseSponsorship || null,
      paymentStatus:
        data.cashAmountPaise > 0 || data.externalUpiAmountPaise > 0 ? 'confirmed' : 'recorded',
      razorpayOrderId: null,
      razorpayQrId: null,
      razorpayPaymentId: null,
      providerReference:
        data.externalUpiAmountPaise > 0
          ? `EXT-UPI:${data.externalUpiReference || 'MANUAL'}`
          : data.cashAmountPaise > 0
          ? 'CASH-CONFIRMED'
          : 'GIFT-RECORDED',
      notes: data.notes || '',
      source: data.source || 'operator_counter',
      recordedBy: req.user.uid,
      recordedByName: req.user.name || req.user.email,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    };

    tx.set(contribRef, contributionDoc);

    // If expense sponsorship is included, also index in expenses subcollection
    if (data.expenseSponsorship) {
      const expenseId = generatePrefixedId('EXP');
      tx.set(paths.expenses(orgId, eventId).doc(expenseId), {
        expenseId,
        organizationId: orgId,
        eventId,
        contributionId,
        sponsorName: data.guestName,
        nativePlace: data.nativePlace,
        category: data.expenseSponsorship.category,
        amountPaise: sponsoredPaise,
        paymentRecipient: data.expenseSponsorship.paymentRecipient,
        vendorName: data.expenseSponsorship.vendorName || '',
        notes: data.expenseSponsorship.notes || data.notes || '',
        recordedBy: req.user.uid,
        createdAt: FieldValue.serverTimestamp(),
      });
    }

    tx.set(
      summaryRef,
      {
        lastSerialNumber: serialNumber,
        totalContributionEntries: FieldValue.increment(1),
        totalCashPaise: FieldValue.increment(Number(data.cashAmountPaise || 0)),
        totalExternalUpiPaise: FieldValue.increment(Number(data.externalUpiAmountPaise || 0)),
        totalGiftItems: FieldValue.increment(totalGiftItems),
        estimatedGiftValuePaise: FieldValue.increment(estimatedGiftValuePaise),
        sponsoredExpensesPaise: FieldValue.increment(sponsoredPaise),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

    tx.set(paths.publicReceiptToken(publicReceiptTokenHash), {
      tokenHash: publicReceiptTokenHash,
      organizationId: orgId,
      eventId,
      contributionId,
      receiptId,
      createdAt: FieldValue.serverTimestamp(),
    });

    const shouldAutoPrint =
      data.autoPrint !== false && event.contributionSettings?.autoReceiptPrinting !== false;

    const { receiptDoc, printJob } = createReceiptAndPrintJobInTx(tx, {
      organizationId: orgId,
      eventId,
      mandapamName: req.organization.mandapamName,
      eventName: event.eventName,
      eventDate: event.eventDate,
      receiptId,
      receiptNumber,
      serialNumber,
      uniqueMemberId,
      utrNumber,
      paymentDate,
      paymentTimestamp,
      paymentTimestampDisplay,
      contributionId,
      guestName: data.guestName,
      nativePlace: data.nativePlace,
      cashAmountPaise: Number(data.cashAmountPaise || 0),
      onlineAmountPaise: 0,
      externalUpiAmountPaise: Number(data.externalUpiAmountPaise || 0),
      gifts: data.gifts || [],
      paymentStatus: 'CONFIRMED',
      providerReference: utrNumber,
      language: data.language || req.organization.preferredLanguage || 'en',
      autoPrint: shouldAutoPrint,
    });

    return { duplicate: false, contribution: contributionDoc, receipt: receiptDoc, printJob };
  });

  if (!txResult.duplicate) {
    await writeOrgAuditLog(orgId, {
      actorUid: req.user.uid,
      actorEmail: req.user.email,
      actorRole: req.membership.role,
      action: 'MANUAL_CONTRIBUTION_RECORDED',
      targetType: 'contribution',
      targetId: txResult.contribution.contributionId,
      metadata: {
        eventId,
        serialNumber: txResult.contribution.serialNumber,
        cashAmountPaise: data.cashAmountPaise,
        externalUpiAmountPaise: data.externalUpiAmountPaise,
        giftCount: totalGiftItems,
        source: data.source,
      },
    });

    if (txResult.printJob) {
      dispatchPrintJobToBridge(orgId, eventId, txResult.printJob).catch(() => {});
    }
  }

  return txResult;
}

// POST /api/contributions/cash — Confirmed cash / cash+gifts / external UPI / expense sponsorship
router.post(
  '/cash',
  authenticate,
  requireOrgAccess({ roles: ['owner', 'operator'], checkEventAssignment: true }),
  validateBody(cashContributionSchema),
  async (req, res, next) => {
    try {
      const result = await recordManualContribution(req, req.validatedBody);
      res.status(result.duplicate ? 200 : 201).json({ success: true, ...result });
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/contributions/gifts — Record Gifts & Seer Varisai (multi-item)
router.post(
  '/gifts',
  authenticate,
  requireOrgAccess({ roles: ['owner', 'operator'], checkEventAssignment: true }),
  validateBody(cashContributionSchema),
  async (req, res, next) => {
    try {
      const payload = {
        ...req.validatedBody,
        contributionType:
          req.validatedBody.cashAmountPaise > 0 ? 'cash_plus_gifts' : 'gifts_only',
      };
      const result = await recordManualContribution(req, payload, { requireGifts: true });
      res.status(result.duplicate ? 200 : 201).json({ success: true, ...result });
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/contributions/offline-sync — Batch sync IndexedDB queued entries with idempotent dedupe
router.post(
  '/offline-sync',
  authenticate,
  requireOrgAccess({ roles: ['owner', 'operator'] }),
  async (req, res, next) => {
    try {
      const { entries = [] } = req.body || {};
      if (!Array.isArray(entries) || entries.length === 0) {
        return res.json({ success: true, synced: [], failed: [] });
      }

      const synced = [];
      const failed = [];

      for (const raw of entries) {
        const parsed = cashContributionSchema.safeParse({
          ...raw,
          organizationId: req.organizationId,
          source: 'offline_sync',
        });
        if (!parsed.success) {
          failed.push({ clientEntryId: raw.clientEntryId, error: 'Validation failed' });
          continue;
        }
        try {
          const result = await recordManualContribution(req, parsed.data);
          synced.push({
            clientEntryId: raw.clientEntryId,
            contributionId: result.contribution.contributionId,
            serialNumber: result.contribution.serialNumber,
            duplicate: result.duplicate,
          });
        } catch (err) {
          failed.push({ clientEntryId: raw.clientEntryId, error: err.message });
        }
      }

      res.json({ success: true, synced, failed });
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/contributions/adjust — Immutable Financial Adjustment Record (never silently edit/delete verified records!)
router.post(
  '/adjust',
  authenticate,
  requireOrgAccess({ roles: ['owner'] }),
  validateBody(adjustmentSchema),
  async (req, res, next) => {
    try {
      const { eventId, contributionId, reason, cashDeltaPaise, externalUpiDeltaPaise, noteCorrection } =
        req.validatedBody;
      const orgId = req.organizationId;

      const adjustmentId = generatePrefixedId('ADJ');

      const result = await db.runTransaction(async (tx) => {
        const contribRef = paths.contribution(orgId, eventId, contributionId);
        const snap = await tx.get(contribRef);
        if (!snap.exists) throw notFound('Contribution record not found');
        const c = snap.data();

        // Verified Razorpay online payments cannot be manually altered via cash adjustment (use Refund API!)
        const nextCash = Number(c.cashAmountPaise || 0) + Number(cashDeltaPaise || 0);
        const nextExtUpi = Number(c.externalUpiAmountPaise || 0) + Number(externalUpiDeltaPaise || 0);
        if (nextCash < 0 || nextExtUpi < 0) {
          throw badRequest('Adjustment cannot reduce amount below zero');
        }

        const adjustmentDoc = {
          adjustmentId,
          organizationId: orgId,
          eventId,
          contributionId,
          reason,
          cashDeltaPaise,
          externalUpiDeltaPaise,
          noteCorrection,
          previousCashPaise: Number(c.cashAmountPaise || 0),
          newCashPaise: nextCash,
          previousExternalUpiPaise: Number(c.externalUpiAmountPaise || 0),
          newExternalUpiPaise: nextExtUpi,
          approvedBy: req.user.uid,
          approvedByEmail: req.user.email,
          createdAt: FieldValue.serverTimestamp(),
        };

        tx.set(paths.adjustments(orgId, eventId).doc(adjustmentId), adjustmentDoc);
        tx.update(contribRef, {
          cashAmountPaise: nextCash,
          externalUpiAmountPaise: nextExtUpi,
          hasAdjustments: true,
          lastAdjustmentId: adjustmentId,
          notes: noteCorrection ? `${c.notes ? `${c.notes} | ` : ''}Adj: ${noteCorrection}` : c.notes,
          updatedAt: FieldValue.serverTimestamp(),
        });

        tx.set(
          paths.eventStatsSummary(orgId, eventId),
          {
            totalCashPaise: FieldValue.increment(Number(cashDeltaPaise || 0)),
            totalExternalUpiPaise: FieldValue.increment(Number(externalUpiDeltaPaise || 0)),
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );

        return adjustmentDoc;
      });

      await writeOrgAuditLog(orgId, {
        actorUid: req.user.uid,
        actorEmail: req.user.email,
        actorRole: 'owner',
        action: 'CONTRIBUTION_ADJUSTMENT_RECORDED',
        targetType: 'contribution',
        targetId: contributionId,
        metadata: { eventId, adjustmentId, cashDeltaPaise, externalUpiDeltaPaise, reason },
      });

      res.status(201).json({ success: true, adjustment: result });
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/contributions/event/:eventId — Cursor-paginated, filterable event contributions
router.get(
  '/event/:eventId',
  authenticate,
  requireOrgAccess({ roles: ['owner', 'operator'], checkEventAssignment: true }),
  async (req, res, next) => {
    try {
      const orgId = req.organizationId;
      const { eventId } = req.params;
      const {
        limit = 25,
        cursor = '',
        search = '',
        nativePlace = '',
        mode = 'all',
        hasGifts = 'all',
        paymentStatus = 'all',
      } = req.query;

      const pageSize = Math.min(100, Math.max(1, Number(limit) || 25));

      let query = paths.contributions(orgId, eventId).orderBy('serialNumber', 'desc');
      if (cursor) {
        const cursorSnap = await paths.contribution(orgId, eventId, String(cursor)).get();
        if (cursorSnap.exists) {
          query = query.startAfter(cursorSnap);
        }
      }

      const snap = await query.get();
      let items = snap.docs.map((d) => d.data());

      if (search) {
        const q = normalizeText(search);
        items = items.filter(
          (c) =>
            normalizeText(c.guestName).includes(q) ||
            normalizeText(c.nativePlace).includes(q) ||
            String(c.receiptNumber || '').toLowerCase().includes(q) ||
            String(c.serialNumber || '') === q
        );
      }
      if (nativePlace && nativePlace !== 'all') {
        const np = normalizeText(nativePlace);
        items = items.filter((c) => normalizeText(c.nativePlace) === np);
      }
      if (mode === 'cash') items = items.filter((c) => Number(c.cashAmountPaise || 0) > 0);
      if (mode === 'upi') items = items.filter((c) => Number(c.onlineAmountPaise || 0) > 0);
      if (mode === 'external_upi') items = items.filter((c) => Number(c.externalUpiAmountPaise || 0) > 0);
      if (mode === 'gifts') items = items.filter((c) => Array.isArray(c.gifts) && c.gifts.length > 0);
      if (hasGifts === 'true') items = items.filter((c) => Array.isArray(c.gifts) && c.gifts.length > 0);
      if (paymentStatus && paymentStatus !== 'all') {
        items = items.filter((c) => c.paymentStatus === paymentStatus);
      }

      const pageItems = items.slice(0, pageSize);
      const nextCursor = items.length > pageSize ? pageItems[pageItems.length - 1]?.contributionId : null;

      res.json({
        success: true,
        contributions: pageItems,
        nextCursor,
        totalMatching: items.length,
      });
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/contributions/org-hub — Organization-wide contributions / gifts / expenses feed
router.get(
  '/org-hub',
  authenticate,
  requireOrgAccess({ roles: ['owner', 'operator'] }),
  async (req, res, next) => {
    try {
      const orgId = req.organizationId;
      const { type = 'all', limit = 60 } = req.query;
      const eventsSnap = await paths.events(orgId).get();
      const events = eventsSnap.docs.map((d) => d.data());

      const allContributions = [];
      const allExpenses = [];

      for (const ev of events) {
        const [cSnap, eSnap] = await Promise.all([
          paths.contributions(orgId, ev.eventId).limit(50).get(),
          paths.expenses(orgId, ev.eventId).limit(50).get(),
        ]);
        for (const d of cSnap.docs) {
          allContributions.push({ ...d.data(), eventName: ev.eventName, eventDate: ev.eventDate });
        }
        for (const d of eSnap.docs) {
          allExpenses.push({ ...d.data(), eventName: ev.eventName, eventDate: ev.eventDate });
        }
      }

      allContributions.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
      allExpenses.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));

      let filtered = allContributions;
      if (type === 'gifts') {
        filtered = allContributions.filter((c) => Array.isArray(c.gifts) && c.gifts.length > 0);
      }

      res.json({
        success: true,
        contributions: filtered.slice(0, Number(limit) || 60),
        expenses: allExpenses.slice(0, Number(limit) || 60),
      });
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/contributions/expenses — Standalone sponsored expense entry
router.post(
  '/expenses',
  authenticate,
  requireOrgAccess({ roles: ['owner', 'operator'], checkEventAssignment: true }),
  async (req, res, next) => {
    try {
      const {
        eventId,
        category,
        sponsorName,
        nativePlace = '',
        amountPaise,
        paymentRecipient = 'host',
        vendorName = '',
        notes = '',
      } = req.body || {};

      if (!eventId || !category || !sponsorName || !amountPaise || Number(amountPaise) <= 0) {
        throw badRequest('eventId, category, sponsorName, and positive amountPaise are required');
      }

      const orgId = req.organizationId;
      const evSnap = await paths.event(orgId, eventId).get();
      if (!evSnap.exists) throw notFound('Event not found');

      const expenseId = generatePrefixedId('EXP');
      const doc = {
        expenseId,
        organizationId: orgId,
        eventId,
        category,
        sponsorName: String(sponsorName).trim(),
        nativePlace: String(nativePlace).trim(),
        amountPaise: Math.round(Number(amountPaise)),
        paymentRecipient: paymentRecipient === 'vendor' ? 'vendor' : 'host',
        vendorName: String(vendorName).trim(),
        notes: String(notes).trim(),
        recordedBy: req.user.uid,
        createdAt: FieldValue.serverTimestamp(),
      };

      await db.runTransaction(async (tx) => {
        tx.set(paths.expenses(orgId, eventId).doc(expenseId), doc);
        tx.set(
          paths.eventStatsSummary(orgId, eventId),
          {
            sponsoredExpensesPaise: FieldValue.increment(doc.amountPaise),
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
      });

      res.status(201).json({ success: true, expense: doc });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/expenses/:eventId',
  authenticate,
  requireOrgAccess({ roles: ['owner', 'operator'], checkEventAssignment: true }),
  async (req, res, next) => {
    try {
      const snap = await paths.expenses(req.organizationId, req.params.eventId).get();
      const expenses = snap.docs.map((d) => d.data());
      res.json({ success: true, expenses });
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/contributions/direct-upi — Operator records Direct-to-Client UPI Moi (pending verification; zero commission)
router.post(
  '/direct-upi',
  authenticate,
  requireOrgAccess({ roles: ['owner', 'operator'], checkEventAssignment: true }),
  async (req, res, next) => {
    try {
      const { eventId, guestName, nativePlace, amountPaise, guestPhone, payerUpiRef } = req.body || {};
      if (!eventId) throw badRequest('eventId is required');
      const contribution = await recordDirectUpiMoi({
        organizationId: req.organizationId,
        eventId,
        guestName,
        nativePlace,
        amountPaise,
        guestPhone,
        payerUpiRef,
        source: 'operator_counter',
        actor: req.user,
      });
      res.status(201).json({
        success: true,
        contribution,
        note: 'Recorded as pending verification. It is excluded from totals and payout balance until confirmed against an actual receipt.',
      });
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/contributions/direct-upi/:contributionId/confirm — Authorized confirmation against actual receipt / UTR
router.post(
  '/direct-upi/:contributionId/confirm',
  authenticate,
  requireOrgAccess({ roles: ['owner'] }),
  async (req, res, next) => {
    try {
      const { eventId, bankReference, reject = false } = req.body || {};
      if (!eventId) throw badRequest('eventId is required');
      const result = await confirmDirectUpiMoi({
        organizationId: req.organizationId,
        eventId,
        contributionId: req.params.contributionId,
        bankReference,
        reject: Boolean(reject),
        actor: { ...req.user, role: req.membership.role },
      });
      res.json({ success: true, ...result });
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/contributions/direct-upi/pending/:eventId — pending Direct UPI queue
router.get(
  '/direct-upi/pending/:eventId',
  authenticate,
  requireOrgAccess({ roles: ['owner', 'operator'], checkEventAssignment: true }),
  async (req, res, next) => {
    try {
      const snap = await paths.contributions(req.organizationId, req.params.eventId).get();
      const pending = snap.docs
        .map((d) => d.data())
        .filter((c) => c.directUpiVerificationStatus === 'pending_verification');
      res.json({ success: true, pending });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
