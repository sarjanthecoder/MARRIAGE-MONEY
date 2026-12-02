/**
 * Production-Grade Integer-Paise Financial, Commission & Payout Calculation Engine
 * Strictly avoids floating-point drift on financial ledger calculations (Section 9 & 19).
 */

export const DEFAULT_FINANCE_CONFIG = Object.freeze({
  version: 1,
  serviceChargePaise: 40000, // ₹400.00 default fixed event service charge
  companySharePct: 60, // Innovation Hacks 60%
  mandapamSharePct: 40, // Mandapam Owner 40%
  operationalCostPaise: 3000, // ₹30.00 configured operational cost allocation
  gatewayFeeBps: 200, // 2.00% illustrative payment gateway fee
  gatewayGstBps: 1800, // 18.00% GST on gateway fee
  softwareGstBps: 0, // Configurable output GST on software service (e.g., 1800 = 18% when applicable)
  softwareGstInclusive: false, // true = GST extracted from gross ₹400; false = deducted if > 0
  routeTransferFeePaise: 43, // ₹0.43 estimated Route transfer fee including GST
  otherSettlementChargesPaise: 0, // Any additional approved settlement charges
  providerManagedMoiFeeBps: 200, // 2.00% disclosed processing fee on Provider-Managed Digital Moi
  providerManagedMoiGstBps: 1800, // 18.00% GST on Provider-Managed Digital Moi processing fee
});

function toNonNegativeInt(val, fallback = 0) {
  if (val === null || val === undefined || val === '') return fallback;
  const n = Math.round(Number(val));
  if (!Number.isFinite(n) || n < 0) return fallback;
  return n;
}

/**
 * Normalizes and validates a finance configuration object.
 */
export function normalizeFinanceConfig(raw = {}) {
  const merged = { ...DEFAULT_FINANCE_CONFIG, ...(raw || {}) };
  const companySharePct = Number(merged.companySharePct);
  const mandapamSharePct = Number(merged.mandapamSharePct);

  if (!Number.isFinite(companySharePct) || !Number.isFinite(mandapamSharePct)) {
    throw new Error('Commission split percentages must be valid numbers');
  }
  if (companySharePct < 0 || mandapamSharePct < 0 || Math.round((companySharePct + mandapamSharePct) * 100) !== 10000) {
    throw new Error('Innovation Hacks share + Mandapam Owner share must total exactly 100%');
  }

  return {
    version: Math.max(1, toNonNegativeInt(merged.version, 1)),
    serviceChargePaise: toNonNegativeInt(merged.serviceChargePaise, DEFAULT_FINANCE_CONFIG.serviceChargePaise),
    companySharePct,
    mandapamSharePct,
    operationalCostPaise: toNonNegativeInt(merged.operationalCostPaise, DEFAULT_FINANCE_CONFIG.operationalCostPaise),
    gatewayFeeBps: toNonNegativeInt(merged.gatewayFeeBps, DEFAULT_FINANCE_CONFIG.gatewayFeeBps),
    gatewayGstBps: toNonNegativeInt(merged.gatewayGstBps, DEFAULT_FINANCE_CONFIG.gatewayGstBps),
    softwareGstBps: toNonNegativeInt(merged.softwareGstBps, DEFAULT_FINANCE_CONFIG.softwareGstBps),
    softwareGstInclusive: Boolean(merged.softwareGstInclusive),
    routeTransferFeePaise: toNonNegativeInt(merged.routeTransferFeePaise, DEFAULT_FINANCE_CONFIG.routeTransferFeePaise),
    otherSettlementChargesPaise: toNonNegativeInt(merged.otherSettlementChargesPaise, 0),
    providerManagedMoiFeeBps: toNonNegativeInt(merged.providerManagedMoiFeeBps, DEFAULT_FINANCE_CONFIG.providerManagedMoiFeeBps),
    providerManagedMoiGstBps: toNonNegativeInt(merged.providerManagedMoiGstBps, DEFAULT_FINANCE_CONFIG.providerManagedMoiGstBps),
  };
}

