import React, { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { Landmark, Plus, ShieldCheck, AlertTriangle, ArrowRight } from 'lucide-react';
import { Card, Button, StatusBadge, Modal, Input } from '../components/ui/index.jsx';
import { useAuth } from '../contexts/AuthContext.jsx';
import { useToast } from '../contexts/ToastContext.jsx';
import { apiRequest } from '../lib/api.js';
import { formatINR } from '../lib/format.js';
import { EarnedCommissionsCard } from '../components/finance/OwnerFinanceCards.jsx';

export default function SettlementsHubPage() {
  const { activeOrgId } = useAuth();
  const { toast } = useToast();
  const [settlements, setSettlements] = useState([]);
  const [beneficiaries, setBeneficiaries] = useState([]);
  const [capabilities, setCapabilities] = useState(null);
  const [addOpen, setAddOpen] = useState(false);
  const [benForm, setBenForm] = useState({
    accountHolderName: '',
    bankAccountNumber: '',
    confirmAccountNumber: '',
    ifscCode: '',
    bankName: '',
    relationship: 'Host Family',
  });

  const load = useCallback(async () => {
    if (!activeOrgId) return;
    try {
      const [sRes, bRes, capRes] = await Promise.all([
        apiRequest(`/settlements?organizationId=${activeOrgId}`),
        apiRequest(`/beneficiaries?organizationId=${activeOrgId}`),
        apiRequest('/payments/capabilities'),
      ]);
      setSettlements(sRes.settlements || []);
      setBeneficiaries(bRes.beneficiaries || []);
      setCapabilities(capRes.capabilities);
    } catch (err) {
      toast({ title: 'Could not load settlements', description: err.message, variant: 'error' });
    }
  }, [activeOrgId, toast]);

  useEffect(() => { load(); }, [load]);

  const handleAddBeneficiary = async (e) => {
    e.preventDefault();
    try {
      const res = await apiRequest('/beneficiaries/create', {
        method: 'POST',
        body: { organizationId: activeOrgId, ...benForm },
      });
      await apiRequest('/beneficiaries/verify', {
        method: 'POST',
        body: { organizationId: activeOrgId, beneficiaryId: res.beneficiary.beneficiaryId },
      });
      toast({ title: 'Beneficiary Added & Masked', variant: 'success' });
      setAddOpen(false);
      setBenForm({ accountHolderName: '', bankAccountNumber: '', confirmAccountNumber: '', ifscCode: '', bankName: '', relationship: 'Host Family' });
      load();
    } catch (err) {
      toast({ title: 'Beneficiary creation failed', description: err.message, variant: 'error' });
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-[28px] md:text-[32px] font-extrabold font-heading text-maroon-deep">Payments &amp; Razorpay Route Settlements</h1>
          <p className="text-sm text-ink-secondary mt-1">
            Event-wise online settlement ledger. Cash collections and estimated gift values are strictly excluded from online bank payouts.
          </p>
        </div>
        <Button variant="primary" size="sm" onClick={() => setAddOpen(true)}>
          <Plus className="w-4 h-4" /> Add Verified Beneficiary
        </Button>
      </div>

      {/* Transparent Razorpay Production Approval Notice (Section 34) */}
      {capabilities && !capabilities.livePaymentsEnabled && (
        <div className="p-5 rounded-card bg-gold-soft/70 border border-gold-premium/50 flex items-start gap-3.5 text-sm text-maroon-deep">
          <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">Razorpay Mode: {capabilities.mode.toUpperCase()} • Route Enabled: {String(capabilities.routeEnabled)} • Live Payments: DISABLED</p>
            <p className="text-xs mt-1 text-ink-secondary">{capabilities.productionApprovalNote}</p>
          </div>
        </div>
      )}

      {/* My Earned Commissions (40% share of net service charge) */}
      <EarnedCommissionsCard />

      {/* Event-wise Settlements Table */}
      <Card padded={false}>
        <div className="p-6 border-b border-ivory-border">
          <h2 className="text-lg font-bold font-heading text-maroon-deep flex items-center gap-2">
            <Landmark className="w-5 h-5 text-maroon-primary" /> Event-Wise Settlement Breakdown
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-ivory-warm border-b border-ivory-border text-xs font-bold uppercase text-ink-secondary">
                <th className="py-3.5 pl-6 pr-3">Event</th>
                <th className="py-3.5 px-3">Beneficiary (Masked)</th>
                <th className="py-3.5 px-3 text-right">Gross Verified UPI</th>
                <th className="py-3.5 px-3 text-right">Net Eligible</th>
                <th className="py-3.5 px-3 text-right">Settled</th>
                <th className="py-3.5 pl-3 pr-6 text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ivory-border text-sm tabular-nums">
              {settlements.map((s) => (
                <tr key={s.eventId} className="h-16 hover:bg-ivory-warm/40">
                  <td className="pl-6 pr-3">
                    <p className="font-semibold text-ink-primary">{s.eventName}</p>
                    <p className="text-xs font-mono text-ink-secondary">{s.eventId}</p>
                  </td>
                  <td className="px-3 text-xs">
                    {s.beneficiary ? (
                      <>
                        <p className="font-semibold text-ink-primary">{s.beneficiary.accountHolderName}</p>
                        <p className="font-mono text-ink-secondary">{s.beneficiary.maskedAccountNumber} • {s.beneficiary.ifscCode}</p>
                      </>
                    ) : (
                      'Unassigned'
                    )}
                  </td>
                  <td className="px-3 text-right font-semibold">{formatINR(s.breakdown?.grossOnlinePaise)}</td>
                  <td className="px-3 text-right font-bold text-maroon-primary">{formatINR(s.breakdown?.netSettlementPaise)}</td>
                  <td className="px-3 text-right font-bold text-status-success">{formatINR(s.settledAmountPaise)}</td>
                  <td className="pl-3 pr-6 text-right">
                    <Link to={`/events/${s.eventId}/settlements`} className="text-xs font-bold text-maroon-primary hover:underline inline-flex items-center gap-1">
                      Inspect <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Beneficiaries Directory */}
      <Card>
        <h2 className="text-lg font-bold font-heading text-maroon-deep mb-4 flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-status-success" /> Organization Bank Beneficiaries (Masked Storage)
        </h2>
        <div className="grid md:grid-cols-2 gap-4">
          {beneficiaries.map((b) => (
            <div key={b.beneficiaryId} className="p-4 rounded-2xl border border-ivory-border bg-ivory-warm/60 flex items-center justify-between">
              <div>
                <p className="font-bold text-ink-primary">{b.accountHolderName}</p>
                <p className="text-xs font-mono text-maroon-primary mt-0.5">{b.maskedAccountNumber} • {b.ifscCode}</p>
                <p className="text-xs text-ink-secondary mt-0.5">{b.bankName} • Route ID: {b.razorpayLinkedAccountId || 'Pending Approval'}</p>
              </div>
              <StatusBadge status={b.status} />
            </div>
          ))}
        </div>
      </Card>

      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Register Verified Bank Beneficiary" maxWidth="max-w-lg">
        <form onSubmit={handleAddBeneficiary} className="space-y-4">
          <Input label="Account Holder Name" value={benForm.accountHolderName} onChange={(e) => setBenForm({ ...benForm, accountHolderName: e.target.value })} required />
          <div className="grid sm:grid-cols-2 gap-4">
            <Input label="Bank Account Number" value={benForm.bankAccountNumber} onChange={(e) => setBenForm({ ...benForm, bankAccountNumber: e.target.value })} required />
            <Input label="Confirm Account Number" value={benForm.confirmAccountNumber} onChange={(e) => setBenForm({ ...benForm, confirmAccountNumber: e.target.value })} required />
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <Input label="IFSC Code" value={benForm.ifscCode} onChange={(e) => setBenForm({ ...benForm, ifscCode: e.target.value.toUpperCase() })} required />
            <Input label="Bank Name" value={benForm.bankName} onChange={(e) => setBenForm({ ...benForm, bankName: e.target.value })} required />
          </div>
          <Input label="Relationship" value={benForm.relationship} onChange={(e) => setBenForm({ ...benForm, relationship: e.target.value })} required />
          <div className="flex justify-end gap-3 pt-2">
            <Button variant="outline" size="sm" onClick={() => setAddOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary" size="sm">Save Beneficiary</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
