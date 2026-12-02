import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, ArrowLeft, ArrowRight, Sparkles, ShieldCheck, Plus } from 'lucide-react';
import { Card, Button, Input, Select, Badge, Modal } from '../components/ui/index.jsx';
import { EVENT_CATEGORIES } from '../config/constants.js';
import { useAuth } from '../contexts/AuthContext.jsx';
import { useToast } from '../contexts/ToastContext.jsx';
import { apiRequest } from '../lib/api.js';
import { formatINR } from '../lib/format.js';
import { BeneficiaryEditor, emptyBeneficiary, validateBeneficiaries, normalizeBeneficiariesForApi } from '../components/finance/BeneficiaryEditor.jsx';

const STEPS = [
  'Event Information',
  'Contribution Settings',
  'Event Timing & QR',
  'Moi & Payout Details',
  'Pricing Plan',
  'Review & Create',
];

function localIsoInput(offsetHours = 0) {
  const d = new Date(Date.now() + offsetHours * 3600 * 1000);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function CreateEventWizardPage() {
  const { activeOrgId } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [step, setStep] = useState(0);
  const [branches, setBranches] = useState([]);
  const [halls, setHalls] = useState([]);
  const [beneficiaries, setBeneficiaries] = useState([]);
  const [plans, setPlans] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [payoutBens, setPayoutBens] = useState([emptyBeneficiary()]);

  // Add Beneficiary Inline Modal
  const [addBenOpen, setAddBenOpen] = useState(false);
  const [benForm, setBenForm] = useState({
    accountHolderName: '',
    bankAccountNumber: '',
    confirmAccountNumber: '',
    ifscCode: '',
    bankName: '',
    relationship: 'Host Family',
    kycPan: '',
  });
  const [savingBen, setSavingBen] = useState(false);

  const [form, setForm] = useState({
    eventName: '',
    eventCategory: 'Wedding',
    hostName: '',
    hostPhone: '',
    eventDate: new Date().toISOString().slice(0, 10),
    branchId: '',
    hallId: '',
    expectedGuests: 600,
    notes: '',
    contributionSettings: {
      cashEnabled: true,
      upiEnabled: true,
      giftsEnabled: true,
      cashPlusGiftsEnabled: true,
      upiPlusGiftsEnabled: true,
      expenseSponsorshipEnabled: true,
      selfServiceGuestPayment: true,
      kioskModeEnabled: true,
      autoReceiptPrinting: true,
    },
    startAtLocal: localIsoInput(0),
    endAtLocal: localIsoInput(24),
    qrActiveAtLocal: localIsoInput(0),
    qrExpiresAtLocal: localIsoInput(24),
    dynamicQrValiditySeconds: 300,
    timezone: 'Asia/Kolkata',
    beneficiaryId: '',
    pricingPlanId: 'plan_standard_500',
    commissionOptIn: false,
    activateImmediately: true,
  });

  useEffect(() => {
    if (!activeOrgId) return;
    Promise.all([
      apiRequest(`/organizations/${activeOrgId}`),
      apiRequest(`/beneficiaries?organizationId=${activeOrgId}`),
      apiRequest('/pricing-plans'),
    ])
      .then(([orgRes, benRes, planRes]) => {
        const brs = orgRes.branches || [];
        const hls = orgRes.halls || [];
        const bens = benRes.beneficiaries || [];
        setBranches(brs);
        setHalls(hls);
        setBeneficiaries(bens);
        setPlans(planRes.plans || []);
        setForm((prev) => ({
          ...prev,
          branchId: prev.branchId || brs[0]?.branchId || '',
          hallId: prev.hallId || hls[0]?.hallId || '',
          beneficiaryId: prev.beneficiaryId || bens.find((b) => b.status === 'verified')?.beneficiaryId || bens[0]?.beneficiaryId || '',
        }));
      })
      .catch(() => {});
  }, [activeOrgId]);

  const setField = (k, v) => setForm((prev) => ({ ...prev, [k]: v }));
  const toggleSetting = (k) =>
    setForm((prev) => ({
      ...prev,
      contributionSettings: {
        ...prev.contributionSettings,
        [k]: !prev.contributionSettings[k],
      },
    }));

  const handleCreateBeneficiary = async (e) => {
    e.preventDefault();
    setSavingBen(true);
    try {
      const res = await apiRequest('/beneficiaries/create', {
        method: 'POST',
        body: { organizationId: activeOrgId, ...benForm },
      });
      // Also allow immediate owner verification in dev/test setup
      const verifiedRes = await apiRequest('/beneficiaries/verify', {
        method: 'POST',
        body: { organizationId: activeOrgId, beneficiaryId: res.beneficiary.beneficiaryId },
      });
      setBeneficiaries((prev) => [...prev, verifiedRes.beneficiary]);
      setField('beneficiaryId', verifiedRes.beneficiary.beneficiaryId);
      setAddBenOpen(false);
      setBenForm({
        accountHolderName: '',
        bankAccountNumber: '',
        confirmAccountNumber: '',
        ifscCode: '',
        bankName: '',
        relationship: 'Host Family',
        kycPan: '',
      });
      toast({
        title: 'Beneficiary Added (Masked)',
        description: `Account ${verifiedRes.beneficiary.maskedAccountNumber} linked to event wizard.`,
        variant: 'success',
      });
    } catch (err) {
      toast({ title: 'Beneficiary Error', description: err.message, variant: 'error' });
    } finally {
      setSavingBen(false);
    }
  };

  const handleCreateEvent = async () => {
    // Moi Collection & Payout Details — validate only if the owner started filling them in
    const first = payoutBens[0] || {};
    const started =
      payoutBens.length > 1 ||
      [first.accountHolderName, first.accountNumber, first.upiId, first.beneficiaryName].some((v) => String(v || '').trim());
    if (started) {
      const errs = validateBeneficiaries(payoutBens);
      if (errs.length) {
        toast({ title: 'Moi Collection & Payout Details', description: errs[0], variant: 'warning' });
        setStep(3);
        return;
      }
    }
    setSubmitting(true);
    try {
      const payload = {
        organizationId: activeOrgId,
        eventName: form.eventName,
        eventCategory: form.eventCategory,
        hostName: form.hostName,
        hostPhone: form.hostPhone,
        clientName: form.clientName || form.hostName,
        clientMobile: form.clientMobile || form.hostPhone,
        clientEmail: form.clientEmail || '',
        eventBeneficiaries: started ? normalizeBeneficiariesForApi(payoutBens) : [],
        eventDate: form.eventDate,
        branchId: form.branchId || 'BRN-DEFAULT',
        hallId: form.hallId || 'HLL-DEFAULT',
        expectedGuests: Number(form.expectedGuests || 500),
        notes: form.notes,
        contributionSettings: form.contributionSettings,
        startAt: new Date(form.startAtLocal).toISOString(),
        endAt: new Date(form.endAtLocal).toISOString(),
        qrActiveAt: new Date(form.qrActiveAtLocal).toISOString(),
        qrExpiresAt: new Date(form.qrExpiresAtLocal).toISOString(),
        dynamicQrValiditySeconds: Number(form.dynamicQrValiditySeconds),
        timezone: form.timezone,
        beneficiaryId: form.beneficiaryId,
        pricingPlanId: form.pricingPlanId,
        commissionOptIn: form.commissionOptIn,
        activateImmediately: form.activateImmediately,
      };
      const res = await apiRequest('/events/create', { method: 'POST', body: payload });
      toast({
        title: `Event Created: ${res.event.eventId}`,
        description: 'Unique Event Website QR, live ledger, and settlement config generated.',
        variant: 'success',
      });
      navigate(`/events/${res.event.eventId}`);
    } catch (err) {
      toast({ title: 'Could not create event', description: err.message, variant: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const selectedPlan = plans.find((p) => p.planId === form.pricingPlanId);
  const selectedBen = beneficiaries.find((b) => b.beneficiaryId === form.beneficiaryId);

  return (
    <div className="max-w-4xl mx-auto space-y-8 pb-12">
      <div>
        <h1 className="text-[28px] md:text-[32px] font-extrabold font-heading text-maroon-deep">
          Create New Event / Function
        </h1>
        <p className="text-sm text-ink-secondary mt-1">
          6-step enterprise setup: configures unique Event Website QR, dynamic kiosk UPI window, beneficiary lock, and pricing snapshot.
        </p>
      </div>

      {/* Stepper Indicator */}
      <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
        {STEPS.map((label, idx) => (
          <button
            key={label}
            type="button"
            onClick={() => idx <= step && setStep(idx)}
            className={`p-3 rounded-xl border text-left transition ${
              idx === step
                ? 'bg-maroon-primary text-white border-maroon-primary shadow-sm'
                : idx < step
                ? 'bg-pastel-green/70 text-status-success border-green-200'
                : 'bg-white text-ink-secondary border-ivory-border'
            }`}
          >
            <div className="flex items-center justify-between text-xs font-bold">
              <span>Step {idx + 1}</span>
              {idx < step && <Check className="w-3.5 h-3.5" />}
            </div>
            <p className="text-xs font-semibold mt-1 truncate">{label}</p>
          </button>
        ))}
      </div>

      <Card>
        {/* Step 1 — Event Information */}
        {step === 0 && (
          <div className="space-y-6">
            <h2 className="text-xl font-bold font-heading text-maroon-deep">Step 1 — Event Information</h2>
            <div className="grid sm:grid-cols-2 gap-6">
              <Input
                label="Event Name"
                placeholder="e.g. Sarjan & Ananya — Wedding"
                value={form.eventName}
                onChange={(e) => setField('eventName', e.target.value)}
                required
              />
              <Select
                label="Event Category"
                value={form.eventCategory}
                onChange={(e) => setField('eventCategory', e.target.value)}
                options={EVENT_CATEGORIES}
              />
              <Input
                label="Host Family / Name"
                placeholder="e.g. Rajendran Family"
                value={form.hostName}
                onChange={(e) => setField('hostName', e.target.value)}
                required
              />
              <Input
                label="Host Mobile Number"
                placeholder="+91 98422 11000"
                value={form.hostPhone}
                onChange={(e) => setField('hostPhone', e.target.value)}
                required
              />
              <Input
                label="Event Date"
                type="date"
                value={form.eventDate}
                onChange={(e) => setField('eventDate', e.target.value)}
                required
              />
              <Input
                label="Expected Guests"
                type="number"
                min={1}
                value={form.expectedGuests}
                onChange={(e) => setField('expectedGuests', e.target.value)}
              />
              <Select
                label="Branch"
                value={form.branchId}
                onChange={(e) => setField('branchId', e.target.value)}
              >
                {branches.map((b) => (
                  <option key={b.branchId} value={b.branchId}>{b.name}</option>
                ))}
              </Select>
              <Select
                label="Hall"
                value={form.hallId}
                onChange={(e) => setField('hallId', e.target.value)}
              >
                {halls.map((h) => (
                  <option key={h.hallId} value={h.hallId}>{h.name} (Cap: {h.capacity})</option>
                ))}
              </Select>
            </div>
            <Input
              label="Optional Event Notes"
              placeholder="Muhurtham timing, catering hall details, or VIP counter instructions"
              value={form.notes}
              onChange={(e) => setField('notes', e.target.value)}
            />
          </div>
        )}

        {/* Step 2 — Contribution Settings */}
        {step === 1 && (
          <div className="space-y-6">
            <h2 className="text-xl font-bold font-heading text-maroon-deep">Step 2 — Contribution &amp; Counter Settings</h2>
            <div className="grid sm:grid-cols-2 gap-4">
              {[
                ['cashEnabled', 'Cash Contributions', 'Allow confirmed counter cash entries'],
                ['upiEnabled', 'Online UPI Payments (Razorpay)', 'Enable verified UPI orders & dynamic QRs'],
                ['giftsEnabled', 'Gifts & Seer Varisai', 'Record sarees, gold, vessels, thamboolam plates'],
                ['cashPlusGiftsEnabled', 'Cash + Gifts Combined', 'Combine money and gifts under one receipt'],
                ['upiPlusGiftsEnabled', 'UPI + Gifts Combined', 'Allow pairing gifts with UPI contributions'],
                ['expenseSponsorshipEnabled', 'Expense Sponsorship', 'Track catering, decor, photography sponsors'],
                ['selfServiceGuestPayment', 'Self-Service Guest Website QR', 'Allow guests to scan & pay from their phone'],
                ['kioskModeEnabled', 'Smart Moi Kiosk ATM Mode', 'Enable touchscreen self-service ATM stations'],
                ['autoReceiptPrinting', 'Automatic Thermal Receipt Printing', 'Queue ESC/POS print job automatically on verify'],
              ].map(([key, title, desc]) => (
                <label
                  key={key}
                  className="flex items-start gap-3.5 p-4 rounded-2xl border border-ivory-border bg-ivory-warm/50 cursor-pointer hover:border-maroon-primary/40 transition"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(form.contributionSettings[key])}
                    onChange={() => toggleSetting(key)}
                    className="w-5 h-5 mt-0.5 accent-maroon-primary rounded"
                  />
                  <div>
                    <p className="font-bold text-sm text-ink-primary">{title}</p>
                    <p className="text-xs text-ink-secondary mt-0.5">{desc}</p>
                  </div>
                </label>
              ))}
            </div>
          </div>
        )}

        {/* Step 3 — Event Timing & QR Expiration */}
        {step === 2 && (
          <div className="space-y-6">
            <h2 className="text-xl font-bold font-heading text-maroon-deep">Step 3 — Event Timing &amp; QR Window</h2>
            <p className="text-sm text-ink-secondary">
              Server timestamps strictly enforce payment acceptance. Expired QR links automatically reject payments even before scheduled sweeps run.
            </p>
            <div className="grid sm:grid-cols-2 gap-6">
              <Input
                label="Event Start Date & Time"
                type="datetime-local"
                value={form.startAtLocal}
                onChange={(e) => setField('startAtLocal', e.target.value)}
              />
              <Input
                label="Event End Date & Time"
                type="datetime-local"
                value={form.endAtLocal}
                onChange={(e) => setField('endAtLocal', e.target.value)}
              />
              <Input
                label="QR Activation Date & Time"
                type="datetime-local"
                value={form.qrActiveAtLocal}
                onChange={(e) => setField('qrActiveAtLocal', e.target.value)}
              />
              <Input
                label="QR Expiry Date & Time"
                type="datetime-local"
                value={form.qrExpiresAtLocal}
                onChange={(e) => setField('qrExpiresAtLocal', e.target.value)}
              />
              <Select
                label="Kiosk Dynamic UPI QR Validity"
                value={form.dynamicQrValiditySeconds}
                onChange={(e) => setField('dynamicQrValiditySeconds', Number(e.target.value))}
                options={[
                  { value: 300, label: '5 Minutes (Default Recommended)' },
                  { value: 180, label: '3 Minutes (High-Traffic Kiosk)' },
                ]}
              />
              <Input label="Time Zone" value={form.timezone} onChange={(e) => setField('timezone', e.target.value)} />
            </div>
          </div>
        )}

        {/* Step 4 — Razorpay Bank Beneficiary */}
        {step === 3 && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold font-heading text-maroon-deep">Step 4 — Moi Collection &amp; Payout Details</h2>
                <p className="text-sm text-ink-secondary mt-0.5">
                  Each event maps to its own verified family beneficiary. Raw bank accounts are never stored; only masked digits &amp; Linked Account IDs are retained.
                </p>
              </div>
              <Button variant="gold" size="sm" onClick={() => setAddBenOpen(true)}>
                <Plus className="w-4 h-4" /> Add New Beneficiary
              </Button>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              {beneficiaries.map((b) => (
                <button
                  key={b.beneficiaryId}
                  type="button"
                  onClick={() => setField('beneficiaryId', b.beneficiaryId)}
                  className={`p-5 rounded-2xl border text-left transition ${
                    form.beneficiaryId === b.beneficiaryId
                      ? 'border-maroon-primary bg-gold-soft/40 ring-2 ring-maroon-primary/20'
                      : 'border-ivory-border bg-white hover:border-gold-premium'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-ink-primary">{b.accountHolderName}</span>
                    <Badge variant={b.status === 'verified' ? 'success' : 'warning'}>{b.status}</Badge>
                  </div>
                  <p className="text-sm font-mono text-maroon-primary mt-2">{b.maskedAccountNumber} • {b.ifscCode}</p>
                  <p className="text-xs text-ink-secondary mt-1">{b.bankName} • {b.relationship}</p>
                </button>
              ))}
            </div>

            {/* Moi Collection & Payout Details (Digital Moi production payout workflow) */}
            <div className="p-6 rounded-2xl bg-ivory-warm border border-ivory-border space-y-5">
              <div>
                <h3 className="text-lg font-bold font-heading text-maroon-deep flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-maroon-primary" /> Moi Collection &amp; Payout Details
                </h3>
                <p className="text-sm text-ink-secondary mt-1">
                  Where the event client receives eligible digital Moi. Independent per event; verified before any payout; locks once digital Moi is collected.
                  You can also complete this later from the event&apos;s Settlements tab.
                </p>
              </div>
              <div className="grid md:grid-cols-3 gap-4">
                <Input label="Event Client Name" value={form.clientName || ''} onChange={(e) => setField('clientName', e.target.value)} placeholder={form.hostName || 'Client full name'} />
                <Input label="Client Mobile Number" value={form.clientMobile || ''} onChange={(e) => setField('clientMobile', e.target.value)} placeholder={form.hostPhone || '10-digit mobile'} />
                <Input label="Client Email (for portal access)" type="email" value={form.clientEmail || ''} onChange={(e) => setField('clientEmail', e.target.value)} />
                <Input label="Event Type" value={form.eventCategory} readOnly />
                <Input label="Event Date" value={form.eventDate} readOnly />
              </div>
              <BeneficiaryEditor value={payoutBens} onChange={setPayoutBens} />
            </div>
          </div>
        )}

        {/* Step 5 — Pricing Plan */}
        {step === 4 && (
          <div className="space-y-6">
            <h2 className="text-xl font-bold font-heading text-maroon-deep">Step 5 — Event Pricing Snapshot</h2>
            <p className="text-sm text-ink-secondary">
              Platform fees are billed transparently to the mandapam and kept strictly separate from guest Moi contributions.
            </p>
            <div className="grid sm:grid-cols-3 gap-4">
              {plans.filter((p) => p.type === 'fixed_event' || p.type === 'subscription_monthly' || p.type === 'kiosk_rental').map((plan) => (
                <button
                  key={plan.planId}
                  type="button"
                  onClick={() => setField('pricingPlanId', plan.planId)}
                  className={`p-5 rounded-2xl border text-left flex flex-col justify-between transition ${
                    form.pricingPlanId === plan.planId
                      ? 'border-maroon-primary bg-ivory-warm ring-2 ring-maroon-primary/20'
                      : 'border-ivory-border bg-white hover:border-gold-premium'
                  }`}
                >
                  <div>
                    <p className="text-xs font-bold uppercase text-maroon-primary">{plan.type.replace('_', ' ')}</p>
                    <h3 className="font-bold text-lg text-ink-primary mt-1">{plan.name}</h3>
                    <p className="text-2xl font-extrabold text-maroon-deep tabular-nums mt-2">
                      {formatINR(plan.fixedFeePaise)}
                    </p>
                    <p className="text-xs text-ink-secondary mt-2">{plan.description}</p>
                  </div>
                  <ul className="mt-4 space-y-1 text-xs text-ink-primary">
                    {(plan.features || []).slice(0, 3).map((f) => (
                      <li key={f} className="flex items-center gap-1.5">
                        <Check className="w-3.5 h-3.5 text-status-success shrink-0" /> {f}
                      </li>
                    ))}
                  </ul>
                </button>
              ))}
            </div>

            <label className="flex items-center gap-3 p-4 rounded-xl bg-ivory-warm border border-ivory-border cursor-pointer">
              <input
                type="checkbox"
                checked={form.commissionOptIn}
                onChange={(e) => setField('commissionOptIn', e.target.checked)}
                className="w-5 h-5 accent-maroon-primary"
              />
              <span className="text-sm font-medium text-ink-primary">
                Authorize optional <strong>1% online contribution platform commission</strong> via Razorpay Route split transfers.
              </span>
            </label>
          </div>
        )}

        {/* Step 6 — Review & Create */}
        {step === 5 && (
          <div className="space-y-6">
            <h2 className="text-xl font-bold font-heading text-maroon-deep flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-gold-amber" /> Step 6 — Review &amp; Generate Event Workspace
            </h2>

            <div className="grid sm:grid-cols-2 gap-4 text-sm bg-ivory-warm p-5 rounded-2xl border border-ivory-border">
              <div>
                <p className="text-xs text-ink-secondary">Event Name &amp; Category</p>
                <p className="font-bold text-ink-primary">{form.eventName || '—'} ({form.eventCategory})</p>
              </div>
              <div>
                <p className="text-xs text-ink-secondary">Host Family</p>
                <p className="font-bold text-ink-primary">{form.hostName || '—'} • {form.hostPhone}</p>
              </div>
              <div>
                <p className="text-xs text-ink-secondary">QR Payment Window ({form.timezone})</p>
                <p className="font-semibold text-ink-primary">{form.qrActiveAtLocal} → {form.qrExpiresAtLocal}</p>
              </div>
              <div>
                <p className="text-xs text-ink-secondary">Verified Bank Beneficiary</p>
                <p className="font-semibold text-ink-primary">
                  {selectedBen ? `${selectedBen.accountHolderName} (${selectedBen.maskedAccountNumber})` : 'Not selected'}
                </p>
              </div>
              <div>
                <p className="text-xs text-ink-secondary">Pricing Plan Snapshot</p>
                <p className="font-bold text-maroon-primary">
                  {selectedPlan?.name || form.pricingPlanId} ({formatINR(selectedPlan?.fixedFeePaise || 50000)})
                </p>
              </div>
              <div>
                <p className="text-xs text-ink-secondary">Auto-Generated Assets</p>
                <p className="font-semibold text-status-success">Unique Event ID, Website QR, Ledger, Stats Doc, Kiosk Profile</p>
              </div>
            </div>

            <label className="flex items-center gap-3 p-4 rounded-xl bg-pastel-green/50 border border-green-200 cursor-pointer">
              <input
                type="checkbox"
                checked={form.activateImmediately}
                onChange={(e) => setField('activateImmediately', e.target.checked)}
                className="w-5 h-5 accent-status-success"
              />
              <span className="text-sm font-semibold text-ink-primary">
                Activate event immediately so the Event Website QR &amp; Kiosk start accepting contributions right away.
              </span>
            </label>
          </div>
        )}

        {/* Footer Wizard Controls */}
        <div className="flex items-center justify-between pt-8 mt-8 border-t border-ivory-border">
          <Button
            variant="outline"
            size="sm"
            onClick={() => (step > 0 ? setStep((s) => s - 1) : navigate('/events'))}
          >
            <ArrowLeft className="w-4 h-4" /> {step === 0 ? 'Cancel' : 'Previous'}
          </Button>

          {step < STEPS.length - 1 ? (
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                if (step === 0 && (!form.eventName.trim() || !form.hostName.trim() || !form.hostPhone.trim())) {
                  toast({ title: 'Fill required Event Name, Host Name & Host Mobile first', variant: 'warning' });
                  return;
                }
                setStep((s) => s + 1);
              }}
            >
              Next Step <ArrowRight className="w-4 h-4" />
            </Button>
          ) : (
            <Button variant="primary" size="md" onClick={handleCreateEvent} disabled={submitting}>
              <ShieldCheck className="w-5 h-5" />
              {submitting ? 'Generating Event & QR...' : 'Create Event & Generate QR'}
            </Button>
          )}
        </div>
      </Card>

      {/* Inline Add Beneficiary Modal */}
      <Modal open={addBenOpen} onClose={() => setAddBenOpen(false)} title="Add Bank Beneficiary (Razorpay Route)" maxWidth="max-w-lg">
        <form onSubmit={handleCreateBeneficiary} className="space-y-4">
          <Input
            label="Account Holder Name"
            value={benForm.accountHolderName}
            onChange={(e) => setBenForm({ ...benForm, accountHolderName: e.target.value })}
            required
          />
          <div className="grid sm:grid-cols-2 gap-4">
            <Input
              label="Bank Account Number"
              value={benForm.bankAccountNumber}
              onChange={(e) => setBenForm({ ...benForm, bankAccountNumber: e.target.value })}
              required
            />
            <Input
              label="Confirm Account Number"
              value={benForm.confirmAccountNumber}
              onChange={(e) => setBenForm({ ...benForm, confirmAccountNumber: e.target.value })}
              required
            />
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <Input
              label="IFSC Code"
              placeholder="HDFC0001234"
              value={benForm.ifscCode}
              onChange={(e) => setBenForm({ ...benForm, ifscCode: e.target.value.toUpperCase() })}
              required
            />
            <Input
              label="Bank Name"
              placeholder="HDFC Bank"
              value={benForm.bankName}
              onChange={(e) => setBenForm({ ...benForm, bankName: e.target.value })}
              required
            />
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <Input
              label="Relationship to Event"
              value={benForm.relationship}
              onChange={(e) => setBenForm({ ...benForm, relationship: e.target.value })}
              required
            />
            <Input
              label="PAN (Optional KYC)"
              value={benForm.kycPan}
              onChange={(e) => setBenForm({ ...benForm, kycPan: e.target.value.toUpperCase() })}
            />
          </div>
          <div className="flex justify-end gap-3 pt-3">
            <Button variant="outline" size="sm" onClick={() => setAddBenOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary" size="sm" disabled={savingBen}>
              {savingBen ? 'Saving...' : 'Save & Mask Beneficiary'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