/**
 * Deterministic integer-paise 60:40 commission calculation on the Event Service Charge ONLY.
 * NEVER applied to Moi collection amounts.
 *
 * Formula (Section 9):
 *   Net distributable = Gross service charge
 *                     - applicable software service GST (if included/configured)
 *                     - payment gateway charges
 *                     - GST on payment gateway charges
 *                     - applicable Route transfer charges
 *                     - other approved settlement charges
 *                     - configured operational cost allocation
 *
 *   Innovation Hacks share = round(Net distributable * companySharePct / 100)
 *   Mandapam Owner share   = Net distributable - Innovation Hacks share
 *
 * Exact invariant:
 *   innovationHacksSharePaise + mandapamOwnerSharePaise + totalDeductionsPaise === grossServiceChargePaise
 *   (whenever netDistributablePaise > 0)
 */
export function calculateCommission({
  grossServiceChargePaise = null,
  config = DEFAULT_FINANCE_CONFIG,
  actualGatewayFeePaise = null,
  actualGatewayGstPaise = null,
  actualRouteTransferFeePaise = null,
  actualOtherSettlementChargesPaise = null,
} = {}) {
  const cfg = normalizeFinanceConfig(config);
  const gross =
    grossServiceChargePaise !== null && grossServiceChargePaise !== undefined
      ? toNonNegativeInt(grossServiceChargePaise, cfg.serviceChargePaise)
      : cfg.serviceChargePaise;

  // 1. Software service GST (if applicable / included in service charge)
  let softwareGstPaise = 0;
  if (cfg.softwareGstBps > 0) {
    if (cfg.softwareGstInclusive) {
      // Tax-inclusive extraction: base = round(gross * 10000 / (10000 + gstBps))
      const baseAmountPaise = Math.round((gross * 10000) / (10000 + cfg.softwareGstBps));
      softwareGstPaise = Math.max(0, gross - baseAmountPaise);
    } else {
      softwareGstPaise = Math.round((gross * cfg.softwareGstBps) / 10000);
    }
  }

  // 2. Payment gateway fee & GST on gateway fee (use actual provider values if supplied)
  const gatewayFeePaise =
    actualGatewayFeePaise !== null && actualGatewayFeePaise !== undefined
      ? toNonNegativeInt(actualGatewayFeePaise)
      : Math.round((gross * cfg.gatewayFeeBps) / 10000);

  const gatewayGstPaise =
    actualGatewayGstPaise !== null && actualGatewayGstPaise !== undefined
      ? toNonNegativeInt(actualGatewayGstPaise)
      : Math.round((gatewayFeePaise * cfg.gatewayGstBps) / 10000);

  // 3. Route transfer fee & other settlement charges
  const routeTransferFeePaise =
    actualRouteTransferFeePaise !== null && actualRouteTransferFeePaise !== undefined
      ? toNonNegativeInt(actualRouteTransferFeePaise)
      : cfg.routeTransferFeePaise;

  const otherSettlementChargesPaise =
    actualOtherSettlementChargesPaise !== null && actualOtherSettlementChargesPaise !== undefined
      ? toNonNegativeInt(actualOtherSettlementChargesPaise)
      : cfg.otherSettlementChargesPaise;

  // 4. Configured operational cost allocation
  const operationalCostPaise = cfg.operationalCostPaise;

  const totalTaxesPaise = softwareGstPaise + gatewayGstPaise;
  const totalProviderFeesPaise = gatewayFeePaise + routeTransferFeePaise + otherSettlementChargesPaise;
  const totalDeductionsPaise =
    softwareGstPaise +
    gatewayFeePaise +
    gatewayGstPaise +
    routeTransferFeePaise +
    otherSettlementChargesPaise +
    operationalCostPaise;

  const netDistributablePaise = gross - totalDeductionsPaise;
  const isProvisional = actualGatewayFeePaise === null || actualGatewayFeePaise === undefined;

  if (netDistributablePaise <= 0) {
    return {
      configVersion: cfg.version,
      calculationMode: isProvisional ? 'provisional' : 'reconciled_actual',
      grossServiceChargePaise: gross,
      softwareGstPaise,
      gatewayFeePaise,
      gatewayGstPaise,
      routeTransferFeePaise,
      otherSettlementChargesPaise,
      operationalCostPaise,
      totalTaxesPaise,
      totalProviderFeesPaise,
      totalDeductionsPaise,
      netDistributablePaise,
      companySharePct: cfg.companySharePct,
      mandapamSharePct: cfg.mandapamSharePct,
      innovationHacksSharePaise: 0,
      mandapamOwnerSharePaise: 0,
      requiresManualReview: true,
      reviewReason:
        'Net distributable service charge is zero or negative after taxes, provider charges, and operational costs. Automatic commission distribution halted for financial review.',
      reconciledSumPaise: totalDeductionsPaise + netDistributablePaise,
      reconciled: totalDeductionsPaise + netDistributablePaise === gross,
    };
  }

  // Deterministic integer-paise split: company share rounded to nearest paisa, mandapam gets exact remainder
  const companyBps = Math.round(cfg.companySharePct * 100);
  const innovationHacksSharePaise = Math.round((netDistributablePaise * companyBps) / 10000);
  const mandapamOwnerSharePaise = netDistributablePaise - innovationHacksSharePaise;
  const reconciledSumPaise = innovationHacksSharePaise + mandapamOwnerSharePaise + totalDeductionsPaise;

  return {
    configVersion: cfg.version,
    calculationMode: isProvisional ? 'provisional' : 'reconciled_actual',
    grossServiceChargePaise: gross,
    softwareGstPaise,
    gatewayFeePaise,
    gatewayGstPaise,
    routeTransferFeePaise,
    otherSettlementChargesPaise,
    operationalCostPaise,
    totalTaxesPaise,
    totalProviderFeesPaise,
    totalDeductionsPaise,
    netDistributablePaise,
    companySharePct: cfg.companySharePct,
    mandapamSharePct: cfg.mandapamSharePct,
    innovationHacksSharePaise,
    mandapamOwnerSharePaise,
    requiresManualReview: false,
    reviewReason: null,
    reconciledSumPaise,
    reconciled: reconciledSumPaise === gross,
  };
}

