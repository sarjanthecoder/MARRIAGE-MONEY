import { db, FieldValue } from '../../config/firebase.js';
import paths from '../firestore/paths.js';
import { writeOrgAuditLog } from '../firestore/audit.js';
import { normalizeText } from '../../utils/mask.js';
import {
  generatePrefixedId,
  formatReceiptNumber,
  generateUniqueMemberId,
  formatISTDateAndTime,
} from '../../utils/tokens.js';
import { badRequest, forbidden, notFound, conflict } from '../../utils/errors.js';

/**
 * Direct-to-Client UPI Moi (Section 7B).
 * - Money goes straight to the verified event client's UPI. Platform takes NO commission.
 * - Recorded as `pending_verification` and NEVER counted in totals / payout balance until an
 *   authorized user confirms it against an actual bank/UPI receipt.
 * - Never trusts frontend redirects, screenshots or UPI app responses as proof.
 */
export async function recordDirectUpiMoi({
  organizationId,
  eventId,
  guestName,
  nativePlace,
  amountPaise,
  guestPhone = '',
  payerUpiRef = '',
  source = 'guest_website',
  actor = null,
}) {
  const amount = Math.round(Number(amountPaise));
  if (!Number.isInteger(amount) || amount < 100) {
    throw badRequest('Amount must be at least ₹1', 'INVALID_AMOUNT');
  }
  if (!guestName || !String(guestName).trim() || !nativePlace || !String(nativePlace).trim()) {
    throw badRequest('Guest name and village/town are required', 'GUEST_DETAILS_REQUIRED');
  }

  const eventSnap = await paths.event(organizationId, eventId).get();
  if (!eventSnap.exists) throw notFound('Event not found', 'EVENT_NOT_FOUND');
  const event = eventSnap.data();
  if (['ended', 'cancelled', 'archived'].includes(event.status)) {
    throw forbidden('Event is closed. New Moi entries are disabled.', 'EVENT_CLOSED');
  }

  const contributionId = generatePrefixedId('CNT');
  const { paymentDate, paymentTimestamp, paymentTimestampDisplay } = formatISTDateAndTime();

  const doc = {
    contributionId,
    organizationId,
    eventId,
    eventName: event.eventName,
    serialNumber: null, // allocated on confirmation
    guestName: String(guestName).trim(),
    normalizedGuestName: normalizeText(guestName),
    nativePlace: String(nativePlace).trim(),
    normalizedNativePlace: normalizeText(nativePlace),
    guestPhone: String(guestPhone || '').trim(),
    contributionType: 'upi_only',
    moiChannel: 'direct_upi',
    cashAmountPaise: 0,
    onlineAmountPaise: 0,
    externalUpiAmountPaise: amount,
    externalUpiReference: String(payerUpiRef || '').trim(),
    directUpiVerificationStatus: 'pending_verification',
    paymentStatus: 'pending_verification',
    gifts: [],
    paymentDate,
    paymentTimestamp,
    paymentTimestampDisplay,
    source,
    recordedBy: actor?.uid || 'guest_self_service',
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  };

  await paths.contribution(organizationId, eventId, contributionId).set(doc);
  return doc;
}

export async function confirmDirectUpiMoi({ organizationId, eventId, contributionId, bankReference, actor, reject = false }) {
  const ref = paths.contribution(organizationId, eventId, contributionId);

  const result = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw notFound('Contribution not found', 'CONTRIBUTION_NOT_FOUND');
    const c = snap.data();
    if (c.moiChannel !== 'direct_upi') {
      throw badRequest('Not a Direct UPI Moi entry', 'NOT_DIRECT_UPI');
    }
    if (c.directUpiVerificationStatus !== 'pending_verification') {
      throw conflict(`Entry already ${c.directUpiVerificationStatus}`, 'ALREADY_RESOLVED');
    }

    if (reject) {
      tx.update(ref, {
        directUpiVerificationStatus: 'rejected',
        paymentStatus: 'rejected',
        verifiedBy: actor?.uid || null,
        updatedAt: FieldValue.serverTimestamp(),
      });
      return { rejected: true };
    }

    if (!bankReference || String(bankReference).trim().length < 6) {
      throw badRequest(
        'A bank/UPI transaction reference (UTR) from the actual receipt is required to confirm.',
        'BANK_REFERENCE_REQUIRED'
      );
    }

    const summaryRef = paths.eventStatsSummary(organizationId, eventId);
    const sSnap = await tx.get(summaryRef);
    const summary = sSnap.exists ? sSnap.data() : { lastSerialNumber: 0 };
    const serialNumber = Number(summary.lastSerialNumber || 0) + 1;
    const receiptNumber = formatReceiptNumber(serialNumber);
    const utr = String(bankReference).trim();

    tx.update(ref, {
      serialNumber,
      uniqueMemberId: generateUniqueMemberId(serialNumber),
      receiptNumber,
      utrNumber: utr,
      providerReference: `DIRECT-UPI:${utr}`,
      directUpiVerificationStatus: 'confirmed',
      paymentStatus: 'confirmed',
      verifiedBy: actor?.uid || null,
      verifiedAt: new Date().toISOString(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    tx.set(
      summaryRef,
      {
        lastSerialNumber: serialNumber,
        totalContributionEntries: FieldValue.increment(1),
        totalExternalUpiPaise: FieldValue.increment(Number(c.externalUpiAmountPaise)),
        totalDirectUpiPaise: FieldValue.increment(Number(c.externalUpiAmountPaise)),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
    return { confirmed: true, serialNumber, receiptNumber };
  });

  await writeOrgAuditLog(organizationId, {
    actorUid: actor?.uid,
    actorEmail: actor?.email,
    actorRole: actor?.role || 'owner',
    action: reject ? 'DIRECT_UPI_REJECTED' : 'DIRECT_UPI_CONFIRMED',
    targetType: 'contribution',
    targetId: contributionId,
    metadata: { eventId, bankReference: bankReference || null },
  });
  return result;
}

/**
 * Safe public Direct-UPI destination. NEVER exposes bank account details — only a verified UPI VPA.
 */
export async function getPublicDirectUpiDetails(organizationId, eventId) {
  const snap = await paths.eventBeneficiaries(organizationId, eventId).get();
  const primary = snap.docs
    .map((d) => d.data())
    .find((b) => b.status !== 'disabled' && b.isPrimary && b.verificationStatus === 'verified' && b.upiId);
  if (!primary) return { enabled: false, reason: 'No verified UPI destination configured for this event.' };
  return {
    enabled: true,
    upiId: primary.upiId,
    payeeName: primary.beneficiaryName,
  };
}
