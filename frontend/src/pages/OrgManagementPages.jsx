import React, { useEffect, useState, useCallback } from 'react';
import { Plus, Printer, Users, CreditCard, Building2, HelpCircle, CheckCircle2 } from 'lucide-react';
import { Card, Button, Input, Select, StatusBadge, Modal, Badge } from '../components/ui/index.jsx';
import { useAuth } from '../contexts/AuthContext.jsx';
import { useToast } from '../contexts/ToastContext.jsx';
import { apiRequest } from '../lib/api.js';
import { formatINR, formatDateIN } from '../lib/format.js';
import { CommissionBankCard } from '../components/finance/OwnerFinanceCards.jsx';

export function StaffPage() {
  const { activeOrgId } = useAuth();
  const { toast } = useToast();
  const [staff, setStaff] = useState([]);
  const [addOpen, setAddOpen] = useState(false);
  const [form, setForm] = useState({ name: '', email: '', phone: '', role: 'operator', password: '' });

  const load = useCallback(async () => {
    if (!activeOrgId) return;
    const res = await apiRequest(`/organizations/${activeOrgId}`);
    setStaff(res.staff || []);
  }, [activeOrgId]);

  useEffect(() => { load(); }, [load]);

  const handleAdd = async (e) => {
    e.preventDefault();
    try {
      await apiRequest(`/organizations/${activeOrgId}/staff`, { method: 'POST', body: form });
      toast({ title: 'Staff Account Created', variant: 'success' });
      setAddOpen(false);
      setForm({ name: '', email: '', phone: '', role: 'operator', password: '' });
      load();
    } catch (err) {
      toast({ title: 'Could not add staff', description: err.message, variant: 'error' });
    }
  };

  const toggleStatus = async (m) => {
    const next = m.status === 'active' ? 'suspended' : 'active';
    await apiRequest(`/organizations/${activeOrgId}/staff/${m.memberId}`, {
      method: 'PATCH',
      body: { status: next },
    });
    toast({ title: `Staff ${next}`, variant: 'info' });
    load();
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-[28px] md:text-[32px] font-extrabold font-heading text-maroon-deep">Staff &amp; Counter Operators</h1>
          <p className="text-sm text-ink-secondary mt-1">Counter operators can record cash, gifts, expenses, dynamic QRs, and receipts — without bank or org settings access.</p>
        </div>
        <Button variant="primary" size="md" onClick={() => setAddOpen(true)}>
          <Plus className="w-5 h-5" /> Add Counter Staff
        </Button>
      </div>

      <Card padded={false}>
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-ivory-warm border-b border-ivory-border text-xs font-bold uppercase text-ink-secondary">
              <th className="py-3.5 pl-6 pr-3">Name &amp; Email</th>
              <th className="py-3.5 px-3">Role</th>
              <th className="py-3.5 px-3">Event Access</th>
              <th className="py-3.5 px-3">Status</th>
              <th className="py-3.5 pl-3 pr-6 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ivory-border text-sm">
            {staff.map((m) => (
              <tr key={m.memberId} className="h-16">
                <td className="pl-6 pr-3">
                  <p className="font-semibold text-ink-primary">{m.name}</p>
                  <p className="text-xs text-ink-secondary">{m.email} • {m.phone}</p>
                </td>
                <td className="px-3"><Badge variant={m.role === 'owner' ? 'maroon' : 'blue'}>{m.role.toUpperCase()}</Badge></td>
                <td className="px-3 text-xs text-ink-secondary">{m.allEventsAccess ? 'All Organization Events' : `${(m.assignedEventIds || []).length} Assigned`}</td>
                <td className="px-3"><StatusBadge status={m.status} /></td>
                <td className="pl-3 pr-6 text-right">
                  {m.role !== 'owner' && (
                    <Button variant="outline" size="sm" onClick={() => toggleStatus(m)}>
                      {m.status === 'active' ? 'Suspend' : 'Activate'}
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Add Counter Operator" maxWidth="max-w-md">
        <form onSubmit={handleAdd} className="space-y-4">
          <Input label="Full Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
          <Input label="Email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
          <Input label="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          <Input label="Temporary Password" type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="Enter a strong temporary password (min 8 chars)" />
          <div className="flex justify-end gap-3 pt-2">
            <Button variant="outline" size="sm" onClick={() => setAddOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary" size="sm">Create Staff</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function BillingPage() {
  const { activeOrgId } = useAuth();
  const [billing, setBilling] = useState([]);
  const [plans, setPlans] = useState([]);

  useEffect(() => {
    if (!activeOrgId) return;
    Promise.all([
      apiRequest(`/organizations/${activeOrgId}`),
      apiRequest('/pricing-plans'),
    ])
      .then(([orgRes, planRes]) => {
        setBilling(orgRes.billing || []);
        setPlans(planRes.plans || []);
      })
      .catch(() => {});
  }, [activeOrgId]);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-[28px] md:text-[32px] font-extrabold font-heading text-maroon-deep">Subscription &amp; Billing</h1>
        <p className="text-sm text-ink-secondary mt-1">Transparent SaaS plans &amp; per-event invoices — strictly separate from guest Moi contributions.</p>
      </div>

      <div className="grid md:grid-cols-3 gap-6">
        {plans.slice(0, 3).map((p) => (
          <Card key={p.planId} className="flex flex-col justify-between space-y-4">
            <div>
              <Badge variant="maroon">{p.type.replace('_', ' ')}</Badge>
              <h3 className="text-xl font-bold font-heading text-maroon-deep mt-2">{p.name}</h3>
              <p className="text-3xl font-extrabold tabular-nums text-ink-primary mt-2">{formatINR(p.fixedFeePaise)}</p>
              <p className="text-xs text-ink-secondary mt-2">{p.description}</p>
              <ul className="mt-4 space-y-1.5 text-xs text-ink-primary">
                {(p.features || []).map((f) => (
                  <li key={f} className="flex items-center gap-1.5"><CheckCircle2 className="w-3.5 h-3.5 text-status-success" /> {f}</li>
                ))}
              </ul>
            </div>
          </Card>
        ))}
      </div>

      <Card padded={false}>
        <div className="p-6 border-b border-ivory-border">
          <h2 className="text-lg font-bold font-heading text-maroon-deep flex items-center gap-2">
            <CreditCard className="w-5 h-5 text-maroon-primary" /> Event Plan Invoices
          </h2>
        </div>
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-ivory-warm border-b border-ivory-border text-xs font-bold uppercase text-ink-secondary">
              <th className="py-3.5 pl-6 pr-3">Invoice ID</th>
              <th className="py-3.5 px-3">Event</th>
              <th className="py-3.5 px-3">Plan</th>
              <th className="py-3.5 px-3 text-right">Fee</th>
              <th className="py-3.5 pl-3 pr-6 text-right">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ivory-border text-sm">
            {billing.map((b) => (
              <tr key={b.billingId} className="h-14">
                <td className="pl-6 pr-3 font-mono text-xs">{b.billingId}</td>
                <td className="px-3 font-semibold">{b.eventName}</td>
                <td className="px-3 text-ink-secondary">{b.planName}</td>
                <td className="px-3 text-right font-bold tabular-nums">{formatINR(b.amountPaise)}</td>
                <td className="pl-3 pr-6 text-right"><StatusBadge status={b.status === 'paid' ? 'confirmed' : 'pending'} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}

export function SettingsPage() {
  const { activeOrgId, activeOrganization, refreshProfile } = useAuth();
  const { toast } = useToast();
  const [branches, setBranches] = useState([]);
  const [halls, setHalls] = useState([]);
  const [orgForm, setOrgForm] = useState({
    mandapamName: activeOrganization?.mandapamName || '',
    mobileNumber: activeOrganization?.mobileNumber || '',
    businessAddress: activeOrganization?.businessAddress || '',
    bridgeUrl: activeOrganization?.printerConfig?.bridgeUrl || 'http://127.0.0.1:9100',
    paperWidthMm: activeOrganization?.printerConfig?.paperWidthMm || 80,
  });
  const [newBranch, setNewBranch] = useState({ name: '', city: '' });
  const [newHall, setNewHall] = useState({ branchId: '', name: '', capacity: 600 });
  const [testingPrinter, setTestingPrinter] = useState(false);

  const load = useCallback(async () => {
    if (!activeOrgId) return;
    const res = await apiRequest(`/organizations/${activeOrgId}`);
    setBranches(res.branches || []);
    setHalls(res.halls || []);
    if (!newHall.branchId && res.branches?.[0]) {
      setNewHall((h) => ({ ...h, branchId: res.branches[0].branchId }));
    }
  }, [activeOrgId]);

  useEffect(() => { load(); }, [load]);

  const handleSaveOrg = async (e) => {
    e.preventDefault();
    try {
      await apiRequest(`/organizations/${activeOrgId}/settings`, {
        method: 'PATCH',
        body: {
          mandapamName: orgForm.mandapamName,
          mobileNumber: orgForm.mobileNumber,
          businessAddress: orgForm.businessAddress,
          printerConfig: { bridgeUrl: orgForm.bridgeUrl, paperWidthMm: Number(orgForm.paperWidthMm) },
        },
      });
      await refreshProfile();
      toast({ title: 'Mandapam Settings Saved', variant: 'success' });
    } catch (err) {
      toast({ title: 'Update failed', description: err.message, variant: 'error' });
    }
  };

  const handleTestPrinter = async () => {
    setTestingPrinter(true);
    try {
      const res = await apiRequest('/receipts/printer-test', {
        method: 'POST',
        body: { organizationId: activeOrgId, bridgeUrl: orgForm.bridgeUrl },
      });
      toast({
        title: res.connected ? 'Thermal Printer Connected!' : 'Printer Bridge Offline',
        description: res.connected ? `Test slip sent to ${res.bridgeResponse?.deviceName}` : res.error,
        variant: res.connected ? 'success' : 'warning',
      });
    } finally {
      setTestingPrinter(false);
    }
  };

  const handleAddBranch = async (e) => {
    e.preventDefault();
    await apiRequest(`/organizations/${activeOrgId}/branches`, { method: 'POST', body: newBranch });
    setNewBranch({ name: '', city: '' });
    toast({ title: 'Branch Added', variant: 'success' });
    load();
  };

  const handleAddHall = async (e) => {
    e.preventDefault();
    await apiRequest(`/organizations/${activeOrgId}/halls`, { method: 'POST', body: newHall });
    setNewHall({ ...newHall, name: '' });
    toast({ title: 'Hall Added', variant: 'success' });
    load();
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-[28px] md:text-[32px] font-extrabold font-heading text-maroon-deep">Mandapam Settings</h1>
        <p className="text-sm text-ink-secondary mt-1">Manage venue details, multi-branch halls, and your local ESC/POS thermal printer bridge.</p>
      </div>

      <CommissionBankCard />

      <div className="grid lg:grid-cols-2 gap-6">
        <Card>
          <h2 className="text-lg font-bold font-heading text-maroon-deep mb-4 flex items-center gap-2">
            <Building2 className="w-5 h-5 text-maroon-primary" /> Venue Profile &amp; Thermal Printer Bridge
          </h2>
          <form onSubmit={handleSaveOrg} className="space-y-4">
            <Input label="Mandapam Name" value={orgForm.mandapamName} onChange={(e) => setOrgForm({ ...orgForm, mandapamName: e.target.value })} />
            <Input label="Contact Phone" value={orgForm.mobileNumber} onChange={(e) => setOrgForm({ ...orgForm, mobileNumber: e.target.value })} />
            <Input label="Address" value={orgForm.businessAddress} onChange={(e) => setOrgForm({ ...orgForm, businessAddress: e.target.value })} />
            <div className="grid sm:grid-cols-2 gap-4">
              <Input label="Local Printer Bridge URL" value={orgForm.bridgeUrl} onChange={(e) => setOrgForm({ ...orgForm, bridgeUrl: e.target.value })} />
              <Select
                label="Roll Width"
                value={orgForm.paperWidthMm}
                onChange={(e) => setOrgForm({ ...orgForm, paperWidthMm: Number(e.target.value) })}
                options={[{ value: 80, label: '80mm Roll' }, { value: 58, label: '58mm Roll' }]}
              />
            </div>
            <div className="flex flex-wrap gap-3 pt-2">
              <Button type="submit" variant="primary" size="sm">Save Settings</Button>
              <Button type="button" variant="gold" size="sm" onClick={handleTestPrinter} disabled={testingPrinter}>
                <Printer className="w-4 h-4" /> {testingPrinter ? 'Testing...' : 'Test Thermal Printer'}
              </Button>
            </div>
          </form>
        </Card>

        <Card className="space-y-6">
          <div>
            <h2 className="text-lg font-bold font-heading text-maroon-deep mb-3">Branches ({branches.length})</h2>
            <div className="space-y-2 mb-3">
              {branches.map((b) => (
                <div key={b.branchId} className="p-3 rounded-xl bg-ivory-warm text-sm flex justify-between">
                  <span className="font-semibold">{b.name}</span>
                  <span className="text-xs text-ink-secondary">{b.city}</span>
                </div>
              ))}
            </div>
            <form onSubmit={handleAddBranch} className="flex gap-2">
              <input placeholder="New branch name" value={newBranch.name} onChange={(e) => setNewBranch({ ...newBranch, name: e.target.value })} className="flex-1 h-10 px-3 rounded-xl border border-ivory-border text-sm" required />
              <Button type="submit" variant="outline" size="sm">Add Branch</Button>
            </form>
          </div>

          <div className="pt-4 border-t border-ivory-border">
            <h2 className="text-lg font-bold font-heading text-maroon-deep mb-3">Halls ({halls.length})</h2>
            <div className="space-y-2 mb-3">
              {halls.map((h) => (
                <div key={h.hallId} className="p-3 rounded-xl bg-ivory-warm text-sm flex justify-between">
                  <span className="font-semibold">{h.name}</span>
                  <span className="text-xs text-ink-secondary">Capacity: {h.capacity}</span>
                </div>
              ))}
            </div>
            <form onSubmit={handleAddHall} className="flex gap-2">
              <input placeholder="New hall name" value={newHall.name} onChange={(e) => setNewHall({ ...newHall, name: e.target.value })} className="flex-1 h-10 px-3 rounded-xl border border-ivory-border text-sm" required />
              <Button type="submit" variant="outline" size="sm">Add Hall</Button>
            </form>
          </div>
        </Card>
      </div>
    </div>
  );
}

export function SupportPage() {
  const { activeOrgId } = useAuth();
  const { toast } = useToast();
  const [tickets, setTickets] = useState([]);
  const [form, setForm] = useState({ subject: '', category: 'payments', priority: 'normal', description: '' });

  const load = useCallback(async () => {
    if (!activeOrgId) return;
    const res = await apiRequest(`/support?organizationId=${activeOrgId}`);
    setTickets(res.tickets || []);
  }, [activeOrgId]);

  useEffect(() => { load(); }, [load]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    await apiRequest('/support', { method: 'POST', body: { organizationId: activeOrgId, ...form } });
    toast({ title: 'Support Ticket Submitted', description: 'Innovation Hacks team has received your ticket.', variant: 'success' });
    setForm({ subject: '', category: 'payments', priority: 'normal', description: '' });
    load();
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-[28px] md:text-[32px] font-extrabold font-heading text-maroon-deep">Help &amp; Support</h1>
        <p className="text-sm text-ink-secondary mt-1">Direct support from Innovation Hacks for Razorpay Route KYC, Kiosk hardware, and thermal printers.</p>
      </div>

      <div className="grid lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-5">
          <h2 className="text-lg font-bold font-heading text-maroon-deep mb-4 flex items-center gap-2">
            <HelpCircle className="w-5 h-5 text-maroon-primary" /> Raise Support Ticket
          </h2>
          <form onSubmit={handleSubmit} className="space-y-4">
            <Input label="Subject" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} required />
            <div className="grid grid-cols-2 gap-3">
              <Select label="Category" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} options={['payments', 'kiosk', 'printer', 'reports', 'general']} />
              <Select label="Priority" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} options={['normal', 'high', 'urgent']} />
            </div>
            <div className="space-y-2">
              <label className="block text-sm font-semibold">Description</label>
              <textarea
                rows={4}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                className="w-full p-3.5 rounded-input border border-ivory-border text-sm focus:outline-none focus:border-maroon-primary"
                required
              />
            </div>
            <Button type="submit" variant="primary" size="sm" className="w-full">Submit Ticket</Button>
          </form>
        </Card>

        <Card className="lg:col-span-7 space-y-4">
          <h2 className="text-lg font-bold font-heading text-maroon-deep">Your Support Tickets ({tickets.length})</h2>
          {tickets.map((t) => (
            <div key={t.ticketId} className="p-4 rounded-2xl bg-ivory-warm border border-ivory-border space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-ink-primary">{t.subject}</span>
                <StatusBadge status={t.status === 'resolved' ? 'completed' : t.status === 'open' ? 'pending' : 'processing'} />
              </div>
              <p className="text-xs text-ink-secondary">{t.ticketId} • {formatDateIN(t.createdAt)} • Category: {t.category}</p>
              <p className="text-sm text-ink-primary">{t.description}</p>
              {(t.replies || []).map((r) => (
                <div key={r.replyId} className="p-3 rounded-xl bg-white border border-ivory-border text-xs">
                  <span className="font-bold text-maroon-primary">Innovation Hacks Support:</span> {r.message}
                </div>
              ))}
            </div>
          ))}
        </Card>
      </div>
    </div>
  );
}
