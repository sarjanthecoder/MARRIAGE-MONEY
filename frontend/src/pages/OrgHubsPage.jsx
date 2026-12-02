import React, { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { PlusCircle, Printer, Search, ArrowRight, History, Gift, ReceiptIndianRupee, Coins } from 'lucide-react';
import { Card, Button, StatusBadge, Badge, EmptyState, Skeleton } from '../components/ui/index.jsx';
import { ManualEntryModal } from '../components/shared/ManualEntryModal.jsx';
import { ReceiptModal } from '../components/shared/ReceiptModal.jsx';
import { useAuth } from '../contexts/AuthContext.jsx';
import { useToast } from '../contexts/ToastContext.jsx';
import { apiRequest } from '../lib/api.js';
import { formatINR, formatDateIN } from '../lib/format.js';

export function ContributionsHubPage() {
  const { activeOrgId, activeOrganization } = useAuth();
  const { toast } = useToast();
  const [contributions, setContributions] = useState([]);
  const [events, setEvents] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [entryOpen, setEntryOpen] = useState(false);
  const [receiptTarget, setReceiptTarget] = useState(null);

  const load = useCallback(async () => {
    if (!activeOrgId) return;
    setLoading(true);
    try {
      const [hub, evRes] = await Promise.all([
        apiRequest(`/contributions/org-hub?organizationId=${activeOrgId}`),
        apiRequest(`/events?organizationId=${activeOrgId}`),
      ]);
      setContributions(hub.contributions || []);
      setEvents(evRes.events || []);
    } catch (err) {
      toast({ title: 'Could not load contributions', description: err.message, variant: 'error' });
    } finally {
      setLoading(false);
    }
  }, [activeOrgId, toast]);

  useEffect(() => { load(); }, [load]);

  const filtered = contributions.filter((c) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      String(c.guestName || '').toLowerCase().includes(q) ||
      String(c.nativePlace || '').toLowerCase().includes(q) ||
      String(c.eventName || '').toLowerCase().includes(q) ||
      String(c.receiptNumber || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-[28px] md:text-[32px] font-extrabold font-heading text-maroon-deep">Moi &amp; Contributions</h1>
          <p className="text-sm text-ink-secondary mt-1">All cash, Razorpay-verified UPI, and external UPI entries across your events.</p>
        </div>
        <Button variant="primary" size="md" onClick={() => setEntryOpen(true)}>
          <PlusCircle className="w-5 h-5" /> Record Moi Entry
        </Button>
      </div>

      <Card padded={false}>
        <div className="p-6 border-b border-ivory-border flex items-center justify-between gap-4">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-ink-secondary absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search guest name, native place, event, receipt..."
              className="w-full h-11 pl-10 pr-4 rounded-xl border border-ivory-border bg-ivory-main focus:bg-white text-sm"
            />
          </div>
          <span className="text-xs font-bold text-ink-secondary">{filtered.length} entries</span>
        </div>

        {loading ? (
          <div className="p-6"><Skeleton className="h-48 w-full" /></div>
        ) : filtered.length === 0 ? (
          <div className="p-6"><EmptyState icon={Coins} title="No Contributions Found" description="Record a cash entry or accept a guest UPI contribution." /></div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-ivory-warm border-b border-ivory-border text-xs font-bold uppercase text-ink-secondary">
                  <th className="py-3.5 pl-6 pr-3">Receipt</th>
                  <th className="py-3.5 px-3">Guest &amp; Place</th>
                  <th className="py-3.5 px-3">Event</th>
                  <th className="py-3.5 px-3 text-right">Cash</th>
                  <th className="py-3.5 px-3 text-right">Verified UPI</th>
                  <th className="py-3.5 px-3">Status</th>
                  <th className="py-3.5 pl-3 pr-6 text-right">Print</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ivory-border text-sm">
                {filtered.map((c) => (
                  <tr key={c.contributionId} className="h-16 hover:bg-ivory-warm/40">
                    <td className="pl-6 pr-3 font-mono text-xs font-bold text-maroon-primary">{c.receiptNumber || '—'}</td>
                    <td className="px-3">
                      <p className="font-semibold text-ink-primary">{c.guestName}</p>
                      <p className="text-xs text-ink-secondary">{c.nativePlace}</p>
                    </td>
                    <td className="px-3">
                      <Link to={`/events/${c.eventId}`} className="font-medium text-maroon-primary hover:underline">
                        {c.eventName}
                      </Link>
                    </td>
                    <td className="px-3 text-right tabular-nums font-semibold">{c.cashAmountPaise > 0 ? formatINR(c.cashAmountPaise) : '—'}</td>
                    <td className="px-3 text-right tabular-nums font-semibold text-maroon-primary">{c.onlineAmountPaise > 0 ? formatINR(c.onlineAmountPaise) : '—'}</td>
                    <td className="px-3"><StatusBadge status={c.paymentStatus} /></td>
                    <td className="pl-3 pr-6 text-right">
                      {c.receiptId && (
                        <Button variant="outline" size="sm" onClick={() => setReceiptTarget(c)}>
                          <Printer className="w-3.5 h-3.5" />
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <ManualEntryModal open={entryOpen} onClose={() => setEntryOpen(false)} events={events} onSuccess={load} />
      <ReceiptModal open={Boolean(receiptTarget)} onClose={() => setReceiptTarget(null)} contribution={receiptTarget} organization={activeOrganization} />
    </div>
  );
}

export function GiftsHubPage() {
  const { activeOrgId } = useAuth();
  const [items, setItems] = useState([]);
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [entryOpen, setEntryOpen] = useState(false);

  const load = useCallback(async () => {
    if (!activeOrgId) return;
    setLoading(true);
    try {
      const [hub, evRes] = await Promise.all([
        apiRequest(`/contributions/org-hub?organizationId=${activeOrgId}&type=gifts`),
        apiRequest(`/events?organizationId=${activeOrgId}`),
      ]);
      setItems(hub.contributions || []);
      setEvents(evRes.events || []);
    } finally {
      setLoading(false);
    }
  }, [activeOrgId]);

  useEffect(() => { load(); }, [load]);

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-[28px] md:text-[32px] font-extrabold font-heading text-maroon-deep">Gifts &amp; Seer Varisai</h1>
          <p className="text-sm text-ink-secondary mt-1">Silk sarees, gold, silver, vessels, and Thamboolam plates tracked separately from cash/UPI.</p>
        </div>
        <Button variant="primary" size="md" onClick={() => setEntryOpen(true)}>
          <PlusCircle className="w-5 h-5" /> Add Gift / Seer Varisai
        </Button>
      </div>

      {loading ? (
        <Skeleton className="h-48 w-full" />
      ) : items.length === 0 ? (
        <EmptyState icon={Gift} title="No Gifts Recorded Yet" description="Add silk sarees, gold coins, vessels, or custom Seer Varisai items." />
      ) : (
        <div className="grid gap-4">
          {items.map((c) => (
            <Card key={c.contributionId}>
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="font-bold text-lg text-ink-primary">
                    {c.guestName} <span className="text-sm font-normal text-ink-secondary">({c.nativePlace})</span>
                  </p>
                  <p className="text-xs text-maroon-primary font-semibold mt-0.5">{c.eventName} • Receipt {c.receiptNumber}</p>
                  <div className="flex flex-wrap gap-2 mt-3">
                    {(c.gifts || []).map((g, idx) => (
                      <Badge key={idx} variant="lavender">
                        {g.name} ({g.category}) × {g.quantity} {g.unit}
                        {g.estimatedValuePaise > 0 ? ` — Est. ${formatINR(g.estimatedValuePaise)}` : ''}
                      </Badge>
                    ))}
                  </div>
                </div>
                <Link to={`/events/${c.eventId}/gifts`} className="text-xs font-bold text-maroon-primary hover:underline">
                  Event Register →
                </Link>
              </div>
            </Card>
          ))}
        </div>
      )}

      <ManualEntryModal open={entryOpen} onClose={() => setEntryOpen(false)} events={events} defaultTab="gifts_only" onSuccess={load} />
    </div>
  );
}

export function ExpensesHubPage() {
  const { activeOrgId } = useAuth();
  const [expenses, setExpenses] = useState([]);
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [entryOpen, setEntryOpen] = useState(false);

  const load = useCallback(async () => {
    if (!activeOrgId) return;
    setLoading(true);
    try {
      const [hub, evRes] = await Promise.all([
        apiRequest(`/contributions/org-hub?organizationId=${activeOrgId}`),
        apiRequest(`/events?organizationId=${activeOrgId}`),
      ]);
      setExpenses(hub.expenses || []);
      setEvents(evRes.events || []);
    } finally {
      setLoading(false);
    }
  }, [activeOrgId]);

  useEffect(() => { load(); }, [load]);

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-[28px] md:text-[32px] font-extrabold font-heading text-maroon-deep">Sponsored Event Expenses</h1>
          <p className="text-sm text-ink-secondary mt-1">Track catering, mandapam, floral decor, photography, and sound sponsorships.</p>
        </div>
        <Button variant="primary" size="md" onClick={() => setEntryOpen(true)}>
          <PlusCircle className="w-5 h-5" /> Add Sponsored Expense
        </Button>
      </div>

      <Card padded={false}>
        {loading ? (
          <div className="p-6"><Skeleton className="h-44 w-full" /></div>
        ) : expenses.length === 0 ? (
          <div className="p-6"><EmptyState icon={ReceiptIndianRupee} title="No Expenses Recorded" description="Record function expenses sponsored by relatives or paid directly to vendors." /></div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-ivory-warm border-b border-ivory-border text-xs font-bold uppercase text-ink-secondary">
                  <th className="py-3.5 pl-6 pr-3">Event</th>
                  <th className="py-3.5 px-3">Category</th>
                  <th className="py-3.5 px-3">Sponsor</th>
                  <th className="py-3.5 px-3">Recipient</th>
                  <th className="py-3.5 pl-3 pr-6 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ivory-border text-sm">
                {expenses.map((ex) => (
                  <tr key={ex.expenseId} className="h-16">
                    <td className="pl-6 pr-3 font-semibold text-maroon-primary">{ex.eventName}</td>
                    <td className="px-3 font-medium">{ex.category}</td>
                    <td className="px-3">{ex.sponsorName} <span className="text-xs text-ink-secondary">({ex.nativePlace})</span></td>
                    <td className="px-3"><Badge variant={ex.paymentRecipient === 'vendor' ? 'blue' : 'warning'}>{ex.paymentRecipient === 'vendor' ? `Vendor: ${ex.vendorName || 'Direct'}` : 'Host Family'}</Badge></td>
                    <td className="pl-3 pr-6 text-right font-bold tabular-nums">{formatINR(ex.amountPaise)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <ManualEntryModal open={entryOpen} onClose={() => setEntryOpen(false)} events={events} defaultTab="expense_sponsorship" onSuccess={load} />
    </div>
  );
}

export function HistoryPage() {
  const { activeOrgId } = useAuth();
  const [events, setEvents] = useState([]);
  const [dateFilter, setDateFilter] = useState('');
  const [year, setYear] = useState('');
  const [search, setSearch] = useState('');
  const [includeActive, setIncludeActive] = useState(true);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!activeOrgId) return;
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        organizationId: activeOrgId,
        ...(includeActive ? {} : { historyOnly: 'true' }),
        ...(dateFilter ? { date: dateFilter } : {}),
        ...(year ? { year } : {}),
        ...(search ? { search } : {}),
      }).toString();
      const res = await apiRequest(`/events?${qs}`);
      setEvents(res.events || []);
    } finally {
      setLoading(false);
    }
  }, [activeOrgId, includeActive, dateFilter, year, search]);

  useEffect(() => { load(); }, [load]);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-[28px] md:text-[32px] font-extrabold font-heading text-maroon-deep">Event History &amp; Records</h1>
        <p className="text-sm text-ink-secondary mt-1">
          Search by Event Name or Date — click any event to view its full Dashboard, Total Earnings, and Paid Members with timestamps.
        </p>
      </div>

      <Card className="p-5 flex flex-wrap items-center gap-3" padded={false}>
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-ink-secondary absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by event name, S.NO, host..."
            className="w-full h-11 pl-10 pr-4 rounded-xl border border-ivory-border bg-ivory-main focus:bg-white text-sm"
          />
        </div>
        <div className="flex items-center gap-2">
          <label className="text-xs font-bold text-ink-secondary">Date:</label>
          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="h-11 px-3.5 rounded-xl border border-ivory-border bg-white text-sm"
          />
          {dateFilter && (
            <Button variant="ghost" size="sm" onClick={() => setDateFilter('')}>
              Clear
            </Button>
          )}
        </div>
        <select
          value={year}
          onChange={(e) => setYear(e.target.value)}
          className="h-11 px-4 rounded-xl border border-ivory-border bg-white text-sm"
        >
          <option value="">All Years</option>
          <option value="2026">2026</option>
          <option value="2025">2025</option>
          <option value="2024">2024</option>
        </select>
        <label className="inline-flex items-center gap-2 text-xs font-semibold text-ink-primary px-2 cursor-pointer">
          <input
            type="checkbox"
            checked={includeActive}
            onChange={(e) => setIncludeActive(e.target.checked)}
            className="w-4 h-4 accent-maroon-primary"
          />
          Show All Events
        </label>
      </Card>

      {loading ? (
        <Skeleton className="h-48 w-full" />
      ) : events.length === 0 ? (
        <EmptyState icon={History} title="No Events Found for This Name / Date" description="Try clearing the date filter or searching another event name." />
      ) : (
        <div className="grid gap-4">
          {events.map((ev, idx) => (
            <Link key={ev.eventId} to={`/events/${ev.eventId}`} className="block">
              <Card className="flex flex-col md:flex-row md:items-center justify-between gap-4 hover:border-maroon-primary/60 transition cursor-pointer">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-extrabold bg-maroon-primary text-white px-2.5 py-0.5 rounded-md">
                      S.NO #{ev.eventSerialNo || events.length - idx}
                    </span>
                    <StatusBadge status={ev.status} />
                    <span className="font-mono text-xs font-bold text-maroon-primary">{ev.eventId}</span>
                  </div>
                  <h3 className="text-lg font-bold font-heading text-maroon-deep mt-1.5">{ev.eventName}</h3>
                  <p className="text-xs text-ink-secondary mt-0.5">
                    Host: {ev.hostName} • Date: <strong>{formatDateIN(ev.eventDate)}</strong> • Paid Members: <strong>{ev.summary?.totalContributionEntries || 0}</strong>
                  </p>
                </div>
                <div className="flex items-center gap-6">
                  <div className="text-right tabular-nums">
                    <p className="text-xs text-ink-secondary">Total Earnings / Moi</p>
                    <p className="text-xl font-extrabold text-status-success">{formatINR(ev.summary?.totalMoneyPaise || 0)}</p>
                  </div>
                  <Button variant="gold" size="sm">
                    Open Dashboard <ArrowRight className="w-4 h-4" />
                  </Button>
                </div>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
