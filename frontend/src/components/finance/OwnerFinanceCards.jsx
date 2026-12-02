import React, { useCallback, useEffect, useState } from 'react';
import { Landmark, Info, Lock } from 'lucide-react';
import { Card, Button } from '../ui/index.jsx';
import { BankAccountFields, BankStatusBadge, emptyBankForm, validateBankForm } from './BankAccountFields.jsx';
import { apiRequest } from '../../lib/api.js';
import { formatINR, formatDateIN } from '../../lib/format.js';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { useToast } from '../../contexts/ToastContext.jsx';

const money = (p) => formatINR(p, { showPaise: true });

/** Mandapam owner commission settlement bank account (Section 4) — status + onboarding/resubmission. */
export function CommissionBankCard() {
  const { activeOrgId, activeMembership } = useAuth();
  const { toast } = useToast();
  const [info, setInfo] = useState(null);
  const [form, setForm] = useState(emptyBankForm());
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const isOwner = activeMembership?.role !== 'operator';

  const load = useCallback(async () => {
    if (!activeOrgId || !isOwner) return;
    try {
      setInfo(await apiRequest(`/organizations/${activeOrgId}/payout-account`));
    } catch {
      setInfo(null);
    }
  }, [activeOrgId, isOwner]);
  useEffect(() => { load(); }, [load]);

  if (!isOwner) return null;
  const acct = info?.payoutAccount;
  const status = info?.payoutBankStatus || 'not_configured';

  const save = async (e) => {
    e.preventDefault();
    const errs = validateBankForm(form);
    if (errs.length) return toast({ title: errs[0], variant: 'warning' });
    setSaving(true);
    try {
      await apiRequest(`/organizations/${activeOrgId}/payout-account`, { method: 'POST', body: form });
      toast({ title: 'Bank account submitted for verification', description: 'Commission transfers start only after verification.', variant: 'success' });
      setEditing(false);
      setForm(emptyBankForm());
      load();
    } catch (err) {
      toast({ title: 'Could not save bank account', description: err.message, variant: 'error' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold font-heading text-maroon-deep flex items-center gap-2">
            <Landmark className="w-5 h-5" /> Commission Settlement Bank Account
          </h3>
          <p className="text-xs text-ink-secondary mt-1">Your 40% share of each event service charge is paid here — only after the account is verified.</p>
        </div>
        <BankStatusBadge status={status} />
      </div>

      {acct ? (
        <div className="rounded-xl bg-ivory-warm border border-ivory-border p-4 text-sm space-y-1">
          <p><strong>{acct.accountHolderName}</strong> • {acct.bankName}</p>
          <p className="font-mono">{acct.maskedAccountNumber} • {acct.ifscCode}</p>
          {acct.upiId && <p>UPI: {acct.upiId}</p>}
          <p className="text-xs text-ink-secondary">
            Provider reference: {acct.providerLinkedAccountId || 'Awaiting Razorpay Route linked-account activation'}
            {acct.verifiedAt && ` • Verified ${formatDateIN(acct.verifiedAt)}`}
          </p>
          {acct.verificationNotes && <p className="text-xs text-status-error">{acct.verificationNotes}</p>}
        </div>
      ) : (
        <p className="text-sm text-amber-900 bg-gold-soft border border-amber-200 rounded-xl p-3">
          Not configured. Complete this onboarding to receive automated commission settlements.
        </p>
      )}

      {status === 'verified' && !editing ? (
        <p className="text-xs text-ink-secondary flex items-center gap-2"><Lock className="w-4 h-4" /> A verified account can only be changed through Innovation Hacks support (re-verification).</p>
      ) : !editing ? (
        <Button size="sm" variant="outline" onClick={() => setEditing(true)}>{acct ? 'Update Bank Details' : 'Add Bank Details'}</Button>
      ) : (
        <form onSubmit={save} className="space-y-4">
          <BankAccountFields value={form} onChange={setForm} />
          <p className="text-xs text-ink-secondary flex gap-2"><Info className="w-4 h-4 shrink-0" />Account number is sent securely to the provider; only masked digits are stored.</p>
          <div className="flex gap-3 justify-end">
            <Button type="button" size="sm" variant="outline" onClick={() => setEditing(false)}>Cancel</Button>
            <Button type="submit" size="sm" disabled={saving}>{saving ? 'Submitting…' : 'Submit for Verification'}</Button>
          </div>
        </form>
      )}
    </Card>
  );
}

/** My Earned Commissions (40% share) with provider-confirmed settlement status. */
export function EarnedCommissionsCard() {
  const { activeOrgId, activeMembership } = useAuth();
  const [data, setData] = useState(null);
  const isOwner = activeMembership?.role !== 'operator';

  useEffect(() => {
    if (!activeOrgId || !isOwner) return;
    apiRequest(`/organizations/${activeOrgId}/commissions`).then(setData).catch(() => setData(null));
  }, [activeOrgId, isOwner]);

  if (!isOwner || !data) return null;
  const s = data.summary;

  return (
    <Card padded={false}>
      <div className="p-6 border-b border-ivory-border flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold font-heading text-maroon-deep">My Earned Commissions (40% share)</h3>
          <p className="text-xs text-ink-secondary mt-1">Share of the net event service charge — never a percentage of Moi. Settled only after provider confirmation.</p>
        </div>
        <BankStatusBadge status={data.payoutBankStatus} />
      </div>
      <div className="p-6 grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl bg-ivory-warm border border-ivory-border p-4"><p className="text-[11px] font-bold uppercase text-ink-secondary">Events</p><p className="text-xl font-extrabold">{s.totalEventsWithCommission}</p></div>
        <div className="rounded-xl bg-maroon-primary/5 border border-maroon-primary/20 p-4"><p className="text-[11px] font-bold uppercase text-ink-secondary">Total Earned</p><p className="text-xl font-extrabold text-maroon-deep">{money(s.totalEarnedPaise)}</p></div>
        <div className="rounded-xl bg-pastel-green border border-green-200 p-4"><p className="text-[11px] font-bold uppercase text-ink-secondary">Settled</p><p className="text-xl font-extrabold text-status-success">{money(s.totalSettledPaise)}</p></div>
        <div className="rounded-xl bg-gold-soft border border-amber-200 p-4"><p className="text-[11px] font-bold uppercase text-ink-secondary">Pending</p><p className="text-xl font-extrabold">{money(s.totalPendingPaise)}</p></div>
      </div>
      {data.commissions.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase text-ink-secondary bg-ivory-warm/60">
                <th className="px-6 py-3">Event</th><th className="px-3">Gross</th><th className="px-3">Deductions</th><th className="px-3">Net</th><th className="px-3">Your 40%</th><th className="px-6">Status</th>
              </tr>
            </thead>
            <tbody>
              {data.commissions.map((c) => (
                <tr key={c.commissionId} className="border-t border-ivory-border">
                  <td className="px-6 py-3 font-mono text-xs">{c.eventId}</td>
                  <td className="px-3">{money(c.grossServiceChargePaise)}</td>
                  <td className="px-3 text-status-error">−{money(c.totalDeductionsPaise)}</td>
                  <td className="px-3">{money(c.netDistributablePaise)}</td>
                  <td className="px-3 font-bold text-maroon-deep">{money(c.mandapamOwnerSharePaise)}</td>
                  <td className="px-6 capitalize">{String(c.mandapamTransferStatus).replace(/_/g, ' ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
