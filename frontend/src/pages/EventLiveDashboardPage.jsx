import React, { useEffect, useState, useCallback } from 'react';
import { useParams, NavLink, useNavigate } from 'react-router-dom';
import {
  QrCode,
  PlusCircle,
  StopCircle,
  Play,
  Pause,
  RefreshCw,
  ImageDown,
  FileDown,
  FileSpreadsheet,
  SlidersHorizontal,
  ShieldAlert,
  RotateCcw,
  Landmark,
  Gift,
  ReceiptIndianRupee,
  Radio,
  Eye,
} from 'lucide-react';
import { Card, Button, StatusBadge, ConfirmDialog, Modal, Input, Skeleton, Badge } from '../components/ui/index.jsx';
import { QRPosterModal } from '../components/shared/QRPosterModal.jsx';
import { SettlementPanel } from '../components/finance/SettlementPanel.jsx';
import { ManualEntryModal } from '../components/shared/ManualEntryModal.jsx';
import { ReceiptModal } from '../components/shared/ReceiptModal.jsx';
import { useAuth } from '../contexts/AuthContext.jsx';
import { useToast } from '../contexts/ToastContext.jsx';
import { apiRequest, downloadApiFile } from '../lib/api.js';
import { formatINR, formatDateIN } from '../lib/format.js';
import { downloadReceiptImage } from '../lib/receiptImage.js';

