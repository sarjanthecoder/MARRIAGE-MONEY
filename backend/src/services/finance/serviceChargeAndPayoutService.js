import { db, FieldValue } from '../../config/firebase.js';
import paths from '../firestore/paths.js';
import {
  DEFAULT_FINANCE_CONFIG,
  normalizeFinanceConfig,
  calculateCommission,
  calculateAvailablePayoutBalance,
  splitAmountAcrossBeneficiaries,
} from './commissionEngine.js';
import {
  PAYOUT_STATES,
  BANK_ACCOUNT_STATUSES,
  deriveEventPayoutState,
} from './payoutStateMachine.js';
import {
  getPaymentProviderAdapter,
  getProviderCapabilities,
  isAutomaticPayoutsEnabled,
  isRouteEnabled,
} from '../providers/paymentProviderAdapter.js';
import { writeOrgAuditLog, writePlatformAuditLog } from '../firestore/audit.js';
import { generatePrefixedId } from '../../utils/tokens.js';
import { badRequest, conflict, forbidden, notFound, serviceUnavailable } from '../../utils/errors.js';

const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const UPI_REGEX = /^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z]{2,64}$/;
const PHONE_REGEX = /^[6-9]\d{9}$/;

export function maskAccountNumber(accountNumber) {
  const digits = String(accountNumber || '').replace(/\s+/g, '');
  if (!digits) return '';
  if (digits.length <= 4) return `XXXX${digits}`;
  return `${'X'.repeat(Math.max(4, digits.length - 4))}${digits.slice(-4)}`;
}

export function normalizeIndianPhone(phone) {
  const cleaned = String(phone || '').replace(/[^0-9]/g, '');
  if (cleaned.length === 12 && cleaned.startsWith('91')) return cleaned.slice(2);
  return cleaned;
}

export function validateBankAccountInput({
  accountHolderName,
  bankName,
  accountNumber,
  confirmAccountNumber,
  ifscCode,
}) {
  if (!accountHolderName || String(accountHolderName).trim().length < 2) {
    throw badRequest('Account holder name is required', 'INVALID_ACCOUNT_HOLDER');
  }
  if (!bankName || String(bankName).trim().length < 2) {
    throw badRequest('Bank name is required', 'INVALID_BANK_NAME');
  }
  const cleanAcc = String(accountNumber || '').replace(/\s+/g, '');
  const cleanConfirm = String(confirmAccountNumber ?? accountNumber ?? '').replace(/\s+/g, '');
  if (!/^\d{9,18}$/.test(cleanAcc)) {
    throw badRequest('Bank account number must be 9 to 18 numeric digits', 'INVALID_ACCOUNT_NUMBER');
  }
  if (confirmAccountNumber !== undefined && cleanAcc !== cleanConfirm) {
    throw badRequest('Bank account number and confirm bank account number do not match', 'ACCOUNT_NUMBER_MISMATCH');
  }
  const cleanIfsc = String(ifscCode || '').trim().toUpperCase();
  if (!IFSC_REGEX.test(cleanIfsc)) {
    throw badRequest('Invalid IFSC code format (expected 11 characters, e.g., HDFC0001234)', 'INVALID_IFSC');
  }
  return {
    accountHolderName: String(accountHolderName).trim(),
    bankName: String(bankName).trim(),
    cleanAccountNumber: cleanAcc,
    maskedAccountNumber: maskAccountNumber(cleanAcc),
    accountLast4: cleanAcc.slice(-4),
    ifscCode: cleanIfsc,
  };
}

export function validateDestinationInput(input = {}) {
  const method = String(input.destinationType || input.payoutMode || 'bank_account').toLowerCase();

  if (method === 'bank_account') {
    const bank = validateBankAccountInput(input);
    return {
      destinationType: 'bank_account',
      beneficiaryName: String(input.beneficiaryName || bank.accountHolderName).trim(),
      accountHolderName: bank.accountHolderName,
      bankName: bank.bankName,
      maskedAccountNumber: bank.maskedAccountNumber,
      accountLast4: bank.accountLast4,
      ifscCode: bank.ifscCode,
      upiId: input.upiId ? String(input.upiId).trim().toLowerCase() : null,
      registeredMobileNumber: input.registeredMobileNumber
        ? normalizeIndianPhone(input.registeredMobileNumber)
        : null,
      _rawAccountNumberForOnboarding: bank.cleanAccountNumber,
    };
  }

  if (method === 'upi_id' || method === 'upi') {
    const upiId = String(input.upiId || '').trim().toLowerCase();
    if (!UPI_REGEX.test(upiId)) {
      throw badRequest('Valid UPI ID is required (e.g., name@bank)', 'INVALID_UPI_ID');
    }
    const beneficiaryName = String(input.beneficiaryName || input.accountHolderName || '').trim();
    if (beneficiaryName.length < 2) {
      throw badRequest('Beneficiary name is required for UPI destination', 'INVALID_BENEFICIARY_NAME');
    }
    const mobile = normalizeIndianPhone(input.registeredMobileNumber || input.phone || '');
    if (mobile && !PHONE_REGEX.test(mobile)) {
      throw badRequest('Registered mobile number must be a valid 10-digit Indian mobile number', 'INVALID_MOBILE');
    }
    return {
      destinationType: 'upi_id',
      beneficiaryName,
      accountHolderName: beneficiaryName,
      bankName: input.bankName ? String(input.bankName).trim() : 'UPI',
      maskedAccountNumber: null,
      accountLast4: null,
      ifscCode: null,
      upiId,
      registeredMobileNumber: mobile || null,
    };
  }

  if (method === 'upi_mobile') {
    // Section 5 strict rule: Do NOT treat a mobile number alone as a verified payout destination!
    const providerSupported = Boolean(input.providerVerifiedUpiMobile && input.resolvedUpiId);
    if (!providerSupported) {
      throw badRequest(
        'A raw mobile number alone cannot be treated as a verified payout destination. Provide a verified UPI ID or bank account details, or complete provider UPI-mobile resolution.',
        'MOBILE_NUMBER_NOT_VERIFIED_PAYOUT_DESTINATION'
      );
    }
    const upiId = String(input.resolvedUpiId).trim().toLowerCase();
    if (!UPI_REGEX.test(upiId)) {
      throw badRequest('Resolved provider UPI ID is invalid', 'INVALID_UPI_ID');
    }
    const mobile = normalizeIndianPhone(input.registeredMobileNumber || input.phone || '');
    if (!PHONE_REGEX.test(mobile)) {
      throw badRequest('Valid 10-digit UPI-linked mobile number is required', 'INVALID_MOBILE');
    }
    return {
      destinationType: 'upi_mobile',
      beneficiaryName: String(input.beneficiaryName || '').trim(),
      accountHolderName: String(input.beneficiaryName || '').trim(),
      bankName: 'UPI Mobile (Provider Verified)',
      maskedAccountNumber: null,
      accountLast4: null,
      ifscCode: null,
      upiId,
      registeredMobileNumber: mobile,
    };
  }

  throw badRequest(
    `Unsupported payout destination type "${method}". Supported: bank_account, upi_id, upi_mobile (provider-verified only).`,
    'UNSUPPORTED_PAYOUT_DESTINATION'
  );
}

/**
 * Append-only immutable financial ledger record containing all Section 13 reference fields.
 */
export function buildFinancialLedgerDoc({
  ledgerEntryId = generatePrefixedId('FLG'),
  eventId = null,
  mandapamId = null,
  clientId = null,
  transactionId = null,
  paymentOrderId = null,
  providerPaymentId = null,
  providerTransferId = null,
  providerSettlementId = null,
  amountInPaise = 0,
  currency = 'INR',
  paymentStatus = 'recorded',
  settlementStatus = 'not_applicable',
  entryType = 'general',
  direction = 'credit',
  description = '',
  metadata = {},
}) {
  return {
    ledgerEntryId,
    eventId,
    mandapamId,
    clientId,
    transactionId: transactionId || ledgerEntryId,
    paymentOrderId,
    providerPaymentId,
    providerTransferId,
    providerSettlementId,
    amountInPaise: Math.round(Number(amountInPaise || 0)),
    currency: String(currency || 'INR').toUpperCase(),
    paymentStatus,
    settlementStatus,
    entryType,
    direction,
    description,
    metadata,
    immutable: true,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  };
}

export async function appendFinancialLedgerEntry(entry, tx = null) {
  const doc = buildFinancialLedgerDoc(entry);
  const ref = paths.financialLedgerEntry(doc.ledgerEntryId);
  if (tx) {
    tx.set(ref, doc);
  } else {
    await ref.set(doc);
  }
  return doc;
}

// ============================================================================
// 1. Versioned Platform Finance Configuration & Platform Settlement Account
// ============================================================================

export async function getEffectiveFinanceConfig() {
  const snap = await paths.platformSettingsFinance().get();
  if (!snap.exists) {
    return { ...DEFAULT_FINANCE_CONFIG };
  }
  return normalizeFinanceConfig(snap.data());
}

export async function saveVersionedFinanceConfig({ updates = {}, actor }) {
  const ref = paths.platformSettingsFinance();
  const snap = await ref.get();
  const current = snap.exists ? normalizeFinanceConfig(snap.data()) : { ...DEFAULT_FINANCE_CONFIG };
  const nextVersion = Number(current.version || 1) + 1;

  let nextConfig;
  try {
    nextConfig = normalizeFinanceConfig({
      ...current,
      ...updates,
      version: nextVersion,
    });
  } catch (err) {
    throw badRequest(err.message, 'INVALID_FINANCE_CONFIG');
  }

  const existingHistory = snap.exists && Array.isArray(snap.data().history) ? snap.data().history : [];
  const nextHistory = [
    ...existingHistory.slice(-19),
    {
      ...current,
      archivedAt: new Date().toISOString(),
    },
  ];

  await ref.set({
    ...nextConfig,
    updatedBy: actor?.uid || 'super_admin',
    updatedByEmail: actor?.email || null,
    history: nextHistory,
    updatedAt: FieldValue.serverTimestamp(),
  });

  await writePlatformAuditLog({
    actorUid: actor?.uid,
    actorEmail: actor?.email,
    actorRole: 'super_admin',
    action: 'PLATFORM_FINANCE_CONFIG_UPDATED',
    severity: 'high',
    targetType: 'platformSettings',
    targetId: 'finance',
    metadata: {
      previousVersion: current.version,
      newVersion: nextConfig.version,
      serviceChargePaise: nextConfig.serviceChargePaise,
      companySharePct: nextConfig.companySharePct,
      mandapamSharePct: nextConfig.mandapamSharePct,
      operationalCostPaise: nextConfig.operationalCostPaise,
    },
  });

  return nextConfig;
}

export async function getPlatformSettlementAccount() {
  const snap = await paths.platformSettlementAccount().get();
  if (!snap.exists) {
    return {
      configured: false,
      companyLegalName: 'Innovation Hacks',
      verificationStatus: BANK_ACCOUNT_STATUSES.NOT_CONFIGURED,
      providerNotice:
        'Configuring settlement reference details in Firestore is for governance and display only. Live Razorpay settlement bank account updates MUST be completed through the official Razorpay Merchant Onboarding & Banking Dashboard.',
    };
  }
  const data = snap.data();
  // Always ensure raw account number is never returned
  const { accountNumber: _omit, ...safeData } = data;
  return {
    configured: true,
    ...safeData,
    providerNotice:
      'Live Razorpay settlement bank account changes must be approved directly inside Razorpay Merchant Dashboard; this screen stores verified metadata and masked references only.',
  };
}

