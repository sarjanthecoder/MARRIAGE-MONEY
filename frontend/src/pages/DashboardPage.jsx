import React, { useEffect, useState, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  CalendarDays,
  MapPin,
  ArrowRight,
  Zap,
  CalendarPlus,
  MonitorSmartphone,
  QrCode,
  Printer,
  IndianRupee,
  Gift,
  ReceiptText,
  Clock,
  CheckCircle2,
  XCircle,
  CalendarClock,
  Coins,
  FileDown,
  TrendingUp,
} from 'lucide-react';
import { Card, Button, Skeleton, StatusBadge } from '../components/ui/index.jsx';
import { MandapamSkylineArt } from '../components/brand/MandapamSkylineArt.jsx';
import { KalashBannerArt } from '../components/brand/KalashBannerArt.jsx';
import { CollectionDonutChart } from '../components/dashboard/CollectionDonutChart.jsx';
import { MonthlyTrendChart } from '../components/dashboard/MonthlyTrendChart.jsx';
import { QRPosterModal } from '../components/shared/QRPosterModal.jsx';
import { ManualEntryModal } from '../components/shared/ManualEntryModal.jsx';
import { useAuth } from '../contexts/AuthContext.jsx';
import { useTranslation } from '../i18n/index.jsx';
import { useToast } from '../contexts/ToastContext.jsx';
import { apiRequest, downloadApiFile } from '../lib/api.js';
import { formatINR, formatDateIN, formatIndianNumber } from '../lib/format.js';

