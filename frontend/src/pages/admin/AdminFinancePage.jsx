import React, { useCallback, useEffect, useState } from 'react';
import { Landmark, Percent, ShieldCheck, Activity, Info, AlertTriangle, Lock, RefreshCw } from 'lucide-react';
import { Card, Button, Input, Select, Modal, Badge, StatusBadge, Skeleton } from '../../components/ui/index.jsx';
import { BankStatusBadge } from '../../components/finance/BankAccountFields.jsx';
import { RazorpayCheckoutButton } from '../../components/finance/RazorpayCheckoutButton.jsx';
import { apiRequest } from '../../lib/api.js';
import { formatINR, formatDateIN } from '../../lib/format.js';
import { useToast } from '../../contexts/ToastContext.jsx';

const money = (p) => formatINR(p, { showPaise: true });
const TABS = [
  { key: 'account', label: 'Platform Settlement Account', icon: Landmark },
  { key: 'config', label: 'Service Charge & 60:40 Config', icon: Percent },
  { key: 'banks', label: 'Mandapam Bank Verification', icon: ShieldCheck },
  { key: 'ledger', label: 'Commissions, Payouts & Alerts', icon: Activity },
];

// Illustrative preview mirror of the server-side integer-paise engine (server remains authoritative).
function previewCommission(c) {
  const gross = c.serviceChargePaise;
  let sgst = 0;
  if (c.softwareGstBps > 0) {
    sgst = c.softwareGstInclusive
      ? gross - Math.round((gross * 10000) / (10000 + c.softwareGstBps))
      : Math.round((gross * c.softwareGstBps) / 10000);
  }
  const fee = Math.round((gross * c.gatewayFeeBps) / 10000);
  const gst = Math.round((fee * c.gatewayGstBps) / 10000);
  const net = gross - sgst - fee - gst - c.routeTransferFeePaise - c.operationalCostPaise;
  const ih = net > 0 ? Math.round((net * Math.round(c.companySharePct * 100)) / 10000) : 0;
  return { gross, sgst, fee, gst, route: c.routeTransferFeePaise, ops: c.operationalCostPaise, net, ih, mdp: net > 0 ? net - ih : 0 };
}