/**
 * Calculates the ONLY balance eligible for automated/provider client payout.
 *
 * CRITICAL RULE (Section 7, 11, 19):
 * - Cash Moi is ALREADY physically received by the client -> NEVER included.
 * - Direct-to-Client UPI Moi has ALREADY reached the client's bank/UPI -> NEVER included.
 * - Only verified Provider-Managed Digital Moi minus refunds, reversals,
 *   actual/disclosed provider processing fees, already settled payouts,
 *   in-flight pending payouts, and held/disputed amounts is eligible.
 */
export function calculateAvailablePayoutBalance({
  providerManagedMoiPaise = 0,
  refundPaise = 0,
  reversedPaise = 0,
  providerManagedFeesPaise = null,
  providerManagedGstPaise = null,
  settledClientPayoutPaise = 0,
  pendingClientPayoutPaise = 0,
  onHoldPaise = 0,
  config = DEFAULT_FINANCE_CONFIG,
} = {}) {
  const cfg = normalizeFinanceConfig(config);
  const grossDigital = toNonNegativeInt(providerManagedMoiPaise);
  const refunds = Math.min(grossDigital, toNonNegativeInt(refundPaise));
  const reversed = Math.min(Math.max(0, grossDigital - refunds), toNonNegativeInt(reversedPaise));
  const netCollectedDigitalPaise = Math.max(0, grossDigital - refunds - reversed);

  const feePaise =
    providerManagedFeesPaise !== null && providerManagedFeesPaise !== undefined
      ? toNonNegativeInt(providerManagedFeesPaise)
      : Math.round((netCollectedDigitalPaise * cfg.providerManagedMoiFeeBps) / 10000);

  const feeGstPaise =
    providerManagedGstPaise !== null && providerManagedGstPaise !== undefined
      ? toNonNegativeInt(providerManagedGstPaise)
      : Math.round((feePaise * cfg.providerManagedMoiGstBps) / 10000);

  const totalProviderDeductionsPaise = feePaise + feeGstPaise;
  const totalEligibleNetDigitalPaise = Math.max(0, netCollectedDigitalPaise - totalProviderDeductionsPaise);
  const settled = toNonNegativeInt(settledClientPayoutPaise);
  const pending = toNonNegativeInt(pendingClientPayoutPaise);
  const onHold = toNonNegativeInt(onHoldPaise);

  const rawRemainingPaise = totalEligibleNetDigitalPaise - settled - pending - onHold;
  const availableDigitalPayoutBalancePaise = Math.max(0, rawRemainingPaise);

  return {
    providerManagedMoiPaise: grossDigital,
    refundPaise: refunds,
    reversedPaise: reversed,
    netCollectedDigitalPaise,
    providerManagedFeePaise: feePaise,
    providerManagedFeeGstPaise: feeGstPaise,
    totalProviderDeductionsPaise,
    totalEligibleNetDigitalPaise,
    settledClientPayoutPaise: settled,
    pendingClientPayoutPaise: pending,
    onHoldPaise: onHold,
    availableDigitalPayoutBalancePaise,
    hasShortfall: rawRemainingPaise < 0,
    shortfallPaise: rawRemainingPaise < 0 ? Math.abs(rawRemainingPaise) : 0,
    feeDisclosureNote:
      cfg.providerManagedMoiFeeBps > 0
        ? `Provider-managed digital Moi processing incurs ${(cfg.providerManagedMoiFeeBps / 100).toFixed(2)}% gateway fee + ${(cfg.providerManagedMoiGstBps / 100).toFixed(2)}% GST (reconciled against actual provider charges). The ₹${(cfg.serviceChargePaise / 100).toFixed(0)} event service charge covers platform settlement software only.`
        : 'Actual payment provider charges apply as per provider settlement statement.',
  };
}

