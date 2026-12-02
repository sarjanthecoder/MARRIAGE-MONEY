import React, { useEffect, useState, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  CalendarPlus,
  Search,
  QrCode,
  Play,
  Pause,
  StopCircle,
  ArrowRight,
  CalendarDays,
} from 'lucide-react';
import { Card, Button, StatusBadge, ConfirmDialog, EmptyState, Skeleton } from '../components/ui/index.jsx';
import { QRPosterModal } from '../components/shared/QRPosterModal.jsx';
import { EVENT_CATEGORIES } from '../config/constants.js';
import { useAuth } from '../contexts/AuthContext.jsx';
import { useToast } from '../contexts/ToastContext.jsx';
import { apiRequest } from '../lib/api.js';
import { formatINR, formatDateIN } from '../lib/format.js';

const STATUS_TABS = ['all', 'active', 'scheduled', 'paused', 'ended', 'cancelled'];

export default function EventsPage() {
  const { activeOrgId, activeOrganization, activeMembership } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [quickName, setQuickName] = useState('');
  const [quickDate, setQuickDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [quickCreating, setQuickCreating] = useState(false);
  const [qrEvent, setQrEvent] = useState(null);
  const [endTarget, setEndTarget] = useState(null);
  const [acting, setActing] = useState(false);

  const loadEvents = useCallback(async () => {
    if (!activeOrgId) return;
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        organizationId: activeOrgId,
        status: statusFilter,
        category: categoryFilter,
        ...(dateFilter ? { date: dateFilter } : {}),
        ...(search ? { search } : {}),
      }).toString();
      const res = await apiRequest(`/events?${qs}`);
      setEvents(res.events || []);
    } catch (err) {
      toast({ title: 'Could not load events', description: err.message, variant: 'error' });
    } finally {
      setLoading(false);
    }
  }, [activeOrgId, statusFilter, categoryFilter, dateFilter, search, toast]);

  const handleQuickCreate = async (e) => {
    e.preventDefault();
    if (!quickName.trim()) return;
    setQuickCreating(true);
    try {
      const res = await apiRequest('/events/quick-create', {
        method: 'POST',
        body: {
          organizationId: activeOrgId,
          eventName: quickName.trim(),
          eventDate: quickDate,
        },
      });
      toast({
        title: `Event #${res.event.eventSerialNo} Created!`,
        description: `${res.event.eventName} is now live.`,
        variant: 'success',
      });
      setQuickName('');
      navigate(`/events/${res.event.eventId}`);
    } catch (err) {
      toast({ title: 'Quick create failed', description: err.message, variant: 'error' });
    } finally {
      setQuickCreating(false);
    }
  };

  useEffect(() => {
    loadEvents();
  }, [loadEvents]);

  const handleLifecycle = async (action, eventId) => {
    setActing(true);
    try {
      await apiRequest(`/events/${action}`, {
        method: 'POST',
        body: { organizationId: activeOrgId, eventId },
      });
      toast({
        title: `Event ${action === 'end' ? 'Ended & QR Deactivated' : action === 'activate' ? 'Activated' : 'Paused'}`,
        variant: 'success',
      });
      setEndTarget(null);
      loadEvents();
    } catch (err) {
      toast({ title: 'Action failed', description: err.message, variant: 'error' });
    } finally {
      setActing(false);
    }
  };

  const isOwner = activeMembership?.role !== 'operator';

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-[28px] md:text-[32px] font-extrabold font-heading text-maroon-deep">
            Events &amp; Functions
          </h1>
          <p className="text-sm text-ink-secondary mt-1">
            Manage wedding ceremonies, puberty functions, housewarmings, QR activation windows, and live ledgers.
          </p>
        </div>
        {isOwner && (
          <Link to="/events/create">
            <Button variant="primary" size="md">
              <CalendarPlus className="w-5 h-5" /> Create New Event
            </Button>
          </Link>
        )}
      </div>

      {/* Quick Event Creation Bar (S.NO : Event Name -> Create Event) */}
      {isOwner && (
        <Card className="p-5 bg-ivory-warm/80 border-gold-premium/40" padded={false}>
          <form onSubmit={handleQuickCreate} className="flex flex-col md:flex-row md:items-center gap-3">
            <div className="inline-flex items-center gap-2 px-3.5 h-11 rounded-xl bg-maroon-primary text-white font-mono text-sm font-bold shrink-0">
              S.NO #{(events.reduce((m, e) => Math.max(m, Number(e.eventSerialNo || 0)), events.length) || 0) + 1}
            </div>
            <input
              type="text"
              value={quickName}
              onChange={(e) => setQuickName(e.target.value)}
              placeholder="Enter Event Name (e.g. Arun & Priya — Wedding)..."
              className="flex-1 h-11 px-4 rounded-xl border border-ivory-border bg-white text-sm font-medium focus:outline-none focus:border-maroon-primary"
              required
            />
            <input
              type="date"
              value={quickDate}
              onChange={(e) => setQuickDate(e.target.value)}
              className="h-11 px-3.5 rounded-xl border border-ivory-border bg-white text-sm font-medium text-ink-primary"
              required
            />
            <Button type="submit" variant="gold" size="sm" className="h-11 px-5 shrink-0" disabled={quickCreating}>
              <CalendarPlus className="w-4 h-4" /> {quickCreating ? 'Creating...' : 'Create Event'}
            </Button>
          </form>
        </Card>
      )}

      {/* Filter Bar — Search by Event Name OR Date */}
      <Card className="p-5" padded={false}>
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-wrap gap-2">
            {STATUS_TABS.map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setStatusFilter(tab)}
                className={`px-4 py-2 rounded-full text-xs font-bold capitalize transition ${
                  statusFilter === tab
                    ? 'bg-maroon-primary text-white shadow-xs'
                    : 'bg-ivory-warm text-ink-secondary hover:text-maroon-primary'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-ink-secondary absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by event name, S.NO, host..."
                className="h-10 pl-10 pr-4 rounded-xl border border-ivory-border bg-ivory-main text-sm focus:bg-white focus:outline-none focus:border-maroon-primary"
              />
            </div>

            <div className="flex items-center gap-1.5">
              <input
                type="date"
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
                aria-label="Search by Event Date"
                className="h-10 px-3 rounded-xl border border-ivory-border bg-white text-sm text-ink-primary"
              />
              {dateFilter && (
                <button
                  type="button"
                  onClick={() => setDateFilter('')}
                  className="text-xs font-bold text-maroon-primary hover:underline px-1.5"
                >
                  Clear
                </button>
              )}
            </div>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="h-10 px-3.5 rounded-xl border border-ivory-border bg-white text-sm text-ink-primary"
            >
              <option value="all">All Categories</option>
              {EVENT_CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
        </div>
      </Card>

      {/* Events List */}
      {loading ? (
        <div className="space-y-4">
          {[1, 2, 3].map((i) => <Skeleton key={i} className="h-28 w-full" />)}
        </div>
      ) : events.length === 0 ? (
        <EmptyState
          icon={CalendarDays}
          title="No Events Match Your Filters"
          description="Create a new event to generate a unique website QR code, self-service kiosk configuration, and live Moi ledger."
          action={
            isOwner && (
              <Link to="/events/create">
                <Button variant="primary" size="sm">Create First Event</Button>
              </Link>
            )
          }
        />
      ) : (
        <div className="grid gap-5">
          {events.map((ev, idx) => (
            <Card key={ev.eventId} className="hover:border-gold-premium/60 transition">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                <div className="space-y-2 min-w-0">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="text-xs font-mono font-extrabold text-white bg-maroon-primary px-2.5 py-0.5 rounded-md">
                      S.NO #{ev.eventSerialNo || events.length - idx}
                    </span>
                    <StatusBadge status={ev.status} />
                    <span className="text-xs font-mono font-bold text-maroon-primary bg-gold-soft/70 px-2.5 py-0.5 rounded-md">
                      {ev.eventId}
                    </span>
                    <span className="text-xs text-ink-secondary font-medium">{ev.eventCategory}</span>
                  </div>

                  <Link
                    to={`/events/${ev.eventId}`}
                    className="block text-xl font-bold font-heading text-maroon-deep hover:text-maroon-primary truncate"
                  >
                    {ev.eventName}
                  </Link>

                  <p className="text-sm text-ink-secondary">
                    Host: <strong className="text-ink-primary">{ev.hostName}</strong> • Date: <strong>{formatDateIN(ev.eventDate)}</strong> • Paid Members: <strong>{ev.summary?.totalContributionEntries || 0}</strong> • Total Earnings: <strong className="text-status-success">{formatINR(ev.summary?.totalMoneyPaise || 0)}</strong>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-6">
                  <div className="grid grid-cols-3 gap-5 text-right tabular-nums border-l border-ivory-border pl-6">
                    <div>
                      <p className="text-[11px] uppercase tracking-wider text-ink-secondary font-bold">Cash</p>
                      <p className="text-base font-bold text-ink-primary">{formatINR(ev.summary?.totalCashPaise || 0)}</p>
                    </div>
                    <div>
                      <p className="text-[11px] uppercase tracking-wider text-ink-secondary font-bold">Verified UPI</p>
                      <p className="text-base font-bold text-maroon-primary">{formatINR(ev.summary?.totalVerifiedUpiPaise || 0)}</p>
                    </div>
                    <div>
                      <p className="text-[11px] uppercase tracking-wider text-ink-secondary font-bold">Gifts</p>
                      <p className="text-base font-bold text-indigo-700">{ev.summary?.totalGiftItems || 0} items</p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button variant="outline" size="sm" onClick={() => setQrEvent(ev)}>
                      <QrCode className="w-4 h-4" /> QR
                    </Button>
                    {isOwner && (ev.status === 'scheduled' || ev.status === 'paused') && (
                      <Button variant="success" size="sm" onClick={() => handleLifecycle('activate', ev.eventId)} disabled={acting}>
                        <Play className="w-4 h-4" /> Activate
                      </Button>
                    )}
                    {isOwner && ev.status === 'active' && (
                      <>
                        <Button variant="outline" size="sm" onClick={() => handleLifecycle('pause', ev.eventId)} disabled={acting}>
                          <Pause className="w-4 h-4" /> Pause
                        </Button>
                        <Button variant="danger" size="sm" onClick={() => setEndTarget(ev)} disabled={acting}>
                          <StopCircle className="w-4 h-4" /> End
                        </Button>
                      </>
                    )}
                    <Button variant="gold" size="sm" onClick={() => navigate(`/events/${ev.eventId}`)}>
                      Live View <ArrowRight className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <QRPosterModal open={Boolean(qrEvent)} onClose={() => setQrEvent(null)} event={qrEvent} organization={activeOrganization} />

      <ConfirmDialog
        open={Boolean(endTarget)}
        onClose={() => setEndTarget(null)}
        onConfirm={() => handleLifecycle('end', endTarget?.eventId)}
        title={`End "${endTarget?.eventName}"?`}
        description="Ending this event atomically disables new payment orders, closes outstanding unpaid Razorpay dynamic QRs, disables new manual counter entries, and shows the closed notice on the printed Event QR. Already initiated payments will continue reconciling, and all historical records remain preserved."
        confirmLabel="Yes, End Event Now"
        loading={acting}
      />
    </div>
  );
}
