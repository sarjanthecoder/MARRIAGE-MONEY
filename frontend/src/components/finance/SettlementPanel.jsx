import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Landmark,
  QrCode,
  ShieldCheck,
  Lock,
  Download,
  RefreshCw,
  Wallet,
  AlertTriangle,
  CheckCircle2,
  Info,
  CreditCard,
  Ban,
  FileSpreadsheet,
  FileText,
} from 'lucide-react';
import { Card, Button, Badge, Modal, ConfirmDialog, Skeleton, StatusBadge } from '../ui/index.jsx';
import { BeneficiaryEditor, emptyBeneficiary, validateBeneficiaries, normalizeBeneficiariesForApi } from './BeneficiaryEditor.jsx';
import { BankStatusBadge } from './BankAccountFields.jsx';
import { apiRequest, downloadApiFile } from '../../lib/api.js';
import { formatINR, formatDateIN } from '../../lib/format.js';
import { useToast } from '../../contexts/ToastContext.jsx';

const money = (p) => formatINR(p, { showPaise: true });

const STATE_LABELS = {
  event_active: 'Event Active',
  event_closed: 'Event Closed',
  reconciliation: 'Reconciliation',
  service_charge_required: 'Service Charge Required',
  service_charge_payment_pending: 'Service Charge Payment Pending',
  service_charge_paid: 'Service Charge Paid',
  commission_allocated: 'Commission Allocated',
  payout_eligibility_check: 'Payout Eligibility Check',
  payout_initiated: 'Payout Initiated',
  settlement_processing: 'Settlement Processing',
  completed: 'Completed',
  verification_required: 'Verification Required',
  insufficient_available_balance: 'Insufficient Available Balance',
  payout_failed: 'Payout Failed',
  payout_partially_completed: 'Payout Partially Completed',
  settlement_on_hold: 'Settlement On Hold',
  manual_review_required: 'Manual Review Required',
  refunded: 'Refunded',
  reversed: 'Reversed',
};
const BAD_STATES = ['payout_failed', 'manual_review_required', 'settlement_on_hold', 'insufficient_available_balance', 'reversed', 'refunded', 'verification_required'];

// Which linear step the (derived) state corresponds to, for the pill bar
const STEP_INDEX = {
  event_active: 0,
  event_closed: 1,
  reconciliation: 2,
  verification_required: 2,
  service_charge_required: 3,
  service_charge_payment_pending: 3,
  service_charge_paid: 4,
  commission_allocated: 5,
  payout_eligibility_check: 5,
  insufficient_available_balance: 5,
  payout_initiated: 6,
  payout_failed: 6,
  payout_partially_completed: 6,
  settlement_processing: 7,
  settlement_on_hold: 7,
  completed: 8,
};

function loadCheckoutScript() {
  return new Promise((resolve, reject) => {
    if (typeof window.Razorpay === 'function') return resolve();
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('Razorpay Checkout SDK could not be loaded'));
    document.body.appendChild(s);
  });
}

function Metric({ label, value, tone = 'default', hint, big = false }) {
  const tones = {
    default: 'bg-ivory-warm border-ivory-border text-ink-primary',
    good: 'bg-pastel-green border-green-200 text-status-success',
    warn: 'bg-gold-soft border-amber-200 text-amber-900',
    maroon: 'bg-maroon-primary/5 border-maroon-primary/20 text-maroon-deep',
  };
  return (
    <div className={`rounded-xl border p-4 ${tones[tone]}`}>
      <p className="text-[11px] font-bold uppercase tracking-wide opacity-80">{label}</p>
      <p className={`${big ? 'text-2xl' : 'text-lg'} font-extrabold mt-1 break-words`}>{value}</p>
      {hint && <p className="text-[11px] mt-1 opacity-75">{hint}</p>}
    </div>
  );
}

function FeeRow({ label, value, strong, negative }) {
  return (
    <div className={`flex items-center justify-between py-2 text-sm ${strong ? 'font-extrabold text-maroon-deep border-t border-ivory-border mt-1 pt-3' : 'text-ink-secondary'}`}>
      <span>{label}</span>
      <span className={negative ? 'text-status-error' : ''}>{negative ? '− ' : ''}{money(value)}</span>
    </div>
  );
}

/**
 * Event Settlement Dashboard (Section 12) shared by Mandapam Owner and Event Client portals.
 * All state & action gating comes from the server-side payout state machine — the UI never decides eligibility.
 */