export async function savePlatformSettlementAccount({ payload = {}, actor }) {
  const {
    companyLegalName,
    accountHolderName,
    bankName,
    accountNumber,
    confirmAccountNumber,
    ifscCode,
    accountType = 'current',
    registeredMobileNumber,
    businessEmail,
    gstin = '',
    pan = '',
    businessKycStatus = 'pending',
    providerMerchantAccountRef = '',
    verificationStatus = BANK_ACCOUNT_STATUSES.VERIFICATION_PENDING,
  } = payload;

  if (!companyLegalName || String(companyLegalName).trim().length < 2) {
    throw badRequest('Company legal name is required', 'INVALID_COMPANY_NAME');
  }
  if (!businessEmail || !String(businessEmail).includes('@')) {
    throw badRequest('Valid business email is required', 'INVALID_EMAIL');
  }
  const phone = normalizeIndianPhone(registeredMobileNumber);
  if (!PHONE_REGEX.test(phone)) {
    throw badRequest('Valid 10-digit registered mobile number is required', 'INVALID_MOBILE');
  }

  const ref = paths.platformSettlementAccount();
  const existingSnap = await ref.get();
  const existing = existingSnap.exists ? existingSnap.data() : null;

  let maskedAccountNumber = existing?.maskedAccountNumber || '';
  let accountLast4 = existing?.accountLast4 || '';
  let cleanIfsc = existing?.ifscCode || '';
  let cleanHolder = String(accountHolderName || existing?.accountHolderName || '').trim();
  let cleanBank = String(bankName || existing?.bankName || '').trim();

  if (accountNumber || !existing) {
    const validated = validateBankAccountInput({
      accountHolderName,
      bankName,
      accountNumber,
      confirmAccountNumber: confirmAccountNumber ?? accountNumber,
      ifscCode,
    });
    maskedAccountNumber = validated.maskedAccountNumber;
    accountLast4 = validated.accountLast4;
    cleanIfsc = validated.ifscCode;
    cleanHolder = validated.accountHolderName;
    cleanBank = validated.bankName;
  } else if (ifscCode) {
    cleanIfsc = String(ifscCode).trim().toUpperCase();
    if (!IFSC_REGEX.test(cleanIfsc)) {
      throw badRequest('Invalid IFSC code format', 'INVALID_IFSC');
    }
  }

  const allowedStatuses = Object.values(BANK_ACCOUNT_STATUSES);
  const safeStatus = allowedStatuses.includes(verificationStatus)
    ? verificationStatus
    : BANK_ACCOUNT_STATUSES.VERIFICATION_PENDING;

  const doc = {
    companyLegalName: String(companyLegalName).trim(),
    accountHolderName: cleanHolder,
    bankName: cleanBank,
    maskedAccountNumber,
    accountLast4,
    ifscCode: cleanIfsc,
    accountType: ['current', 'savings'].includes(String(accountType).toLowerCase())
      ? String(accountType).toLowerCase()
      : 'current',
    registeredMobileNumber: phone,
    businessEmail: String(businessEmail).trim().toLowerCase(),
    gstin: String(gstin || '').trim().toUpperCase(),
    panMasked: pan ? `${String(pan).trim().toUpperCase().slice(0, 2)}XXXXX${String(pan).trim().toUpperCase().slice(-3)}` : existing?.panMasked || '',
    businessKycStatus: String(businessKycStatus || 'pending'),
    providerMerchantAccountRef: String(providerMerchantAccountRef || '').trim(),
    verificationStatus: safeStatus,
    reauthenticatedByUid: actor?.uid || null,
    updatedByUid: actor?.uid || null,
    updatedByEmail: actor?.email || null,
    updatedAt: FieldValue.serverTimestamp(),
    createdAt: existing?.createdAt || FieldValue.serverTimestamp(),
  };

  await ref.set(doc, { merge: true });

  await writePlatformAuditLog({
    actorUid: actor?.uid,
    actorEmail: actor?.email,
    actorRole: 'super_admin',
    action: 'PLATFORM_SETTLEMENT_ACCOUNT_UPDATED',
    severity: 'critical',
    targetType: 'platformSettings',
    targetId: 'platformSettlementAccount',
    metadata: {
      companyLegalName: doc.companyLegalName,
      maskedAccountNumber: doc.maskedAccountNumber,
      ifscCode: doc.ifscCode,
      providerMerchantAccountRef: doc.providerMerchantAccountRef,
      verificationStatus: doc.verificationStatus,
    },
  });

  return getPlatformSettlementAccount();
}

// ============================================================================
// 2. Mandapam Owner Linked Account Onboarding (Section 4)
// ============================================================================

export async function registerMandapamLinkedAccount({ organizationId, payload = {}, actor }) {
  const orgRef = paths.organization(organizationId);
  const orgSnap = await orgRef.get();
  if (!orgSnap.exists) {
    throw notFound('Mandapam organization not found', 'ORG_NOT_FOUND');
  }
  const org = orgSnap.data();

  const bank = validateBankAccountInput({
    accountHolderName: payload.accountHolderName,
    bankName: payload.bankName,
    accountNumber: payload.accountNumber,
    confirmAccountNumber: payload.confirmAccountNumber,
    ifscCode: payload.ifscCode,
  });

  const ownerLegalName = String(payload.ownerLegalName || org.ownerName || actor?.name || '').trim();
  const mandapamName = String(payload.mandapamName || org.mandapamName || '').trim();
  const email = String(payload.email || org.email || actor?.email || '').trim().toLowerCase();
  const mobile = normalizeIndianPhone(payload.registeredMobileNumber || payload.phone || org.phone || '');
  const upiId = payload.upiId ? String(payload.upiId).trim().toLowerCase() : null;

  if (!ownerLegalName) throw badRequest('Owner legal name is required', 'INVALID_OWNER_NAME');
  if (!email || !email.includes('@')) throw badRequest('Valid email address is required', 'INVALID_EMAIL');
  if (!PHONE_REGEX.test(mobile)) throw badRequest('Valid 10-digit registered mobile number is required', 'INVALID_MOBILE');
  if (upiId && !UPI_REGEX.test(upiId)) throw badRequest('Invalid UPI ID format', 'INVALID_UPI_ID');

  let providerLinkedAccountId = org.payoutAccount?.providerLinkedAccountId || null;
  let providerOnboardingState = 'pending_provider_route_activation';
  let providerError = null;

  if (isRouteEnabled()) {
    try {
      const adapter = getPaymentProviderAdapter();
      const linked = await adapter.createLinkedAccount({
        email,
        phone: mobile,
        legalBusinessName: mandapamName || ownerLegalName,
        businessType: payload.businessType || 'proprietorship',
        accountHolderName: bank.accountHolderName,
        bankAccountNumber: bank.cleanAccountNumber,
        ifscCode: bank.ifscCode,
        referenceId: `MDP_${organizationId}_${Date.now()}`,
        kycPan: payload.kycPan || '',
      });
      providerLinkedAccountId = linked.razorpayLinkedAccountId || linked.id || providerLinkedAccountId;
      providerOnboardingState = linked.status || 'created';
    } catch (err) {
      providerError = err.message;
      providerOnboardingState = 'provider_onboarding_pending';
    }
  }

  // Never auto-mark verified without explicit provider/admin verification!
  const payoutAccount = {
    mandapamName,
    ownerLegalName,
    accountHolderName: bank.accountHolderName,
    bankName: bank.bankName,
    maskedAccountNumber: bank.maskedAccountNumber,
    accountLast4: bank.accountLast4,
    ifscCode: bank.ifscCode,
    registeredMobileNumber: mobile,
    email,
    upiId,
    kycStatus: payload.kycPan || payload.kycDocumentType ? 'submitted' : 'pending',
    kycPanMasked: payload.kycPan
      ? `${String(payload.kycPan).trim().toUpperCase().slice(0, 2)}XXXXX${String(payload.kycPan).trim().toUpperCase().slice(-3)}`
      : null,
    provider: 'razorpay_route',
    providerLinkedAccountId,
    providerOnboardingState,
    providerError,
    verificationStatus: BANK_ACCOUNT_STATUSES.VERIFICATION_PENDING,
    submittedByUid: actor?.uid || null,
    submittedAt: new Date().toISOString(),
    updatedAt: FieldValue.serverTimestamp(),
  };

  await orgRef.set(
    {
      payoutAccount,
      payoutBankStatus: BANK_ACCOUNT_STATUSES.VERIFICATION_PENDING,
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true }
  );

  await writeOrgAuditLog(organizationId, {
    actorUid: actor?.uid,
    actorEmail: actor?.email,
    actorRole: actor?.role || 'owner',
    action: 'MANDAPAM_BANK_ACCOUNT_SUBMITTED',
    targetType: 'organization',
    targetId: organizationId,
    metadata: {
      maskedAccountNumber: bank.maskedAccountNumber,
      ifscCode: bank.ifscCode,
      providerLinkedAccountId,
      verificationStatus: BANK_ACCOUNT_STATUSES.VERIFICATION_PENDING,
    },
  });

  return payoutAccount;
}

export async function verifyMandapamLinkedAccount({
  organizationId,
  status,
  providerLinkedAccountId = null,
  verificationNotes = '',
  actor,
}) {
  const allowed = Object.values(BANK_ACCOUNT_STATUSES);
  if (!allowed.includes(status)) {
    throw badRequest(`Invalid bank verification status. Allowed: ${allowed.join(', ')}`, 'INVALID_STATUS');
  }
  const orgRef = paths.organization(organizationId);
  const orgSnap = await orgRef.get();
  if (!orgSnap.exists) throw notFound('Mandapam organization not found', 'ORG_NOT_FOUND');
  const org = orgSnap.data();

  if (!org.payoutAccount && status === BANK_ACCOUNT_STATUSES.VERIFIED) {
    throw badRequest('Cannot verify a bank account that has not been configured yet', 'BANK_NOT_CONFIGURED');
  }

  const nextPayoutAccount = {
    ...(org.payoutAccount || {}),
    verificationStatus: status,
    ...(providerLinkedAccountId ? { providerLinkedAccountId } : {}),
    verificationNotes: String(verificationNotes || ''),
    verifiedAt: status === BANK_ACCOUNT_STATUSES.VERIFIED ? new Date().toISOString() : null,
    verifiedByUid: actor?.uid || null,
    updatedAt: FieldValue.serverTimestamp(),
  };

  await orgRef.set(
    {
      payoutAccount: nextPayoutAccount,
      payoutBankStatus: status,
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true }
  );

  await writePlatformAuditLog({
    organizationId,
    actorUid: actor?.uid,
    actorEmail: actor?.email,
    actorRole: actor?.role || 'super_admin',
    action: 'MANDAPAM_BANK_VERIFICATION_UPDATED',
    severity: 'high',
    targetType: 'organization',
    targetId: organizationId,
    metadata: { status, providerLinkedAccountId, verificationNotes },
  });

  return nextPayoutAccount;
}

// ============================================================================
// 3. Event Beneficiaries (Multi-Beneficiary 100% Split & Lock Rules — Section 5)
// ============================================================================

export async function listEventBeneficiaries(organizationId, eventId) {
  const snap = await paths.eventBeneficiaries(organizationId, eventId).get();
  const list = snap.docs
    .map((d) => d.data())
    .filter((b) => b.status !== 'disabled')
    .sort((a, b) => Number(b.isPrimary ? 1 : 0) - Number(a.isPrimary ? 1 : 0));
  return list;
}

