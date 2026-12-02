import React from 'react';
import { Plus, Trash2, Info } from 'lucide-react';
import { Input, Select, Button, Badge } from '../ui/index.jsx';

export const emptyBeneficiary = (pct = 100, primary = true) => ({
  destinationType: 'bank_account',
  beneficiaryName: '',
  accountHolderName: '',
  bankName: '',
  accountNumber: '',
  confirmAccountNumber: '',
  ifscCode: '',
  upiId: '',
  registeredMobileNumber: '',
  allocationPercentage: pct,
  isPrimary: primary,
});

const IFSC = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const UPI = /^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z]{2,64}$/;

/** Client-side mirror of the authoritative backend validation (backend still re-validates everything). */
export function validateBeneficiaries(list = []) {
  const errors = [];
  if (!list.length) errors.push('At least one beneficiary is required.');
  const totalBps = list.reduce((s, b) => s + Math.round(Number(b.allocationPercentage || 0) * 100), 0);
  if (totalBps !== 10000) errors.push(`Allocation must total exactly 100% (currently ${(totalBps / 100).toFixed(2)}%).`);
  list.forEach((b, i) => {
    const n = `Beneficiary ${i + 1}`;
    if (b.destinationType === 'bank_account') {
      if (!String(b.accountHolderName || '').trim()) errors.push(`${n}: account holder name required.`);
      if (!String(b.bankName || '').trim()) errors.push(`${n}: bank name required.`);
      if (!/^\d{9,18}$/.test(String(b.accountNumber || '').replace(/\s/g, ''))) errors.push(`${n}: account number must be 9-18 digits.`);
      if (String(b.accountNumber || '') !== String(b.confirmAccountNumber || '')) errors.push(`${n}: account numbers do not match.`);
      if (!IFSC.test(String(b.ifscCode || '').toUpperCase())) errors.push(`${n}: invalid IFSC.`);
    } else if (b.destinationType === 'upi_id') {
      if (!UPI.test(String(b.upiId || ''))) errors.push(`${n}: valid UPI ID required.`);
      if (!String(b.beneficiaryName || '').trim()) errors.push(`${n}: beneficiary name required.`);
    }
  });
  return errors;
}

export function normalizeBeneficiariesForApi(list = []) {
  return list.map((b) => ({
    ...b,
    beneficiaryName: b.beneficiaryName || b.accountHolderName,
    accountHolderName: b.accountHolderName || b.beneficiaryName,
    ifscCode: String(b.ifscCode || '').toUpperCase(),
    allocationPercentage: Number(b.allocationPercentage),
  }));
}