/**
 * Deterministically splits an integer-paise payout amount across one or more verified
 * event beneficiaries whose allocation percentages sum to EXACTLY 100%.
 * Any rounding remainder is assigned to the primary beneficiary so sum(parts) === totalPaise.
 */
export function splitAmountAcrossBeneficiaries(totalPaise, beneficiaries = []) {
  const total = toNonNegativeInt(totalPaise);
  if (!Array.isArray(beneficiaries) || beneficiaries.length === 0) {
    throw new Error('At least one beneficiary is required to split payout');
  }

  const totalBps = beneficiaries.reduce((acc, b) => acc + Math.round(Number(b.allocationPercentage || 0) * 100), 0);
  if (totalBps !== 10000) {
    throw new Error(`Beneficiary allocation percentages must total exactly 100% (currently ${(totalBps / 100).toFixed(2)}%)`);
  }

  const allocations = beneficiaries.map((b, idx) => {
    const bps = Math.round(Number(b.allocationPercentage || 0) * 100);
    const amountPaise = Math.floor((total * bps) / 10000);
    return {
      beneficiaryId: b.beneficiaryId || b.id || `BEN-${idx + 1}`,
      beneficiaryName: b.beneficiaryName || b.accountHolderName || 'Beneficiary',
      allocationPercentage: Number(b.allocationPercentage),
      allocationBps: bps,
      isPrimary: Boolean(b.isPrimary),
      amountPaise,
      beneficiary: b,
    };
  });

  const allocatedSum = allocations.reduce((acc, item) => acc + item.amountPaise, 0);
  const remainder = total - allocatedSum;

  if (remainder !== 0) {
    let targetIdx = allocations.findIndex((a) => a.isPrimary);
    if (targetIdx < 0) {
      targetIdx = allocations.reduce(
        (bestIdx, item, idx, arr) => (item.allocationBps > arr[bestIdx].allocationBps ? idx : bestIdx),
        0
      );
    }
    allocations[targetIdx].amountPaise += remainder;
  }

  return allocations;
}

export default {
  DEFAULT_FINANCE_CONFIG,
  normalizeFinanceConfig,
  calculateCommission,
  calculateAvailablePayoutBalance,
  splitAmountAcrossBeneficiaries,
};
