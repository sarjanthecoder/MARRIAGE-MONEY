import express from 'express';
import { FieldValue } from '../config/firebase.js';
import paths from '../services/firestore/paths.js';
import { authenticate } from '../middleware/auth.js';
import { requireOrgAccess } from '../middleware/authorize.js';
import { writeOrgAuditLog } from '../services/firestore/audit.js';
import { generatePrefixedId } from '../utils/tokens.js';
import { normalizeText } from '../utils/mask.js';
import { badRequest, notFound } from '../utils/errors.js';

const router = express.Router();

// Consent-based Lifetime Family Ledger (Section 23)
// NEVER automatically merges people based solely on matching name + nativePlace!
// Each family profile requires explicit consent and unique familyLedgerId.

router.get('/', authenticate, requireOrgAccess({ roles: ['owner', 'operator'] }), async (req, res, next) => {
  try {
    const q = normalizeText(req.query.search || '');
    const snap = await paths.familyLedgers(req.organizationId).get();
    let ledgers = snap.docs.map((d) => d.data());
    if (q) {
      ledgers = ledgers.filter(
        (l) =>
          normalizeText(l.familyHeadName).includes(q) ||
          normalizeText(l.nativePlace).includes(q) ||
          String(l.familyCode || '').toLowerCase().includes(q)
      );
    }
    res.json({ success: true, ledgers });
  } catch (err) {
    next(err);
  }
});

router.post('/', authenticate, requireOrgAccess({ roles: ['owner', 'operator'] }), async (req, res, next) => {
  try {
    const { familyHeadName, nativePlace, phone = '', consentGranted = false, notes = '' } = req.body || {};
    if (!familyHeadName || !nativePlace) {
      throw badRequest('familyHeadName and nativePlace are required');
    }
    if (!consentGranted) {
      throw badRequest('Explicit family consent is required to create a Lifetime Family Ledger', 'CONSENT_REQUIRED');
    }

    const ledgerId = generatePrefixedId('FAM');
    const doc = {
      ledgerId,
      familyCode: ledgerId,
      organizationId: req.organizationId,
      familyHeadName: String(familyHeadName).trim(),
      nativePlace: String(nativePlace).trim(),
      phone: String(phone).trim(),
      consentGranted: true,
      consentGrantedAt: new Date().toISOString(),
      notes: String(notes).trim(),
      entries: [], // Explicit received & returned entries
      totalReceivedPaise: 0,
      totalReturnedPaise: 0,
      createdBy: req.user.uid,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    };

    await paths.familyLedgers(req.organizationId).doc(ledgerId).set(doc);
    await writeOrgAuditLog(req.organizationId, {
      actorUid: req.user.uid,
      actorEmail: req.user.email,
      actorRole: req.membership.role,
      action: 'FAMILY_LEDGER_CREATED',
      targetType: 'familyLedger',
      targetId: ledgerId,
    });

    res.status(201).json({ success: true, ledger: doc });
  } catch (err) {
    next(err);
  }
});

// Add received or returned contribution entry to an explicit family ledger
router.post('/:ledgerId/entries', authenticate, requireOrgAccess({ roles: ['owner', 'operator'] }), async (req, res, next) => {
  try {
    const {
      direction = 'received', // 'received' | 'returned'
      functionName,
      year,
      amountPaise = 0,
      giftsDescription = '',
      counterpartyName = '',
      counterpartyPlace = '',
      notes = '',
    } = req.body || {};

    if (!['received', 'returned'].includes(direction)) {
      throw badRequest('direction must be received or returned');
    }
    if (!functionName) throw badRequest('functionName is required');

    const ref = paths.familyLedgers(req.organizationId).doc(req.params.ledgerId);
    const snap = await ref.get();
    if (!snap.exists) throw notFound('Family ledger not found');

    const ledger = snap.data();
    const entry = {
      entryId: generatePrefixedId('FLE'),
      direction,
      functionName: String(functionName).trim(),
      year: Number(year || new Date().getFullYear()),
      amountPaise: Math.max(0, Math.round(Number(amountPaise || 0))),
      giftsDescription: String(giftsDescription).trim(),
      counterpartyName: String(counterpartyName).trim(),
      counterpartyPlace: String(counterpartyPlace).trim(),
      notes: String(notes).trim(),
      recordedBy: req.user.uid,
      createdAt: new Date().toISOString(),
    };

    const nextEntries = [...(ledger.entries || []), entry];
    const totalReceivedPaise = nextEntries
      .filter((e) => e.direction === 'received')
      .reduce((acc, e) => acc + Number(e.amountPaise || 0), 0);
    const totalReturnedPaise = nextEntries
      .filter((e) => e.direction === 'returned')
      .reduce((acc, e) => acc + Number(e.amountPaise || 0), 0);

    await ref.update({
      entries: nextEntries,
      totalReceivedPaise,
      totalReturnedPaise,
      updatedAt: FieldValue.serverTimestamp(),
    });

    res.status(201).json({ success: true, entry, ledger: (await ref.get()).data() });
  } catch (err) {
    next(err);
  }
});

export default router;