export default function AdminFinancePage() {
  const { toast } = useToast();
  const [tab, setTab] = useState('account');
  const [ov, setOv] = useState(null);
  const [cfg, setCfg] = useState(null);
  const [cfgDraft, setCfgDraft] = useState(null);
  const [history, setHistory] = useState([]);
  const [acct, setAcct] = useState({
    companyLegalName: '', accountHolderName: '', bankName: '', accountNumber: '', confirmAccountNumber: '', ifscCode: '',
    accountType: 'current', registeredMobileNumber: '', businessEmail: '', gstin: '', pan: '', businessKycStatus: 'pending',
    providerMerchantAccountRef: '', verificationStatus: 'verification_pending',
  });
  const [reauthOpen, setReauthOpen] = useState(false);
  const [reauthPw, setReauthPw] = useState('');
  const [saving, setSaving] = useState(false);
  const [verifyNotes, setVerifyNotes] = useState({});
  const [linkedIds, setLinkedIds] = useState({});

  const load = useCallback(async () => {
    try {
      const [o, c] = await Promise.all([apiRequest('/admin/finance/overview'), apiRequest('/admin/finance/config')]);
      setOv(o);
      setCfg(c.config);
      setHistory(c.history || []);
      setCfgDraft((d) => d || { ...c.config });
      const pa = o.platformAccount || {};
      setAcct((a) => ({
        ...a,
        companyLegalName: pa.companyLegalName || a.companyLegalName,
        accountHolderName: pa.accountHolderName || a.accountHolderName,
        bankName: pa.bankName || a.bankName,
        ifscCode: pa.ifscCode || a.ifscCode,
        accountType: pa.accountType || a.accountType,
        registeredMobileNumber: pa.registeredMobileNumber || a.registeredMobileNumber,
        businessEmail: pa.businessEmail || a.businessEmail,
        gstin: pa.gstin || a.gstin,
        businessKycStatus: pa.businessKycStatus || a.businessKycStatus,
        providerMerchantAccountRef: pa.providerMerchantAccountRef || a.providerMerchantAccountRef,
        verificationStatus: pa.verificationStatus && pa.verificationStatus !== 'not_configured' ? pa.verificationStatus : a.verificationStatus,
      }));
    } catch (err) {
      toast({ title: 'Could not load finance data', description: err.message, variant: 'error' });
    }
  }, [toast]);
  useEffect(() => { load(); }, [load]);

  if (!ov || !cfgDraft) return <Skeleton className="h-96" />;
  const pa = ov.platformAccount;
  const caps = ov.capabilities;
  const sum = ov.summary;

  const saveAccount = async () => {
    setSaving(true);
    try {
      await apiRequest('/admin/finance/platform-account', { method: 'PUT', body: { ...acct, reauthPassword: reauthPw } });
      toast({ title: 'Platform settlement account saved (audited)', variant: 'success' });
      setReauthOpen(false);
      setReauthPw('');
      setAcct((a) => ({ ...a, accountNumber: '', confirmAccountNumber: '' }));
      load();
    } catch (err) {
      toast({ title: err.message, description: err.code, variant: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const submitAccount = (e) => {
    e.preventDefault();
    if (acct.accountNumber !== acct.confirmAccountNumber) return toast({ title: 'Account numbers do not match', variant: 'warning' });
    setReauthOpen(true);
  };

  const saveConfig = async () => {
    try {
      const body = { ...cfgDraft };
      delete body.version;
      const res = await apiRequest('/admin/finance/config', { method: 'PUT', body });
      toast({ title: `Saved as version ${res.config.version}`, description: 'Existing events keep their original pricing snapshot.', variant: 'success' });
      setCfg(res.config);
      setCfgDraft({ ...res.config });
      load();
    } catch (err) {
      toast({ title: 'Config not saved', description: err.message, variant: 'error' });
    }
  };

  const verifyBank = async (orgId, status) => {
    try {
      await apiRequest(`/admin/organizations/${orgId}/payout-account/verify`, {
        method: 'POST',
        body: { status, verificationNotes: verifyNotes[orgId] || '', providerLinkedAccountId: linkedIds[orgId] || undefined },
      });
      toast({ title: `Bank status → ${status.replace(/_/g, ' ')}`, variant: 'success' });
      load();
    } catch (err) {
      toast({ title: 'Update failed', description: err.message, variant: 'error' });
    }
  };

  const retryCommission = async (c) => {
    try {
      await apiRequest(`/finance/events/${c.eventId}/retry-transfer?organizationId=${c.mandapamId}`, { method: 'POST', body: { type: 'commission', targetId: c.commissionId } });
      toast({ title: 'Commission transfer retried', variant: 'success' });
      load();
    } catch (err) {
      toast({ title: 'Retry failed', description: err.message, variant: 'error' });
    }
  };
  const retryPayout = async (p) => {
    try {
      await apiRequest(`/finance/events/${p.eventId}/retry-transfer?organizationId=${p.mandapamId}`, { method: 'POST', body: { type: 'client_payout', targetId: p.payoutId } });
      toast({ title: 'Client payout retried', variant: 'success' });
      load();
    } catch (err) {
      toast({ title: 'Retry failed', description: err.message, variant: 'error' });
    }
  };

  const setC = (k, v) => setCfgDraft((d) => ({ ...d, [k]: v }));
  const pv = previewCommission(cfgDraft);
  const failedComm = ov.commissions.filter((c) => c.mandapamTransferStatus === 'failed');
  const failedPay = ov.payouts.filter((p) => p.settlementStatus === 'failed');
  const manual = ov.commissions.filter((c) => c.requiresManualReview);
  const recIssues = ov.reconciliations.filter((r) => r.status !== 'reconciled');

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[28px] md:text-[32px] font-extrabold font-heading text-maroon-deep">Settings → Finance</h1>
        <p className="text-sm text-ink-secondary mt-1">Platform settlement account, ₹ service charge & revenue share governance, mandapam bank verification and payout monitoring.</p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="!p-4"><p className="text-[11px] font-bold uppercase text-ink-secondary">Service charges paid</p><p className="text-2xl font-extrabold">{sum.paidServiceChargeCount}</p><p className="text-xs text-ink-secondary">{money(sum.grossServiceChargePaise)} gross</p></Card>
        <Card className="!p-4"><p className="text-[11px] font-bold uppercase text-ink-secondary">Innovation Hacks share</p><p className="text-2xl font-extrabold text-maroon-deep">{money(sum.innovationHacksNetSharePaise)}</p></Card>
        <Card className="!p-4"><p className="text-[11px] font-bold uppercase text-ink-secondary">Mandapam owners share</p><p className="text-2xl font-extrabold">{money(sum.mandapamOwnerNetSharePaise)}</p></Card>
        <Card className="!p-4"><p className="text-[11px] font-bold uppercase text-ink-secondary">Needs attention</p><p className="text-2xl font-extrabold text-status-error">{sum.failedCommissionTransfersCount + sum.failedClientPayoutsCount + sum.manualReviewCount}</p><p className="text-xs text-ink-secondary">failed / manual review</p></Card>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-ivory-border">
        {TABS.map(({ key, label, icon: Icon }) => (
          <button key={key} type="button" onClick={() => setTab(key)}
            className={`flex items-center gap-2 px-4 py-3 text-sm font-semibold border-b-2 -mb-px ${tab === key ? 'border-maroon-primary text-maroon-primary' : 'border-transparent text-ink-secondary hover:text-maroon-primary'}`}>
            <Icon className="w-4 h-4" /> {label}
          </button>
        ))}
      </div>

      {tab === 'account' && (
        <Card className="space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold font-heading text-maroon-deep">Settings → Finance → Platform Settlement Account</h2>
              <p className="text-xs text-ink-secondary mt-1">Never hardcoded. Changes need password reauthentication and are written to the audit log.</p>
            </div>
            <BankStatusBadge status={pa.verificationStatus} />
          </div>
          <p className="flex items-start gap-2 text-sm text-amber-900 bg-gold-soft border border-amber-200 rounded-xl p-3">
            <Info className="w-4 h-4 shrink-0 mt-0.5" />
            {pa.providerNotice} Saving these details does <strong>not</strong> change the actual Razorpay settlement bank account — update it via Razorpay Dashboard → Settings → Bank Accounts / merchant onboarding.
          </p>
          {pa.configured && pa.maskedAccountNumber && (
            <div className="rounded-xl bg-ivory-warm border border-ivory-border p-4 text-sm">
              <p className="font-bold">{pa.accountHolderName} • {pa.bankName}</p>
              <p className="font-mono">{pa.maskedAccountNumber} • {pa.ifscCode} • {pa.accountType}</p>
              <p className="text-xs text-ink-secondary mt-1">KYC: {pa.businessKycStatus} • PAN {pa.panMasked || '—'} • GSTIN {pa.gstin || '—'} • Merchant ref {pa.providerMerchantAccountRef || '—'}</p>
            </div>
          )}
          <form onSubmit={submitAccount} className="grid md:grid-cols-2 gap-4">
            <Input label="Company Legal Name" required value={acct.companyLegalName} onChange={(e) => setAcct({ ...acct, companyLegalName: e.target.value })} />
            <Input label="Account Holder Name" required value={acct.accountHolderName} onChange={(e) => setAcct({ ...acct, accountHolderName: e.target.value })} />
            <Input label="Bank Name" required value={acct.bankName} onChange={(e) => setAcct({ ...acct, bankName: e.target.value })} />
            <Select label="Account Type" value={acct.accountType} onChange={(e) => setAcct({ ...acct, accountType: e.target.value })}>
              <option value="current">Current</option><option value="savings">Savings</option>
            </Select>
            <Input label="Bank Account Number" required autoComplete="off" inputMode="numeric" value={acct.accountNumber} onChange={(e) => setAcct({ ...acct, accountNumber: e.target.value.replace(/\D/g, '') })} />
            <Input label="Confirm Bank Account Number" required autoComplete="off" inputMode="numeric" value={acct.confirmAccountNumber} onChange={(e) => setAcct({ ...acct, confirmAccountNumber: e.target.value.replace(/\D/g, '') })} />
            <Input label="IFSC Code" required value={acct.ifscCode} onChange={(e) => setAcct({ ...acct, ifscCode: e.target.value.toUpperCase() })} />
            <Input label="Registered Mobile Number" required value={acct.registeredMobileNumber} onChange={(e) => setAcct({ ...acct, registeredMobileNumber: e.target.value })} />
            <Input label="Business Email" type="email" required value={acct.businessEmail} onChange={(e) => setAcct({ ...acct, businessEmail: e.target.value })} />
            <Input label="GSTIN (if applicable)" value={acct.gstin} onChange={(e) => setAcct({ ...acct, gstin: e.target.value.toUpperCase() })} />
            <Input label="PAN" value={acct.pan} onChange={(e) => setAcct({ ...acct, pan: e.target.value.toUpperCase() })} />
            <Select label="Business KYC Status" value={acct.businessKycStatus} onChange={(e) => setAcct({ ...acct, businessKycStatus: e.target.value })}>
              <option value="pending">Pending</option><option value="submitted">Submitted</option><option value="verified">Verified</option><option value="rejected">Rejected</option>
            </Select>
            <Input label="Payment Provider Merchant Account Reference" value={acct.providerMerchantAccountRef} onChange={(e) => setAcct({ ...acct, providerMerchantAccountRef: e.target.value })} />
            <Select label="Settlement Account Verification Status" value={acct.verificationStatus} onChange={(e) => setAcct({ ...acct, verificationStatus: e.target.value })}>
              <option value="verification_pending">Verification pending</option><option value="verified">Verified</option><option value="verification_failed">Verification failed</option><option value="restricted">Restricted</option><option value="disabled">Disabled</option>
            </Select>
            <div className="md:col-span-2 flex justify-end">
              <Button type="submit"><Lock className="w-4 h-4" /> Save (requires reauthentication)</Button>
            </div>
          </form>
        </Card>
      )}

      {tab === 'config' && (
        <div className="grid lg:grid-cols-5 gap-6">
          <Card className="lg:col-span-3 space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold font-heading text-maroon-deep">Versioned Finance Configuration</h2>
              <Badge variant="maroon">Active v{cfg.version}</Badge>
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <Input label="Event service charge (₹)" type="number" min="0" step="0.01" value={cfgDraft.serviceChargePaise / 100} onChange={(e) => setC('serviceChargePaise', Math.round(Number(e.target.value || 0) * 100))} />
              <Input label="Operational cost allocation (₹)" type="number" min="0" step="0.01" value={cfgDraft.operationalCostPaise / 100} onChange={(e) => setC('operationalCostPaise', Math.round(Number(e.target.value || 0) * 100))} />
              <Input label="Innovation Hacks share (%)" type="number" min="0" max="100" step="0.01" value={cfgDraft.companySharePct} onChange={(e) => { const v = Number(e.target.value || 0); setCfgDraft((d) => ({ ...d, companySharePct: v, mandapamSharePct: Math.round((100 - v) * 100) / 100 })); }} />
              <Input label="Mandapam owner share (%)" type="number" min="0" max="100" step="0.01" value={cfgDraft.mandapamSharePct} onChange={(e) => { const v = Number(e.target.value || 0); setCfgDraft((d) => ({ ...d, mandapamSharePct: v, companySharePct: Math.round((100 - v) * 100) / 100 })); }} />
              <Input label="Illustrative gateway rate (%)" type="number" min="0" step="0.01" value={cfgDraft.gatewayFeeBps / 100} onChange={(e) => setC('gatewayFeeBps', Math.round(Number(e.target.value || 0) * 100))} />
              <Input label="GST on gateway fee (%)" type="number" min="0" step="0.01" value={cfgDraft.gatewayGstBps / 100} onChange={(e) => setC('gatewayGstBps', Math.round(Number(e.target.value || 0) * 100))} />
              <Input label="Route transfer fee incl. GST (₹)" type="number" min="0" step="0.01" value={cfgDraft.routeTransferFeePaise / 100} onChange={(e) => setC('routeTransferFeePaise', Math.round(Number(e.target.value || 0) * 100))} />
              <Input label="Software service GST (%)" type="number" min="0" step="0.01" value={cfgDraft.softwareGstBps / 100} onChange={(e) => setC('softwareGstBps', Math.round(Number(e.target.value || 0) * 100))} />
              <Select label="Software GST treatment" value={cfgDraft.softwareGstInclusive ? 'inclusive' : 'exclusive'} onChange={(e) => setC('softwareGstInclusive', e.target.value === 'inclusive')}>
                <option value="exclusive">Deducted on top of ₹ amount</option><option value="inclusive">Included in service charge</option>
              </Select>
              <Input label="Provider-managed Moi fee (%) — disclosed to guests" type="number" min="0" step="0.01" value={cfgDraft.providerManagedMoiFeeBps / 100} onChange={(e) => setC('providerManagedMoiFeeBps', Math.round(Number(e.target.value || 0) * 100))} />
            </div>
            <p className="text-xs text-ink-secondary flex gap-2"><Info className="w-4 h-4 shrink-0" />Rates are illustrative and reconciled against actual provider fees. Commission is on the net service charge only — never on Moi. Each new save creates a new version; paid events keep their original snapshot ({history.length} earlier version(s) archived).</p>
            <div className="flex justify-end"><Button onClick={saveConfig}>Save as New Version</Button></div>
          </Card>
          <Card className="lg:col-span-2 space-y-1 h-fit">
            <h3 className="font-bold text-maroon-deep mb-2">Live calculation preview</h3>
            {[['Gross service charge', pv.gross, false], ['Software GST', pv.sgst, true], ['Gateway fee', pv.fee, true], ['GST on gateway fee', pv.gst, true], ['Route transfer', pv.route, true], ['Operational cost', pv.ops, true]].map(([l, v, neg]) => (
              <div key={l} className="flex justify-between text-sm text-ink-secondary py-1"><span>{l}</span><span className={neg ? 'text-status-error' : ''}>{neg ? '− ' : ''}{money(v)}</span></div>
            ))}
            <div className="flex justify-between text-sm font-extrabold text-maroon-deep border-t border-ivory-border pt-2"><span>Net distributable</span><span>{money(pv.net)}</span></div>
            <div className="flex justify-between text-sm py-1"><span>Innovation Hacks ({cfgDraft.companySharePct}%)</span><span className="font-bold">{money(pv.ih)}</span></div>
            <div className="flex justify-between text-sm py-1"><span>Mandapam owner ({cfgDraft.mandapamSharePct}%)</span><span className="font-bold">{money(pv.mdp)}</span></div>
            {pv.net <= 0 && <p className="text-xs text-status-error flex gap-2 pt-2"><AlertTriangle className="w-4 h-4 shrink-0" />Net is zero/negative — automatic distribution would stop and flag manual review.</p>}
          </Card>
        </div>
      )}

      {tab === 'banks' && (
        <Card padded={false}>
          <div className="p-6 border-b border-ivory-border"><h2 className="text-lg font-bold font-heading text-maroon-deep">Mandapam Commission Bank Verification</h2>
            <p className="text-xs text-ink-secondary mt-1">Unverified, restricted or disabled accounts can never receive commission transfers.</p></div>
          <div className="divide-y divide-ivory-border">
            {ov.mandapamBankQueue.map((o) => (
              <div key={o.organizationId} className="p-5 flex flex-wrap items-start gap-4">
                <div className="flex-1 min-w-[240px]">
                  <p className="font-bold">{o.mandapamName} <span className="font-normal text-ink-secondary">• {o.district}, {o.state}</span></p>
                  {o.payoutAccount ? (
                    <p className="text-sm text-ink-secondary mt-0.5">{o.payoutAccount.accountHolderName} • {o.payoutAccount.bankName} • <span className="font-mono">{o.payoutAccount.maskedAccountNumber} {o.payoutAccount.ifscCode}</span> • KYC {o.payoutAccount.kycStatus}</p>
                  ) : <p className="text-sm text-ink-secondary">No bank details submitted.</p>}
                </div>
                <BankStatusBadge status={o.payoutBankStatus} />
                {o.payoutAccount && (
                  <div className="w-full flex flex-wrap items-center gap-2">
                    <input className="h-10 px-3 rounded-[10px] border border-ivory-border text-sm flex-1 min-w-[160px]" placeholder="Provider linked account ID (acc_…)" value={linkedIds[o.organizationId] ?? o.payoutAccount.providerLinkedAccountId ?? ''} onChange={(e) => setLinkedIds((p) => ({ ...p, [o.organizationId]: e.target.value }))} />
                    <input className="h-10 px-3 rounded-[10px] border border-ivory-border text-sm flex-1 min-w-[160px]" placeholder="Notes" value={verifyNotes[o.organizationId] || ''} onChange={(e) => setVerifyNotes((p) => ({ ...p, [o.organizationId]: e.target.value }))} />
                    <Button size="sm" variant="success" onClick={() => verifyBank(o.organizationId, 'verified')}>Verify</Button>
                    <Button size="sm" variant="outline" onClick={() => verifyBank(o.organizationId, 'verification_failed')}>Fail</Button>
                    <Button size="sm" variant="outline" onClick={() => verifyBank(o.organizationId, 'restricted')}>Restrict</Button>
                    <Button size="sm" variant="danger" onClick={() => verifyBank(o.organizationId, 'disabled')}>Disable</Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </Card>
      )}

      {tab === 'ledger' && (
        <div className="space-y-6">
          <Card className="text-sm space-y-3">
            <div className="space-y-1">
              <p><strong>Provider-Managed Moi:</strong> {caps.providerManagedMoiEnabled ? 'Enabled' : 'Disabled'} {!caps.providerManagedMoiEnabled && <span className="text-ink-secondary">— {caps.providerManagedDisabledReason}</span>}</p>
              <p><strong>Automatic payouts:</strong> {caps.automaticPayoutsEnabled ? 'Enabled' : 'Disabled'} • <strong>Route:</strong> {String(caps.routeEnabled)} • <strong>Mode:</strong> {caps.mode} • <strong>Live payments:</strong> {caps.livePaymentsEnabled ? 'ON' : 'OFF'}</p>
            </div>
            {caps.mode === 'test' && caps.configured && (
              <div className="pt-3 border-t border-ivory-border flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-bold text-maroon-deep">Razorpay Standard Web Checkout — Test Mode Verification</p>
                  <p className="text-xs text-ink-secondary">Tests <code className="font-mono">POST /api/create-order</code> → Razorpay Modal → <code className="font-mono">POST /api/verify-payment</code> (HMAC-SHA256).</p>
                </div>
                <RazorpayCheckoutButton
                  amountPaise={cfg.serviceChargePaise || 40000}
                  description="MandapamPro Razorpay Standard Checkout Test"
                  label={`Test Checkout (${money(cfg.serviceChargePaise || 40000)})`}
                />
              </div>
            )}
          </Card>

          {(failedComm.length > 0 || failedPay.length > 0 || manual.length > 0 || recIssues.length > 0) && (
            <Card className="space-y-3 border-2 border-red-200">
              <h3 className="font-bold text-status-error flex items-center gap-2"><AlertTriangle className="w-5 h-5" /> Failed payouts & reconciliation alerts</h3>
              {failedComm.map((c) => (
                <div key={c.commissionId} className="flex flex-wrap items-center justify-between gap-2 text-sm p-3 rounded-xl bg-red-50">
                  <span>Commission {c.commissionId}: {c.failureReason}</span>
                  <Button size="sm" variant="outline" onClick={() => retryCommission(c)}><RefreshCw className="w-4 h-4" /> Retry</Button>
                </div>
              ))}
              {failedPay.map((p) => (
                <div key={p.payoutId} className="flex flex-wrap items-center justify-between gap-2 text-sm p-3 rounded-xl bg-red-50">
                  <span>Client payout {p.payoutId} ({money(p.amountInPaise)}): {p.failureReason}</span>
                  <Button size="sm" variant="outline" onClick={() => retryPayout(p)}><RefreshCw className="w-4 h-4" /> Retry</Button>
                </div>
              ))}
              {manual.map((c) => <p key={c.commissionId} className="text-sm p-3 rounded-xl bg-red-50">Manual review — {c.eventId}: {c.reviewReason}</p>)}
              {recIssues.slice(0, 5).map((r) => <p key={r.reconciliationReportId} className="text-sm p-3 rounded-xl bg-gold-soft">Reconciliation {r.eventId}: {r.issues.map((i) => i.message).join(' | ')}</p>)}
            </Card>
          )}

          <Card padded={false}>
            <div className="p-5 border-b border-ivory-border"><h3 className="font-bold text-maroon-deep">60:40 Commission Ledger</h3></div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="text-left text-xs uppercase text-ink-secondary bg-ivory-warm/60"><th className="px-5 py-3">Event</th><th>Gross</th><th>Net</th><th>IH</th><th>Mandapam</th><th>Transfer</th><th className="px-5">Created</th></tr></thead>
                <tbody>
                  {ov.commissions.map((c) => (
                    <tr key={c.commissionId} className="border-t border-ivory-border">
                      <td className="px-5 py-3 font-mono text-xs">{c.eventId}</td>
                      <td>{money(c.grossServiceChargePaise)}</td><td>{money(c.netDistributablePaise)}</td>
                      <td>{money(c.innovationHacksSharePaise)}</td><td>{money(c.mandapamOwnerSharePaise)}</td>
                      <td className="capitalize">{String(c.mandapamTransferStatus).replace(/_/g, ' ')}</td>
                      <td className="px-5">{formatDateIN(c.createdAtIso)}</td>
                    </tr>
                  ))}
                  {ov.commissions.length === 0 && <tr><td colSpan={7} className="px-5 py-8 text-center text-ink-secondary">No service charges have been paid yet.</td></tr>}
                </tbody>
              </table>
            </div>
          </Card>

          <Card padded={false}>
            <div className="p-5 border-b border-ivory-border"><h3 className="font-bold text-maroon-deep">Client Payouts</h3></div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="text-left text-xs uppercase text-ink-secondary bg-ivory-warm/60"><th className="px-5 py-3">Event</th><th>Beneficiary</th><th>Amount</th><th>Status</th><th className="px-5">UTR</th></tr></thead>
                <tbody>
                  {ov.payouts.map((p) => (
                    <tr key={p.payoutId} className="border-t border-ivory-border">
                      <td className="px-5 py-3 font-mono text-xs">{p.eventId}</td><td>{p.beneficiaryName}</td><td>{money(p.amountInPaise)}</td>
                      <td><StatusBadge status={p.settlementStatus === 'initiated' ? 'processing' : p.settlementStatus} /></td><td className="px-5 font-mono text-xs">{p.utr || '—'}</td>
                    </tr>
                  ))}
                  {ov.payouts.length === 0 && <tr><td colSpan={5} className="px-5 py-8 text-center text-ink-secondary">No client payouts yet.</td></tr>}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      <Modal open={reauthOpen} onClose={() => setReauthOpen(false)} title="Confirm your identity" subtitle="Reauthentication is required to change the platform settlement account." maxWidth="max-w-md">
        <div className="space-y-4">
          <Input label="Super Admin password" type="password" autoComplete="current-password" value={reauthPw} onChange={(e) => setReauthPw(e.target.value)} />
          <div className="flex justify-end gap-3">
            <Button variant="outline" size="sm" onClick={() => setReauthOpen(false)}>Cancel</Button>
            <Button size="sm" disabled={saving || !reauthPw} onClick={saveAccount}>{saving ? 'Saving…' : 'Confirm & Save'}</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