export default function EventLiveDashboardPage({ activeSection = 'overview' }) {
  const { eventId } = useParams();
  const { activeOrgId, activeOrganization, activeMembership } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [detail, setDetail] = useState(null);
  const [contributions, setContributions] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [settlement, setSettlement] = useState(null);
  const [printJobs, setPrintJobs] = useState([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [modeFilter, setModeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  // Dashboard UI Display Options (Notebook spec: toggle Unique ID, Date/Timestamp, UTR, Paid Only)
  const [uiOpts, setUiOpts] = useState({
    paidOnly: false,
    showUniqueId: true,
    showUtr: true,
    showTimestamp: true,
    showGifts: true,
  });
  const toggleUiOpt = (key) => setUiOpts((prev) => ({ ...prev, [key]: !prev[key] }));

  const [qrOpen, setQrOpen] = useState(false);
  const [entryOpen, setEntryOpen] = useState(false);
  const [entryTab, setEntryTab] = useState('cash_only');
  const [receiptTarget, setReceiptTarget] = useState(null);
  const [endOpen, setEndOpen] = useState(false);
  const [adjustTarget, setAdjustTarget] = useState(null);
  const [adjForm, setAdjForm] = useState({ cashDeltaRupees: '0', reason: '' });
  const [acting, setActing] = useState(false);

  const loadAll = useCallback(async () => {
    if (!activeOrgId || !eventId) return;
    try {
      const qs = new URLSearchParams({
        organizationId: activeOrgId,
        limit: 50,
        mode: modeFilter,
        paymentStatus: statusFilter,
        ...(search ? { search } : {}),
      }).toString();

      const [evRes, cRes, expRes, jobsRes] = await Promise.all([
        apiRequest(`/events/${eventId}?organizationId=${activeOrgId}`),
        apiRequest(`/contributions/event/${eventId}?${qs}`),
        apiRequest(`/contributions/expenses/${eventId}?organizationId=${activeOrgId}`),
        apiRequest(`/receipts/jobs/${eventId}?organizationId=${activeOrgId}`),
      ]);
      setDetail(evRes);
      setContributions(cRes.contributions || []);
      setExpenses(expRes.expenses || []);
      setPrintJobs(jobsRes.printJobs || []);

      if (activeMembership?.role !== 'operator') {
        apiRequest(`/settlements/${eventId}?organizationId=${activeOrgId}`)
          .then((s) => setSettlement(s.settlement))
          .catch(() => {});
      }
    } catch (err) {
      toast({ title: 'Could not load event', description: err.message, variant: 'error' });
    } finally {
      setLoading(false);
    }
  }, [activeOrgId, eventId, modeFilter, statusFilter, search, activeMembership, toast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // Periodic live refresh every 12s while event is active (pairs with Firestore real-time architecture)
  useEffect(() => {
    if (detail?.event?.status !== 'active') return undefined;
    const timer = setInterval(loadAll, 12000);
    return () => clearInterval(timer);
  }, [detail?.event?.status, loadAll]);

  const handleLifecycle = async (action) => {
    setActing(true);
    try {
      await apiRequest(`/events/${action}`, {
        method: 'POST',
        body: { organizationId: activeOrgId, eventId },
      });
      toast({ title: `Event ${action} completed`, variant: 'success' });
      setEndOpen(false);
      loadAll();
    } catch (err) {
      toast({ title: 'Lifecycle update failed', description: err.message, variant: 'error' });
    } finally {
      setActing(false);
    }
  };

  const handleRecordAdjustment = async (e) => {
    e.preventDefault();
    if (!adjustTarget) return;
    setActing(true);
    try {
      const rawDelta = Number(adjForm.cashDeltaRupees || 0);
      await apiRequest('/contributions/adjust', {
        method: 'POST',
        body: {
          organizationId: activeOrgId,
          eventId,
          contributionId: adjustTarget.contributionId,
          cashDeltaPaise: Math.round(rawDelta * 100),
          reason: adjForm.reason,
        },
      });
      toast({ title: 'Audited Adjustment Recorded', variant: 'success' });
      setAdjustTarget(null);
      setAdjForm({ cashDeltaRupees: '0', reason: '' });
      loadAll();
    } catch (err) {
      toast({ title: 'Adjustment failed', description: err.message, variant: 'error' });
    } finally {
      setActing(false);
    }
  };

  const handleReconcile = async () => {
    setActing(true);
    try {
      const res = await apiRequest(`/settlements/${eventId}/reconcile`, {
        method: 'POST',
        body: { organizationId: activeOrgId },
      });
      toast({
        title: 'Reconciliation Complete',
        description: `Checked ${res.paymentReport?.checkedOrders || 0} orders & ${res.paymentReport?.checkedQRs || 0} QRs.`,
        variant: 'info',
      });
      loadAll();
    } catch (err) {
      toast({ title: 'Reconciliation notice', description: err.message, variant: 'warning' });
    } finally {
      setActing(false);
    }
  };

  const handleDownload = async (format, type = 'detailed', lang = 'en') => {
    try {
      if (format === 'pdf') {
        await downloadApiFile(
          `/reports/pdf/${eventId}?organizationId=${activeOrgId}&type=${type}&lang=${lang}`,
          `${eventId}_${type}_${lang}.pdf`
        );
      } else if (format === 'excel') {
        await downloadApiFile(
          `/reports/excel/${eventId}?organizationId=${activeOrgId}`,
          `${eventId}_complete_report.xlsx`
        );
      } else {
        await downloadApiFile(
          `/reports/csv/${eventId}?organizationId=${activeOrgId}`,
          `${eventId}_contributions.csv`
        );
      }
      toast({ title: `Report Downloaded (${format.toUpperCase()})`, variant: 'success' });
    } catch (err) {
      toast({ title: 'Report export failed', description: err.message, variant: 'error' });
    }
  };

  if (loading && !detail) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-36 w-full" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-5">
          {[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-28" />)}
        </div>
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  const event = detail?.event;
  const summary = detail?.summary || {};
  const isOwner = activeMembership?.role !== 'operator';
  const base = `/events/${eventId}`;

  const tabs = [
    { to: base, end: true, key: 'overview', label: 'Live Dashboard' },
    { to: `${base}/contributions`, key: 'contributions', label: 'Moi Ledger' },
    { to: `${base}/gifts`, key: 'gifts', label: 'Gifts & Seer Varisai' },
    { to: `${base}/expenses`, key: 'expenses', label: 'Expenses' },
    { to: `${base}/qr`, key: 'qr', label: 'QR Codes' },
    ...(isOwner ? [{ to: `${base}/settlements`, key: 'settlements', label: 'Settlements' }] : []),
    { to: `${base}/reports`, key: 'reports', label: 'PDF & Excel Reports' },
  ];

  const giftContributions = contributions.filter((c) => Array.isArray(c.gifts) && c.gifts.length > 0);

  return (
    <div className="space-y-7 pb-12">
      {/* Live Event Royal Header Banner */}
      <div className="rounded-card bg-maroon-sidebar text-white p-7 shadow-banner flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2.5">
            {event?.eventSerialNo && (
              <span className="font-mono text-xs font-extrabold bg-gold-yellow text-maroon-deep px-2.5 py-1 rounded-md">
                S.NO #{event.eventSerialNo}
              </span>
            )}
            <StatusBadge status={event?.status} />
            <span className="font-mono text-xs font-bold bg-white/15 px-2.5 py-1 rounded-md text-gold-soft">
              {event?.eventId}
            </span>
            {event?.status === 'active' && (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                <Radio className="w-3.5 h-3.5 animate-pulse" /> Live Updates Active
              </span>
            )}
          </div>
          <h1 className="text-2xl md:text-3xl font-extrabold font-heading">{event?.eventName}</h1>
          <p className="text-sm text-gold-soft/90">
            Host: {event?.hostName} • Date: <strong>{formatDateIN(event?.eventDate)}</strong> • Total Event Earnings:{' '}
            <strong className="text-gold-yellow text-base tabular-nums">
              {formatINR(summary.totalMonetaryContributionsPaise || 0)}
            </strong>{' '}
            ({summary.totalContributionEntries || 0} Paid Members)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            variant="gold"
            size="sm"
            onClick={() => {
              setEntryTab('cash_only');
              setEntryOpen(true);
            }}
            disabled={['ended', 'cancelled', 'archived'].includes(event?.status)}
          >
            <PlusCircle className="w-4 h-4" /> Record Moi / Gift
          </Button>
          <Button variant="ivory" size="sm" onClick={() => setQrOpen(true)}>
            <QrCode className="w-4 h-4" /> Event QR
          </Button>
          {isOwner && event?.status === 'active' && (
            <>
              <Button variant="ghost" size="sm" className="bg-white/10 text-white border border-gold-yellow/40 hover:bg-white/20 hover:text-white" onClick={() => handleLifecycle('pause')}>
                <Pause className="w-4 h-4" /> Pause
              </Button>
              <Button variant="danger" size="sm" onClick={() => setEndOpen(true)}>
                <StopCircle className="w-4 h-4" /> End Event
              </Button>
            </>
          )}
          {isOwner && (event?.status === 'scheduled' || event?.status === 'paused') && (
            <Button variant="success" size="sm" onClick={() => handleLifecycle('activate')}>
              <Play className="w-4 h-4" /> Activate
            </Button>
          )}
        </div>
      </div>

      {/* Sub-route Navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-ivory-border pb-3">
        {tabs.map((tab) => (
          <NavLink
            key={tab.to}
            to={tab.to}
            end={tab.end}
            className={({ isActive }) =>
              `px-4 py-2.5 rounded-xl text-sm font-bold transition ${
                isActive
                  ? 'bg-maroon-primary text-white shadow-xs'
                  : 'bg-white border border-ivory-border text-ink-secondary hover:text-maroon-primary'
              }`
            }
          >
            {tab.label}
          </NavLink>
        ))}
      </div>

      {/* Live Event KPI Strip (Shown on Overview & Contributions) */}
      {(activeSection === 'overview' || activeSection === 'contributions') && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-5">
          <Card className="p-5" padded={false}>
            <p className="text-xs font-bold uppercase text-ink-secondary">Confirmed Cash</p>
            <p className="text-2xl font-extrabold font-heading text-ink-primary tabular-nums mt-1.5">
              {formatINR(summary.totalCashPaise || 0)}
            </p>
            <p className="text-xs text-ink-secondary mt-1">External UPI: {formatINR(summary.totalExternalUpiPaise || 0)}</p>
          </Card>

          <Card className="p-5 bg-pastel-peach/40" padded={false}>
            <p className="text-xs font-bold uppercase text-maroon-primary">Razorpay Verified UPI</p>
            <p className="text-2xl font-extrabold font-heading text-maroon-deep tabular-nums mt-1.5">
              {formatINR(summary.totalVerifiedUpiPaise || 0)}
            </p>
            <p className="text-xs text-ink-secondary mt-1">
              Pending: {summary.pendingPaymentCount || 0} • Failed: {summary.failedPaymentCount || 0}
            </p>
          </Card>

          <Card className="p-5 bg-pastel-lavender/40" padded={false}>
            <p className="text-xs font-bold uppercase text-indigo-800">Gifts &amp; Seer Varisai</p>
            <p className="text-2xl font-extrabold font-heading text-ink-primary tabular-nums mt-1.5">
              {summary.totalGiftItems || 0} Items
            </p>
            <p className="text-xs text-ink-secondary mt-1">Est. separate: {formatINR(summary.estimatedGiftValuePaise || 0)}</p>
          </Card>

          <Card className="p-5 bg-pastel-blue/40" padded={false}>
            <p className="text-xs font-bold uppercase text-sky-800">Total Monetary Moi</p>
            <p className="text-2xl font-extrabold font-heading text-ink-primary tabular-nums mt-1.5">
              {formatINR(summary.totalMonetaryContributionsPaise || 0)}
            </p>
            <p className="text-xs text-ink-secondary mt-1">
              {summary.totalContributionEntries || 0} entries • {detail?.kiosks?.length || 0} kiosks • {detail?.connectedOperators || 0} staff
            </p>
          </Card>
        </div>
      )}

      {/* SECTION: OVERVIEW & LIVE PAID MEMBERS TABLE */}
      {(activeSection === 'overview' || activeSection === 'contributions') && (
        <Card padded={false}>
          <div className="p-6 border-b border-ivory-border space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold font-heading text-maroon-deep">
                  Paid Members &amp; Live Contribution Ledger
                </h2>
                <p className="text-xs text-ink-secondary">
                  Every member is saved in DB with Unique ID, Date, Exact Timestamp &amp; UTR Number — 1-click download invoice photo to phone.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search name, place, Unique ID, UTR..."
                  className="h-10 px-3.5 rounded-xl border border-ivory-border text-sm bg-ivory-main focus:bg-white"
                />
                <select
                  value={modeFilter}
                  onChange={(e) => setModeFilter(e.target.value)}
                  className="h-10 px-3 rounded-xl border border-ivory-border text-sm bg-white"
                >
                  <option value="all">All Modes</option>
                  <option value="cash">Cash</option>
                  <option value="upi">Razorpay UPI</option>
                  <option value="external_upi">External UPI</option>
                  <option value="gifts">With Gifts</option>
                </select>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="h-10 px-3 rounded-xl border border-ivory-border text-sm bg-white"
                >
                  <option value="all">All Statuses</option>
                  <option value="captured">Verified Paid</option>
                  <option value="confirmed">Confirmed Cash</option>
                  <option value="pending">Pending</option>
                  <option value="failed">Failed</option>
                  <option value="refunded">Refunded</option>
                </select>
                <Button variant="outline" size="sm" onClick={loadAll}>
                  <RefreshCw className="w-4 h-4" />
                </Button>
              </div>
            </div>

            {/* Dashboard UI Display Options */}
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-ivory-border/70">
              <span className="text-xs font-bold uppercase tracking-wider text-ink-secondary inline-flex items-center gap-1 mr-1">
                <Eye className="w-3.5 h-3.5 text-maroon-primary" /> Dashboard UI Options:
              </span>
              {[
                ['paidOnly', 'Paid Members Only'],
                ['showUniqueId', 'Unique ID'],
                ['showUtr', 'UTR Number'],
                ['showTimestamp', 'Date & Timestamp'],
                ['showGifts', 'Gifts'],
              ].map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => toggleUiOpt(key)}
                  className={`px-3 py-1 rounded-full text-xs font-bold border transition ${
                    uiOpts[key]
                      ? 'bg-maroon-primary/10 text-maroon-primary border-maroon-primary/30'
                      : 'bg-white text-ink-secondary border-ivory-border hover:bg-ivory-warm'
                  }`}
                >
                  {uiOpts[key] ? '✓ ' : '+ '}{label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-ivory-warm border-b border-ivory-border text-xs font-bold uppercase text-ink-secondary">
                  <th className="py-3.5 pl-6 pr-3">S.No</th>
                  {uiOpts.showUniqueId && <th className="py-3.5 px-3">Unique ID</th>}
                  <th className="py-3.5 px-3">Guest &amp; Place</th>
                  <th className="py-3.5 px-3 text-right">Amount</th>
                  {uiOpts.showUtr && <th className="py-3.5 px-3">UTR Number</th>}
                  {uiOpts.showTimestamp && <th className="py-3.5 px-3">Date &amp; Timestamp</th>}
                  {uiOpts.showGifts && <th className="py-3.5 px-3">Gifts</th>}
                  <th className="py-3.5 px-3">Status</th>
                  <th className="py-3.5 pl-3 pr-6 text-right">Invoice Photo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ivory-border text-sm">
                {contributions
                  .filter((c) => !uiOpts.paidOnly || ['captured', 'confirmed'].includes(c.paymentStatus))
                  .map((c) => {
                  const totalMoney =
                    Number(c.cashAmountPaise || 0) +
                    (c.paymentStatus === 'captured' ? Number(c.onlineAmountPaise || 0) : 0) +
                    Number(c.externalUpiAmountPaise || 0);
                  const displayUtr = c.utrNumber || c.providerReference || c.razorpayPaymentId || '—';
                  const displayTime = c.paymentTimestampDisplay || formatDateIN(c.paymentTimestamp || c.createdAt, { withTime: true });
                  return (
                    <tr key={c.contributionId} className="h-16 hover:bg-ivory-warm/40">
                      <td className="pl-6 pr-3 font-mono font-bold text-maroon-primary">
                        {c.serialNumber || '—'}
                      </td>
                      {uiOpts.showUniqueId && (
                        <td className="px-3">
                          <span className="font-mono text-[11px] font-bold px-2 py-1 rounded-md bg-gold-soft/60 text-maroon-deep whitespace-nowrap">
                            {c.uniqueMemberId || c.contributionId}
                          </span>
                        </td>
                      )}
                      <td className="px-3">
                        <p className="font-semibold text-ink-primary">
                          {c.guestName}
                          {c.latePaymentFlag && <Badge variant="warning" className="ml-2">Late</Badge>}
                        </p>
                        <p className="text-xs text-ink-secondary">{c.nativePlace}</p>
                      </td>
                      <td className="px-3 text-right font-bold tabular-nums text-ink-primary whitespace-nowrap">
                        {totalMoney > 0 ? formatINR(totalMoney) : '—'}
                        <div className="text-[11px] font-medium text-ink-secondary">
                          {Number(c.onlineAmountPaise) > 0
                            ? 'Razorpay UPI'
                            : Number(c.externalUpiAmountPaise) > 0
                            ? 'UPI'
                            : Number(c.cashAmountPaise) > 0
                            ? 'Cash'
                            : 'Gifts'}
                        </div>
                      </td>
                      {uiOpts.showUtr && (
                        <td className="px-3 font-mono text-xs text-ink-primary whitespace-nowrap">
                          {displayUtr}
                        </td>
                      )}
                      {uiOpts.showTimestamp && (
                        <td className="px-3 text-xs text-ink-secondary whitespace-nowrap">
                          {displayTime}
                        </td>
                      )}
                      {uiOpts.showGifts && (
                        <td className="px-3 text-xs text-ink-secondary max-w-[160px] truncate">
                          {(c.gifts || []).length > 0
                            ? c.gifts.map((g) => `${g.name} x${g.quantity}`).join(', ')
                            : '—'}
                        </td>
                      )}
                      <td className="px-3 whitespace-nowrap"><StatusBadge status={c.paymentStatus} /></td>
                      <td className="pl-3 pr-6 text-right whitespace-nowrap space-x-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            downloadReceiptImage({
                              mandapamName: activeOrganization?.mandapamName || 'MandapamPro',
                              mandapamLocation: activeOrganization ? `${activeOrganization.district}, ${activeOrganization.state}` : '',
                              eventName: event?.eventName || 'Event',
                              eventDate: event?.eventDate,
                              receiptNumber: c.receiptNumber || `RCP-${c.serialNumber}`,
                              serialNumber: c.serialNumber || 1,
                              uniqueMemberId: c.uniqueMemberId || c.contributionId,
                              utrNumber: displayUtr,
                              paymentDate: c.paymentDate,
                              paymentTimestampDisplay: displayTime,
                              guestName: c.guestName,
                              nativePlace: c.nativePlace,
                              cashAmountPaise: c.cashAmountPaise || 0,
                              onlineAmountPaise: c.paymentStatus === 'captured' ? c.onlineAmountPaise || 0 : 0,
                              externalUpiAmountPaise: c.externalUpiAmountPaise || 0,
                              gifts: c.gifts || [],
                              paymentStatus: c.paymentStatus,
                              providerReference: displayUtr,
                              language: c.language || 'ta',
                              createdAt: c.createdAt,
                            });
                            toast({ title: 'Invoice Photo Downloaded (PNG)', description: `${c.guestName} • ${displayUtr}`, variant: 'success' });
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-maroon-primary text-white hover:bg-maroon-deep"
                          title="Download Invoice Photo PNG"
                        >
                          <ImageDown className="w-3.5 h-3.5" /> Save PNG
                        </button>
                        {c.receiptId && (
                          <button
                            type="button"
                            onClick={() => setReceiptTarget(c)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-ivory-warm hover:bg-gold-soft text-maroon-deep"
                          >
                            Preview
                          </button>
                        )}
                        {isOwner && Number(c.cashAmountPaise) > 0 && (
                          <button
                            type="button"
                            onClick={() => setAdjustTarget(c)}
                            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-semibold border border-ivory-border hover:bg-ivory-warm text-ink-primary"
                            title="Record Audited Adjustment"
                          >
                            <SlidersHorizontal className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {contributions.length === 0 && (
                  <tr>
                    <td colSpan={9} className="py-12 text-center text-ink-secondary">
                      No paid members recorded yet for this filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* SECTION: GIFTS & SEER VARISAI */}
      {activeSection === 'gifts' && (
        <Card>
          <div className="flex items-center justify-between mb-6">
            <div>
              <h2 className="text-xl font-bold font-heading text-maroon-deep flex items-center gap-2">
                <Gift className="w-5 h-5 text-indigo-700" /> Gifts &amp; Seer Varisai Register
              </h2>
              <p className="text-sm text-ink-secondary">
                Total Items: <strong>{summary.totalGiftItems || 0}</strong> • Estimated Value (kept strictly separate from cash/UPI):{' '}
                <strong>{formatINR(summary.estimatedGiftValuePaise || 0)}</strong>
              </p>
            </div>
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                setEntryTab('gifts_only');
                setEntryOpen(true);
              }}
            >
              <PlusCircle className="w-4 h-4" /> Record Gift
            </Button>
          </div>

          <div className="space-y-4">
            {giftContributions.map((c) => (
              <div key={c.contributionId} className="p-5 rounded-2xl border border-ivory-border bg-ivory-warm/40 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <p className="font-bold text-ink-primary">
                    #{c.serialNumber} • {c.guestName} <span className="text-ink-secondary font-normal">({c.nativePlace})</span>
                  </p>
                  <div className="flex flex-wrap gap-2 mt-2">
                    {(c.gifts || []).map((g, i) => (
                      <Badge key={i} variant="lavender">
                        {g.name} ({g.category}) × {g.quantity} {g.unit}
                        {g.estimatedValuePaise > 0 ? ` • Est. ${formatINR(g.estimatedValuePaise)}` : ''}
                      </Badge>
                    ))}
                  </div>
                </div>
                <span className="font-mono text-xs text-ink-secondary">{c.receiptNumber}</span>
              </div>
            ))}
            {giftContributions.length === 0 && (
              <p className="text-center text-ink-secondary py-10">No gifts or Seer Varisai recorded for this event yet.</p>
            )}
          </div>
        </Card>
      )}

      {/* SECTION: EXPENSES */}
      {activeSection === 'expenses' && (
        <Card>
          <div className="flex items-center justify-between mb-6">
            <div>
              <h2 className="text-xl font-bold font-heading text-maroon-deep flex items-center gap-2">
                <ReceiptIndianRupee className="w-5 h-5 text-sky-700" /> Sponsored Function Expenses
              </h2>
              <p className="text-sm text-ink-secondary">
                Total Sponsored: <strong className="tabular-nums">{formatINR(summary.sponsoredExpensesPaise || 0)}</strong>
              </p>
            </div>
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                setEntryTab('expense_sponsorship');
                setEntryOpen(true);
              }}
            >
              <PlusCircle className="w-4 h-4" /> Add Expense Sponsorship
            </Button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-ivory-warm border-y border-ivory-border text-xs font-bold uppercase text-ink-secondary">
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4">Sponsor</th>
                  <th className="py-3 px-4">Paid To</th>
                  <th className="py-3 px-4">Vendor</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ivory-border text-sm">
                {expenses.map((ex) => (
                  <tr key={ex.expenseId} className="h-14">
                    <td className="px-4 font-semibold">{ex.category}</td>
                    <td className="px-4">{ex.sponsorName} ({ex.nativePlace})</td>
                    <td className="px-4"><Badge variant={ex.paymentRecipient === 'vendor' ? 'blue' : 'warning'}>{ex.paymentRecipient === 'vendor' ? 'Direct to Vendor' : 'Received by Host'}</Badge></td>
                    <td className="px-4 text-ink-secondary">{ex.vendorName || '—'}</td>
                    <td className="px-4 text-right font-bold tabular-nums">{formatINR(ex.amountPaise)}</td>
                  </tr>
                ))}
                {expenses.length === 0 && (
                  <tr><td colSpan={5} className="py-10 text-center text-ink-secondary">No sponsored expenses recorded yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* SECTION: QR CODES (TYPE A WEBSITE QR + TYPE B DYNAMIC UPI QR MONITOR) */}
      {activeSection === 'qr' && (
        <div className="grid lg:grid-cols-2 gap-6">
          <Card className="space-y-4">
            <h2 className="text-xl font-bold font-heading text-maroon-deep">QR Type A — Event Website QR</h2>
            <p className="text-sm text-ink-secondary">
              Printed on entrance standees and invitations. Opens the mobile-first zero-app guest contribution webpage.
            </p>
            {detail?.qrDataUrl && (
              <div className="flex justify-center py-3">
                <img src={detail.qrDataUrl} alt="Event Website QR" className="w-56 h-56 rounded-2xl border-2 border-gold-premium/40 p-2 bg-white" />
              </div>
            )}
            <Button variant="primary" className="w-full" onClick={() => setQrOpen(true)}>
              <QrCode className="w-4 h-4" /> Open Poster, PNG &amp; Full-Screen Display
            </Button>
          </Card>

          <Card className="space-y-4">
            <h2 className="text-xl font-bold font-heading text-maroon-deep">QR Type B — Dynamic UPI QRs (Kiosk)</h2>
            <p className="text-sm text-ink-secondary">
              Single-use fixed-amount Razorpay UPI QRs generated per kiosk session with {event?.dynamicQrValiditySeconds || 300}s validity.
            </p>
            <div className="space-y-2.5 max-h-80 overflow-y-auto">
              {(detail?.dynamicQRCodes || []).map((q) => (
                <div key={q.razorpayQrId} className="p-3.5 rounded-xl bg-ivory-warm border border-ivory-border flex items-center justify-between text-sm">
                  <div>
                    <p className="font-bold text-ink-primary">{q.guestName} ({q.nativePlace})</p>
                    <p className="text-xs font-mono text-ink-secondary">{q.razorpayQrId} • {formatINR(q.amountPaise)}</p>
                  </div>
                  <StatusBadge status={q.status} />
                </div>
              ))}
              {(detail?.dynamicQRCodes || []).length === 0 && (
                <p className="text-sm text-ink-secondary text-center py-10">
                  No dynamic kiosk UPI QRs generated yet for this event. Launch a Smart Moi Kiosk to test!
                </p>
              )}
            </div>
          </Card>
        </div>
      )}

      {/* SECTION: SETTLEMENTS — Production payout, ₹ service charge & 60:40 commission workflow */}
      {activeSection === 'settlements' && isOwner && (
        <div className="space-y-6">
          <SettlementPanel eventId={eventId} organizationId={activeOrgId} viewerRole="owner" onEventClosed={() => window.location.reload()} />
        </div>
      )}

      {/* SECTION: SETTLEMENTS (RAZORPAY ROUTE) */}
      {activeSection === 'settlements' && settlement && (
        <div className="space-y-6">
          <Card>
            <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-ivory-border">
              <div>
                <h2 className="text-xl font-bold font-heading text-maroon-deep flex items-center gap-2">
                  <Landmark className="w-5 h-5 text-maroon-primary" /> Event-Wise Razorpay Route Settlement
                </h2>
                <p className="text-xs text-ink-secondary mt-1">{settlement.targetScheduleNote}</p>
              </div>
              <Button variant="outline" size="sm" onClick={handleReconcile} disabled={acting}>
                <RotateCcw className="w-4 h-4" /> Reconcile with Razorpay API
              </Button>
            </div>

            <div className="grid sm:grid-cols-3 lg:grid-cols-6 gap-4 py-6 tabular-nums">
              <div className="p-4 rounded-xl bg-ivory-warm">
                <p className="text-xs text-ink-secondary">Gross Verified UPI</p>
                <p className="text-lg font-extrabold mt-1">{formatINR(settlement.breakdown?.grossOnlinePaise)}</p>
              </div>
              <div className="p-4 rounded-xl bg-ivory-warm">
                <p className="text-xs text-ink-secondary">Refunds</p>
                <p className="text-lg font-extrabold text-status-error mt-1">-{formatINR(settlement.breakdown?.refundPaise)}</p>
              </div>
              <div className="p-4 rounded-xl bg-ivory-warm">
                <p className="text-xs text-ink-secondary">Gateway Charges</p>
                <p className="text-lg font-extrabold mt-1">-{formatINR(settlement.breakdown?.gatewayChargesPaise)}</p>
              </div>
              <div className="p-4 rounded-xl bg-ivory-warm">
                <p className="text-xs text-ink-secondary">Platform Commission</p>
                <p className="text-lg font-extrabold mt-1">-{formatINR(settlement.breakdown?.platformCommissionPaise)}</p>
              </div>
              <div className="p-4 rounded-xl bg-ivory-warm">
                <p className="text-xs text-ink-secondary">GST / Taxes</p>
                <p className="text-lg font-extrabold mt-1">-{formatINR(settlement.breakdown?.applicableTaxesPaise)}</p>
              </div>
              <div className="p-4 rounded-xl bg-pastel-green border border-green-200">
                <p className="text-xs font-bold text-status-success">Net Bank Settlement</p>
                <p className="text-lg font-extrabold text-status-success mt-1">{formatINR(settlement.breakdown?.netSettlementPaise)}</p>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-ivory-main border border-ivory-border flex flex-wrap items-center justify-between gap-4 text-sm">
              <div>
                <p className="text-xs font-bold uppercase text-ink-secondary">Mapped Verified Beneficiary {settlement.beneficiaryLocked && '🔒 Locked'}</p>
                <p className="font-bold text-ink-primary mt-0.5">
                  {settlement.beneficiary
                    ? `${settlement.beneficiary.accountHolderName} • ${settlement.beneficiary.maskedAccountNumber} (${settlement.beneficiary.ifscCode}) • Linked ID: ${settlement.beneficiary.razorpayLinkedAccountId || 'Pending Route Approval'}`
                    : 'No beneficiary linked'}
                </p>
              </div>
              <p className="text-xs text-ink-secondary">
                Excluded (Cash + External UPI + Gift Est.): <strong>{formatINR((settlement.excludedFromOnlineSettlement?.cashPaise || 0) + (settlement.excludedFromOnlineSettlement?.externalUpiPaise || 0))}</strong>
              </p>
            </div>
          </Card>
        </div>
      )}

      {/* SECTION: A4 PDF, EXCEL & CSV REPORTS */}
      {activeSection === 'reports' && (
        <div className="grid md:grid-cols-2 gap-6">
          <Card className="space-y-4">
            <h2 className="text-xl font-bold font-heading text-maroon-deep">A4 Printable Moi PDF Reports</h2>
            <p className="text-sm text-ink-secondary">
              Server-side A4 PDF generation with repeated table headers, page numbers, embedded Indic fonts (Tamil + English), and separated monetary &amp; gift totals.
            </p>
            <div className="grid sm:grid-cols-2 gap-3 pt-2">
              <Button variant="primary" size="sm" onClick={() => handleDownload('pdf', 'traditional', 'ta')}>
                <FileDown className="w-4 h-4" /> Tamil Traditional Moi PDF
              </Button>
              <Button variant="gold" size="sm" onClick={() => handleDownload('pdf', 'detailed', 'bilingual')}>
                <FileDown className="w-4 h-4" /> Bilingual Detailed PDF
              </Button>
              <Button variant="outline" size="sm" onClick={() => handleDownload('pdf', 'detailed', 'en')}>
                <FileDown className="w-4 h-4" /> English Detailed PDF
              </Button>
              <Button variant="outline" size="sm" onClick={() => handleDownload('pdf', 'cash_only', 'en')}>
                <FileDown className="w-4 h-4" /> Cash-Only PDF
              </Button>
              <Button variant="outline" size="sm" onClick={() => handleDownload('pdf', 'upi_only', 'en')}>
                <FileDown className="w-4 h-4" /> UPI-Only PDF
              </Button>
              <Button variant="outline" size="sm" onClick={() => handleDownload('pdf', 'gifts_only', 'bilingual')}>
                <FileDown className="w-4 h-4" /> Gifts &amp; Seer PDF
              </Button>
            </div>
          </Card>

          <Card className="space-y-4">
            <h2 className="text-xl font-bold font-heading text-maroon-deep">Excel Workbooks &amp; Thermal Print History</h2>
            <p className="text-sm text-ink-secondary">
              Multi-sheet ExcelJS workbook containing Summary, Contributions, Gifts, Sponsored Expenses, and Settlements tabs.
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <Button variant="success" size="sm" onClick={() => handleDownload('excel')}>
                <FileSpreadsheet className="w-4 h-4" /> Download Excel (.xlsx)
              </Button>
              <Button variant="outline" size="sm" onClick={() => handleDownload('csv')}>
                <FileDown className="w-4 h-4" /> Download UTF-8 CSV
              </Button>
            </div>

            <div className="pt-4 border-t border-ivory-border">
              <h3 className="font-bold text-sm text-maroon-deep mb-2">Recent Print Jobs ({printJobs.length})</h3>
              <div className="space-y-2 max-h-48 overflow-y-auto text-xs">
                {printJobs.slice(0, 6).map((j) => (
                  <div key={j.jobId} className="flex items-center justify-between p-2.5 rounded-lg bg-ivory-warm">
                    <span className="font-mono">{j.receiptNumber} {j.isDuplicate && '(DUP)'}</span>
                    <StatusBadge status={j.status} />
                  </div>
                ))}
                {printJobs.length === 0 && <p className="text-ink-secondary">No print jobs queued yet.</p>}
              </div>
            </div>
          </Card>
        </div>
      )}

      {/* Modals */}
      <QRPosterModal open={qrOpen} onClose={() => setQrOpen(false)} event={event} organization={activeOrganization} />
      <ManualEntryModal
        open={entryOpen}
        onClose={() => setEntryOpen(false)}
        events={event ? [event] : []}
        defaultEventId={eventId}
        defaultTab={entryTab}
        onSuccess={loadAll}
      />
      <ReceiptModal
        open={Boolean(receiptTarget)}
        onClose={() => setReceiptTarget(null)}
        contribution={receiptTarget}
        event={event}
        organization={activeOrganization}
      />
      <ConfirmDialog
        open={endOpen}
        onClose={() => setEndOpen(false)}
        onConfirm={() => handleLifecycle('end')}
        title={`End "${event?.eventName}" Permanently?`}
        description="This atomically stops new Razorpay payment orders, closes active unpaid dynamic UPI QRs, disables new counter entries, and preserves historical records permanently."
        confirmLabel="End Event & Deactivate QR"
        loading={acting}
      />

      {/* Audited Adjustment Modal */}
      <Modal
        open={Boolean(adjustTarget)}
        onClose={() => setAdjustTarget(null)}
        title={`Record Financial Adjustment — Serial #${adjustTarget?.serialNumber}`}
        subtitle="Verified transactions are immutable; adjustments append an audited delta entry."
        maxWidth="max-w-md"
      >
        <form onSubmit={handleRecordAdjustment} className="space-y-4">
          <Input
            label="Cash Correction Delta (₹, e.g. +500 or -200)"
            type="number"
            value={adjForm.cashDeltaRupees}
            onChange={(e) => setAdjForm({ ...adjForm, cashDeltaRupees: e.target.value })}
            required
          />
          <Input
            label="Mandatory Audit Reason"
            placeholder="e.g. Counter cash recount correction verified by host"
            value={adjForm.reason}
            onChange={(e) => setAdjForm({ ...adjForm, reason: e.target.value })}
            required
          />
          <div className="flex justify-end gap-3 pt-2">
            <Button variant="outline" size="sm" onClick={() => setAdjustTarget(null)}>Cancel</Button>
            <Button type="submit" variant="primary" size="sm" disabled={acting}>
              <ShieldAlert className="w-4 h-4" /> Save Audited Adjustment
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
