import express from 'express';
import paths from '../services/firestore/paths.js';
import { authenticate } from '../middleware/auth.js';
import { requireOrgAccess } from '../middleware/authorize.js';
import { generateEventPdfBuffer } from '../services/pdfService.js';
import { generateEventExcelBuffer, generateContributionsCsv } from '../services/excelService.js';
import { computeEventSettlementOverview } from '../services/razorpay/settlements.js';
import { notFound } from '../utils/errors.js';

const router = express.Router();

async function loadEventReportBundle(organizationId, eventId) {
  const [evSnap, sumSnap, contribSnap, expSnap, settlementOverview] = await Promise.all([
    paths.event(organizationId, eventId).get(),
    paths.eventStatsSummary(organizationId, eventId).get(),
    paths.contributions(organizationId, eventId).orderBy('serialNumber', 'asc').get(),
    paths.expenses(organizationId, eventId).get(),
    computeEventSettlementOverview(organizationId, eventId),
  ]);

  if (!evSnap.exists) throw notFound('Event not found');

  return {
    event: evSnap.data(),
    summary: sumSnap.exists ? sumSnap.data() : {},
    contributions: contribSnap.docs.map((d) => d.data()),
    expenses: expSnap.docs.map((d) => d.data()),
    settlementOverview,
  };
}

// GET /api/reports/pdf/:eventId?type=detailed|traditional|cash_only|upi_only|gifts_only|expenses&lang=en|ta|bilingual
router.get(
  '/pdf/:eventId',
  authenticate,
  requireOrgAccess({ roles: ['owner', 'operator'], checkEventAssignment: true }),
  async (req, res, next) => {
    try {
      const reportType = String(req.query.type || 'detailed');
      const language = String(req.query.lang || 'en');
      const bundle = await loadEventReportBundle(req.organizationId, req.params.eventId);

      const pdfBuffer = await generateEventPdfBuffer({
        organization: req.organization,
        ...bundle,
        reportType,
        language,
      });

      const safeName = `${bundle.event.eventId}_${reportType}_${language}.pdf`;
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
      res.setHeader('Content-Length', pdfBuffer.length);
      res.send(pdfBuffer);
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/reports/excel/:eventId — Multi-sheet ExcelJS workbook
router.get(
  '/excel/:eventId',
  authenticate,
  requireOrgAccess({ roles: ['owner', 'operator'], checkEventAssignment: true }),
  async (req, res, next) => {
    try {
      const bundle = await loadEventReportBundle(req.organizationId, req.params.eventId);
      const buffer = await generateEventExcelBuffer({
        organization: req.organization,
        ...bundle,
      });

      const safeName = `${bundle.event.eventId}_report.xlsx`;
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
      res.send(Buffer.from(buffer));
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/reports/csv/:eventId — Flat CSV export
router.get(
  '/csv/:eventId',
  authenticate,
  requireOrgAccess({ roles: ['owner', 'operator'], checkEventAssignment: true }),
  async (req, res, next) => {
    try {
      const bundle = await loadEventReportBundle(req.organizationId, req.params.eventId);
      const csv = generateContributionsCsv(bundle.contributions);
      const safeName = `${bundle.event.eventId}_contributions.csv`;
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
      res.send('\uFEFF' + csv); // UTF-8 BOM for Tamil Excel opening
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/reports/summary/period — Monthly & Annual organization report aggregation
router.get('/summary/period', authenticate, requireOrgAccess({ roles: ['owner'] }), async (req, res, next) => {
  try {
    const year = Number(req.query.year || new Date().getFullYear());
    const eventsSnap = await paths.events(req.organizationId).get();
    const events = eventsSnap.docs.map((d) => d.data());

    const months = Array.from({ length: 12 }, (_, idx) => ({
      monthIndex: idx + 1,
      month: new Date(year, idx, 1).toLocaleDateString('en-IN', { month: 'short' }),
      eventCount: 0,
      cashPaise: 0,
      verifiedUpiPaise: 0,
      externalUpiPaise: 0,
      giftItems: 0,
      expensesPaise: 0,
    }));

    for (const ev of events) {
      const dt = new Date(ev.eventDate || ev.startAt || Date.now());
      if (dt.getFullYear() !== year) continue;
      const m = months[dt.getMonth()];
      const sSnap = await paths.eventStatsSummary(req.organizationId, ev.eventId).get();
      const s = sSnap.exists ? sSnap.data() : {};
      m.eventCount += 1;
      m.cashPaise += Number(s.totalCashPaise || 0);
      m.verifiedUpiPaise += Number(s.totalVerifiedUpiPaise || 0);
      m.externalUpiPaise += Number(s.totalExternalUpiPaise || 0);
      m.giftItems += Number(s.totalGiftItems || 0);
      m.expensesPaise += Number(s.sponsoredExpensesPaise || 0);
    }

    res.json({ success: true, year, months });
  } catch (err) {
    next(err);
  }
});

export default router;
