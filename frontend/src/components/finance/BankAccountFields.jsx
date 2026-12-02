import React from 'react';
import { Input } from '../ui/index.jsx';
import { Badge } from '../ui/index.jsx';

export const emptyBankForm = () => ({
  ownerLegalName: '',
  accountHolderName: '',
  bankName: '',
  accountNumber: '',
  confirmAccountNumber: '',
  ifscCode: '',
  registeredMobileNumber: '',
  email: '',
  upiId: '',
  kycPan: '',
});

export function validateBankForm(f) {
  const errors = [];
  if (!f.accountHolderName.trim()) errors.push('Account holder name is required.');
  if (!f.bankName.trim()) errors.push('Bank name is required.');
  if (!/^\d{9,18}$/.test(f.accountNumber)) errors.push('Account number must be 9-18 digits.');
  if (f.accountNumber !== f.confirmAccountNumber) errors.push('Account numbers do not match.');
  if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(f.ifscCode.toUpperCase())) errors.push('Invalid IFSC code.');
  return errors;
}

export const BANK_STATUS_META = {
  not_configured: { label: 'Not configured', variant: 'neutral' },
  verification_pending: { label: 'Verification pending', variant: 'warning' },
  verified: { label: 'Verified', variant: 'success' },
  verification_failed: { label: 'Verification failed', variant: 'error' },
  restricted: { label: 'Restricted', variant: 'error' },
  disabled: { label: 'Disabled', variant: 'neutral' },
};

export function BankStatusBadge({ status = 'not_configured' }) {
  const m = BANK_STATUS_META[status] || BANK_STATUS_META.not_configured;
  return <Badge variant={m.variant}>{m.label}</Badge>;
}

/** Mandapam owner commission-settlement bank onboarding fields (Section 4). */
export function BankAccountFields({ value, onChange, disabled = false }) {
  const set = (k, v) => onChange({ ...value, [k]: v });
  return (
    <div className="grid md:grid-cols-2 gap-4">
      <Input label="Owner Legal Name" disabled={disabled} value={value.ownerLegalName} onChange={(e) => set('ownerLegalName', e.target.value)} />
      <Input label="Account Holder Name" disabled={disabled} value={value.accountHolderName} onChange={(e) => set('accountHolderName', e.target.value)} />
      <Input label="Bank Name" disabled={disabled} value={value.bankName} onChange={(e) => set('bankName', e.target.value)} />
      <Input label="IFSC Code" disabled={disabled} placeholder="HDFC0001234" value={value.ifscCode} onChange={(e) => set('ifscCode', e.target.value.toUpperCase())} />
      <Input label="Bank Account Number" inputMode="numeric" autoComplete="off" disabled={disabled} value={value.accountNumber} onChange={(e) => set('accountNumber', e.target.value.replace(/\D/g, ''))} />
      <Input label="Confirm Account Number" inputMode="numeric" autoComplete="off" disabled={disabled} value={value.confirmAccountNumber} onChange={(e) => set('confirmAccountNumber', e.target.value.replace(/\D/g, ''))} />
      <Input label="Registered Mobile Number" inputMode="numeric" disabled={disabled} value={value.registeredMobileNumber} onChange={(e) => set('registeredMobileNumber', e.target.value)} />
      <Input label="Email Address" type="email" disabled={disabled} value={value.email} onChange={(e) => set('email', e.target.value)} />
      <Input label="UPI ID (optional)" disabled={disabled} placeholder="mandapam@bank" value={value.upiId} onChange={(e) => set('upiId', e.target.value.trim())} />
      <Input label="PAN (KYC)" disabled={disabled} placeholder="ABCDE1234F" value={value.kycPan} onChange={(e) => set('kycPan', e.target.value.toUpperCase())} />
    </div>
  );
}