export function SettlementPanel({ eventId, organizationId, viewerRole = 'owner', onEventClosed }) {
  const { toast } = useToast();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [scOpen, setScOpen] = useState(false);
  const [scOrder, setScOrder] = useState(null);
  const [scMode, setScMode] = useState('');
  const [payoutAfterPay, setPayoutAfterPay] = useState(false);
  const [editBen, setEditBen] = useState(false);
  const [benDraft, setBenDraft] = useState([emptyBeneficiary()]);
  const [closeOpen, setCloseOpen] = useState(false);
  const [pending, setPending] = useState([]);
  const [confirmRef, setConfirmRef] = useState({});
  const pollRef = useRef(null);

  const isOwner = viewerRole === 'owner' || viewerRole === 'super_admin';
  const q = `organizationId=${encodeURIComponent(organizationId || '')}`;

  const load = useCallback(async () => {
    try {
      const res = await apiRequest(`/finance/events/${eventId}/settlement-dashboard?${q}`);
      setData(res);
      setError('');
      if (isOwner) {
        apiRequest(`/contributions/direct-upi/pending/${eventId}?organizationId=${organizationId}`)
          .then((r) => setPending(r.pending || []))
          .catch(() => setPending([]));
      }
      return res;
    } catch (err) {
      setError(err.message);
      return null;
    }
  }, [eventId, q, isOwner, organizationId]);

  useEffect(() => {
    load();
    return () => clearInterval(pollRef.current);
  }, [load]);

  const call = async (key, fn, okMsg) => {
    setBusy(key);
    try {
      const out = await fn();
      if (okMsg) toast({ title: okMsg, variant: 'success' });
      await load();
      return out;
    } catch (err) {
      toast({ title: err.message || 'Action failed', description: err.code, variant: 'error' });
      return null;
    } finally {
      setBusy('');
    }
  };

  const requestPayout = async () => {
    const res = await call('payout', async () =>
      apiRequest(`/finance/events/${eventId}/request-payout?${q}`, { method: 'POST', body: { idempotencyKey: `UI_${eventId}_${Date.now()}` } })
    );
    if (res) {
      toast({
        title: res.completedWithoutTransfer ? 'Event service workflow completed' : 'Payout initiated with provider',
        description: res.completedWithoutTransfer
          ? 'No client transfer was needed — all Moi was received via Cash / Direct UPI.'
          : 'Initiation is not a bank credit. Settlement is confirmed only after provider/bank confirmation.',
        variant: 'success',
      });
    }
  };

  const startPayFlow = () => {
    setScOrder(null);
    setScMode('');
    setScOpen(true);
  };

  const watchServiceCharge = () => {
    clearInterval(pollRef.current);
    pollRef.current = setInterval(async () => {
      const res = await load();
      if (res?.metrics?.serviceChargeStatus === 'paid') {
        clearInterval(pollRef.current);
        onServiceChargePaid();
      }
    }, 5000);
  };

  const onServiceChargePaid = async () => {
    setScOpen(false);
    toast({ title: '₹ Service charge verified', description: 'Commission allocated automatically.', variant: 'success' });
    if (payoutAfterPay) {
      setPayoutAfterPay(false);
      await requestPayout();
    } else {
      await load();
    }
  };

  const payWithCheckout = async () => {
    setBusy('sc');
    try {
      const res = await apiRequest(`/finance/events/${eventId}/service-charge/create-order?${q}`, { method: 'POST', body: {} });
      const sc = res.serviceChargePayment;
      setScOrder(sc);
      setScMode('checkout');
      await loadCheckoutScript();
      const rzp = new window.Razorpay({
        key: sc.razorpayKeyId || import.meta.env.VITE_RAZORPAY_KEY_ID,
        order_id: sc.providerOrderId,
        amount: sc.amountInPaise,
        currency: 'INR',
        name: 'Innovation Hacks — Event Service Charge',
        description: `One-time service charge for ${data?.event?.eventName || eventId}`,
        theme: { color: '#800020' },
        handler: async (response) => {
          try {
            const ver = await apiRequest(`/finance/events/${eventId}/service-charge/verify?${q}`, {
              method: 'POST',
              body: {
                serviceChargePaymentId: sc.serviceChargePaymentId,
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
              },
            });
            if (ver.verified) await onServiceChargePaid();
            else toast({ title: 'Awaiting provider confirmation', description: ver.message, variant: 'info' });
          } catch (err) {
            toast({ title: 'Verification failed', description: err.message, variant: 'error' });
          }
        },
        modal: {
          ondismiss: () => {
            clearInterval(pollRef.current);
            toast({ title: 'Payment Cancelled', description: 'You closed the Razorpay checkout window before completing payment.', variant: 'info' });
          },
        },
      });
      rzp.on('payment.failed', (failure) => {
        clearInterval(pollRef.current);
        toast({
          title: 'Payment Failed',
          description: failure?.error?.description || 'Razorpay reported a payment failure. Please try again.',
          variant: 'error',
        });
      });
      rzp.open();
      watchServiceCharge();
    } catch (err) {
      toast({
        title: err.code === 'SERVICE_CHARGE_ALREADY_PAID' ? 'Already paid' : 'Unable to start service charge payment',
        description: err.message,
        variant: 'error',
      });
    } finally {
      setBusy('');
    }
  };

  const showServiceChargeQr = async () => {
    setBusy('sc');
    try {
      const res = await apiRequest(`/finance/events/${eventId}/service-charge/create-qr?${q}`, { method: 'POST', body: {} });
      setScOrder(res.serviceChargePayment);
      setScMode('qr');
      watchServiceCharge();
    } catch (err) {
      toast({ title: 'Unable to generate service charge QR', description: err.message, variant: 'error' });
    } finally {
      setBusy('');
    }
  };

  const saveBeneficiaries = async () => {
    const errs = validateBeneficiaries(benDraft);
    if (errs.length) {
      toast({ title: errs[0], variant: 'warning' });
      return;
    }
    const res = await call(
      'ben',
      () =>
        apiRequest(`/finance/events/${eventId}/beneficiaries?${q}`, {
          method: 'POST',
          body: { beneficiaries: normalizeBeneficiariesForApi(benDraft) },
        }),
      'Beneficiaries saved — pending verification'
    );
    if (res) {
      setEditBen(false);
      setBenDraft([emptyBeneficiary()]);
    }
  };

  const verifyBeneficiary = (b) =>
    call(
      `ver-${b.beneficiaryId}`,
      () =>
        apiRequest(`/finance/events/${eventId}/beneficiaries/${b.beneficiaryId}/verify?${q}`, {
          method: 'POST',
          body: { status: 'verified', providerVerificationRef: `manual-${Date.now()}` },
        }),
      'Beneficiary verified'
    );

  const retry = (type, targetId) =>
    call(
      `retry-${targetId}`,
      () => apiRequest(`/finance/events/${eventId}/retry-transfer?${q}`, { method: 'POST', body: { type, targetId } }),
      'Retry submitted to provider'
    );

  const reconcile = () =>
    call('rec', () => apiRequest(`/finance/events/${eventId}/reconcile?${q}`, { method: 'POST', body: {} }), 'Reconciliation report generated');

  const closeEvent = async () => {
    const r = await call('close', () => apiRequest('/events/end', { method: 'POST', body: { organizationId, eventId } }), 'Event closed — QR deactivated');
    setCloseOpen(false);
    if (r) onEventClosed?.();
  };

  const confirmDirect = (c, reject = false) =>
    call(
      `dir-${c.contributionId}`,
      () =>
        apiRequest(`/contributions/direct-upi/${c.contributionId}/confirm`, {
          method: 'POST',
          body: { organizationId, eventId, bankReference: confirmRef[c.contributionId] || '', reject },
        }),
      reject ? 'Direct UPI entry rejected' : 'Direct UPI Moi confirmed'
    );

  const download = (fmt, name) =>
    downloadApiFile(`/finance/events/${eventId}/report/${fmt}?${q}`, name).catch((e) =>
      toast({ title: 'Download failed', description: e.message, variant: 'error' })
    );

  if (error && !data) {
    return (
      <Card>
        <p className="text-status-error font-semibold">{error}</p>
        <Button className="mt-4" size="sm" variant="outline" onClick={load}>Retry</Button>
      </Card>
    );
  }
  if (!data) return <Skeleton className="h-96" />;

  const { metrics: m, workflow: wf, beneficiaries, commissionRecord, provisionalCommission: pc, payouts, capabilities, payoutBalance } = data;
  const stepIdx = STEP_INDEX[wf.state] ?? 0;
  const bad = BAD_STATES.includes(wf.state);
  const actions = wf.allowedActions;
  const reasons = wf.disabledReasons || {};
  const locked = data.event.beneficiaryLocked || m.providerManagedDigitalMoiPaise > 0;
  const feeSource = commissionRecord || pc;
  const failedCommission = commissionRecord?.mandapamTransferStatus === 'failed';
  const failedPayouts = (payouts || []).filter((p) => p.settlementStatus === 'failed');
  const scAmount = data.serviceChargePayment?.amountInPaise || m.serviceChargeAmountPaise;

  const DisabledNote = ({ k }) => (!actions[k] && reasons[k] ? <p className="text-[11px] text-ink-secondary mt-1.5 max-w-[240px]">{reasons[k]}</p> : null);

  return (
    <div className="space-y-6">
      {/* Workflow state */}
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold font-heading text-maroon-deep flex items-center gap-2">
              <Landmark className="w-5 h-5 text-maroon-primary" /> Event Settlement & Payout
            </h2>
            <p className="text-sm text-ink-secondary mt-1 max-w-3xl">{wf.stateDescription}</p>
          </div>
          <Badge variant={bad ? 'error' : wf.state === 'completed' ? 'success' : 'maroon'}>{STATE_LABELS[wf.state] || wf.state}</Badge>
        </div>
        <div className="mt-5 flex gap-2 overflow-x-auto pb-1">
          {wf.workflowSteps.map((s, i) => (
            <div
              key={s.key}
              className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-bold border ${
                i < stepIdx
                  ? 'bg-pastel-green text-status-success border-green-200'
                  : i === stepIdx
                  ? bad
                    ? 'bg-red-50 text-status-error border-red-200'
                    : 'bg-gold-yellow text-maroon-deep border-gold-premium'
                  : 'bg-ivory-warm text-ink-secondary border-ivory-border'
              }`}
            >
              {i < stepIdx ? '✓ ' : ''}{s.label}
            </div>
          ))}
        </div>
        {!capabilities.automaticPayoutsEnabled && (
          <p className="mt-4 flex items-start gap-2 text-xs text-amber-900 bg-gold-soft border border-amber-200 rounded-xl p-3">
            <Info className="w-4 h-4 shrink-0 mt-0.5" />
            {capabilities.automaticPayoutsDisabledReason}
          </p>
        )}
      </Card>

      {/* Recorded Moi vs actual payout funds */}
      <Card>
        <h3 className="font-bold text-maroon-deep mb-1">Moi Collected</h3>
        <p className="text-xs text-ink-secondary mb-4">
          Total recorded Moi is an accounting figure. Only <strong>Provider-Managed Digital Moi</strong> (after refunds and disclosed fees) can ever be paid out by the platform —
          Cash and Direct UPI Moi are already with the client.
        </p>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Metric label="Total Moi Recorded" value={money(m.totalMoiCollectedPaise)} tone="maroon" big />
          <Metric label="Cash Moi" value={money(m.cashMoiPaise)} hint="Already received by client" />
          <Metric label="Direct-to-Client UPI Moi" value={money(m.directToClientUpiMoiPaise)} hint="No commission deducted" />
          <Metric label="Provider-Managed Digital Moi" value={money(m.providerManagedDigitalMoiPaise)} hint={capabilities.providerManagedMoiEnabled ? 'Eligible for payout' : 'Mode currently disabled'} />
          <Metric label="Pending Verification" value={money(m.pendingVerificationAmountPaise)} tone={m.pendingVerificationAmountPaise ? 'warn' : 'default'} hint={m.pendingDirectUpiCount ? `${m.pendingDirectUpiCount} Direct UPI entries` : undefined} />
          <Metric label="Available Digital Payout Balance" value={money(m.availableDigitalPayoutBalancePaise)} tone="good" big hint="After refunds, reversals & provider fees" />
          <Metric label="Already Settled" value={money(m.alreadySettledAmountPaise)} />
          <Metric label="Refunds / Reversals" value={money(m.refundAmountPaise + (m.reversedAmountPaise || 0))} />
        </div>
        {payoutBalance?.feeDisclosureNote && m.providerManagedDigitalMoiPaise > 0 && (
          <p className="text-xs text-ink-secondary mt-3 flex items-start gap-2"><Info className="w-4 h-4 shrink-0 mt-0.5" />{payoutBalance.feeDisclosureNote}</p>
        )}
      </Card>

      {/* Service charge, commission, payout */}
      <Card>
        <h3 className="font-bold text-maroon-deep mb-4">Service Charge, Commission & Client Payout</h3>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Metric label="Service Charge" value={money(m.serviceChargeAmountPaise)} hint={<StatusBadge status={m.serviceChargeStatus === 'paid' ? 'completed' : m.serviceChargeStatus} />} />
          <Metric label="Service Charge Payment Ref" value={m.serviceChargePaymentReference || '—'} />
          <Metric label="Gateway Charges" value={money(m.gatewayChargesPaise)} />
          <Metric label="Applicable Taxes" value={money(m.applicableTaxesPaise)} />
          <Metric label="Innovation Hacks Commission" value={money(m.innovationHacksCommissionPaise)} hint={commissionRecord ? 'Allocated' : 'Provisional until paid'} />
          <Metric label="Mandapam Owner Commission" value={money(m.mandapamOwnerCommissionPaise)} hint={`Transfer: ${m.commissionSettlementStatus.replace(/_/g, ' ')}`} />
          <Metric label="Client Payout Amount" value={money(m.clientPayoutAmountPaise)} tone="good" />
          <Metric label="Client Payout Status" value={String(m.clientPayoutStatus).replace(/_/g, ' ')} hint={m.bankSettlementReferenceOrUtr ? `UTR: ${m.bankSettlementReferenceOrUtr}` : 'Bank UTR appears after settlement'} />
        </div>

        <div className="mt-6 flex flex-wrap gap-x-6 gap-y-4 items-start">
          {isOwner && (
            <div>
              <Button variant="outline" size="sm" disabled={!actions.closeEvent || busy === 'close'} onClick={() => setCloseOpen(true)}>
                <Ban className="w-4 h-4" /> Close Event
              </Button>
              <DisabledNote k="closeEvent" />
            </div>
          )}
          <div>
            <Button variant="gold" size="sm" disabled={!actions.payServiceCharge} onClick={startPayFlow}>
              <CreditCard className="w-4 h-4" /> Pay {money(scAmount)} Service Charge
            </Button>
            <DisabledNote k="payServiceCharge" />
          </div>
          <div>
            <Button variant="outline" size="sm" disabled={!actions.showServiceChargeQR} onClick={() => { startPayFlow(); showServiceChargeQr(); }}>
              <QrCode className="w-4 h-4" /> Show Payment QR
            </Button>
            <DisabledNote k="showServiceChargeQR" />
          </div>
          <div>
            <Button
              size="sm"
              disabled={busy === 'payout' || (!actions.requestEligiblePayout && !(data.event.status === 'ended' && !wf.serviceChargePaid))}
              onClick={() => {
                if (!wf.serviceChargePaid) {
                  setPayoutAfterPay(true);
                  startPayFlow();
                } else requestPayout();
              }}
              title={!actions.requestEligiblePayout ? reasons.requestEligiblePayout : ''}
            >
              <Wallet className="w-4 h-4" /> {busy === 'payout' ? 'Requesting…' : 'Request Eligible Payout'}
            </Button>
            {!actions.requestEligiblePayout && wf.serviceChargePaid && <DisabledNote k="requestEligiblePayout" />}
            {!wf.serviceChargePaid && data.event.status === 'ended' && (
              <p className="text-[11px] text-ink-secondary mt-1.5 max-w-[240px]">Opens the ₹{(scAmount / 100).toFixed(0)} service charge first, then continues automatically.</p>
            )}
          </div>
          {isOwner && (
            <div>
              <Button variant="outline" size="sm" disabled={!actions.retryFailedOperation || !!busy} onClick={() => (failedPayouts[0] ? retry('client_payout', failedPayouts[0].payoutId) : retry('commission', `COM-${eventId}`))}>
                <RefreshCw className="w-4 h-4" /> Retry Failed Transfer
              </Button>
              <DisabledNote k="retryFailedOperation" />
            </div>
          )}
          {isOwner && (
            <Button variant="ghost" size="sm" disabled={busy === 'rec'} onClick={reconcile}>
              <ShieldCheck className="w-4 h-4" /> Reconcile
            </Button>
          )}
        </div>

        <div className="mt-6 pt-5 border-t border-ivory-border flex flex-wrap gap-3">
          <Button variant="outline" size="sm" onClick={() => download('pdf', `${eventId}_settlement_commission.pdf`)}>
            <FileText className="w-4 h-4" /> Settlement & Commission PDF
          </Button>
          <Button variant="outline" size="sm" onClick={() => download('excel', `${eventId}_settlement_commission.xlsx`)}>
            <FileSpreadsheet className="w-4 h-4" /> Settlement Excel
          </Button>
          <Button variant="outline" size="sm" onClick={() => download('moi-pdf', `${eventId}_moi_ledger.pdf`)}>
            <Download className="w-4 h-4" /> Tamil Moi Ledger PDF
          </Button>
        </div>
      </Card>

      {/* Pending Direct UPI */}
      {isOwner && pending.length > 0 && (
        <Card>
          <h3 className="font-bold text-maroon-deep mb-1">Direct UPI Moi — Pending Verification ({pending.length})</h3>
          <p className="text-xs text-ink-secondary mb-4">
            Confirm only after matching the actual bank/UPI receipt. Screenshots and UPI app screens are not proof of payment.
          </p>
          <div className="space-y-3">
            {pending.map((c) => (
              <div key={c.contributionId} className="flex flex-wrap items-center gap-3 p-3 rounded-xl border border-ivory-border bg-ivory-warm/60">
                <div className="min-w-[180px] flex-1">
                  <p className="font-semibold">{c.guestName} <span className="text-ink-secondary font-normal">• {c.nativePlace}</span></p>
                  <p className="text-sm font-bold text-maroon-deep">{money(c.externalUpiAmountPaise)}</p>
                </div>
                <input
                  className="h-10 px-3 rounded-[10px] border border-ivory-border text-sm min-w-[200px]"
                  placeholder="Bank / UPI UTR from receipt"
                  value={confirmRef[c.contributionId] ?? c.externalUpiReference ?? ''}
                  onChange={(e) => setConfirmRef((p) => ({ ...p, [c.contributionId]: e.target.value }))}
                />
                <Button size="sm" variant="success" disabled={!!busy} onClick={() => confirmDirect(c)}><CheckCircle2 className="w-4 h-4" /> Confirm</Button>
                <Button size="sm" variant="outline" disabled={!!busy} onClick={() => confirmDirect(c, true)}>Reject</Button>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Beneficiaries */}
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
          <div>
            <h3 className="font-bold text-maroon-deep flex items-center gap-2">
              Moi Collection & Payout Beneficiaries {locked && <Lock className="w-4 h-4 text-ink-secondary" />}
            </h3>
            <p className="text-xs text-ink-secondary mt-1">
              {locked
                ? 'Locked — digital Moi has been collected. Changes need secure re-verification and Super Admin approval.'
                : `Allocation ${wf.allocationTotalPct}% • ${wf.allBeneficiariesVerified ? 'All verified' : 'Verification required before payout'}`}
            </p>
          </div>
          {!locked && (
            <Button size="sm" variant="outline" onClick={() => { setEditBen((v) => !v); setBenDraft([emptyBeneficiary()]); }}>
              {editBen ? 'Cancel' : beneficiaries.length ? 'Replace Beneficiaries' : 'Add Beneficiary'}
            </Button>
          )}
        </div>

        {beneficiaries.length === 0 && !editBen && (
          <p className="text-sm text-ink-secondary">No payout beneficiary configured. Payout of provider-managed digital Moi stays blocked until one is added and verified.</p>
        )}
        <div className="space-y-3">
          {beneficiaries.map((b) => (
            <div key={b.beneficiaryId} className="flex flex-wrap items-center gap-3 p-4 rounded-xl border border-ivory-border bg-white">
              <div className="flex-1 min-w-[220px]">
                <p className="font-semibold">{b.beneficiaryName} {b.isPrimary && <Badge variant="maroon" className="ml-1">Primary</Badge>}</p>
                <p className="text-xs text-ink-secondary mt-0.5">
                  {b.destinationType === 'bank_account'
                    ? `${b.bankName} • ${b.maskedAccountNumber} • ${b.ifscCode}`
                    : `UPI • ${b.upiId}`}
                </p>
              </div>
              <span className="text-sm font-bold text-maroon-deep">{b.allocationPercentage}%</span>
              <BankStatusBadge status={b.verificationStatus} />
              {isOwner && b.verificationStatus !== 'verified' && (
                <Button size="sm" variant="success" disabled={!!busy} onClick={() => verifyBeneficiary(b)}>
                  <ShieldCheck className="w-4 h-4" /> Verify Beneficiary
                </Button>
              )}
            </div>
          ))}
        </div>
        {editBen && (
          <div className="mt-5 space-y-4">
            <BeneficiaryEditor value={benDraft} onChange={setBenDraft} />
            <div className="flex justify-end">
              <Button size="sm" disabled={busy === 'ben'} onClick={saveBeneficiaries}>Save Beneficiaries</Button>
            </div>
          </div>
        )}
      </Card>

      {/* Commission + payouts detail */}
      <Card>
        <h3 className="font-bold text-maroon-deep mb-4">Settlement Details</h3>
        {failedCommission && (
          <p className="mb-3 flex items-start gap-2 text-sm text-status-error bg-red-50 border border-red-200 rounded-xl p-3">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            Mandapam commission transfer failed: {commissionRecord.failureReason || 'provider error'}. This does <strong>not</strong> block the client payout.
          </p>
        )}
        {commissionRecord?.requiresManualReview && (
          <p className="mb-3 flex items-start gap-2 text-sm text-status-error bg-red-50 border border-red-200 rounded-xl p-3">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" /> {commissionRecord.reviewReason}
          </p>
        )}
        <div className="grid md:grid-cols-2 gap-6">
          <div>
            <p className="text-xs font-bold uppercase text-ink-secondary mb-2">Service charge breakdown ({commissionRecord ? 'allocated' : 'provisional'})</p>
            <FeeRow label="Gross service charge" value={feeSource.grossServiceChargePaise} />
            {feeSource.softwareGstPaise > 0 && <FeeRow label="Software service GST" value={feeSource.softwareGstPaise} negative />}
            <FeeRow label="Payment gateway fee" value={feeSource.gatewayFeePaise} negative />
            <FeeRow label="GST on gateway fee" value={feeSource.gatewayGstPaise} negative />
            <FeeRow label="Route transfer charges" value={feeSource.routeTransferFeePaise} negative />
            <FeeRow label="Operational cost allocation" value={feeSource.operationalCostPaise} negative />
            <FeeRow label="Net distributable" value={feeSource.netDistributablePaise} strong />
            <FeeRow label={`Innovation Hacks (${feeSource.companySharePct}%)`} value={feeSource.innovationHacksSharePaise} />
            <FeeRow label={`Mandapam owner (${feeSource.mandapamSharePct}%)`} value={feeSource.mandapamOwnerSharePaise} />
          </div>
          <div>
            <p className="text-xs font-bold uppercase text-ink-secondary mb-2">Client payouts</p>
            {payouts.length === 0 ? (
              <p className="text-sm text-ink-secondary">
                {m.providerManagedDigitalMoiPaise === 0
                  ? 'No payout transfer will ever be created — all Moi was received through Cash / Direct UPI.'
                  : 'No payout requested yet.'}
              </p>
            ) : (
              <div className="space-y-2">
                {payouts.map((p) => (
                  <div key={p.payoutId} className="p-3 rounded-xl border border-ivory-border text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold">{p.beneficiaryName} ({p.allocationPercentage}%)</span>
                      <StatusBadge status={p.settlementStatus === 'initiated' ? 'processing' : p.settlementStatus} />
                    </div>
                    <p className="text-maroon-deep font-bold">{money(p.amountInPaise)}</p>
                    <p className="text-[11px] text-ink-secondary">
                      {p.providerTransferId ? `Transfer ${p.providerTransferId}` : 'No provider transfer'} {p.utr ? `• UTR ${p.utr}` : ''}
                    </p>
                    {p.failureReason && <p className="text-[11px] text-status-error">{p.failureReason}</p>}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
        {data.financialLedger?.length > 0 && (
          <div className="mt-6">
            <p className="text-xs font-bold uppercase text-ink-secondary mb-2">Immutable financial ledger ({data.financialLedger.length})</p>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left text-ink-secondary border-b border-ivory-border">
                    <th className="py-2 pr-3">Entry</th><th className="pr-3">Type</th><th className="pr-3 text-right">Amount</th><th className="pr-3">Status</th><th>Reference</th>
                  </tr>
                </thead>
                <tbody>
                  {data.financialLedger.slice(0, 12).map((l) => (
                    <tr key={l.ledgerEntryId} className="border-b border-ivory-border/60">
                      <td className="py-2 pr-3 font-mono">{l.ledgerEntryId}</td>
                      <td className="pr-3">{l.entryType}</td>
                      <td className="pr-3 text-right font-semibold">{money(l.amountInPaise)}</td>
                      <td className="pr-3">{l.settlementStatus}</td>
                      <td className="font-mono">{l.providerSettlementId || l.providerTransferId || l.providerPaymentId || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
        {data.reconciliationReports?.[0] && (
          <p className="text-xs text-ink-secondary mt-4">
            Last reconciliation: <strong>{data.reconciliationReports[0].status.replace(/_/g, ' ')}</strong> • {formatDateIN(data.reconciliationReports[0].createdAtIso, { withTime: true })}
            {data.reconciliationReports[0].issues?.length > 0 && ` • ${data.reconciliationReports[0].issues.length} item(s) need attention`}
          </p>
        )}
      </Card>

      {/* Service charge payment modal */}
      <Modal
        open={scOpen}
        onClose={() => { setScOpen(false); clearInterval(pollRef.current); setPayoutAfterPay(false); }}
        title={`Pay ${money(scAmount)} Event Service Charge`}
        subtitle="One-time per event. Retries and later payouts are never charged again."
        maxWidth="max-w-xl"
      >
        <div className="space-y-1">
          <FeeRow label="Gross service charge" value={pc.grossServiceChargePaise} strong={false} />
          <p className="text-[11px] text-ink-secondary pb-2">Internal revenue split (shown for transparency — you pay only the amount above):</p>
          <FeeRow label="Payment gateway fee + GST" value={pc.gatewayFeePaise + pc.gatewayGstPaise} negative />
          <FeeRow label="Route transfer charges" value={pc.routeTransferFeePaise} negative />
          <FeeRow label="Operational cost allocation" value={pc.operationalCostPaise} negative />
          <FeeRow label="Net distributable" value={pc.netDistributablePaise} strong />
          <FeeRow label={`Innovation Hacks ${pc.companySharePct}%`} value={pc.innovationHacksSharePaise} />
          <FeeRow label={`Mandapam owner ${pc.mandapamSharePct}%`} value={pc.mandapamOwnerSharePaise} />
        </div>
        <p className="text-xs text-ink-secondary mt-3 flex gap-2"><Info className="w-4 h-4 shrink-0" />
          This service charge does not cover payment processing fees on Provider-Managed digital Moi. Those fees are disclosed separately and reconciled with actual provider charges.
        </p>

        {scMode === 'qr' && scOrder?.qrDetails && (
          <div className="mt-5 text-center space-y-2">
            <p className="text-sm font-bold text-maroon-deep">Service Charge QR (separate from the Event QR)</p>
            {scOrder.qrDetails.imageUrl ? (
              <img src={scOrder.qrDetails.imageUrl} alt="Service charge payment QR" className="w-56 h-56 mx-auto border border-ivory-border rounded-xl bg-white p-2" />
            ) : (
              <p className="text-sm text-ink-secondary break-all">{scOrder.qrDetails.upiString}</p>
            )}
            <p className="text-xs text-ink-secondary">Linked to order {scOrder.serviceChargePaymentId}. Waiting for verified provider confirmation… This page updates automatically.</p>
          </div>
        )}

        <div className="mt-6 flex flex-wrap gap-3 justify-end">
          <Button variant="outline" size="sm" disabled={busy === 'sc'} onClick={showServiceChargeQr}><QrCode className="w-4 h-4" /> Show Payment QR</Button>
          <Button variant="gold" size="sm" disabled={busy === 'sc'} onClick={payWithCheckout}><CreditCard className="w-4 h-4" /> Pay with Razorpay Checkout</Button>
        </div>
      </Modal>

      <ConfirmDialog
        open={closeOpen}
        onClose={() => setCloseOpen(false)}
        onConfirm={closeEvent}
        loading={busy === 'close'}
        title="Close this event?"
        description="The guest QR becomes inactive and no new payments can be created. Reconciliation and settlement continue."
        confirmLabel="Close Event"
      />
    </div>
  );
}
