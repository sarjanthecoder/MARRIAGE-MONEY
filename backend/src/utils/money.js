// Strictly integer-paise monetary arithmetic to eliminate floating-point drift.

export function rupeesToPaise(rupees) {
  const num = Number(rupees);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.round(num * 100);
}

export function paiseToRupees(paise) {
  return Math.round(Number(paise || 0)) / 100;
}

export function ensurePositivePaise(value) {
  const n = Math.round(Number(value));
  if (!Number.isInteger(n) || n <= 0) {
    throw new Error('Amount in paise must be a positive integer');
  }
  return n;
}

export function formatINR(paise, { includePaise = false, symbol = '₹' } = {}) {
  const rupees = Number(paise || 0) / 100;
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: includePaise ? 2 : rupees % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(rupees);
  return `${symbol}${formatted}`;
}

export function formatINRAscii(paise) {
  return formatINR(paise, { symbol: 'Rs. ' });
}

/**
 * Settlement Calculation (Section 17):
 * Gross Razorpay-verified online contributions
 * - Applicable refunds
 * - Applicable payment processing fees
 * - Applicable taxes (GST on fees/commission)
 * - Authorized platform commission
 * = Net settlement amount
 * NEVER includes cash or estimated gift values!
 */
export function calculateSettlementBreakdown({
  grossVerifiedOnlinePaise = 0,
  refundPaise = 0,
  gatewayFeeBps = 200, // 2.00% indicative when provider fee not yet returned
  platformCommissionBps = 0, // 0 or 100 (1% optional authorized commission)
  gstBps = 1800, // 18% GST on gateway fee + commission
  actualGatewayFeePaise = null,
}) {
  const gross = Math.max(0, Math.round(Number(grossVerifiedOnlinePaise || 0)));
  const refunds = Math.min(gross, Math.max(0, Math.round(Number(refundPaise || 0))));
  const eligibleGross = Math.max(0, gross - refunds);

  const gatewayChargesPaise =
    actualGatewayFeePaise !== null && actualGatewayFeePaise !== undefined
      ? Math.max(0, Math.round(Number(actualGatewayFeePaise)))
      : Math.round((eligibleGross * Number(gatewayFeeBps || 0)) / 10000);

  const platformCommissionPaise = Math.round(
    (eligibleGross * Number(platformCommissionBps || 0)) / 10000
  );

  const applicableTaxesPaise = Math.round(
    ((gatewayChargesPaise + platformCommissionPaise) * Number(gstBps || 1800)) / 10000
  );

  const netSettlementPaise = Math.max(
    0,
    eligibleGross - gatewayChargesPaise - platformCommissionPaise - applicableTaxesPaise
  );

  return {
    grossOnlinePaise: gross,
    refundPaise: refunds,
    gatewayChargesPaise,
    platformCommissionPaise,
    applicableTaxesPaise,
    netSettlementPaise,
  };
}