export default function DashboardPage() {
  const { activeOrgId, activeOrganization, activeBranchId } = useAuth();
  const { t } = useTranslation();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [entryModalOpen, setEntryModalOpen] = useState(false);
  const [entryDefaultTab, setEntryDefaultTab] = useState('cash_only');
  const [eventSearchText, setEventSearchText] = useState('');
  const [eventSearchDate, setEventSearchDate] = useState('');

  const loadDashboard = useCallback(async () => {
    if (!activeOrgId) return;
    setLoading(true);
    try {
      const qs = activeBranchId ? `?branchId=${encodeURIComponent(activeBranchId)}` : '';
      const res = await apiRequest(`/organizations/${activeOrgId}/dashboard${qs}`);
      setData(res);
    } catch (err) {
      toast({ title: 'Could not load dashboard', description: err.message, variant: 'error' });
    } finally {
      setLoading(false);
    }
  }, [activeOrgId, activeBranchId, toast]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const handleQuickDownloadReport = async () => {
    const ev = data?.currentEvent;
    if (!ev) {
      navigate('/reports');
      return;
    }
    try {
      await downloadApiFile(
        `/reports/pdf/${ev.eventId}?organizationId=${activeOrgId}&type=detailed&lang=bilingual`,
        `${ev.eventId}_bilingual_report.pdf`
      );
      toast({ title: 'Bilingual A4 PDF Downloaded', variant: 'success' });
    } catch (err) {
      toast({ title: 'Report download failed', description: err.message, variant: 'error' });
    }
  };

  if (loading && !data) {
    return (
      <div className="space-y-8">
        <Skeleton className="h-20 w-full" />
        <div className="grid lg:grid-cols-12 gap-6">
          <Skeleton className="lg:col-span-5 h-52" />
          <Skeleton className="lg:col-span-7 h-52" />
        </div>
        <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-6">
          {[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-36" />)}
        </div>
      </div>
    );
  }

  const kpis = data?.kpis || {};
  const currentEvent = data?.currentEvent;
  const recentEvents = data?.recentEvents || [];
  const org = data?.organization || activeOrganization;

  const focusEventSummary = currentEvent?.summary || {
    totalCashPaise: kpis.confirmedCashPaise || 0,
    totalVerifiedUpiPaise: kpis.verifiedUpiPaise || 0,
    totalExternalUpiPaise: kpis.externalUpiPaise || 0,
    estimatedGiftValuePaise: kpis.estimatedGiftValuePaise || 0,
    totalGiftItems: kpis.totalGiftItems || 0,
  };

  return (
    <div className="space-y-8 pb-10">
      {/* 1. Welcome Header Banner with Delicate Golden Mandapam Skyline Illustration */}
      <div className="relative flex flex-col md:flex-row md:items-center justify-between gap-4 pt-1">
        <div className="z-10">
          <h1 className="text-[30px] md:text-[36px] font-extrabold font-heading text-maroon-deep leading-tight">
            {t('welcomeBack')}, {org?.mandapamName || 'Mandapam'}!
          </h1>
          <p className="text-[15px] md:text-base text-ink-secondary mt-1.5 max-w-2xl">
            {t('dashboardSubtitle')}
          </p>
        </div>
        <MandapamSkylineArt className="hidden md:block w-[320px] h-[94px] shrink-0" />
      </div>

      {/* 2. Top Asymmetric Hero Row: Maroon Today's Event Banner + Pastel Quick Actions */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Royal Maroon Featured Event Banner */}
        <div className="xl:col-span-5 relative overflow-hidden rounded-card bg-gradient-to-br from-maroon-sidebar via-maroon-primary to-maroon-deep text-white p-7 shadow-banner flex flex-col justify-between min-h-[228px]">
          <div className="relative z-10 max-w-[68%] space-y-3">
            <span className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-gold-yellow text-maroon-deep text-xs font-extrabold tracking-wide">
              <CalendarDays className="w-3.5 h-3.5" />
              {currentEvent?.status === 'active' ? "Today's Live Event" : 'Featured Event'}
            </span>

            <h2 className="text-[24px] md:text-[26px] font-bold font-heading leading-snug text-white">
              {currentEvent ? currentEvent.eventName : 'Ready for Your Next Function'}
            </h2>

            {currentEvent ? (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-gold-soft/90">
                <span className="inline-flex items-center gap-1.5">
                  <CalendarDays className="w-4 h-4 text-gold-yellow" />
                  {formatDateIN(currentEvent.eventDate)}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-gold-yellow" />
                  {currentEvent.hallName || 'Main Hall'}
                </span>
              </div>
            ) : (
              <p className="text-sm text-gold-soft/80">Create an event to generate your unique Website QR and Kiosk.</p>
            )}

            <div className="pt-2">
              {currentEvent ? (
                <Link to={`/events/${currentEvent.eventId}`}>
                  <Button variant="ivory" size="sm" className="rounded-full px-5">
                    View Live Event <ArrowRight className="w-4 h-4" />
                  </Button>
                </Link>
              ) : (
                <Link to="/events/create">
                  <Button variant="gold" size="sm" className="rounded-full px-5">
                    Create First Event <ArrowRight className="w-4 h-4" />
                  </Button>
                </Link>
              )}
            </div>
          </div>

          {/* Purnakumbha Kalash Cultural Illustration */}
          <KalashBannerArt className="absolute right-1 bottom-0 w-44 h-40 opacity-95" />
        </div>

        {/* Quick Actions Card (Reference Pastel Functional Tiles + All 8 Required Working Actions) */}
        <Card className="xl:col-span-7 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-5">
            <h3 className="text-xl font-bold font-heading text-maroon-deep flex items-center gap-2">
              <Zap className="w-5 h-5 text-gold-amber fill-gold-yellow" />
              {t('quickActions.title')}
            </h3>
            <span className="text-xs font-medium text-ink-secondary">All actions live &amp; connected</span>
          </div>

          {/* Primary 4 Pastel Reference Tiles */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <button
              type="button"
              onClick={() => navigate('/events/create')}
              className="group rounded-2xl bg-pastel-peach hover:brightness-95 border border-rose-200/70 p-4 flex flex-col items-center justify-center text-center gap-2.5 transition"
            >
              <div className="w-11 h-11 rounded-xl bg-white/80 text-maroon-primary flex items-center justify-center shadow-xs group-hover:scale-105 transition">
                <CalendarPlus className="w-5 h-5" />
              </div>
              <span className="text-sm font-bold text-ink-primary leading-tight">
                {t('quickActions.createEvent')}
              </span>
            </button>

            <button
              type="button"
              onClick={() => navigate('/kiosks')}
              className="group rounded-2xl bg-pastel-cream hover:brightness-95 border border-amber-200/70 p-4 flex flex-col items-center justify-center text-center gap-2.5 transition"
            >
              <div className="w-11 h-11 rounded-xl bg-white/80 text-amber-800 flex items-center justify-center shadow-xs group-hover:scale-105 transition">
                <MonitorSmartphone className="w-5 h-5" />
              </div>
              <span className="text-sm font-bold text-ink-primary leading-tight">
                {t('quickActions.openKiosk')}
              </span>
            </button>

            <button
              type="button"
              onClick={() => (currentEvent ? setQrModalOpen(true) : navigate('/events'))}
              className="group rounded-2xl bg-pastel-lavender hover:brightness-95 border border-indigo-200/70 p-4 flex flex-col items-center justify-center text-center gap-2.5 transition"
            >
              <div className="w-11 h-11 rounded-xl bg-white/80 text-indigo-700 flex items-center justify-center shadow-xs group-hover:scale-105 transition">
                <QrCode className="w-5 h-5" />
              </div>
              <span className="text-sm font-bold text-ink-primary leading-tight">
                {t('quickActions.generateQr')}
              </span>
            </button>

            <button
              type="button"
              onClick={() => navigate(currentEvent ? `/events/${currentEvent.eventId}/contributions` : '/contributions')}
              className="group rounded-2xl bg-pastel-green hover:brightness-95 border border-green-200/70 p-4 flex flex-col items-center justify-center text-center gap-2.5 transition"
            >
              <div className="w-11 h-11 rounded-xl bg-white/80 text-status-success flex items-center justify-center shadow-xs group-hover:scale-105 transition">
                <Printer className="w-5 h-5" />
              </div>
              <span className="text-sm font-bold text-ink-primary leading-tight">
                {t('quickActions.printReceipt')}
              </span>
            </button>
          </div>

          {/* Secondary 4 Working Quick Action Pills (Record Moi, Add Gift, Add Expense, Download Report) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4 pt-4 border-t border-ivory-border">
            <Button
              variant="outline"
              size="sm"
              className="w-full text-xs"
              onClick={() => {
                setEntryDefaultTab('cash_only');
                setEntryModalOpen(true);
              }}
            >
              <Coins className="w-4 h-4 text-maroon-primary" /> {t('quickActions.recordMoi')}
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="w-full text-xs"
              onClick={() => {
                setEntryDefaultTab('gifts_only');
                setEntryModalOpen(true);
              }}
            >
              <Gift className="w-4 h-4 text-indigo-700" /> {t('quickActions.addGift')}
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="w-full text-xs"
              onClick={() => {
                setEntryDefaultTab('expense_sponsorship');
                setEntryModalOpen(true);
              }}
            >
              <ReceiptText className="w-4 h-4 text-sky-700" /> {t('quickActions.addExpense')}
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="w-full text-xs"
              onClick={handleQuickDownloadReport}
            >
              <FileDown className="w-4 h-4 text-status-success" /> {t('quickActions.downloadReport')}
            </Button>
          </div>
        </Card>
      </div>

      {/* 3. Four Enterprise KPI Cards (Money Strictly Separated from Gift Estimates!) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-6">
        <Card className="bg-gradient-to-br from-white to-pastel-cream/40">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-2xl bg-pastel-cream text-amber-700 flex items-center justify-center shrink-0">
              <CalendarDays className="w-6 h-6" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-ink-secondary">Total Events</p>
              <div className="flex items-baseline gap-2.5 mt-1">
                <span className="text-[32px] font-extrabold font-heading text-ink-primary tabular-nums leading-none">
                  {formatIndianNumber(kpis.totalEvents)}
                </span>
                <span className="inline-flex items-center gap-0.5 text-xs font-bold text-status-success bg-pastel-green px-2 py-0.5 rounded-full">
                  <TrendingUp className="w-3 h-3" /> {kpis.activeEvents || 0} live
                </span>
              </div>
              <p className="text-xs text-ink-secondary mt-2">
                {kpis.upcomingEvents || 0} upcoming • {kpis.completedEvents || 0} completed
              </p>
            </div>
          </div>
        </Card>

        <Card className="bg-gradient-to-br from-white to-pastel-peach/40">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-2xl bg-pastel-peach text-maroon-primary flex items-center justify-center shrink-0">
              <IndianRupee className="w-6 h-6" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-ink-secondary">Total Moi (Cash + UPI)</p>
              <div className="text-[28px] font-extrabold font-heading text-ink-primary tabular-nums leading-tight mt-1">
                {formatINR(kpis.totalMonetaryContributionsPaise)}
              </div>
              <p className="text-xs text-ink-secondary mt-2 tabular-nums">
                Cash: {formatINR(kpis.confirmedCashPaise)} • UPI: {formatINR(kpis.verifiedUpiPaise)}
              </p>
            </div>
          </div>
        </Card>

        <Card className="bg-gradient-to-br from-white to-pastel-lavender/40">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-2xl bg-pastel-lavender text-indigo-700 flex items-center justify-center shrink-0">
              <Gift className="w-6 h-6" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-ink-secondary">Gifts &amp; Seer Varisai</p>
              <div className="text-[30px] font-extrabold font-heading text-ink-primary tabular-nums leading-tight mt-1">
                {formatIndianNumber(kpis.totalGiftItems)} <span className="text-base font-bold text-ink-secondary">Items</span>
              </div>
              <p className="text-xs text-ink-secondary mt-2 tabular-nums">
                Est. value (separate): {formatINR(kpis.estimatedGiftValuePaise)}
              </p>
            </div>
          </div>
        </Card>

        <Card className="bg-gradient-to-br from-white to-pastel-blue/40">
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-2xl bg-pastel-blue text-sky-700 flex items-center justify-center shrink-0">
              <ReceiptText className="w-6 h-6" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-ink-secondary">Sponsored Expenses</p>
              <div className="text-[28px] font-extrabold font-heading text-ink-primary tabular-nums leading-tight mt-1">
                {formatINR(kpis.sponsoredExpensesPaise)}
              </div>
              <p className="text-xs text-ink-secondary mt-2">Host &amp; direct vendor sponsorships</p>
            </div>
          </div>
        </Card>
      </div>

      {/* 4. Middle Row: Recent Events Financial Table + Collection Overview Donut */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <Card className="xl:col-span-7" padded={false}>
          <div className="px-7 pt-7 pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <CalendarDays className="w-5 h-5 text-maroon-primary" />
              <div>
                <h3 className="text-[20px] font-bold font-heading text-maroon-deep">Recent Events</h3>
                <p className="text-xs text-ink-secondary">Click any event to open its Dashboard, Total Earnings &amp; Paid Members</p>
              </div>
            </div>
            <Link to="/events" className="text-sm font-bold text-maroon-primary hover:underline inline-flex items-center gap-1 shrink-0">
              View All <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="px-7 pb-4 flex flex-wrap items-center gap-2.5">
            <input
              type="text"
              value={eventSearchText}
              onChange={(e) => setEventSearchText(e.target.value)}
              placeholder="Search by event name or S.NO..."
              className="flex-1 min-w-[180px] h-9 px-3.5 rounded-xl border border-ivory-border bg-ivory-main text-xs focus:bg-white focus:outline-none focus:border-maroon-primary"
            />
            <input
              type="date"
              value={eventSearchDate}
              onChange={(e) => setEventSearchDate(e.target.value)}
              className="h-9 px-3 rounded-xl border border-ivory-border bg-white text-xs text-ink-primary"
              aria-label="Filter recent events by date"
            />
            {(eventSearchText || eventSearchDate) && (
              <button
                type="button"
                onClick={() => { setEventSearchText(''); setEventSearchDate(''); }}
                className="text-xs font-bold text-maroon-primary hover:underline"
              >
                Clear
              </button>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-ivory-warm border-y border-ivory-border text-xs font-bold uppercase tracking-wider text-ink-secondary">
                  <th className="py-3.5 pl-7 pr-3">S.No</th>
                  <th className="py-3.5 px-3">Event / Function</th>
                  <th className="py-3.5 px-3">Date</th>
                  <th className="py-3.5 px-3 text-right">Total Earnings</th>
                  <th className="py-3.5 pl-3 pr-7 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ivory-border text-[14.5px]">
                {recentEvents
                  .filter((ev) => {
                    const matchName =
                      !eventSearchText.trim() ||
                      String(ev.eventName || '').toLowerCase().includes(eventSearchText.toLowerCase()) ||
                      String(ev.eventSerialNo || '') === eventSearchText.trim();
                    const matchDate =
                      !eventSearchDate || String(ev.eventDate || '').slice(0, 10) === eventSearchDate;
                    return matchName && matchDate;
                  })
                  .slice(0, 6)
                  .map((ev, idx) => (
                  <tr
                    key={ev.eventId}
                    onClick={() => navigate(`/events/${ev.eventId}`)}
                    className="h-16 hover:bg-ivory-warm/60 cursor-pointer transition"
                  >
                    <td className="pl-7 pr-3 font-mono font-extrabold text-maroon-primary">
                      #{ev.eventSerialNo || recentEvents.length - idx}
                    </td>
                    <td className="px-3 font-semibold text-ink-primary">
                      <div>{ev.eventName}</div>
                      <div className="text-xs text-ink-secondary font-normal">
                        {ev.eventCategory} • {ev.summary?.totalContributionEntries || 0} paid members
                      </div>
                    </td>
                    <td className="px-3 text-ink-secondary whitespace-nowrap">{formatDateIN(ev.eventDate)}</td>
                    <td className="px-3 text-right font-bold text-status-success tabular-nums whitespace-nowrap">
                      {formatINR(ev.summary?.totalMoneyPaise || 0)}
                    </td>
                    <td className="pl-3 pr-7 text-right whitespace-nowrap">
                      <StatusBadge status={ev.status} />
                    </td>
                  </tr>
                ))}
                {recentEvents.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-sm text-ink-secondary">
                      No events created yet. Click "Create New Event" above to begin.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>

        <Card className="xl:col-span-5 flex flex-col justify-between">
          <div className="flex items-start justify-between gap-3 mb-5">
            <div>
              <h3 className="text-[20px] font-bold font-heading text-maroon-deep">Collection Overview</h3>
              <p className="text-xs text-ink-secondary mt-0.5">
                {currentEvent ? currentEvent.eventName : 'All Mandapam Events'} • Guest Contributions (Not Hall Revenue)
              </p>
            </div>
            {currentEvent && (
              <Link
                to={`/events/${currentEvent.eventId}`}
                className="text-sm font-bold text-maroon-primary hover:underline inline-flex items-center gap-1 shrink-0"
              >
                View Details <ArrowRight className="w-4 h-4" />
              </Link>
            )}
          </div>

          <CollectionDonutChart
            verifiedUpiPaise={focusEventSummary.totalVerifiedUpiPaise}
            cashPaise={focusEventSummary.totalCashPaise}
            externalUpiPaise={focusEventSummary.totalExternalUpiPaise}
            estimatedGiftValuePaise={focusEventSummary.estimatedGiftValuePaise}
            totalGiftItems={focusEventSummary.totalGiftItems}
          />
        </Card>
      </div>

      {/* 5. Bottom 3-Column Analytics Row: Monthly Trend + Event Status Summary + Settlement Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card>
          <div className="flex items-center justify-between mb-5">
            <h3 className="text-[19px] font-bold font-heading text-maroon-deep">Monthly Collection Trend</h3>
            <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-ivory-warm border border-ivory-border text-ink-secondary">
              Last 6 Months
            </span>
          </div>
          <MonthlyTrendChart data={data?.monthlyTrend || []} />
        </Card>

        <Card>
          <h3 className="text-[19px] font-bold font-heading text-maroon-deep mb-5">Event Status Summary</h3>
          <div className="grid grid-cols-2 gap-4">
            <div className="rounded-2xl bg-pastel-green/70 border border-green-200/70 p-4">
              <div className="flex items-center gap-2 text-status-success mb-1.5">
                <CalendarDays className="w-4 h-4" />
                <span className="text-xs font-bold">Active Events</span>
              </div>
              <div className="text-3xl font-extrabold font-heading text-ink-primary tabular-nums">
                {kpis.activeEvents || 0}
              </div>
            </div>

            <div className="rounded-2xl bg-pastel-lavender/70 border border-indigo-200/70 p-4">
              <div className="flex items-center gap-2 text-indigo-700 mb-1.5">
                <CalendarClock className="w-4 h-4" />
                <span className="text-xs font-bold">Upcoming</span>
              </div>
              <div className="text-3xl font-extrabold font-heading text-ink-primary tabular-nums">
                {kpis.upcomingEvents || 0}
              </div>
            </div>

            <div className="rounded-2xl bg-pastel-cream/80 border border-amber-200/70 p-4">
              <div className="flex items-center gap-2 text-amber-800 mb-1.5">
                <CheckCircle2 className="w-4 h-4" />
                <span className="text-xs font-bold">Completed</span>
              </div>
              <div className="text-3xl font-extrabold font-heading text-ink-primary tabular-nums">
                {kpis.completedEvents || 0}
              </div>
            </div>

            <div className="rounded-2xl bg-pastel-peach/80 border border-rose-200/70 p-4">
              <div className="flex items-center gap-2 text-status-error mb-1.5">
                <XCircle className="w-4 h-4" />
                <span className="text-xs font-bold">Cancelled</span>
              </div>
              <div className="text-3xl font-extrabold font-heading text-ink-primary tabular-nums">
                {kpis.cancelledEvents || 0}
              </div>
            </div>
          </div>
        </Card>

        <Card className="flex flex-col justify-between">
          <div className="flex items-center justify-between mb-5">
            <h3 className="text-[19px] font-bold font-heading text-maroon-deep">Settlement Summary</h3>
            <Link to="/settlements" className="text-sm font-bold text-maroon-primary hover:underline inline-flex items-center gap-1">
              View All <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-pastel-cream border border-gold-premium/30 flex items-center gap-4">
              <div className="w-11 h-11 rounded-xl bg-white text-amber-700 flex items-center justify-center shrink-0">
                <Clock className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-xl font-extrabold font-heading text-ink-primary tabular-nums">
                  {formatINR(kpis.pendingSettlementPaise)}
                </p>
                <p className="text-xs font-semibold text-ink-secondary">Pending Online Settlement (Razorpay Route)</p>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-pastel-green border border-green-200 flex items-center gap-4">
              <div className="w-11 h-11 rounded-xl bg-white text-status-success flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-xl font-extrabold font-heading text-ink-primary tabular-nums">
                  {formatINR(kpis.completedSettlementPaise)}
                </p>
                <p className="text-xs font-semibold text-ink-secondary">Completed Bank Settlements</p>
              </div>
            </div>
          </div>
        </Card>
      </div>

      {/* Modals wired directly to Quick Actions */}
      <QRPosterModal
        open={qrModalOpen}
        onClose={() => setQrModalOpen(false)}
        event={currentEvent}
        organization={org}
      />
      <ManualEntryModal
        open={entryModalOpen}
        onClose={() => setEntryModalOpen(false)}
        events={recentEvents}
        defaultEventId={currentEvent?.eventId}
        defaultTab={entryDefaultTab}
        onSuccess={loadDashboard}
      />
    </div>
  );
}
