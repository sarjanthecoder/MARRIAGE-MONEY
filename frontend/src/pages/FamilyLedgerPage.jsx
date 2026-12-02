import React, { useEffect, useState, useCallback } from 'react';
import { BookOpen, PlusCircle, ArrowDownLeft, ArrowUpRight, Printer, ShieldCheck } from 'lucide-react';
import { Card, Button, Modal, Input, Select, Badge, EmptyState, Skeleton } from '../components/ui/index.jsx';
import { useAuth } from '../contexts/AuthContext.jsx';
import { useToast } from '../contexts/ToastContext.jsx';
import { apiRequest } from '../lib/api.js';
import { formatINR, rupeesToPaise } from '../lib/format.js';

export default function FamilyLedgerPage() {
  const { activeOrgId } = useAuth();
  const { toast } = useToast();
  const [ledgers, setLedgers] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [entryTarget, setEntryTarget] = useState(null);

  const [newForm, setNewForm] = useState({ familyHeadName: '', nativePlace: '', phone: '', consentGranted: false, notes: '' });
  const [entryForm, setEntryForm] = useState({
    direction: 'received',
    functionName: '',
    year: new Date().getFullYear(),
    amountRupees: '',
    giftsDescription: '',
    counterpartyName: '',
    counterpartyPlace: '',
    notes: '',
  });

  const load = useCallback(async () => {
    if (!activeOrgId) return;
    setLoading(true);
    try {
      const qs = new URLSearchParams({ organizationId: activeOrgId, ...(search ? { search } : {}) }).toString();
      const res = await apiRequest(`/family-ledger?${qs}`);
      setLedgers(res.ledgers || []);
    } finally {
      setLoading(false);
    }
  }, [activeOrgId, search]);

  useEffect(() => { load(); }, [load]);

  const handleCreateLedger = async (e) => {
    e.preventDefault();
    try {
      await apiRequest('/family-ledger', {
        method: 'POST',
        body: { organizationId: activeOrgId, ...newForm },
      });
      toast({ title: 'Consent-Verified Family Ledger Created', variant: 'success' });
      setCreateOpen(false);
      setNewForm({ familyHeadName: '', nativePlace: '', phone: '', consentGranted: false, notes: '' });
      load();
    } catch (err) {
      toast({ title: 'Could not create ledger', description: err.message, variant: 'error' });
    }
  };

  const handleAddEntry = async (e) => {
    e.preventDefault();
    if (!entryTarget) return;
    try {
      await apiRequest(`/family-ledger/${entryTarget.ledgerId}/entries`, {
        method: 'POST',
        body: {
          organizationId: activeOrgId,
          direction: entryForm.direction,
          functionName: entryForm.functionName,
          year: Number(entryForm.year),
          amountPaise: rupeesToPaise(entryForm.amountRupees || 0),
          giftsDescription: entryForm.giftsDescription,
          counterpartyName: entryForm.counterpartyName,
          counterpartyPlace: entryForm.counterpartyPlace,
          notes: entryForm.notes,
        },
      });
      toast({ title: 'Family Ledger Entry Added', variant: 'success' });
      setEntryTarget(null);
      setEntryForm({ direction: 'received', functionName: '', year: new Date().getFullYear(), amountRupees: '', giftsDescription: '', counterpartyName: '', counterpartyPlace: '', notes: '' });
      load();
    } catch (err) {
      toast({ title: 'Failed to add entry', description: err.message, variant: 'error' });
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-[28px] md:text-[32px] font-extrabold font-heading text-maroon-deep">Lifetime Family Ledger</h1>
          <p className="text-sm text-ink-secondary mt-1">
            Consent-based multi-year received &amp; return Moi ledger. Families are never auto-merged by name alone.
          </p>
        </div>
        <Button variant="primary" size="md" onClick={() => setCreateOpen(true)}>
          <PlusCircle className="w-5 h-5" /> New Family Profile
        </Button>
      </div>

      <Card className="p-5 flex items-center justify-between gap-4" padded={false}>
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search family head name, native place, or family code..."
          className="h-11 px-4 rounded-xl border border-ivory-border bg-ivory-main focus:bg-white text-sm flex-1 max-w-md"
        />
        <div className="hidden sm:flex items-center gap-2 text-xs text-status-success font-semibold">
          <ShieldCheck className="w-4 h-4" /> Explicit Family Consent Enforced
        </div>
      </Card>

      {loading ? (
        <Skeleton className="h-48 w-full" />
      ) : ledgers.length === 0 ? (
        <EmptyState icon={BookOpen} title="No Family Ledgers Yet" description="Create a consent-verified family record to track lifetime received and returned Moi." />
      ) : (
        <div className="space-y-6">
          {ledgers.map((l) => (
            <Card key={l.ledgerId} className="space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-ivory-border">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-xl font-bold font-heading text-maroon-deep">
                      {l.familyHeadName} — {l.nativePlace}
                    </h2>
                    <Badge variant="success">Consent Verified</Badge>
                  </div>
                  <p className="text-xs font-mono text-ink-secondary mt-1">{l.familyCode} • {l.phone || 'No phone'}</p>
                </div>

                <div className="flex flex-wrap items-center gap-4">
                  <div className="text-right tabular-nums">
                    <p className="text-xs text-ink-secondary">Received Total</p>
                    <p className="text-lg font-extrabold text-status-success">{formatINR(l.totalReceivedPaise)}</p>
                  </div>
                  <div className="text-right tabular-nums border-l border-ivory-border pl-4">
                    <p className="text-xs text-ink-secondary">Returned Total</p>
                    <p className="text-lg font-extrabold text-maroon-primary">{formatINR(l.totalReturnedPaise)}</p>
                  </div>
                  <Button variant="gold" size="sm" onClick={() => setEntryTarget(l)}>
                    <PlusCircle className="w-4 h-4" /> Add Entry
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => window.print()}>
                    <Printer className="w-4 h-4" /> Print
                  </Button>
                </div>
              </div>

              <div className="space-y-2.5">
                {(l.entries || []).map((en) => (
                  <div key={en.entryId} className="p-4 rounded-xl bg-ivory-warm border border-ivory-border flex flex-wrap items-center justify-between gap-3 text-sm">
                    <div className="flex items-center gap-3">
                      <span className={`w-9 h-9 rounded-lg flex items-center justify-center ${en.direction === 'received' ? 'bg-pastel-green text-status-success' : 'bg-pastel-peach text-maroon-primary'}`}>
                        {en.direction === 'received' ? <ArrowDownLeft className="w-4 h-4" /> : <ArrowUpRight className="w-4 h-4" />}
                      </span>
                      <div>
                        <p className="font-bold text-ink-primary">{en.year} {en.functionName}</p>
                        <p className="text-xs text-ink-secondary">
                          {en.direction === 'received' ? 'Received' : 'Returned Moi'}
                          {en.giftsDescription ? ` • Gifts: ${en.giftsDescription}` : ''}
                          {en.notes ? ` • ${en.notes}` : ''}
                        </p>
                      </div>
                    </div>
                    <span className="font-extrabold tabular-nums text-base text-ink-primary">
                      {en.amountPaise > 0 ? formatINR(en.amountPaise) : 'Gifts Only'}
                    </span>
                  </div>
                ))}
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create Consent-Based Family Ledger" maxWidth="max-w-lg">
        <form onSubmit={handleCreateLedger} className="space-y-4">
          <Input label="Family Head Name" value={newForm.familyHeadName} onChange={(e) => setNewForm({ ...newForm, familyHeadName: e.target.value })} required />
          <div className="grid sm:grid-cols-2 gap-4">
            <Input label="Native Place" value={newForm.nativePlace} onChange={(e) => setNewForm({ ...newForm, nativePlace: e.target.value })} required />
            <Input label="Phone (Optional)" value={newForm.phone} onChange={(e) => setNewForm({ ...newForm, phone: e.target.value })} />
          </div>
          <Input label="Notes" value={newForm.notes} onChange={(e) => setNewForm({ ...newForm, notes: e.target.value })} />
          <label className="flex items-start gap-3 p-4 rounded-xl bg-ivory-warm border border-ivory-border cursor-pointer">
            <input type="checkbox" checked={newForm.consentGranted} onChange={(e) => setNewForm({ ...newForm, consentGranted: e.target.checked })} className="w-5 h-5 mt-0.5 accent-maroon-primary" />
            <span className="text-xs font-semibold text-maroon-deep">
              I confirm this family has explicitly consented to maintain a private multi-year Moi contribution ledger within this mandapam account.
            </span>
          </label>
          <div className="flex justify-end gap-3 pt-2">
            <Button variant="outline" size="sm" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary" size="sm">Create Family Ledger</Button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(entryTarget)} onClose={() => setEntryTarget(null)} title={`Add Entry — ${entryTarget?.familyHeadName}`} maxWidth="max-w-lg">
        <form onSubmit={handleAddEntry} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <Select
              label="Contribution Direction"
              value={entryForm.direction}
              onChange={(e) => setEntryForm({ ...entryForm, direction: e.target.value })}
              options={[
                { value: 'received', label: 'Received Contribution' },
                { value: 'returned', label: 'Returned Moi Contribution' },
              ]}
            />
            <Input label="Year" type="number" value={entryForm.year} onChange={(e) => setEntryForm({ ...entryForm, year: e.target.value })} required />
          </div>
          <Input label="Function Name" placeholder="e.g. Housewarming Ceremony" value={entryForm.functionName} onChange={(e) => setEntryForm({ ...entryForm, functionName: e.target.value })} required />
          <div className="grid sm:grid-cols-2 gap-4">
            <Input label="Monetary Amount (₹)" type="number" min="0" value={entryForm.amountRupees} onChange={(e) => setEntryForm({ ...entryForm, amountRupees: e.target.value })} />
            <Input label="Gifts / Seer Varisai" placeholder="e.g. Two silk sarees" value={entryForm.giftsDescription} onChange={(e) => setEntryForm({ ...entryForm, giftsDescription: e.target.value })} />
          </div>
          <Input label="Notes" value={entryForm.notes} onChange={(e) => setEntryForm({ ...entryForm, notes: e.target.value })} />
          <div className="flex justify-end gap-3 pt-2">
            <Button variant="outline" size="sm" onClick={() => setEntryTarget(null)}>Cancel</Button>
            <Button type="submit" variant="primary" size="sm">Save Entry</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