export function BeneficiaryEditor({ value, onChange, disabled = false }) {
  const list = value;
  const total = list.reduce((s, b) => s + Math.round(Number(b.allocationPercentage || 0) * 100), 0) / 100;
  const exact = Math.round(total * 100) === 10000;

  const update = (idx, patch) => onChange(list.map((b, i) => (i === idx ? { ...b, ...patch } : b)));
  const setPrimary = (idx) => onChange(list.map((b, i) => ({ ...b, isPrimary: i === idx })));
  const remove = (idx) => {
    const next = list.filter((_, i) => i !== idx);
    if (next.length === 1) next[0] = { ...next[0], allocationPercentage: 100, isPrimary: true };
    else if (!next.some((b) => b.isPrimary) && next[0]) next[0] = { ...next[0], isPrimary: true };
    onChange(next);
  };
  const add = () => {
    const next = [...list, emptyBeneficiary(0, false)];
    onChange(next);
  };

  return (
    <div className="space-y-5">
      {list.map((b, idx) => (
        <div key={idx} className="rounded-card border border-ivory-border bg-white p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="font-bold text-maroon-deep">Beneficiary {idx + 1}</span>
              {b.isPrimary && <Badge variant="maroon">Primary</Badge>}
            </div>
            <div className="flex items-center gap-3">
              {list.length > 1 && !b.isPrimary && (
                <button type="button" disabled={disabled} onClick={() => setPrimary(idx)} className="text-xs font-semibold text-maroon-primary underline">
                  Make primary
                </button>
              )}
              {list.length > 1 && (
                <button type="button" disabled={disabled} onClick={() => remove(idx)} aria-label="Remove beneficiary" className="p-2 rounded-lg text-status-error hover:bg-red-50">
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          <div className="grid md:grid-cols-3 gap-4">
            <Select
              label="Payment Destination"
              value={b.destinationType}
              disabled={disabled}
              onChange={(e) => update(idx, { destinationType: e.target.value })}
            >
              <option value="bank_account">Bank account transfer</option>
              <option value="upi_id">UPI ID</option>
            </Select>
            <Input
              label="Allocation %"
              type="number"
              min="1"
              max="100"
              step="0.01"
              disabled={disabled || list.length === 1}
              value={list.length === 1 ? 100 : b.allocationPercentage}
              onChange={(e) => update(idx, { allocationPercentage: e.target.value })}
            />
            <Input
              label="Registered Mobile Number"
              inputMode="numeric"
              disabled={disabled}
              placeholder="10-digit mobile"
              value={b.registeredMobileNumber}
              onChange={(e) => update(idx, { registeredMobileNumber: e.target.value })}
            />
          </div>

          {b.destinationType === 'bank_account' ? (
            <div className="grid md:grid-cols-2 gap-4">
              <Input label="Account Holder Name" disabled={disabled} value={b.accountHolderName} onChange={(e) => update(idx, { accountHolderName: e.target.value, beneficiaryName: e.target.value })} />
              <Input label="Bank Name" disabled={disabled} value={b.bankName} onChange={(e) => update(idx, { bankName: e.target.value })} />
              <Input label="Account Number" inputMode="numeric" disabled={disabled} autoComplete="off" value={b.accountNumber} onChange={(e) => update(idx, { accountNumber: e.target.value.replace(/\D/g, '') })} />
              <Input label="Confirm Account Number" inputMode="numeric" disabled={disabled} autoComplete="off" value={b.confirmAccountNumber} onChange={(e) => update(idx, { confirmAccountNumber: e.target.value.replace(/\D/g, '') })} />
              <Input label="IFSC Code" disabled={disabled} placeholder="HDFC0001234" value={b.ifscCode} onChange={(e) => update(idx, { ifscCode: e.target.value.toUpperCase() })} />
              <Input label="UPI ID (optional — enables Direct UPI Moi)" disabled={disabled} placeholder="name@bank" value={b.upiId} onChange={(e) => update(idx, { upiId: e.target.value.trim() })} />
            </div>
          ) : (
            <div className="grid md:grid-cols-2 gap-4">
              <Input label="UPI ID" disabled={disabled} placeholder="name@bank" value={b.upiId} onChange={(e) => update(idx, { upiId: e.target.value.trim() })} />
              <Input label="Beneficiary Name" disabled={disabled} value={b.beneficiaryName} onChange={(e) => update(idx, { beneficiaryName: e.target.value, accountHolderName: e.target.value })} />
            </div>
          )}
        </div>
      ))}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="outline" size="sm" disabled={disabled || list.length >= 5} onClick={add}>
          <Plus className="w-4 h-4" /> Add another beneficiary
        </Button>
        <div className={`px-4 py-2 rounded-full text-sm font-bold border ${exact ? 'bg-pastel-green text-status-success border-green-200' : 'bg-red-50 text-status-error border-red-200'}`}>
          Allocation total: {total.toFixed(2)}% {exact ? '✓' : '— must equal 100%'}
        </div>
      </div>

      <p className="flex items-start gap-2 text-xs text-ink-secondary">
        <Info className="w-4 h-4 shrink-0 mt-0.5" />
        A mobile number alone is never accepted as a payout destination. Bank/UPI details are verified before any payout and are only stored masked.
        Details lock once digital Moi has been collected.
      </p>
    </div>
  );
}