export async function registerEventBeneficiaries({
  organizationId,
  eventId,
  beneficiaries = [],
  actor,
  reverifyApproved = false,
}) {
  const eventRef = paths.event(organizationId, eventId);
  const eventSnap = await eventRef.get();
  if (!eventSnap.exists) throw notFound('Event not found', 'EVENT_NOT_FOUND');
  const event = eventSnap.data();

  if (!Array.isArray(beneficiaries) || beneficiaries.length === 0) {
    throw badRequest('At least one event beneficiary is required', 'BENEFICIARY_REQUIRED');
  }

  // Section 5 lock: Prevent unauthorized changes after digital funds have been collected
  const summarySnap = await paths.eventStatsSummary(organizationId, eventId).get();
  const summary = summarySnap.exists ? summarySnap.data() : {};
  const hasCollectedDigitalFunds =
    event.beneficiaryLocked === true ||
    Number(summary.totalVerifiedUpiPaise || 0) > 0 ||
    Number(summary.totalProviderManagedMoiPaise || 0) > 0;

  if (hasCollectedDigitalFunds && !(reverifyApproved && actor?.platformRole === 'super_admin')) {
    throw conflict(
      'Beneficiary details are locked after digital Moi funds have been collected. Super Admin re-verification approval is required to modify payout beneficiaries.',
      'BENEFICIARY_LOCKED_AFTER_COLLECTION'
    );
  }

  // Validate allocation percentages sum to EXACTLY 100%
  const normalizedInput = beneficiaries.map((b, idx) => {
    const pct =
      beneficiaries.length === 1 && (b.allocationPercentage === undefined || b.allocationPercentage === null)
        ? 100
        : Number(b.allocationPercentage);
    if (!Number.isFinite(pct) || pct <= 0 || pct > 100) {
      throw badRequest(
        `Beneficiary #${idx + 1} must have a valid allocation percentage between 1 and 100`,
        'INVALID_ALLOCATION_PERCENTAGE'
      );
    }
    return { ...b, allocationPercentage: pct };
  });

  const totalBps = normalizedInput.reduce((sum, b) => sum + Math.round(b.allocationPercentage * 100), 0);
  if (totalBps !== 10000) {
    throw badRequest(
      `Event beneficiary allocation percentages must total exactly 100% (received ${(totalBps / 100).toFixed(2)}%)`,
      'ALLOCATION_MUST_EQUAL_100'
    );
  }

  const validatedRows = [];
  for (let idx = 0; idx < normalizedInput.length; idx += 1) {
    const item = normalizedInput[idx];
    const dest = validateDestinationInput(item);
    const beneficiaryId = item.beneficiaryId || generatePrefixedId('EBEN');

    let providerLinkedAccountId = item.providerLinkedAccountId || null;
    if (
      dest.destinationType === 'bank_account' &&
      !providerLinkedAccountId &&
      isRouteEnabled() &&
      dest._rawAccountNumberForOnboarding
    ) {
      try {
        const adapter = getPaymentProviderAdapter();
        const linked = await adapter.createLinkedAccount({
          email: item.email || event.clientEmail || `client-${eventId.toLowerCase()}@mandapampro.local`,
          phone: dest.registeredMobileNumber || normalizeIndianPhone(event.clientMobile || '9000000000'),
          legalBusinessName: dest.beneficiaryName,
          businessType: 'individual',
          accountHolderName: dest.accountHolderName,
          bankAccountNumber: dest._rawAccountNumberForOnboarding,
          ifscCode: dest.ifscCode,
          referenceId: `EV_${eventId}_${beneficiaryId}`,
        });
        providerLinkedAccountId = linked.razorpayLinkedAccountId || linked.id || null;
      } catch {
        // Keep verification_pending until Route onboarding succeeds
      }
    }

    const { _rawAccountNumberForOnboarding: _drop, ...safeDest } = dest;

    validatedRows.push({
      beneficiaryId,
      organizationId,
      eventId,
      ...safeDest,
      allocationPercentage: item.allocationPercentage,
      isPrimary: item.isPrimary !== undefined ? Boolean(item.isPrimary) : idx === 0,
      providerLinkedAccountId,
      verificationStatus: BANK_ACCOUNT_STATUSES.VERIFICATION_PENDING,
      status: 'active',
      createdByUid: actor?.uid || null,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
  }

  // Ensure exactly one primary beneficiary
  if (!validatedRows.some((r) => r.isPrimary)) {
    validatedRows[0].isPrimary = true;
  }

  // Disable old beneficiaries for this event and write the new verified set atomically
  const existingSnap = await paths.eventBeneficiaries(organizationId, eventId).get();
  const batch = db.batch();
  for (const doc of existingSnap.docs) {
    batch.set(doc.ref, { status: 'disabled', updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  }
  for (const row of validatedRows) {
    batch.set(paths.eventBeneficiary(organizationId, eventId, row.beneficiaryId), row);
  }

  const primary = validatedRows.find((r) => r.isPrimary) || validatedRows[0];
  batch.set(
    eventRef,
    {
      primaryBeneficiaryId: primary.beneficiaryId,
      primaryBeneficiarySummary: {
        beneficiaryId: primary.beneficiaryId,
        beneficiaryName: primary.beneficiaryName,
        destinationType: primary.destinationType,
        maskedAccountNumber: primary.maskedAccountNumber,
        ifscCode: primary.ifscCode,
        upiId: primary.upiId,
        verificationStatus: primary.verificationStatus,
      },
      beneficiaryCount: validatedRows.length,
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true }
  );

  await batch.commit();

  await writeOrgAuditLog(organizationId, {
    actorUid: actor?.uid,
    actorEmail: actor?.email,
    actorRole: actor?.role || 'owner',
    action: 'EVENT_BENEFICIARIES_CONFIGURED',
    targetType: 'event',
    targetId: eventId,
    metadata: {
      count: validatedRows.length,
      allocations: validatedRows.map((r) => ({
        beneficiaryId: r.beneficiaryId,
        destinationType: r.destinationType,
        allocationPercentage: r.allocationPercentage,
        maskedAccountNumber: r.maskedAccountNumber,
        upiId: r.upiId,
      })),
    },
  });

  return validatedRows;
}

export async function verifyEventBeneficiary({
  organizationId,
  eventId,
  beneficiaryId,
  status = BANK_ACCOUNT_STATUSES.VERIFIED,
  providerLinkedAccountId = null,
  providerVerificationRef = null,
  notes = '',
  actor,
}) {
  const allowed = Object.values(BANK_ACCOUNT_STATUSES);
  if (!allowed.includes(status)) {
    throw badRequest(`Invalid verification status. Allowed: ${allowed.join(', ')}`, 'INVALID_STATUS');
  }

  const ref = paths.eventBeneficiary(organizationId, eventId, beneficiaryId);
  const snap = await ref.get();
  if (!snap.exists) {
    throw notFound('Event beneficiary not found', 'BENEFICIARY_NOT_FOUND');
  }
  const current = snap.data();

  const updatedFields = {
    verificationStatus: status,
    ...(providerLinkedAccountId ? { providerLinkedAccountId } : {}),
    ...(providerVerificationRef ? { providerVerificationRef } : {}),
    verificationNotes: String(notes || ''),
    verifiedAt: status === BANK_ACCOUNT_STATUSES.VERIFIED ? new Date().toISOString() : null,
    verifiedByUid: actor?.uid || null,
    updatedAt: FieldValue.serverTimestamp(),
  };

  await ref.set(updatedFields, { merge: true });

  if (current.isPrimary) {
    await paths.event(organizationId, eventId).set(
      {
        primaryBeneficiarySummary: {
          beneficiaryId: current.beneficiaryId,
          beneficiaryName: current.beneficiaryName,
          destinationType: current.destinationType,
          maskedAccountNumber: current.maskedAccountNumber,
          ifscCode: current.ifscCode,
          upiId: current.upiId,
          verificationStatus: status,
        },
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
  }

  await writeOrgAuditLog(organizationId, {
    actorUid: actor?.uid,
    actorEmail: actor?.email,
    actorRole: actor?.role || 'owner',
    action: 'EVENT_BENEFICIARY_VERIFICATION_UPDATED',
    targetType: 'eventBeneficiary',
    targetId: beneficiaryId,
    metadata: { eventId, status, providerLinkedAccountId, providerVerificationRef },
  });

  return { ...current, ...updatedFields };
}

// ============================================================================
// 4. Fixed ₹400 Event Service Charge (Order + Separate QR + Verification — Section 8)
// ============================================================================

async function getEventServiceChargeRecords(eventId) {
  const snap = await paths.serviceChargePayments().where('eventId', '==', eventId).get();
  return snap.docs
    .map((d) => d.data())
    .sort((a, b) => String(b.createdAtIso || '').localeCompare(String(a.createdAtIso || '')));
}

export async function createServiceChargePayment({
  organizationId,
  eventId,
  mode = 'checkout', // 'checkout' | 'qr'
  actor,
}) {
  const [orgSnap, eventSnap, financeConfig, existingRecords] = await Promise.all([
    paths.organization(organizationId).get(),
    paths.event(organizationId, eventId).get(),
    getEffectiveFinanceConfig(),
    getEventServiceChargeRecords(eventId),
  ]);

  if (!orgSnap.exists) throw notFound('Mandapam organization not found', 'ORG_NOT_FOUND');
  if (!eventSnap.exists) throw notFound('Event not found', 'EVENT_NOT_FOUND');

  const event = eventSnap.data();

  // Duplicate service charge prevention (Section 8)
  const alreadyPaid = existingRecords.find(
    (r) => r.paymentStatus === 'paid' || r.paymentStatus === 'captured'
  );
  if (alreadyPaid) {
    throw conflict(
      'The event service charge has already been paid for this event. Duplicate charges are not permitted.',
      'SERVICE_CHARGE_ALREADY_PAID',
      {
        serviceChargePaymentId: alreadyPaid.serviceChargePaymentId,
        providerPaymentId: alreadyPaid.providerPaymentId,
        paidAt: alreadyPaid.paidAtIso || null,
      }
    );
  }

  // Snapshot versioned pricing config at order creation (Section 17)
  const configSnapshot = { ...financeConfig };
  const amountInPaise = Number(configSnapshot.serviceChargePaise);
  const feeBreakdown = calculateCommission({
    grossServiceChargePaise: amountInPaise,
    config: configSnapshot,
  });

  const serviceChargePaymentId = generatePrefixedId('SCP');
  const receipt = `SC-${eventId.slice(-8)}-${serviceChargePaymentId.slice(-6)}`;
  const adapter = getPaymentProviderAdapter();

  let providerOrderId = null;
  let providerQrId = null;
  let qrDetails = null;

  if (mode === 'qr') {
    const qrResult = await adapter.createQRCode({
      amountPaise: amountInPaise,
      organizationId,
      eventId,
      referenceId: serviceChargePaymentId,
      name: `Service Charge - ${event.eventName}`,
      description: `One-time Digital Moi Event Service Charge (${eventId})`,
      validitySeconds: 900,
      notes: {
        purpose: 'event_service_charge',
        serviceChargePaymentId,
        organizationId,
        eventId,
      },
    });
    providerQrId = qrResult.providerQrId;
    qrDetails = {
      providerQrId: qrResult.providerQrId,
      imageUrl: qrResult.imageUrl,
      upiString: qrResult.upiString,
      status: qrResult.status,
      appExpiresAt: qrResult.appExpiresAt,
      qrPurpose: 'event_service_charge',
    };
  } else {
    const order = await adapter.createOrder({
      amountPaise: amountInPaise,
      receipt,
      organizationId,
      eventId,
      referenceId: serviceChargePaymentId,
      notes: {
        purpose: 'event_service_charge',
        serviceChargePaymentId,
        organizationId,
        eventId,
        clientName: event.clientName || event.coupleOrHostNames || 'Event Client',
      },
    });
    providerOrderId = order.id;
  }

  const nowIso = new Date().toISOString();
  const scDoc = {
    serviceChargePaymentId,
    eventId,
    mandapamId: organizationId,
    organizationId,
    clientId: event.clientUid || null,
    transactionId: serviceChargePaymentId,
    paymentOrderId: providerOrderId,
    providerOrderId,
    providerQrId,
    providerPaymentId: null,
    providerTransferId: null,
    providerSettlementId: null,
    amountInPaise,
    currency: 'INR',
    mode,
    qrDetails,
    paymentStatus: 'pending',
    settlementStatus: 'pending',
    configVersion: configSnapshot.version,
    configSnapshot,
    feeBreakdown,
    createdByUid: actor?.uid || null,
    createdByRole: actor?.role || 'owner',
    createdAtIso: nowIso,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  };

  await db.runTransaction(async (tx) => {
    const latestEventSnap = await tx.get(paths.event(organizationId, eventId));
    const latestEvent = latestEventSnap.data();
    if (latestEvent?.serviceChargeStatus === 'paid') {
      throw conflict('The event service charge has already been paid.', 'SERVICE_CHARGE_ALREADY_PAID');
    }

    tx.set(paths.serviceChargePayment(serviceChargePaymentId), scDoc);

    if (providerOrderId) {
      tx.set(paths.razorpayOrderReference(providerOrderId), {
        orderId: providerOrderId,
        purpose: 'event_service_charge',
        serviceChargePaymentId,
        organizationId,
        eventId,
        expectedAmountPaise: amountInPaise,
        createdAt: FieldValue.serverTimestamp(),
      });
    }
    if (providerQrId) {
      tx.set(paths.razorpayQRReference(providerQrId), {
        qrId: providerQrId,
        purpose: 'event_service_charge',
        serviceChargePaymentId,
        organizationId,
        eventId,
        expectedAmountPaise: amountInPaise,
        createdAt: FieldValue.serverTimestamp(),
      });
    }

    tx.set(
      paths.event(organizationId, eventId),
      {
        serviceChargeStatus: 'pending',
        activeServiceChargePaymentId: serviceChargePaymentId,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
  });

  await writeOrgAuditLog(organizationId, {
    actorUid: actor?.uid,
    actorEmail: actor?.email,
    actorRole: actor?.role || 'owner',
    action: mode === 'qr' ? 'SERVICE_CHARGE_QR_CREATED' : 'SERVICE_CHARGE_ORDER_CREATED',
    targetType: 'serviceChargePayment',
    targetId: serviceChargePaymentId,
    metadata: { eventId, amountInPaise, providerOrderId, providerQrId, configVersion: configSnapshot.version },
  });

  return {
    ...scDoc,
    razorpayKeyId: getProviderCapabilities().publicKeyId,
  };
}

export async function createServiceChargeOrder(params) {
  return createServiceChargePayment({ ...params, mode: 'checkout' });
}

export async function createServiceChargeQRCode(params) {
  return createServiceChargePayment({ ...params, mode: 'qr' });
}

/**
 * Authoritatively finalizes a verified ₹400 Event Service Charge payment (called by
 * server-side Razorpay signature + Payments API verification OR verified webhook).
 */
export async function finalizeServiceChargePayment({
  serviceChargePaymentId,
  providerPaymentId,
  providerOrderId = null,
  providerQrId = null,
  paidAmountPaise,
  currency = 'INR',
  actualGatewayFeePaise = null,
  actualGatewayGstPaise = null,
  sourceTrigger = 'webhook',
  webhookEventId = null,
}) {
  if (!serviceChargePaymentId || !providerPaymentId) {
    throw badRequest('serviceChargePaymentId and providerPaymentId are required', 'MISSING_PAYMENT_REF');
  }

  const scRef = paths.serviceChargePayment(serviceChargePaymentId);
  const payRefDoc = paths.razorpayPaymentReference(providerPaymentId);

  const txResult = await db.runTransaction(async (tx) => {
    const [scSnap, payRefSnap] = await Promise.all([tx.get(scRef), tx.get(payRefDoc)]);
    if (!scSnap.exists) return { notFound: true };
    const sc = scSnap.data();

    if (payRefSnap.exists && payRefSnap.data().processed === true) {
      return { alreadyProcessed: true, serviceChargePayment: sc };
    }
    if (sc.paymentStatus === 'paid' || sc.paymentStatus === 'captured') {
      return { alreadyProcessed: true, serviceChargePayment: sc };
    }

    const eventRef = paths.event(sc.organizationId, sc.eventId);
    const eventSnap = await tx.get(eventRef);
    const event = eventSnap.exists ? eventSnap.data() : {};

    // Prevent second paid service charge on the same event even via a different order!
    if (event.serviceChargeStatus === 'paid' && event.paidServiceChargePaymentId !== serviceChargePaymentId) {
      return {
        duplicateEventServiceCharge: true,
        existingPaymentId: event.paidServiceChargePaymentId,
      };
    }

    // Strict INR & exact amount validation
    const expectedPaise = Number(sc.amountInPaise);
    if (String(currency).toUpperCase() !== 'INR' || Number(paidAmountPaise) !== expectedPaise) {
      tx.set(
        scRef,
        {
          paymentStatus: 'amount_mismatch',
          providerPaymentId,
          actualPaidPaise: Number(paidAmountPaise),
          mismatchReason: `Expected ${expectedPaise} INR paise, received ${paidAmountPaise} ${currency}`,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
      tx.set(payRefDoc, {
        razorpayPaymentId: providerPaymentId,
        purpose: 'event_service_charge',
        serviceChargePaymentId,
        organizationId: sc.organizationId,
        eventId: sc.eventId,
        status: 'amount_mismatch',
        processed: true,
        updatedAt: FieldValue.serverTimestamp(),
      });
      return { amountMismatch: true, expectedPaise, paidAmountPaise: Number(paidAmountPaise) };
    }

    const paidAtIso = new Date().toISOString();
    tx.set(
      scRef,
      {
        paymentStatus: 'paid',
        settlementStatus: 'captured_awaiting_settlement',
        providerPaymentId,
        providerOrderId: providerOrderId || sc.providerOrderId || null,
        providerQrId: providerQrId || sc.providerQrId || null,
        actualGatewayFeePaise: actualGatewayFeePaise !== null && actualGatewayFeePaise !== undefined ? Math.round(Number(actualGatewayFeePaise)) : null,
        actualGatewayGstPaise: actualGatewayGstPaise !== null && actualGatewayGstPaise !== undefined ? Math.round(Number(actualGatewayGstPaise)) : null,
        verifiedVia: sourceTrigger,
        webhookEventId,
        paidAtIso,
        paidAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

    tx.set(
      eventRef,
      {
        serviceChargeStatus: 'paid',
        paidServiceChargePaymentId: serviceChargePaymentId,
        serviceChargePaymentRef: providerPaymentId,
        serviceChargePaidAt: paidAtIso,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

    tx.set(payRefDoc, {
      razorpayPaymentId: providerPaymentId,
      purpose: 'event_service_charge',
      serviceChargePaymentId,
      organizationId: sc.organizationId,
      eventId: sc.eventId,
      status: 'paid',
      amountPaise: Number(paidAmountPaise),
      processed: true,
      processedAt: FieldValue.serverTimestamp(),
    });

    appendFinancialLedgerEntry(
      {
        eventId: sc.eventId,
        mandapamId: sc.organizationId,
        clientId: sc.clientId || null,
        transactionId: providerPaymentId,
        paymentOrderId: providerOrderId || sc.providerOrderId || null,
        providerPaymentId,
        amountInPaise: Number(paidAmountPaise),
        currency: 'INR',
        paymentStatus: 'paid',
        settlementStatus: 'captured_awaiting_settlement',
        entryType: 'service_charge_payment',
        direction: 'credit',
        description: `Fixed event service charge paid for event ${sc.eventId}`,
        metadata: { serviceChargePaymentId, configVersion: sc.configVersion, sourceTrigger },
      },
      tx
    );

    return {
      alreadyProcessed: false,
      serviceChargePayment: {
        ...sc,
        paymentStatus: 'paid',
        providerPaymentId,
        paidAtIso,
      },
    };
  });

  if (txResult.notFound) throw notFound('Service charge order not found', 'SERVICE_CHARGE_NOT_FOUND');
  if (txResult.amountMismatch) {
    await writePlatformAuditLog({
      action: 'SERVICE_CHARGE_AMOUNT_MISMATCH',
      severity: 'critical',
      targetType: 'serviceChargePayment',
      targetId: serviceChargePaymentId,
      metadata: txResult,
    });
    return txResult;
  }
  if (txResult.duplicateEventServiceCharge) {
    await writePlatformAuditLog({
      action: 'DUPLICATE_SERVICE_CHARGE_DETECTED',
      severity: 'high',
      targetType: 'serviceChargePayment',
      targetId: serviceChargePaymentId,
      metadata: txResult,
    });
    return txResult;
  }
  if (txResult.alreadyProcessed) {
    return txResult;
  }

  const sc = txResult.serviceChargePayment;

  // Step 1 post-payment: Automatically calculate & allocate 60:40 commission (Section 9 & 10)
  const commission = await allocateCommission({
    serviceChargePaymentId,
    actualGatewayFeePaise,
    actualGatewayGstPaise,
    sourceTrigger,
  });

  // Step 2 post-payment: Attempt Mandapam 40% commission transfer (non-blocking & strictly verified bank only!)
  let commissionTransfer = null;
  if (commission && !commission.requiresManualReview) {
    commissionTransfer = await attemptAutomaticCommissionTransfer(commission.commissionId);
  }

  // Step 3: If event is closed and ONLY had Cash / Direct UPI (zero Provider-Managed Moi),
  // complete the event service workflow cleanly without initiating any duplicate client fund transfer (Section 11)!
  const [eventSnap, summarySnap] = await Promise.all([
    paths.event(sc.organizationId, sc.eventId).get(),
    paths.eventStatsSummary(sc.organizationId, sc.eventId).get(),
  ]);
  const event = eventSnap.exists ? eventSnap.data() : {};
  const summary = summarySnap.exists ? summarySnap.data() : {};
  const isEventClosed = ['ended', 'closed', 'archived'].includes(String(event.status || '').toLowerCase());
  const providerManagedMoiPaise = Number(summary.totalProviderManagedMoiPaise ?? summary.totalVerifiedUpiPaise ?? 0);

  if (isEventClosed && providerManagedMoiPaise === 0 && !commission?.requiresManualReview) {
    await paths.event(sc.organizationId, sc.eventId).set(
      {
        payoutWorkflowStatus: PAYOUT_STATES.COMPLETED,
        payoutCompletionNote:
          'Event service charge verified and 60:40 commission allocated. No client payout transfer required because all Moi was received via Cash and/or Direct-to-Client UPI.',
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
  }

  await writeOrgAuditLog(sc.organizationId, {
    actorUid: 'payment_verification',
    actorRole: 'system',
    action: 'SERVICE_CHARGE_VERIFIED_AND_COMMISSION_ALLOCATED',
    targetType: 'serviceChargePayment',
    targetId: serviceChargePaymentId,
    metadata: {
      eventId: sc.eventId,
      providerPaymentId,
      amountInPaise: sc.amountInPaise,
      commissionId: commission?.commissionId || null,
      innovationHacksSharePaise: commission?.innovationHacksSharePaise || 0,
      mandapamOwnerSharePaise: commission?.mandapamOwnerSharePaise || 0,
      commissionTransferStatus: commissionTransfer?.mandapamTransferStatus || commission?.mandapamTransferStatus,
    },
  });

  return {
    alreadyProcessed: false,
    serviceChargePayment: sc,
    commission,
    commissionTransfer,
  };
}

// ============================================================================
// 5. 60:40 Commission Allocation & Mandapam Transfer (Section 9 & 10)
// ============================================================================

export async function allocateCommission({
  serviceChargePaymentId,
  actualGatewayFeePaise = null,
  actualGatewayGstPaise = null,
  actualRouteTransferFeePaise = null,
  sourceTrigger = 'service_charge_verified',
}) {
  const scSnap = await paths.serviceChargePayment(serviceChargePaymentId).get();
  if (!scSnap.exists) throw notFound('Service charge payment not found', 'SERVICE_CHARGE_NOT_FOUND');
  const sc = scSnap.data();

  if (sc.paymentStatus !== 'paid' && sc.paymentStatus !== 'captured') {
    throw badRequest('Commission can only be allocated after verified service charge payment', 'SERVICE_CHARGE_UNPAID');
  }

  const commissionId = `COM-${sc.eventId}`;
  const comRef = paths.commissionLedgerDoc(commissionId);

  const [orgSnap, existingComSnap] = await Promise.all([
    paths.organization(sc.organizationId).get(),
    comRef.get(),
  ]);

  if (existingComSnap.exists) {
    return existingComSnap.data();
  }

  const org = orgSnap.exists ? orgSnap.data() : {};
  const bankStatus = org.payoutAccount?.verificationStatus || org.payoutBankStatus || BANK_ACCOUNT_STATUSES.NOT_CONFIGURED;
  const config = sc.configSnapshot || (await getEffectiveFinanceConfig());

  const calc = calculateCommission({
    grossServiceChargePaise: sc.amountInPaise,
    config,
    actualGatewayFeePaise: actualGatewayFeePaise ?? sc.actualGatewayFeePaise,
    actualGatewayGstPaise: actualGatewayGstPaise ?? sc.actualGatewayGstPaise,
    actualRouteTransferFeePaise,
  });

  let mandapamTransferStatus = 'pending_transfer';
  if (calc.requiresManualReview) {
    mandapamTransferStatus = 'manual_review_required';
  } else if (bankStatus !== BANK_ACCOUNT_STATUSES.VERIFIED) {
    mandapamTransferStatus = 'blocked_unverified_bank';
  } else if (!(isAutomaticPayoutsEnabled() && isRouteEnabled())) {
    mandapamTransferStatus = 'awaiting_provider_approval';
  }

  const comDoc = {
    commissionId,
    eventId: sc.eventId,
    mandapamId: sc.organizationId,
    organizationId: sc.organizationId,
    clientId: sc.clientId || null,
    serviceChargePaymentId,
    transactionId: commissionId,
    paymentOrderId: sc.providerOrderId || null,
    providerPaymentId: sc.providerPaymentId || null,
    providerTransferId: null,
    providerSettlementId: null,
    amountInPaise: calc.netDistributablePaise,
    currency: 'INR',
    paymentStatus: 'paid',
    settlementStatus: calc.requiresManualReview ? 'manual_review_required' : 'allocated',
    allocationStatus: calc.requiresManualReview ? 'manual_review_required' : 'allocated',
    companySettlementStatus: calc.requiresManualReview ? 'manual_review_required' : 'retained_in_merchant_settlement',
    mandapamTransferStatus,
    mandapamBankStatusAtAllocation: bankStatus,
    mandapamLinkedAccountId: org.payoutAccount?.providerLinkedAccountId || null,
    ...calc,
    sourceTrigger,
    createdAtIso: new Date().toISOString(),
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  };

  await db.runTransaction(async (tx) => {
    const check = await tx.get(comRef);
    if (check.exists) return;

    tx.set(comRef, comDoc);

    if (calc.requiresManualReview) {
      tx.set(
        paths.event(sc.organizationId, sc.eventId),
        {
          payoutWorkflowStatus: PAYOUT_STATES.MANUAL_REVIEW_REQUIRED,
          manualReviewReason: calc.reviewReason,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
    } else {
      appendFinancialLedgerEntry(
        {
          eventId: sc.eventId,
          mandapamId: sc.organizationId,
          clientId: sc.clientId || null,
          transactionId: `${commissionId}-IH`,
          paymentOrderId: sc.providerOrderId || null,
          providerPaymentId: sc.providerPaymentId || null,
          amountInPaise: calc.innovationHacksSharePaise,
          currency: 'INR',
          paymentStatus: 'paid',
          settlementStatus: 'retained_in_merchant_settlement',
          entryType: 'commission_allocation_company',
          direction: 'credit',
          description: `Innovation Hacks ${calc.companySharePct}% net service charge share`,
          metadata: { commissionId, configVersion: calc.configVersion },
        },
        tx
      );

      appendFinancialLedgerEntry(
        {
          eventId: sc.eventId,
          mandapamId: sc.organizationId,
          clientId: sc.clientId || null,
          transactionId: `${commissionId}-MDP`,
          paymentOrderId: sc.providerOrderId || null,
          providerPaymentId: sc.providerPaymentId || null,
          amountInPaise: calc.mandapamOwnerSharePaise,
          currency: 'INR',
          paymentStatus: 'paid',
          settlementStatus: mandapamTransferStatus,
          entryType: 'commission_allocation_mandapam',
          direction: 'credit',
          description: `Mandapam Owner ${calc.mandapamSharePct}% net service charge share`,
          metadata: { commissionId, configVersion: calc.configVersion, bankStatus },
        },
        tx
      );
    }
  });

  if (calc.requiresManualReview) {
    await writePlatformAuditLog({
      organizationId: sc.organizationId,
      action: 'COMMISSION_NEGATIVE_DISTRIBUTABLE_FLAGGED',
      severity: 'critical',
      targetType: 'commissionLedger',
      targetId: commissionId,
      metadata: { eventId: sc.eventId, ...calc },
    });
  }

  return (await comRef.get()).data();
}

export async function initiateCommissionTransfer({ commissionId, actor = null, isRetry = false }) {
  const comRef = paths.commissionLedgerDoc(commissionId);
  const comSnap = await comRef.get();
  if (!comSnap.exists) throw notFound('Commission ledger entry not found', 'COMMISSION_NOT_FOUND');
  const com = comSnap.data();

  if (com.requiresManualReview || Number(com.mandapamOwnerSharePaise || 0) <= 0) {
    throw badRequest('Commission requires manual review or has zero distributable Mandapam share', 'COMMISSION_NOT_ELIGIBLE');
  }

  // Prevent duplicate commission transfers (Section 10)
  if (['initiated', 'processing', 'settled'].includes(com.mandapamTransferStatus)) {
    throw conflict(
      `Mandapam commission transfer is already ${com.mandapamTransferStatus} (ref: ${com.providerTransferId || 'auto'}). Duplicate transfer prevented.`,
      'COMMISSION_ALREADY_TRANSFERRED'
    );
  }
  if (com.providerTransferId && !isRetry && com.mandapamTransferStatus !== 'failed') {
    throw conflict('Commission transfer has already been dispatched', 'COMMISSION_ALREADY_TRANSFERRED');
  }

  // Strictly block unverified Mandapam bank accounts (Section 4)
  const orgSnap = await paths.organization(com.organizationId).get();
  const org = orgSnap.exists ? orgSnap.data() : {};
  const bankStatus = org.payoutAccount?.verificationStatus || org.payoutBankStatus || BANK_ACCOUNT_STATUSES.NOT_CONFIGURED;
  const linkedAccountId = org.payoutAccount?.providerLinkedAccountId || com.mandapamLinkedAccountId;

  if (bankStatus !== BANK_ACCOUNT_STATUSES.VERIFIED || !linkedAccountId) {
    await comRef.set(
      {
        mandapamTransferStatus: 'blocked_unverified_bank',
        failureReason: 'Mandapam owner commission bank account is not verified or missing provider linked account ID.',
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
    throw badRequest(
      'Cannot initiate commission transfer: Mandapam owner bank account is not verified.',
      'MANDAPAM_BANK_NOT_VERIFIED'
    );
  }

  const attemptCount = Number(com.transferAttemptCount || 0) + 1;
  const idempotencyKey = `COMXFER_${commissionId}_A${attemptCount}`;

  try {
    const adapter = getPaymentProviderAdapter();
    const providerResp = await adapter.createCommissionTransfer({
      providerPaymentId: com.providerPaymentId,
      linkedAccountId,
      amountPaise: com.mandapamOwnerSharePaise,
      idempotencyKey,
      notes: {
        purpose: 'mandapam_commission',
        commissionId,
        eventId: com.eventId,
        organizationId: com.organizationId,
      },
    });

    const item = providerResp?.items?.[0] || providerResp;
    const providerTransferId = item?.id || generatePrefixedId('trf_com');

    await db.runTransaction(async (tx) => {
      tx.set(
        comRef,
        {
          providerTransferId,
          mandapamTransferStatus: 'initiated',
          settlementStatus: 'transfer_initiated', // Never mark 'settled' until webhook confirms!
          transferAttemptCount: attemptCount,
          lastIdempotencyKey: idempotencyKey,
          failureReason: null,
          transferInitiatedAt: new Date().toISOString(),
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );

      tx.set(paths.razorpayTransferReference(providerTransferId), {
        transferId: providerTransferId,
        purpose: 'mandapam_commission',
        commissionId,
        organizationId: com.organizationId,
        eventId: com.eventId,
        amountPaise: com.mandapamOwnerSharePaise,
        createdAt: FieldValue.serverTimestamp(),
      });

      appendFinancialLedgerEntry(
        {
          eventId: com.eventId,
          mandapamId: com.organizationId,
          clientId: com.clientId || null,
          transactionId: providerTransferId,
          paymentOrderId: com.paymentOrderId || null,
          providerPaymentId: com.providerPaymentId || null,
          providerTransferId,
          amountInPaise: com.mandapamOwnerSharePaise,
          currency: 'INR',
          paymentStatus: 'paid',
          settlementStatus: 'initiated',
          entryType: 'commission_transfer_initiated',
          direction: 'debit',
          description: `Mandapam 40% commission transfer initiated to verified linked account ${linkedAccountId}`,
          metadata: { commissionId, attemptCount, idempotencyKey },
        },
        tx
      );
    });

    await writeOrgAuditLog(com.organizationId, {
      actorUid: actor?.uid || 'system',
      actorRole: actor?.role || 'system',
      action: 'MANDAPAM_COMMISSION_TRANSFER_INITIATED',
      targetType: 'commissionLedger',
      targetId: commissionId,
      metadata: { eventId: com.eventId, providerTransferId, amountPaise: com.mandapamOwnerSharePaise },
    });

    return (await comRef.get()).data();
  } catch (err) {
    await comRef.set(
      {
        mandapamTransferStatus: 'failed',
        settlementStatus: 'transfer_failed',
        transferAttemptCount: attemptCount,
        failureReason: err.message || 'Commission transfer failed at payment provider',
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

    await writePlatformAuditLog({
      organizationId: com.organizationId,
      action: 'MANDAPAM_COMMISSION_TRANSFER_FAILED',
      severity: 'high',
      targetType: 'commissionLedger',
      targetId: commissionId,
      metadata: { eventId: com.eventId, error: err.message, attemptCount },
    });

    return (await comRef.get()).data();
  }
}

async function attemptAutomaticCommissionTransfer(commissionId) {
  const comSnap = await paths.commissionLedgerDoc(commissionId).get();
  if (!comSnap.exists) return null;
  const com = comSnap.data();
  if (com.mandapamTransferStatus !== 'pending_transfer') {
    return com;
  }
  try {
    return await initiateCommissionTransfer({ commissionId });
  } catch {
    return (await paths.commissionLedgerDoc(commissionId).get()).data();
  }
}

// ============================================================================
// 6. Client Payout Engine — Strictly Provider-Managed Digital Moi Only! (Section 11)
// ============================================================================

async function computeEventCollectionTotals(organizationId, eventId) {
  const [summarySnap, contribSnap, payoutsSnap] = await Promise.all([
    paths.eventStatsSummary(organizationId, eventId).get(),
    paths.contributions(organizationId, eventId).get(),
    paths.payouts().where('eventId', '==', eventId).get(),
  ]);

  const summary = summarySnap.exists ? summarySnap.data() : {};
  const contributions = contribSnap.docs.map((d) => d.data());
  const payouts = payoutsSnap.docs
    .map((d) => d.data())
    .sort((a, b) => String(b.createdAtIso || '').localeCompare(String(a.createdAtIso || '')));

  let cashMoiPaise = 0;
  let directUpiConfirmedPaise = 0;
  let directUpiPendingPaise = 0;
  let pendingDirectUpiCount = 0;
  let providerManagedMoiPaise = 0;
  let pendingProviderPaymentPaise = 0;
  let refundPaise = 0;
  let reversedPaise = 0;
  let actualProviderManagedFeesPaise = 0;
  let hasActualProviderFees = false;

  for (const c of contributions) {
    cashMoiPaise += Number(c.cashAmountPaise || 0);

    // Direct-to-client UPI Moi (Section 7B)
    const extUpi = Number(c.externalUpiAmountPaise || 0);
    if (extUpi > 0) {
      if (c.directUpiVerificationStatus === 'pending_verification' || c.paymentStatus === 'pending_verification') {
        directUpiPendingPaise += extUpi;
        pendingDirectUpiCount += 1;
      } else if (c.directUpiVerificationStatus !== 'rejected') {
        directUpiConfirmedPaise += extUpi;
      }
    }

    // Provider-Managed Digital Moi (Section 7C)
    const onlineAmt = Number(c.onlineAmountPaise || 0);
    if (c.paymentStatus === 'captured' || c.paymentStatus === 'partially_refunded' || c.paymentStatus === 'refunded' || c.paymentStatus === 'reversed') {
      providerManagedMoiPaise += onlineAmt;
      refundPaise += Number(c.refundedAmountPaise || 0);
      if (c.paymentStatus === 'reversed') {
        reversedPaise += Number(c.reversedAmountPaise || onlineAmt);
      }
      if (c.providerFeePaise !== undefined && c.providerFeePaise !== null) {
        actualProviderManagedFeesPaise += Number(c.providerFeePaise);
        hasActualProviderFees = true;
      }
    } else if (c.paymentStatus === 'pending' && Number(c.expectedOnlineAmountPaise || 0) > 0) {
      pendingProviderPaymentPaise += Number(c.expectedOnlineAmountPaise || 0);
    }
  }

  // Fallback to summary totals if seeded events had summary values without individual records
  if (contributions.length === 0 && summarySnap.exists) {
    cashMoiPaise = Number(summary.totalCashPaise || 0);
    directUpiConfirmedPaise = Number(summary.totalDirectUpiPaise ?? summary.totalExternalUpiPaise ?? 0);
    providerManagedMoiPaise = Number(summary.totalProviderManagedMoiPaise ?? summary.totalVerifiedUpiPaise ?? 0);
    refundPaise = Number(summary.totalRefundPaise || 0);
    reversedPaise = Number(summary.totalReversedPaise || 0);
  }

  const clientPayouts = payouts.filter((p) => p.type !== 'commission');
  const settledClientPayoutPaise = clientPayouts
    .filter((p) => p.settlementStatus === 'settled')
    .reduce((acc, p) => acc + Number(p.amountInPaise || 0), 0);

  const pendingClientPayoutPaise = clientPayouts
    .filter((p) => ['initiated', 'queued', 'processing', 'settlement_processing'].includes(p.settlementStatus))
    .reduce((acc, p) => acc + Number(p.amountInPaise || 0), 0);

  const onHoldPaise = clientPayouts
    .filter((p) => p.settlementStatus === 'on_hold')
    .reduce((acc, p) => acc + Number(p.amountInPaise || 0), 0);

  const totalRecordedMoiPaise = cashMoiPaise + directUpiConfirmedPaise + providerManagedMoiPaise;
  const pendingVerificationPaise = directUpiPendingPaise + pendingProviderPaymentPaise;

  return {
    summary,
    contributions,
    payouts,
    clientPayouts,
    cashMoiPaise,
    directUpiConfirmedPaise,
    directUpiPendingPaise,
    pendingDirectUpiCount,
    providerManagedMoiPaise,
    pendingProviderPaymentPaise,
    pendingVerificationPaise,
    totalRecordedMoiPaise,
    refundPaise,
    reversedPaise,
    actualProviderManagedFeesPaise: hasActualProviderFees ? actualProviderManagedFeesPaise : null,
    settledClientPayoutPaise,
    pendingClientPayoutPaise,
    onHoldPaise,
  };
}

export async function initiateClientPayout({
  organizationId,
  eventId,
  actor,
  idempotencyKey = null,
}) {
  const eventRef = paths.event(organizationId, eventId);
  const [eventSnap, financeConfig, beneficiaries, scRecords, totals] = await Promise.all([
    eventRef.get(),
    getEffectiveFinanceConfig(),
    listEventBeneficiaries(organizationId, eventId),
    getEventServiceChargeRecords(eventId),
    computeEventCollectionTotals(organizationId, eventId),
  ]);

  if (!eventSnap.exists) throw notFound('Event not found', 'EVENT_NOT_FOUND');
  const event = eventSnap.data();

  // 1. Event must be closed
  const isEventClosed = ['ended', 'closed', 'archived'].includes(String(event.status || '').toLowerCase());
  if (!isEventClosed) {
    throw badRequest(
      'Close the event before requesting final payout settlement.',
      'EVENT_MUST_BE_CLOSED'
    );
  }

  // 2. Check reconciliation blockers
  if (totals.pendingDirectUpiCount > 0 || Number(totals.summary.pendingPaymentCount || 0) > 0) {
    throw badRequest(
      'Resolve pending Direct UPI verifications and unsettled payment intents before requesting payout.',
      'RECONCILIATION_REQUIRED'
    );
  }

  // 3. Check ₹400 service charge payment status
  const paidSc = scRecords.find((r) => r.paymentStatus === 'paid' || r.paymentStatus === 'captured');
  if (!paidSc && event.serviceChargeStatus !== 'paid') {
    const feeBreakdown = calculateCommission({
      grossServiceChargePaise: financeConfig.serviceChargePaise,
      config: financeConfig,
    });
    throw badRequest(
      `The ₹${(financeConfig.serviceChargePaise / 100).toFixed(0)} event service charge must be paid and verified before requesting payout.`,
      'SERVICE_CHARGE_REQUIRED',
      { serviceChargeRequired: true, feeBreakdown }
    );
  }

  // 4. Compute available payout balance STRICTLY from Provider-Managed Digital Moi
  //    (NEVER Cash Moi, NEVER Direct-to-Client UPI Moi!)
  const payoutBalance = calculateAvailablePayoutBalance({
    providerManagedMoiPaise: totals.providerManagedMoiPaise,
    refundPaise: totals.refundPaise,
    reversedPaise: totals.reversedPaise,
    providerManagedFeesPaise: totals.actualProviderManagedFeesPaise,
    settledClientPayoutPaise: totals.settledClientPayoutPaise,
    pendingClientPayoutPaise: totals.pendingClientPayoutPaise,
    onHoldPaise: totals.onHoldPaise,
    config: paidSc?.configSnapshot || financeConfig,
  });

  // 5. If event ONLY has Cash and/or Direct UPI (zero Provider-Managed Moi), complete cleanly with NO transfer!
  if (totals.providerManagedMoiPaise === 0) {
    await eventRef.set(
      {
        payoutWorkflowStatus: PAYOUT_STATES.COMPLETED,
        payoutCompletionNote:
          'All Moi was received via Cash and/or Direct-to-Client UPI. Service charge verified; no platform payout transfer needed.',
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
    return {
      completedWithoutTransfer: true,
      workflowState: PAYOUT_STATES.COMPLETED,
      payoutBalance,
      payouts: [],
      message:
        'Event service workflow completed cleanly. No client transfer initiated because all Moi was already received via Cash and/or Direct UPI.',
    };
  }

  // 6. Verify all active beneficiaries total 100% and are verified
  if (beneficiaries.length === 0) {
    throw badRequest('At least one verified event beneficiary is required before initiating digital payout.', 'BENEFICIARY_VERIFICATION_REQUIRED');
  }
  const unverified = beneficiaries.filter((b) => b.verificationStatus !== BANK_ACCOUNT_STATUSES.VERIFIED);
  if (unverified.length > 0) {
    throw badRequest(
      'All active event beneficiaries must be verified before initiating client payout.',
      'BENEFICIARY_VERIFICATION_REQUIRED',
      { unverifiedBeneficiaryIds: unverified.map((b) => b.beneficiaryId) }
    );
  }

  // 7. Prevent duplicate simultaneous payout / already settled payout
  if (totals.pendingClientPayoutPaise > 0) {
    throw conflict(
      'A client payout is already initiated or processing for this event. Wait for provider confirmation before retrying.',
      'DUPLICATE_PAYOUT_PREVENTED'
    );
  }

  if (payoutBalance.availableDigitalPayoutBalancePaise <= 0) {
    await eventRef.set(
      {
        payoutWorkflowStatus:
          totals.settledClientPayoutPaise > 0
            ? PAYOUT_STATES.COMPLETED
            : PAYOUT_STATES.INSUFFICIENT_AVAILABLE_BALANCE,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
    throw badRequest(
      totals.settledClientPayoutPaise > 0
        ? 'All eligible provider-managed digital Moi funds have already been paid out.'
        : 'Insufficient available provider-managed digital balance after refunds, reversals, and provider processing fees.',
      totals.settledClientPayoutPaise > 0 ? 'PAYOUT_ALREADY_COMPLETED' : 'INSUFFICIENT_AVAILABLE_BALANCE',
      { payoutBalance }
    );
  }

  // 8. Atomic transaction lock on the event to prevent concurrent duplicate payout requests!
  const batchKey = idempotencyKey || `CPAY_${eventId}_${Date.now()}`;
  const slices = splitAmountAcrossBeneficiaries(
    payoutBalance.availableDigitalPayoutBalancePaise,
    beneficiaries
  );

  // Determine a captured provider payment ID if available (for Route payment transfers)
  const capturedContribution = totals.contributions.find(
    (c) => c.paymentStatus === 'captured' && c.razorpayPaymentId
  );

  const createdPayoutDocs = [];
  await db.runTransaction(async (tx) => {
    const freshEventSnap = await tx.get(eventRef);
    const freshEvent = freshEventSnap.data();
    if (freshEvent?.payoutDispatchInProgress === true) {
      throw conflict('Another payout request is currently executing for this event.', 'DUPLICATE_PAYOUT_PREVENTED');
    }
    if (idempotencyKey && freshEvent?.lastPayoutIdempotencyKey === idempotencyKey) {
      throw conflict('Duplicate payout request idempotency key detected.', 'DUPLICATE_PAYOUT_PREVENTED');
    }

    tx.set(
      eventRef,
      {
        payoutDispatchInProgress: true,
        lastPayoutIdempotencyKey: batchKey,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
  });

  // 9. Execute independent provider payout for each verified beneficiary slice
  //    NOTE: Completely independent of Mandapam commission transfer status! (Section 11)
  const adapter = getPaymentProviderAdapter();
  let successCount = 0;
  let failureCount = 0;

  try {
    for (let idx = 0; idx < slices.length; idx += 1) {
      const slice = slices[idx];
      if (slice.amountPaise <= 0) continue;

      const payoutId = generatePrefixedId('PAYOUT');
      const sliceIdempotencyKey = `${batchKey}_B${idx + 1}`;
      const ben = slice.beneficiary;
      const nowIso = new Date().toISOString();

      let providerTransferId = null;
      let settlementStatus = 'initiated';
      let failureReason = null;

      try {
        const providerResp = await adapter.createClientPayout({
          providerPaymentId: capturedContribution?.razorpayPaymentId || null,
          linkedAccountId: ben.providerLinkedAccountId || ben.beneficiaryId,
          amountPaise: slice.amountPaise,
          idempotencyKey: sliceIdempotencyKey,
          beneficiary: ben,
          notes: {
            purpose: 'client_payout',
            payoutId,
            eventId,
            organizationId,
            beneficiaryId: ben.beneficiaryId,
            allocationPercentage: String(slice.allocationPercentage),
          },
        });
        const item = providerResp?.items?.[0] || providerResp;
        providerTransferId = item?.id || generatePrefixedId('trf_cli');
        settlementStatus = 'initiated'; // NEVER 'settled' until bank settlement webhook confirms!
        successCount += 1;
      } catch (err) {
        settlementStatus = 'failed';
        failureReason = err.message || 'Provider payout initiation failed';
        failureCount += 1;
      }

      const payoutDoc = {
        payoutId,
        type: 'client_payout',
        eventId,
        mandapamId: organizationId,
        organizationId,
        clientId: event.clientUid || null,
        beneficiaryId: ben.beneficiaryId,
        beneficiaryName: ben.beneficiaryName,
        destinationType: ben.destinationType,
        maskedAccountNumber: ben.maskedAccountNumber || null,
        ifscCode: ben.ifscCode || null,
        upiId: ben.upiId || null,
        allocationPercentage: slice.allocationPercentage,
        transactionId: payoutId,
        paymentOrderId: paidSc?.providerOrderId || null,
        providerPaymentId: capturedContribution?.razorpayPaymentId || null,
        providerTransferId,
        providerSettlementId: null,
        utr: null,
        amountInPaise: slice.amountPaise,
        currency: 'INR',
        paymentStatus: 'captured',
        settlementStatus,
        failureReason,
        idempotencyKey: sliceIdempotencyKey,
        attemptCount: 1,
        initiatedByUid: actor?.uid || null,
        initiatedByRole: actor?.role || 'owner',
        createdAtIso: nowIso,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      };

      await db.runTransaction(async (tx) => {
        tx.set(paths.payout(payoutId), payoutDoc);

        if (providerTransferId) {
          tx.set(paths.razorpayTransferReference(providerTransferId), {
            transferId: providerTransferId,
            purpose: 'client_payout',
            payoutId,
            organizationId,
            eventId,
            beneficiaryId: ben.beneficiaryId,
            amountPaise: slice.amountPaise,
            createdAt: FieldValue.serverTimestamp(),
          });
        }

        appendFinancialLedgerEntry(
          {
            eventId,
            mandapamId: organizationId,
            clientId: event.clientUid || null,
            transactionId: payoutId,
            paymentOrderId: paidSc?.providerOrderId || null,
            providerPaymentId: capturedContribution?.razorpayPaymentId || null,
            providerTransferId,
            amountInPaise: slice.amountPaise,
            currency: 'INR',
            paymentStatus: 'captured',
            settlementStatus,
            entryType: settlementStatus === 'failed' ? 'client_payout_failed' : 'client_payout_initiated',
            direction: 'debit',
            description: `Client payout (${slice.allocationPercentage}%) to ${ben.beneficiaryName}`,
            metadata: { payoutId, beneficiaryId: ben.beneficiaryId, failureReason },
          },
          tx
        );
      });

      createdPayoutDocs.push(payoutDoc);
    }

    const nextWorkflowState =
      successCount > 0 && failureCount > 0
        ? PAYOUT_STATES.PAYOUT_PARTIALLY_COMPLETED
        : successCount > 0
        ? PAYOUT_STATES.PAYOUT_INITIATED
        : PAYOUT_STATES.PAYOUT_FAILED;

    await eventRef.set(
      {
        payoutDispatchInProgress: false,
        payoutWorkflowStatus: nextWorkflowState,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

    await writeOrgAuditLog(organizationId, {
      actorUid: actor?.uid,
      actorEmail: actor?.email,
      actorRole: actor?.role || 'owner',
      action: 'CLIENT_PAYOUT_BATCH_DISPATCHED',
      targetType: 'event',
      targetId: eventId,
      metadata: {
        totalPayoutPaise: payoutBalance.availableDigitalPayoutBalancePaise,
        beneficiaryCount: createdPayoutDocs.length,
        successCount,
        failureCount,
        workflowState: nextWorkflowState,
      },
    });

    return {
      completedWithoutTransfer: false,
      workflowState: nextWorkflowState,
      totalPayoutPaise: payoutBalance.availableDigitalPayoutBalancePaise,
      payoutBalance,
      payouts: createdPayoutDocs,
      successCount,
      failureCount,
    };
  } finally {
    await eventRef.set({ payoutDispatchInProgress: false }, { merge: true }).catch(() => {});
  }
}

// ============================================================================
// 7. Settlement & Transfer Webhook Handler (Section 14 & 15)
// ============================================================================

export async function handleSettlementWebhook({
  eventName,
  transferEntity = null,
  settlementEntity = null,
  refundEntity = null,
  paymentEntity = null,
  webhookEventId = null,
}) {
  // 1. Transfer events (`transfer.processed`, `transfer.settled`, `transfer.failed`)
  if (eventName.startsWith('transfer.') && transferEntity?.id) {
    const trId = transferEntity.id;
    const refSnap = await paths.razorpayTransferReference(trId).get();
    if (!refSnap.exists) {
      return { handled: false, reason: 'unknown_transfer_reference', transferId: trId };
    }
    const ref = refSnap.data();

    const mappedStatus =
      eventName === 'transfer.settled'
        ? 'settled'
        : eventName === 'transfer.failed'
        ? 'failed'
        : 'processing';

    const utr = transferEntity.recipient_settlement_id || transferEntity.utr || null;

    if (ref.purpose === 'mandapam_commission' && ref.commissionId) {
      const comRef = paths.commissionLedgerDoc(ref.commissionId);
      await db.runTransaction(async (tx) => {
        const snap = await tx.get(comRef);
        if (!snap.exists) return;
        const current = snap.data();
        // Out-of-order guard: never regress a settled transfer back to processing!
        if (current.mandapamTransferStatus === 'settled' && mappedStatus !== 'settled') {
          return;
        }
        tx.set(
          comRef,
          {
            mandapamTransferStatus: mappedStatus,
            settlementStatus: mappedStatus,
            providerSettlementId: utr || current.providerSettlementId || null,
            utr: utr || current.utr || null,
            failureReason: mappedStatus === 'failed' ? transferEntity.error?.description || 'Transfer failed' : null,
            settledAtIso: mappedStatus === 'settled' ? new Date().toISOString() : current.settledAtIso || null,
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );

        appendFinancialLedgerEntry(
          {
            eventId: current.eventId,
            mandapamId: current.organizationId,
            clientId: current.clientId || null,
            transactionId: `${trId}_${mappedStatus}`,
            providerPaymentId: current.providerPaymentId || null,
            providerTransferId: trId,
            providerSettlementId: utr,
            amountInPaise: current.mandapamOwnerSharePaise,
            currency: 'INR',
            paymentStatus: 'paid',
            settlementStatus: mappedStatus,
            entryType: `commission_transfer_${mappedStatus}`,
            direction: 'debit',
            description: `Mandapam commission transfer webhook: ${eventName}`,
            metadata: { commissionId: ref.commissionId, webhookEventId },
          },
          tx
        );
      });
      return { handled: true, purpose: 'mandapam_commission', commissionId: ref.commissionId, status: mappedStatus };
    }

    if (ref.purpose === 'client_payout' && ref.payoutId) {
      const payoutRef = paths.payout(ref.payoutId);
      await db.runTransaction(async (tx) => {
        const snap = await tx.get(payoutRef);
        if (!snap.exists) return;
        const current = snap.data();
        if (current.settlementStatus === 'settled' && mappedStatus !== 'settled') {
          return;
        }
        tx.set(
          payoutRef,
          {
            settlementStatus: mappedStatus,
            providerSettlementId: utr || current.providerSettlementId || null,
            utr: utr || current.utr || null,
            failureReason: mappedStatus === 'failed' ? transferEntity.error?.description || 'Client payout failed' : null,
            settledAtIso: mappedStatus === 'settled' ? new Date().toISOString() : current.settledAtIso || null,
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );

        appendFinancialLedgerEntry(
          {
            eventId: current.eventId,
            mandapamId: current.organizationId,
            clientId: current.clientId || null,
            transactionId: `${trId}_${mappedStatus}`,
            providerPaymentId: current.providerPaymentId || null,
            providerTransferId: trId,
            providerSettlementId: utr,
            amountInPaise: current.amountInPaise,
            currency: 'INR',
            paymentStatus: 'captured',
            settlementStatus: mappedStatus,
            entryType: `client_payout_${mappedStatus}`,
            direction: 'debit',
            description: `Client payout webhook: ${eventName} (${current.beneficiaryName})`,
            metadata: { payoutId: ref.payoutId, webhookEventId },
          },
          tx
        );
      });

      // Recompute parent event workflow status cleanly across all beneficiary payouts
      await refreshEventPayoutWorkflowStatus(ref.organizationId, ref.eventId);

      return { handled: true, purpose: 'client_payout', payoutId: ref.payoutId, status: mappedStatus };
    }
  }

  // 2. Payment Reversal / Dispute (`payment.reversed` or `payment.dispute.created`)
  if ((eventName === 'payment.reversed' || eventName === 'payment.dispute.created') && paymentEntity?.id) {
    const payRefSnap = await paths.razorpayPaymentReference(paymentEntity.id).get();
    if (payRefSnap.exists) {
      const payRef = payRefSnap.data();
      if (payRef.contributionId) {
        const contribRef = paths.contribution(payRef.organizationId, payRef.eventId, payRef.contributionId);
        const amountPaise = Number(paymentEntity.amount || payRef.amountPaise || 0);
        await db.runTransaction(async (tx) => {
          const snap = await tx.get(contribRef);
          if (!snap.exists) return;
          tx.set(
            contribRef,
            {
              paymentStatus: eventName === 'payment.reversed' ? 'reversed' : 'disputed',
              reversedAmountPaise: amountPaise,
              updatedAt: FieldValue.serverTimestamp(),
            },
            { merge: true }
          );
          tx.set(
            paths.eventStatsSummary(payRef.organizationId, payRef.eventId),
            {
              totalReversedPaise: FieldValue.increment(amountPaise),
              pendingSettlementPaise: FieldValue.increment(-amountPaise),
              updatedAt: FieldValue.serverTimestamp(),
            },
            { merge: true }
          );
          if (eventName === 'payment.dispute.created') {
            tx.set(
              paths.event(payRef.organizationId, payRef.eventId),
              {
                settlementOnHold: true,
                payoutWorkflowStatus: PAYOUT_STATES.SETTLEMENT_ON_HOLD,
                updatedAt: FieldValue.serverTimestamp(),
              },
              { merge: true }
            );
          }
          appendFinancialLedgerEntry(
            {
              eventId: payRef.eventId,
              mandapamId: payRef.organizationId,
              transactionId: `${paymentEntity.id}_${eventName}`,
              providerPaymentId: paymentEntity.id,
              amountInPaise: amountPaise,
              currency: 'INR',
              paymentStatus: eventName === 'payment.reversed' ? 'reversed' : 'disputed',
              settlementStatus: 'on_hold',
              entryType: eventName === 'payment.reversed' ? 'payment_reversed' : 'payment_disputed',
              direction: 'debit',
              description: `Provider webhook ${eventName} on payment ${paymentEntity.id}`,
              metadata: { contributionId: payRef.contributionId, webhookEventId },
            },
            tx
          );
        });
        return { handled: true, status: eventName, contributionId: payRef.contributionId };
      }
    }
  }

  // 3. Refund Webhook (`refund.processed` / `refund.created`) -> reflect in contribution + ledger
  if (eventName.startsWith('refund.') && refundEntity?.payment_id) {
    const payRefSnap = await paths.razorpayPaymentReference(refundEntity.payment_id).get();
    if (payRefSnap.exists) {
      const payRef = payRefSnap.data();
      if (payRef.contributionId) {
        const contribRef = paths.contribution(payRef.organizationId, payRef.eventId, payRef.contributionId);
        const refundAmt = Number(refundEntity.amount || 0);
        await db.runTransaction(async (tx) => {
          const snap = await tx.get(contribRef);
          if (!snap.exists) return;
          const current = snap.data();
          if (current.lastRefundId === refundEntity.id) return; // idempotent
          const nextRefunded = Number(current.refundedAmountPaise || 0) + refundAmt;
          const isFull = nextRefunded >= Number(current.onlineAmountPaise || 0);
          tx.set(
            contribRef,
            {
              refundedAmountPaise: nextRefunded,
              paymentStatus: isFull ? 'refunded' : 'partially_refunded',
              lastRefundId: refundEntity.id,
              updatedAt: FieldValue.serverTimestamp(),
            },
            { merge: true }
          );
          tx.set(
            paths.eventStatsSummary(payRef.organizationId, payRef.eventId),
            {
              totalRefundPaise: FieldValue.increment(refundAmt),
              pendingSettlementPaise: FieldValue.increment(-refundAmt),
              updatedAt: FieldValue.serverTimestamp(),
            },
            { merge: true }
          );
          appendFinancialLedgerEntry(
            {
              eventId: payRef.eventId,
              mandapamId: payRef.organizationId,
              transactionId: refundEntity.id,
              providerPaymentId: refundEntity.payment_id,
              amountInPaise: refundAmt,
              currency: 'INR',
              paymentStatus: isFull ? 'refunded' : 'partially_refunded',
              settlementStatus: 'refunded',
              entryType: 'refund_processed',
              direction: 'debit',
              description: `Refund webhook ${eventName} (${refundEntity.id})`,
              metadata: { contributionId: payRef.contributionId, webhookEventId },
            },
            tx
          );
        });
      }
    }
  }

  // 4. Settlement webhook (`settlement.processed`)
  if (eventName === 'settlement.processed' && settlementEntity?.id) {
    const notes = settlementEntity.notes || {};
    if (notes.organizationId && notes.eventId) {
      await appendFinancialLedgerEntry({
        eventId: notes.eventId,
        mandapamId: notes.organizationId,
        transactionId: settlementEntity.id,
        providerSettlementId: settlementEntity.utr || settlementEntity.id,
        amountInPaise: Number(settlementEntity.amount || 0),
        currency: 'INR',
        paymentStatus: 'captured',
        settlementStatus: 'settled',
        entryType: 'bank_settlement_processed',
        direction: 'credit',
        description: `Provider bank settlement ${settlementEntity.id} (UTR: ${settlementEntity.utr || 'N/A'})`,
        metadata: { utr: settlementEntity.utr || null, webhookEventId },
      });
      return { handled: true, status: 'settlement_recorded', settlementId: settlementEntity.id };
    }
  }

  return { handled: false, eventName };
}

async function refreshEventPayoutWorkflowStatus(organizationId, eventId) {
  const payoutsSnap = await paths.payouts().where('eventId', '==', eventId).get();
  const clientPayouts = payoutsSnap.docs.map((d) => d.data()).filter((p) => p.type !== 'commission');
  if (clientPayouts.length === 0) return;

  const allSettled = clientPayouts.every((p) => p.settlementStatus === 'settled');
  const someSettled = clientPayouts.some((p) => p.settlementStatus === 'settled');
  const someFailed = clientPayouts.some((p) => p.settlementStatus === 'failed');
  const someProcessing = clientPayouts.some((p) => ['processing', 'settlement_processing'].includes(p.settlementStatus));

  let nextStatus = PAYOUT_STATES.PAYOUT_INITIATED;
  if (allSettled) nextStatus = PAYOUT_STATES.COMPLETED;
  else if (someSettled) nextStatus = PAYOUT_STATES.PAYOUT_PARTIALLY_COMPLETED;
  else if (someFailed) nextStatus = PAYOUT_STATES.PAYOUT_FAILED;
  else if (someProcessing) nextStatus = PAYOUT_STATES.SETTLEMENT_PROCESSING;

  await paths.event(organizationId, eventId).set(
    {
      payoutWorkflowStatus: nextStatus,
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true }
  );
}

// ============================================================================
// 8. Retry Failed Transfers, Reconciliation & Complete Dashboard Aggregator
// ============================================================================

export async function retryEligibleFailedTransfer({
  type, // 'commission' | 'client_payout'
  targetId,
  organizationId,
  eventId,
  actor,
}) {
  if (type === 'commission') {
    const comId = targetId || `COM-${eventId}`;
    const comSnap = await paths.commissionLedgerDoc(comId).get();
    if (!comSnap.exists) throw notFound('Commission record not found', 'COMMISSION_NOT_FOUND');
    const com = comSnap.data();
    if (com.organizationId !== organizationId && actor?.platformRole !== 'super_admin') {
      throw forbidden('Cross-mandapam retry denied', 'CROSS_ORG_DENIED');
    }
    if (!['failed', 'blocked_unverified_bank', 'awaiting_provider_approval', 'pending_transfer'].includes(com.mandapamTransferStatus)) {
      throw badRequest(
        `Commission transfer in status "${com.mandapamTransferStatus}" is not eligible for retry.`,
        'RETRY_NOT_ELIGIBLE'
      );
    }
    return initiateCommissionTransfer({ commissionId: comId, actor, isRetry: true });
  }

  if (type === 'client_payout') {
    const payoutRef = paths.payout(targetId);
    const payoutSnap = await payoutRef.get();
    if (!payoutSnap.exists) throw notFound('Client payout record not found', 'PAYOUT_NOT_FOUND');
    const payout = payoutSnap.data();
    if (payout.organizationId !== organizationId && actor?.platformRole !== 'super_admin') {
      throw forbidden('Cross-mandapam retry denied', 'CROSS_ORG_DENIED');
    }
    if (payout.settlementStatus !== 'failed') {
      throw badRequest(
        `Client payout in status "${payout.settlementStatus}" is not eligible for retry.`,
        'RETRY_NOT_ELIGIBLE'
      );
    }

    // Re-check beneficiary verification before retry
    const benSnap = await paths.eventBeneficiary(payout.organizationId, payout.eventId, payout.beneficiaryId).get();
    if (!benSnap.exists || benSnap.data().verificationStatus !== BANK_ACCOUNT_STATUSES.VERIFIED) {
      throw badRequest('Beneficiary must remain verified before retrying payout.', 'BENEFICIARY_VERIFICATION_REQUIRED');
    }
    const ben = benSnap.data();

    const nextAttempt = Number(payout.attemptCount || 1) + 1;
    const retryIdempotencyKey = `${payout.payoutId}_R${nextAttempt}`;
    const adapter = getPaymentProviderAdapter();

    try {
      const providerResp = await adapter.createClientPayout({
        providerPaymentId: payout.providerPaymentId || null,
        linkedAccountId: ben.providerLinkedAccountId || ben.beneficiaryId,
        amountPaise: payout.amountInPaise,
        idempotencyKey: retryIdempotencyKey,
        beneficiary: ben,
        notes: {
          purpose: 'client_payout_retry',
          payoutId: payout.payoutId,
          eventId: payout.eventId,
          organizationId: payout.organizationId,
          attempt: String(nextAttempt),
        },
      });
      const item = providerResp?.items?.[0] || providerResp;
      const providerTransferId = item?.id || generatePrefixedId('trf_cli');

      await db.runTransaction(async (tx) => {
        tx.set(
          payoutRef,
          {
            providerTransferId,
            settlementStatus: 'initiated',
            failureReason: null,
            attemptCount: nextAttempt,
            lastIdempotencyKey: retryIdempotencyKey,
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
        tx.set(paths.razorpayTransferReference(providerTransferId), {
          transferId: providerTransferId,
          purpose: 'client_payout',
          payoutId: payout.payoutId,
          organizationId: payout.organizationId,
          eventId: payout.eventId,
          beneficiaryId: payout.beneficiaryId,
          amountPaise: payout.amountInPaise,
          createdAt: FieldValue.serverTimestamp(),
        });
        appendFinancialLedgerEntry(
          {
            eventId: payout.eventId,
            mandapamId: payout.organizationId,
            clientId: payout.clientId || null,
            transactionId: `${payout.payoutId}_R${nextAttempt}`,
            providerTransferId,
            amountInPaise: payout.amountInPaise,
            currency: 'INR',
            paymentStatus: 'captured',
            settlementStatus: 'initiated',
            entryType: 'client_payout_retry_initiated',
            direction: 'debit',
            description: `Retry #${nextAttempt} for client payout ${payout.payoutId}`,
            metadata: { payoutId: payout.payoutId, attempt: nextAttempt },
          },
          tx
        );
      });

      await refreshEventPayoutWorkflowStatus(payout.organizationId, payout.eventId);
      return (await payoutRef.get()).data();
    } catch (err) {
      await payoutRef.set(
        {
          settlementStatus: 'failed',
          failureReason: err.message,
          attemptCount: nextAttempt,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
      throw err;
    }
  }

  throw badRequest('type must be "commission" or "client_payout"', 'INVALID_RETRY_TYPE');
}

export async function reconcileTransactions({ organizationId, eventId, actor = null }) {
  const [eventSnap, financeConfig, scRecords, comSnap, totals, beneficiaries] = await Promise.all([
    paths.event(organizationId, eventId).get(),
    getEffectiveFinanceConfig(),
    getEventServiceChargeRecords(eventId),
    paths.commissionLedgerDoc(`COM-${eventId}`).get(),
    computeEventCollectionTotals(organizationId, eventId),
    listEventBeneficiaries(organizationId, eventId),
  ]);

  if (!eventSnap.exists) throw notFound('Event not found', 'EVENT_NOT_FOUND');

  const issues = [];
  if (totals.pendingDirectUpiCount > 0) {
    issues.push({
      code: 'PENDING_DIRECT_UPI_VERIFICATION',
      severity: 'blocker',
      message: `${totals.pendingDirectUpiCount} Direct UPI Moi transaction(s) require manual confirmation against actual bank/UPI receipts.`,
      resolved: false,
    });
  }
  if (Number(totals.summary.pendingPaymentCount || 0) > 0) {
    issues.push({
      code: 'PENDING_PROVIDER_PAYMENTS',
      severity: 'blocker',
      message: `${totals.summary.pendingPaymentCount} provider payment order(s) are still pending confirmation.`,
      resolved: false,
    });
  }

  const paidSc = scRecords.find((r) => r.paymentStatus === 'paid' || r.paymentStatus === 'captured');
  const com = comSnap.exists ? comSnap.data() : null;

  if (com) {
    const checkSum =
      Number(com.innovationHacksSharePaise || 0) +
      Number(com.mandapamOwnerSharePaise || 0) +
      Number(com.totalDeductionsPaise || 0);
    if (!com.requiresManualReview && checkSum !== Number(com.grossServiceChargePaise || 0)) {
      issues.push({
        code: 'COMMISSION_RECONCILIATION_MISMATCH',
        severity: 'blocker',
        message: `Commission breakdown (${checkSum} paise) does not equal gross service charge (${com.grossServiceChargePaise} paise).`,
        resolved: false,
      });
    }
    if (com.mandapamTransferStatus === 'failed') {
      issues.push({
        code: 'MANDAPAM_COMMISSION_TRANSFER_FAILED',
        severity: 'warning',
        message: `Mandapam 40% commission transfer failed (${com.failureReason || 'provider error'}). Retry available.`,
        resolved: false,
      });
    }
  }

  const payoutBalance = calculateAvailablePayoutBalance({
    providerManagedMoiPaise: totals.providerManagedMoiPaise,
    refundPaise: totals.refundPaise,
    reversedPaise: totals.reversedPaise,
    providerManagedFeesPaise: totals.actualProviderManagedFeesPaise,
    settledClientPayoutPaise: totals.settledClientPayoutPaise,
    pendingClientPayoutPaise: totals.pendingClientPayoutPaise,
    onHoldPaise: totals.onHoldPaise,
    config: paidSc?.configSnapshot || financeConfig,
  });

  if (payoutBalance.hasShortfall) {
    issues.push({
      code: 'PAYOUT_SHORTFALL_DETECTED',
      severity: 'blocker',
      message: `Settled/pending payouts exceed eligible provider-managed balance by ${payoutBalance.shortfallPaise} paise (likely post-payout refund/reversal).`,
      resolved: false,
    });
  }

  const reportId = generatePrefixedId('REC');
  const reportDoc = {
    reconciliationReportId: reportId,
    eventId,
    mandapamId: organizationId,
    organizationId,
    status: issues.some((i) => i.severity === 'blocker')
      ? 'discrepancies_found'
      : issues.length > 0
      ? 'warnings_present'
      : 'reconciled',
    issueCount: issues.length,
    issues,
    metricsSnapshot: {
      cashMoiPaise: totals.cashMoiPaise,
      directUpiConfirmedPaise: totals.directUpiConfirmedPaise,
      directUpiPendingPaise: totals.directUpiPendingPaise,
      providerManagedMoiPaise: totals.providerManagedMoiPaise,
      totalRecordedMoiPaise: totals.totalRecordedMoiPaise,
      refundPaise: totals.refundPaise,
      reversedPaise: totals.reversedPaise,
      availableDigitalPayoutBalancePaise: payoutBalance.availableDigitalPayoutBalancePaise,
      settledClientPayoutPaise: totals.settledClientPayoutPaise,
      serviceChargePaid: Boolean(paidSc),
      beneficiaryCount: beneficiaries.length,
    },
    runByUid: actor?.uid || 'system',
    createdAtIso: new Date().toISOString(),
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  };

  await paths.reconciliationReport(reportId).set(reportDoc);
  return reportDoc;
}

/**
 * Aggregates ALL 18 metrics required by Section 12 Event Settlement Dashboard
 * + state machine + beneficiaries + service charge + commission + payouts + ledger.
 */
export async function getEventSettlementDashboard({ organizationId, eventId }) {
  const [orgSnap, eventSnap, financeConfig, beneficiaries, scRecords, comSnap, totals, ledgerSnap, recSnap] =
    await Promise.all([
      paths.organization(organizationId).get(),
      paths.event(organizationId, eventId).get(),
      getEffectiveFinanceConfig(),
      listEventBeneficiaries(organizationId, eventId),
      getEventServiceChargeRecords(eventId),
      paths.commissionLedgerDoc(`COM-${eventId}`).get(),
      computeEventCollectionTotals(organizationId, eventId),
      paths.financialLedger().where('eventId', '==', eventId).get(),
      paths.reconciliationReports().where('eventId', '==', eventId).get(),
    ]);

  if (!eventSnap.exists) throw notFound('Event not found', 'EVENT_NOT_FOUND');
  const org = orgSnap.exists ? orgSnap.data() : {};
  const event = eventSnap.data();

  const paidSc = scRecords.find((r) => r.paymentStatus === 'paid' || r.paymentStatus === 'captured') || scRecords[0] || null;
  const commissionRecord = comSnap.exists ? comSnap.data() : null;

  const activeConfig = paidSc?.configSnapshot || financeConfig;
  const provisionalCommission =
    commissionRecord ||
    calculateCommission({
      grossServiceChargePaise: activeConfig.serviceChargePaise,
      config: activeConfig,
    });

  const payoutBalance = calculateAvailablePayoutBalance({
    providerManagedMoiPaise: totals.providerManagedMoiPaise,
    refundPaise: totals.refundPaise,
    reversedPaise: totals.reversedPaise,
    providerManagedFeesPaise: totals.actualProviderManagedFeesPaise,
    settledClientPayoutPaise: totals.settledClientPayoutPaise,
    pendingClientPayoutPaise: totals.pendingClientPayoutPaise,
    onHoldPaise: totals.onHoldPaise,
    config: activeConfig,
  });

  const reconciliationReports = recSnap.docs
    .map((d) => d.data())
    .sort((a, b) => String(b.createdAtIso || '').localeCompare(String(a.createdAtIso || '')));
  const latestReconciliation = reconciliationReports[0] || null;

  const workflow = deriveEventPayoutState({
    event,
    summary: totals.summary,
    beneficiaries,
    serviceChargePayment: paidSc,
    commissionRecord,
    payouts: totals.payouts,
    payoutBalance,
    reconciliationIssues: latestReconciliation?.issues || [],
    pendingDirectUpiCount: totals.pendingDirectUpiCount,
  });

  const financialLedger = ledgerSnap.docs
    .map((d) => d.data())
    .sort((a, b) => String(b.ledgerEntryId || '').localeCompare(String(a.ledgerEntryId || '')));

  const latestClientPayout = totals.clientPayouts[0] || null;
  const settledUtrs = [
    ...totals.clientPayouts.map((p) => p.utr || p.providerSettlementId).filter(Boolean),
    commissionRecord?.utr || commissionRecord?.providerSettlementId || null,
  ].filter(Boolean);

  // All 18 required Section 12 dashboard fields
  const metrics = {
    totalMoiCollectedPaise: totals.totalRecordedMoiPaise,
    cashMoiPaise: totals.cashMoiPaise,
    directToClientUpiMoiPaise: totals.directUpiConfirmedPaise,
    providerManagedDigitalMoiPaise: totals.providerManagedMoiPaise,
    pendingVerificationAmountPaise: totals.pendingVerificationPaise,
    pendingDirectUpiCount: totals.pendingDirectUpiCount,
    availableDigitalPayoutBalancePaise: payoutBalance.availableDigitalPayoutBalancePaise,
    alreadySettledAmountPaise: totals.settledClientPayoutPaise,
    refundAmountPaise: totals.refundPaise,
    reversedAmountPaise: totals.reversedPaise,
    serviceChargeAmountPaise: paidSc?.amountInPaise || activeConfig.serviceChargePaise,
    serviceChargeStatus: paidSc?.paymentStatus || event.serviceChargeStatus || 'unpaid',
    serviceChargePaymentReference: paidSc?.providerPaymentId || event.serviceChargePaymentRef || null,
    gatewayChargesPaise: provisionalCommission.gatewayFeePaise,
    routeTransferFeePaise: provisionalCommission.routeTransferFeePaise,
    operationalCostPaise: provisionalCommission.operationalCostPaise,
    applicableTaxesPaise: provisionalCommission.totalTaxesPaise,
    innovationHacksCommissionPaise: provisionalCommission.innovationHacksSharePaise,
    mandapamOwnerCommissionPaise: provisionalCommission.mandapamOwnerSharePaise,
    clientPayoutAmountPaise:
      totals.settledClientPayoutPaise + totals.pendingClientPayoutPaise > 0
        ? totals.settledClientPayoutPaise + totals.pendingClientPayoutPaise
        : payoutBalance.availableDigitalPayoutBalancePaise,
    clientPayoutStatus: latestClientPayout
      ? latestClientPayout.settlementStatus
      : totals.providerManagedMoiPaise === 0
      ? 'not_required_direct_or_cash'
      : 'not_initiated',
    commissionSettlementStatus: commissionRecord?.mandapamTransferStatus || 'pending_service_charge',
    bankSettlementReferenceOrUtr: settledUtrs[0] || null,
    allSettlementReferences: settledUtrs,
  };

  return {
    event: {
      eventId: event.eventId,
      eventName: event.eventName,
      eventDate: event.eventDate,
      eventType: event.eventType,
      status: event.status,
      clientName: event.clientName || event.coupleOrHostNames || '',
      clientMobile: event.clientMobile || '',
      clientEmail: event.clientEmail || '',
      clientUid: event.clientUid || null,
      beneficiaryLocked: Boolean(event.beneficiaryLocked),
      serviceChargeStatus: event.serviceChargeStatus || 'unpaid',
      payoutWorkflowStatus: workflow.state,
    },
    organization: {
      organizationId,
      mandapamName: org.mandapamName || '',
      payoutBankStatus: org.payoutAccount?.verificationStatus || org.payoutBankStatus || BANK_ACCOUNT_STATUSES.NOT_CONFIGURED,
      maskedMandapamAccount: org.payoutAccount?.maskedAccountNumber || null,
    },
    capabilities: getProviderCapabilities(),
    financeConfig: activeConfig,
    metrics,
    payoutBalance,
    workflow,
    beneficiaries,
    serviceChargePayment: paidSc,
    serviceChargeHistory: scRecords,
    commissionRecord,
    provisionalCommission,
    payouts: totals.clientPayouts,
    reconciliationReports,
    financialLedger,
  };
}

export async function generateSettlementReportData({ organizationId, eventId }) {
  const [dashboard, contribSnap] = await Promise.all([
    getEventSettlementDashboard({ organizationId, eventId }),
    paths.contributions(organizationId, eventId).get(),
  ]);
  const contributions = contribSnap.docs
    .map((d) => d.data())
    .sort((a, b) => Number(a.serialNumber || 999999) - Number(b.serialNumber || 999999));

  return {
    ...dashboard,
    contributions,
  };
}

export default {
  maskAccountNumber,
  validateBankAccountInput,
  validateDestinationInput,
  appendFinancialLedgerEntry,
  getEffectiveFinanceConfig,
  saveVersionedFinanceConfig,
  getPlatformSettlementAccount,
  savePlatformSettlementAccount,
  registerMandapamLinkedAccount,
  verifyMandapamLinkedAccount,
  listEventBeneficiaries,
  registerEventBeneficiaries,
  verifyEventBeneficiary,
  createServiceChargeOrder,
  createServiceChargeQRCode,
  finalizeServiceChargePayment,
  allocateCommission,
  initiateCommissionTransfer,
  initiateClientPayout,
  handleSettlementWebhook,
  retryEligibleFailedTransfer,
  reconcileTransactions,
  getEventSettlementDashboard,
  generateSettlementReportData,
};
