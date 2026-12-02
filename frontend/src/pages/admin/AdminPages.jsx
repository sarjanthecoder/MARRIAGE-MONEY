import React, { useEffect, useState, useCallback } from 'react';
import {
  Building2,
  CheckCircle2,
  XCircle,
  Ban,
  ShieldAlert,
  TrendingUp,
  IndianRupee,
  CalendarRange,
  Plus,
  Send,
} from 'lucide-react';
import { Card, Button, StatusBadge, Badge, Input, Select, Modal, Skeleton } from '../../components/ui/index.jsx';
import { useToast } from '../../contexts/ToastContext.jsx';
import { apiRequest } from '../../lib/api.js';
import { formatINR, formatDateIN, rupeesToPaise } from '../../lib/format.js';

export function AdminDashboardPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiRequest('/admin/overview')
      .then(setData)
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <Skeleton className="h-96 w-full" />;
  const m = data?.metrics || {};

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-[28px] md:text-[32px] font-extrabold font-heading text-maroon-deep">
          Innovation Hacks — Platform Command Center
        </h1>
        <p className="text-sm text-ink-secondary mt-1">
          Nationwide multi-tenant SaaS operations. Platform revenue is strictly separated from customer wedding contribution volume.
        </p>
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
        <Card className="bg-gradient-to-br from-white to-pastel-cream/50">
          <p className="text-xs font-bold uppercase text-ink-secondary">Registered Mandapams</p>
          <p className="text-3xl font-extrabold font-heading mt-1 tabular-nums">{m.totalRegisteredMandapams || 0}</p>
          <p className="text-xs text-ink-secondary mt-2">
            Approved: <strong className="text-status-success">{m.approvedOrganizations || 0}</strong> • Pending:{' '}
            <strong className="text-amber-700">{m.pendingOrganizations || 0}</strong> • Suspended: {m.suspendedOrganizations || 0}
          </p>
        </Card>

        <Card className="bg-gradient-to-br from-white to-pastel-peach/50">
          <p className="text-xs font-bold uppercase text-maroon-primary">Active Events Across India</p>
          <p className="text-3xl font-extrabold font-heading mt-1 tabular-nums">{m.activeEventsIndia || 0}</p>
          <p className="text-xs text-ink-secondary mt-2">Total events created: {m.totalEventsIndia || 0}</p>
        </Card>

        <Card className="bg-gradient-to-br from-white to-pastel-lavender/50">
          <p className="text-xs font-bold uppercase text-indigo-800">Verified Guest Payment Volume</p>
          <p className="text-2xl font-extrabold font-heading mt-1 tabular-nums">{formatINR(m.totalVerifiedPaymentVolumePaise)}</p>
          <p className="text-xs text-ink-secondary mt-2">Pending settlements: {formatINR(m.pendingSettlementsPaise)}</p>
        </Card>

        <Card className="bg-gradient-to-br from-white to-pastel-green/50">
          <p className="text-xs font-bold uppercase text-status-success">Innovation Hacks Platform Revenue</p>
          <p className="text-2xl font-extrabold font-heading text-status-success mt-1 tabular-nums">{formatINR(m.platformRevenuePaise)}</p>
          <p className="text-xs text-ink-secondary mt-2">
            Fixed: {formatINR(m.fixedEventRevenuePaise)} • Comm: {formatINR(m.commissionRevenuePaise)}
          </p>
        </Card>
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        <Card>
          <h2 className="text-lg font-bold font-heading text-maroon-deep mb-4">State-Wise Mandapam Distribution</h2>
          <div className="space-y-3">
            {(data?.stateDistribution || []).map((row) => (
              <div key={row.state} className="flex items-center justify-between p-3.5 rounded-xl bg-ivory-warm">
                <span className="font-semibold text-sm">{row.state}</span>
                <Badge variant="maroon">{row.count} Mandapam(s)</Badge>
              </div>
            ))}
          </div>
        </Card>

        <Card className="space-y-4">
          <h2 className="text-lg font-bold font-heading text-maroon-deep flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-maroon-primary" /> System Health &amp; Reconciliation Alerts
          </h2>
          <div className="p-4 rounded-xl bg-ivory-warm text-xs space-y-1.5">
            <p><strong>Razorpay Mode:</strong> {data?.razorpayStatus?.mode?.toUpperCase()}</p>
            <p><strong>Razorpay Route Enabled:</strong> {String(data?.razorpayStatus?.routeEnabled)}</p>
            <p><strong>Live Payments Enabled:</strong> {String(data?.razorpayStatus?.livePaymentsEnabled)}</p>
            <p><strong>Open Support Tickets:</strong> {m.openSupportTickets || 0} • <strong>Failed Settlements:</strong> {m.failedSettlementsCount || 0}</p>
          </div>
          <div className="space-y-2 max-h-48 overflow-y-auto">
            {(data?.recentAlerts || []).map((a) => (
              <div key={a.logId} className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs">
                <span className="font-bold text-status-error">{a.action}</span> — {formatDateIN(a.createdAt, { withTime: true })}
              </div>
            ))}
            {(data?.recentAlerts || []).length === 0 && (
              <p className="text-sm text-status-success font-semibold">All payment &amp; webhook reconciliation checks healthy.</p>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}

export function AdminOrganizationsPage() {
  const { toast } = useToast();
  const [orgs, setOrgs] = useState([]);
  const [filter, setFilter] = useState('all');

  const load = useCallback(async () => {
    const res = await apiRequest(`/admin/organizations?status=${filter}`);
    setOrgs(res.organizations || []);
  }, [filter]);

  useEffect(() => { load(); }, [load]);

  const updateStatus = async (organizationId, status) => {
    await apiRequest(`/admin/organizations/${organizationId}/status`, {
      method: 'POST',
      body: { status, reason: `Updated by Super Admin to ${status}` },
    });
    toast({ title: `Organization marked ${status.toUpperCase()}`, variant: 'success' });
    load();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-extrabold font-heading text-maroon-deep">Mandapam Organizations &amp; Approvals</h1>
        <div className="flex gap-2">
          {['all', 'pending', 'approved', 'suspended', 'rejected'].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setFilter(st)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold capitalize ${filter === st ? 'bg-maroon-primary text-white' : 'bg-white border border-ivory-border'}`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-4">
        {orgs.map((o) => (
          <Card key={o.organizationId} className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <StatusBadge status={o.status} />
                <span className="font-mono text-xs text-ink-secondary">{o.organizationId}</span>
              </div>
              <h3 className="text-lg font-bold text-maroon-deep mt-1">{o.mandapamName}</h3>
              <p className="text-xs text-ink-secondary">
                Owner: {o.ownerName} ({o.email}) • {o.district}, {o.state} — {o.pinCode} • {o.numberOfHalls} Hall(s) • GST: {o.gstNumber || 'N/A'}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {o.status !== 'approved' && (
                <Button variant="success" size="sm" onClick={() => updateStatus(o.organizationId, 'approved')}>
                  <CheckCircle2 className="w-4 h-4" /> Approve
                </Button>
              )}
              {o.status === 'pending' && (
                <Button variant="outline" size="sm" onClick={() => updateStatus(o.organizationId, 'rejected')}>
                  <XCircle className="w-4 h-4" /> Reject
                </Button>
              )}
              {o.status !== 'suspended' && (
                <Button variant="danger" size="sm" onClick={() => updateStatus(o.organizationId, 'suspended')}>
                  <Ban className="w-4 h-4" /> Suspend
                </Button>
              )}
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}

export function AdminEventsPage() {
  const [events, setEvents] = useState([]);
  useEffect(() => {
    apiRequest('/admin/events').then((r) => setEvents(r.events || []));
  }, []);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-extrabold font-heading text-maroon-deep">Nationwide Event Monitoring</h1>
      <Card padded={false}>
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-ivory-warm border-b border-ivory-border text-xs font-bold uppercase text-ink-secondary">
              <th className="py-3.5 pl-6 pr-3">Event</th>
              <th className="py-3.5 px-3">Mandapam &amp; State</th>
              <th className="py-3.5 px-3 text-right">Verified UPI</th>
              <th className="py-3.5 px-3 text-right">Cash</th>
              <th className="py-3.5 pl-3 pr-6 text-right">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ivory-border text-sm tabular-nums">
            {events.map((ev) => (
              <tr key={`${ev.organizationId}_${ev.eventId}`} className="h-14">
                <td className="pl-6 pr-3 font-semibold">{ev.eventName} <span className="text-xs font-mono text-ink-secondary ml-1">{ev.eventId}</span></td>
                <td className="px-3 text-xs">{ev.mandapamName} • {ev.state}</td>
                <td className="px-3 text-right font-bold text-maroon-primary">{formatINR(ev.summary?.totalVerifiedUpiPaise)}</td>
                <td className="px-3 text-right">{formatINR(ev.summary?.totalCashPaise)}</td>
                <td className="pl-3 pr-6 text-right"><StatusBadge status={ev.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}

export function AdminPaymentsPage() {
  const [data, setData] = useState({ payments: [], webhookEvents: [] });
  useEffect(() => {
    apiRequest('/admin/payments').then(setData);
  }, []);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-extrabold font-heading text-maroon-deep">Razorpay Payments &amp; Webhook Log</h1>
      <div className="grid lg:grid-cols-2 gap-6">
        <Card>
          <h2 className="font-bold text-maroon-deep mb-4">Verified Payment References ({data.payments.length})</h2>
          <div className="space-y-2.5 text-xs">
            {data.payments.map((p) => (
              <div key={p.razorpayPaymentId} className="p-3 rounded-xl bg-ivory-warm flex justify-between items-center">
                <div>
                  <p className="font-mono font-bold">{p.razorpayPaymentId}</p>
                  <p className="text-ink-secondary">{p.organizationId} • {p.eventId}</p>
                </div>
                <div className="text-right">
                  <p className="font-bold tabular-nums">{formatINR(p.amountPaise)}</p>
                  <StatusBadge status={p.status} />
                </div>
              </div>
            ))}
            {data.payments.length === 0 && <p className="text-ink-secondary">No webhook-captured Razorpay payments recorded yet.</p>}
          </div>
        </Card>

        <Card>
          <h2 className="font-bold text-maroon-deep mb-4">Webhook Idempotency Ledger ({data.webhookEvents.length})</h2>
          <div className="space-y-2.5 text-xs">
            {data.webhookEvents.map((w) => (
              <div key={w.eventId} className="p-3 rounded-xl bg-ivory-warm flex justify-between items-center">
                <div>
                  <p className="font-bold">{w.eventName}</p>
                  <p className="font-mono text-ink-secondary">{w.eventId}</p>
                </div>
                <StatusBadge status={w.status === 'processed' ? 'completed' : 'failed'} />
              </div>
            ))}
            {data.webhookEvents.length === 0 && <p className="text-ink-secondary">No Razorpay webhooks received yet.</p>}
          </div>
        </Card>
      </div>
    </div>
  );
}

export function AdminSettlementsPage() {
  const [data, setData] = useState({ transfers: [], settlements: [] });
  useEffect(() => {
    apiRequest('/admin/settlements').then(setData);
  }, []);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-extrabold font-heading text-maroon-deep">Razorpay Route Transfers &amp; Bank Settlements</h1>
      <Card>
        <h2 className="font-bold text-maroon-deep mb-4">Route Transfers ({data.transfers.length}) • Bank Settlements ({data.settlements.length})</h2>
        {data.transfers.length === 0 && data.settlements.length === 0 ? (
          <p className="text-sm text-ink-secondary">
            No live Route transfers yet. Enable <code>RAZORPAY_ROUTE_ENABLED=true</code> after obtaining explicit Razorpay Route approval.
          </p>
        ) : (
          <div className="space-y-2.5 text-sm">
            {data.transfers.map((tr) => (
              <div key={tr.transferId} className="p-3.5 rounded-xl bg-ivory-warm flex justify-between">
                <span>{tr.transferId} → {tr.linkedAccountId} ({tr.eventId})</span>
                <span className="font-bold tabular-nums">{formatINR(tr.transferAmountPaise)} • {tr.status}</span>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

export function AdminPricingPage() {
  const { toast } = useToast();
  const [plans, setPlans] = useState([]);
  const [settings, setSettings] = useState({ featureFlags: {} });
  const [addOpen, setAddOpen] = useState(false);
  const [form, setForm] = useState({ name: '', type: 'fixed_event', fixedFeeRupees: '500', commissionBps: '100', description: '' });

  const load = useCallback(async () => {
    const res = await apiRequest('/admin/pricing');
    setPlans(res.plans || []);
    setSettings(res.settings || { featureFlags: {} });
  }, []);

  useEffect(() => { load(); }, [load]);

  const handleSavePlan = async (e) => {
    e.preventDefault();
    await apiRequest('/admin/pricing', {
      method: 'POST',
      body: {
        name: form.name,
        type: form.type,
        fixedFeePaise: rupeesToPaise(form.fixedFeeRupees),
        commissionBps: Number(form.commissionBps),
        description: form.description,
      },
    });
    toast({ title: 'Pricing Plan Saved', variant: 'success' });
    setAddOpen(false);
    setForm({ name: '', type: 'fixed_event', fixedFeeRupees: '500', commissionBps: '100', description: '' });
    load();
  };

  const toggleFlag = async (flagKey) => {
    const nextFlags = { ...(settings.featureFlags || {}), [flagKey]: !settings.featureFlags?.[flagKey] };
    await apiRequest('/admin/settings', { method: 'PATCH', body: { featureFlags: nextFlags } });
    toast({ title: `Feature flag "${flagKey}" updated`, variant: 'info' });
    load();
  };

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-extrabold font-heading text-maroon-deep">Pricing Engine &amp; Feature Flags</h1>
        <Button variant="primary" size="sm" onClick={() => setAddOpen(true)}>
          <Plus className="w-4 h-4" /> Create Pricing Plan
        </Button>
      </div>

      <div className="grid md:grid-cols-3 gap-5">
        {plans.map((p) => (
          <Card key={p.planId}>
            <Badge variant="maroon">{p.type}</Badge>
            <h3 className="text-lg font-bold mt-2">{p.name}</h3>
            <p className="text-2xl font-extrabold tabular-nums text-maroon-deep mt-1">{formatINR(p.fixedFeePaise)}</p>
            <p className="text-xs text-ink-secondary mt-1">Optional Online Commission: {(Number(p.commissionBps || 0) / 100).toFixed(2)}%</p>
            <p className="text-xs text-ink-secondary mt-2">{p.description}</p>
          </Card>
        ))}
      </div>

      <Card>
        <h2 className="text-lg font-bold text-maroon-deep mb-4">Platform Feature Flags</h2>
        <div className="grid sm:grid-cols-3 gap-3">
          {Object.entries(settings.featureFlags || {}).map(([k, v]) => (
            <button
              key={k}
              type="button"
              onClick={() => toggleFlag(k)}
              className="p-4 rounded-xl border border-ivory-border bg-ivory-warm flex items-center justify-between text-sm font-semibold"
            >
              <span>{k}</span>
              <Badge variant={v ? 'success' : 'neutral'}>{v ? 'ON' : 'OFF'}</Badge>
            </button>
          ))}
        </div>
      </Card>

      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Create / Update Pricing Plan" maxWidth="max-w-md">
        <form onSubmit={handleSavePlan} className="space-y-4">
          <Input label="Plan Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
          <Select label="Plan Type" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} options={['fixed_event', 'subscription_monthly', 'subscription_annual', 'kiosk_rental', 'enterprise']} />
          <div className="grid grid-cols-2 gap-3">
            <Input label="Fixed Fee (₹)" type="number" value={form.fixedFeeRupees} onChange={(e) => setForm({ ...form, fixedFeeRupees: e.target.value })} required />
            <Input label="Commission (bps, 100=1%)" type="number" value={form.commissionBps} onChange={(e) => setForm({ ...form, commissionBps: e.target.value })} />
          </div>
          <Input label="Description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          <Button type="submit" variant="primary" size="sm" className="w-full">Save Pricing Plan</Button>
        </form>
      </Modal>
    </div>
  );
}

export function AdminSupportPage() {
  const { toast } = useToast();
  const [tickets, setTickets] = useState([]);
  const [replyText, setReplyText] = useState({});

  const load = useCallback(async () => {
    const res = await apiRequest('/admin/support');
    setTickets(res.tickets || []);
  }, []);

  useEffect(() => { load(); }, [load]);

  const handleReply = async (ticketId, status) => {
    await apiRequest(`/admin/support/${ticketId}`, {
      method: 'PATCH',
      body: { status, reply: replyText[ticketId] || undefined },
    });
    setReplyText((r) => ({ ...r, [ticketId]: '' }));
    toast({ title: 'Ticket updated', variant: 'success' });
    load();
  };

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-extrabold font-heading text-maroon-deep">Platform Support Queue</h1>
      <div className="space-y-4">
        {tickets.map((t) => (
          <Card key={t.ticketId} className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-bold text-maroon-deep">{t.subject}</h3>
                <p className="text-xs text-ink-secondary">{t.mandapamName} • {t.createdByEmail} • {t.ticketId}</p>
              </div>
              <StatusBadge status={t.status === 'resolved' ? 'completed' : 'pending'} />
            </div>
            <p className="text-sm">{t.description}</p>
            <div className="flex gap-2 pt-2">
              <input
                value={replyText[t.ticketId] || ''}
                onChange={(e) => setReplyText({ ...replyText, [t.ticketId]: e.target.value })}
                placeholder="Type official Innovation Hacks response..."
                className="flex-1 h-10 px-3 rounded-xl border border-ivory-border text-sm"
              />
              <Button variant="primary" size="sm" onClick={() => handleReply(t.ticketId, 'resolved')}>
                <Send className="w-4 h-4" /> Reply &amp; Resolve
              </Button>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}

export function AdminAuditLogsPage() {
  const [logs, setLogs] = useState([]);
  useEffect(() => {
    apiRequest('/admin/audit-logs').then((r) => setLogs(r.logs || []));
  }, []);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-extrabold font-heading text-maroon-deep">Immutable Platform Audit Trail</h1>
      <Card padded={false}>
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-ivory-warm border-b border-ivory-border text-xs font-bold uppercase text-ink-secondary">
              <th className="py-3.5 pl-6 pr-3">Action</th>
              <th className="py-3.5 px-3">Actor</th>
              <th className="py-3.5 px-3">Organization</th>
              <th className="py-3.5 px-3">Severity</th>
              <th className="py-3.5 pl-3 pr-6 text-right">Time</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ivory-border text-xs">
            {logs.map((l) => (
              <tr key={l.logId} className="h-12">
                <td className="pl-6 pr-3 font-mono font-bold text-maroon-primary">{l.action}</td>
                <td className="px-3">{l.actorEmail || l.actorUid}</td>
                <td className="px-3 font-mono">{l.organizationId || 'PLATFORM'}</td>
                <td className="px-3"><Badge variant={l.severity === 'critical' || l.severity === 'high' ? 'error' : 'neutral'}>{l.severity}</Badge></td>
                <td className="pl-3 pr-6 text-right text-ink-secondary">{formatDateIN(l.createdAt, { withTime: true })}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
