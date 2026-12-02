import React, { useState, useEffect } from 'react';
import { NavLink, Outlet, useNavigate, Link } from 'react-router-dom';
import {
  LayoutDashboard,
  CalendarDays,
  Coins,
  Gift,
  ReceiptIndianRupee,
  BookOpen,
  MonitorSmartphone,
  Landmark,
  BarChart3,
  History,
  Users,
  CreditCard,
  Settings,
  HelpCircle,
  Search,
  Bell,
  Globe,
  ChevronDown,
  ChevronRight,
  PanelLeftClose,
  PanelLeftOpen,
  Menu,
  X,
  MapPin,
  LogOut,
  ShieldCheck,
  WifiOff,
  RefreshCw,
} from 'lucide-react';
import { MandapamLogo } from '../brand/MandapamLogo.jsx';
import { KuthuvilakkuArt } from '../brand/KuthuvilakkuArt.jsx';
import { MandalaWatermark } from '../wedding/WeddingArtwork.jsx';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { useTranslation } from '../../i18n/index.jsx';
import { SUPPORTED_LANGUAGES } from '../../config/constants.js';
import { apiRequest } from '../../lib/api.js';
import { useToast } from '../../contexts/ToastContext.jsx';

const NAV_ITEMS = [
  { to: '/dashboard', key: 'nav.dashboard', icon: LayoutDashboard },
  { to: '/events', key: 'nav.events', icon: CalendarDays, hasArrow: true },
  { to: '/contributions', key: 'nav.contributions', icon: Coins },
  { to: '/gifts', key: 'nav.gifts', icon: Gift },
  { to: '/expenses', key: 'nav.expenses', icon: ReceiptIndianRupee },
  { to: '/family-ledger', key: 'nav.familyLedger', icon: BookOpen },
  { to: '/kiosks', key: 'nav.kiosks', icon: MonitorSmartphone },
  { to: '/settlements', key: 'nav.settlements', icon: Landmark },
  { to: '/reports', key: 'nav.reports', icon: BarChart3 },
  { to: '/history', key: 'nav.history', icon: History },
  { to: '/staff', key: 'nav.staff', icon: Users },
  { to: '/billing', key: 'nav.billing', icon: CreditCard },
  { to: '/settings', key: 'nav.settings', icon: Settings },
  { to: '/support', key: 'nav.support', icon: HelpCircle },
];

export default function OwnerLayout() {
  const {
    user,
    activeOrganization,
    activeOrgId,
    organizations,
    setActiveOrgId,
    activeBranchId,
    setActiveBranchId,
    activeMembership,
    isSuperAdmin,
    isOnline,
    pendingOfflineCount,
    syncOfflineEntries,
    logout,
  } = useAuth();
  const { lang, setLang, t } = useTranslation();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [branches, setBranches] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState(null);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [syncing, setSyncing] = useState(false);

  useEffect(() => {
    if (!activeOrgId) return;
    apiRequest(`/organizations/${activeOrgId}`)
      .then((res) => setBranches(res.branches || []))
      .catch(() => {});
  }, [activeOrgId]);

  const handleGlobalSearch = async (e) => {
    const val = e.target.value;
    setSearchQuery(val);
    if (!val.trim() || val.trim().length < 2 || !activeOrgId) {
      setSearchResults(null);
      return;
    }
    try {
      const res = await apiRequest(`/organizations/${activeOrgId}/search?q=${encodeURIComponent(val.trim())}`);
      setSearchResults(res);
    } catch {
      setSearchResults(null);
    }
  };

  const handleManualSync = async () => {
    setSyncing(true);
    const res = await syncOfflineEntries();
    setSyncing(false);
    toast({
      title: `Offline Sync Complete`,
      description: `${res.synced} entry(ies) synced to server.`,
      variant: res.synced > 0 ? 'success' : 'info',
    });
  };

  const initials = (activeOrganization?.mandapamName || user?.name || 'MP')
    .split(' ')
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();

  const sidebarContent = (
    <div className="relative flex flex-col h-full wedding-sidebar-velvet text-white select-none overflow-hidden">
      <MandalaWatermark className="absolute -bottom-16 left-1/2 -translate-x-1/2 w-[300px] opacity-60" />
      {/* Brand Header */}
      <div className="relative z-10 pt-6 pb-4 px-4 flex flex-col items-center border-b border-[#E8B64A]/20">
        <Link to="/dashboard" className="focus:outline-none">
          <MandapamLogo collapsed={collapsed} light />
        </Link>
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          className="hidden lg:flex absolute top-4 right-3 p-1.5 rounded-lg text-gold-soft/70 hover:text-white hover:bg-white/10 transition"
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
        </button>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 overflow-y-auto px-3 py-2 space-y-1" aria-label="Mandapam Navigation">
        {NAV_ITEMS.map(({ to, key, icon: Icon, hasArrow }) => (
          <NavLink
            key={to}
            to={to}
            onClick={() => setMobileOpen(false)}
            className={({ isActive }) =>
              `group flex items-center gap-3.5 px-3.5 py-2.5 rounded-xl text-[15px] font-medium transition-all duration-150 ${
                isActive
                  ? 'bg-gradient-to-r from-gold-yellow to-[#F7C968] text-maroon-deep font-bold shadow-sm'
                  : 'text-ivory-warm/90 hover:bg-white/10 hover:text-white'
              } ${collapsed ? 'justify-center px-2' : ''}`
            }
            title={collapsed ? t(key) : undefined}
          >
            {({ isActive }) => (
              <>
                <Icon
                  className={`w-[19px] h-[19px] shrink-0 ${
                    isActive ? 'text-maroon-deep' : 'text-gold-soft/85 group-hover:text-gold-yellow'
                  }`}
                />
                {!collapsed && <span className="truncate flex-1">{t(key)}</span>}
                {!collapsed && hasArrow && (
                  <ChevronRight className={`w-4 h-4 ${isActive ? 'text-maroon-deep' : 'text-gold-soft/60'}`} />
                )}
              </>
            )}
          </NavLink>
        ))}

        {isSuperAdmin && (
          <NavLink
            to="/admin"
            className="mt-3 flex items-center gap-3.5 px-3.5 py-2.5 rounded-xl text-[14px] font-semibold bg-maroon-deep/70 border border-gold-yellow/35 text-gold-yellow hover:bg-maroon-deep transition"
          >
            <ShieldCheck className="w-[19px] h-[19px] shrink-0" />
            {!collapsed && <span className="truncate">Super Admin Portal</span>}
          </NavLink>
        )}
      </nav>

      {/* Traditional Kuthuvilakku Brass Oil Lamp + Lotus Footer */}
      <div className="border-t border-white/10 mt-auto">
        <KuthuvilakkuArt collapsed={collapsed} />
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-ivory-main flex">
      {/* Desktop Collapsible Royal Maroon Sidebar */}
      <aside
        className={`hidden lg:block shrink-0 sticky top-0 h-screen transition-all duration-200 z-30 shadow-xl ${
          collapsed ? 'w-[84px]' : 'w-[280px]'
        }`}
      >
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-[280px] h-full shadow-2xl">{sidebarContent}</div>
          <button
            type="button"
            className="flex-1 bg-black/50"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation menu"
          />
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Sticky 80px Warm Ivory Header with Restrained Zari Hairline */}
        <header className="sticky top-0 z-20 bg-[#FFFDF8]/95 backdrop-blur border-b border-[#E5D2AE] shadow-[0_2px_12px_rgba(92,3,19,0.05)]">
          <div className="silk-zari-strip w-full" />
          <div className="h-[76px] px-4 md:px-6 lg:px-10 flex items-center justify-between gap-4">
          {/* Left: Mobile trigger + Mandapam Identity + Branch selector */}
          <div className="flex items-center gap-3.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-xl border border-ivory-border text-maroon-primary hover:bg-ivory-warm"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-gold-soft to-gold-yellow/50 border border-gold-premium/30 flex items-center justify-center shrink-0">
              <MandapamLogo collapsed light={false} size="sm" />
            </div>

            <div className="min-w-0">
              <div className="flex items-center gap-2">
                {organizations.length > 1 ? (
                  <select
                    value={activeOrgId}
                    onChange={(e) => setActiveOrgId(e.target.value)}
                    className="font-heading font-bold text-[17px] text-ink-primary bg-transparent focus:outline-none cursor-pointer truncate max-w-[200px]"
                    aria-label="Switch Mandapam"
                  >
                    {organizations.map((o) => (
                      <option key={o.organizationId} value={o.organizationId}>
                        {o.mandapamName}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="font-heading font-bold text-[17px] text-ink-primary truncate">
                    {activeOrganization?.mandapamName || 'MandapamPro'}
                  </span>
                )}

                {branches.length > 1 && (
                  <select
                    value={activeBranchId}
                    onChange={(e) => setActiveBranchId(e.target.value)}
                    className="hidden xl:block text-xs font-medium text-maroon-primary bg-ivory-warm border border-ivory-border rounded-lg px-2 py-1"
                    aria-label="Select Branch"
                  >
                    <option value="">All Branches</option>
                    {branches.map((b) => (
                      <option key={b.branchId} value={b.branchId}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <div className="flex items-center gap-1 text-xs text-ink-secondary">
                <MapPin className="w-3.5 h-3.5 text-maroon-primary/70 shrink-0" />
                <span className="truncate">
                  {activeOrganization
                    ? `${activeOrganization.district}, ${activeOrganization.state}`
                    : 'Nationwide India SaaS'}
                </span>
              </div>
            </div>
          </div>

          {/* Center: Global Search */}
          <div className="hidden md:block flex-1 max-w-md relative">
            <Search className="w-4 h-4 text-ink-secondary absolute left-4 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={handleGlobalSearch}
              placeholder="Search by guest, event, receipt or mobile..."
              className="w-full h-11 pl-11 pr-4 rounded-full bg-ivory-main border border-ivory-border text-sm text-ink-primary placeholder:text-ink-secondary focus:outline-none focus:border-gold-premium focus:bg-white transition"
            />
            {searchResults && (
              <div className="absolute left-0 right-0 top-13 mt-2 bg-white border border-ivory-border rounded-2xl shadow-xl p-3 z-40 max-h-80 overflow-y-auto">
                <div className="flex items-center justify-between px-2 pb-2 border-b border-ivory-border">
                  <span className="text-xs font-bold uppercase tracking-wider text-ink-secondary">
                    Search Results
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setSearchResults(null);
                    }}
                    className="text-xs text-maroon-primary hover:underline"
                  >
                    Clear
                  </button>
                </div>
                {(searchResults.events || []).map((ev) => (
                  <button
                    key={ev.eventId}
                    type="button"
                    onClick={() => {
                      setSearchResults(null);
                      setSearchQuery('');
                      navigate(`/events/${ev.eventId}`);
                    }}
                    className="w-full text-left px-3 py-2 rounded-xl hover:bg-ivory-warm flex items-center justify-between text-sm"
                  >
                    <span className="font-semibold text-ink-primary">{ev.eventName}</span>
                    <span className="text-xs text-ink-secondary">{ev.eventId}</span>
                  </button>
                ))}
                {(searchResults.contributions || []).map((c) => (
                  <button
                    key={c.contributionId}
                    type="button"
                    onClick={() => {
                      setSearchResults(null);
                      setSearchQuery('');
                      navigate(`/events/${c.eventId}/contributions`);
                    }}
                    className="w-full text-left px-3 py-2 rounded-xl hover:bg-ivory-warm flex items-center justify-between text-sm"
                  >
                    <div>
                      <span className="font-semibold text-ink-primary">{c.guestName}</span>
                      <span className="text-xs text-ink-secondary ml-2">({c.nativePlace})</span>
                    </div>
                    <span className="text-xs font-mono text-maroon-primary">{c.receiptNumber}</span>
                  </button>
                ))}
                {searchResults.events?.length === 0 && searchResults.contributions?.length === 0 && (
                  <p className="text-sm text-ink-secondary text-center py-4">No matching events or receipts found.</p>
                )}
              </div>
            )}
          </div>

          {/* Right Controls: Offline Sync Pill, Notifications, Language, Profile */}
          <div className="flex items-center gap-2.5 shrink-0">
            {(!isOnline || pendingOfflineCount > 0) && (
              <button
                type="button"
                onClick={handleManualSync}
                disabled={!isOnline || syncing}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border ${
                  !isOnline
                    ? 'bg-red-50 text-status-error border-red-200'
                    : 'bg-gold-soft text-maroon-deep border-gold-premium/40'
                }`}
              >
                {!isOnline ? <WifiOff className="w-3.5 h-3.5" /> : <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />}
                <span>{!isOnline ? `Offline (${pendingOfflineCount})` : `Sync ${pendingOfflineCount}`}</span>
              </button>
            )}

            {/* Notifications */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((o) => !o)}
                className="relative p-2.5 rounded-full border border-ivory-border hover:bg-ivory-warm text-ink-primary transition"
                aria-label="Notifications"
              >
                <Bell className="w-4 h-4" />
                <span className="w-2 h-2 rounded-full bg-status-error absolute top-2 right-2" />
              </button>
              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 bg-white rounded-2xl border border-ivory-border shadow-xl p-4 z-40">
                  <div className="flex items-center justify-between pb-2 border-b border-ivory-border">
                    <span className="font-bold text-sm text-maroon-deep">Notifications</span>
                    <button type="button" onClick={() => setNotifOpen(false)} className="text-ink-secondary">
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="mt-3 space-y-2.5 text-sm">
                    <div className="p-2.5 rounded-xl bg-ivory-warm">
                      <p className="font-semibold text-ink-primary">Organization Status: {activeOrganization?.status?.toUpperCase()}</p>
                      <p className="text-xs text-ink-secondary mt-0.5">
                        {activeOrganization?.status === 'approved'
                          ? 'Your mandapam is verified for events & Razorpay Test Mode.'
                          : 'Pending Innovation Hacks approval for live online collection.'}
                      </p>
                    </div>
                    <div className="p-2.5 rounded-xl bg-pastel-green/70">
                      <p className="font-semibold text-status-success">Tamil & Bilingual A4 PDF Ready</p>
                      <p className="text-xs text-ink-secondary mt-0.5">Export traditional Moi books from any Event Reports tab.</p>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Language Selector */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setLangMenuOpen((o) => !o)}
                className="flex items-center gap-2 h-10 px-3.5 rounded-full border border-ivory-border bg-white hover:bg-ivory-warm text-sm font-medium text-ink-primary transition"
              >
                <Globe className="w-4 h-4 text-maroon-primary" />
                <span className="hidden sm:inline">
                  {SUPPORTED_LANGUAGES.find((l) => l.code === lang)?.nativeLabel || 'English'}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-ink-secondary" />
              </button>
              {langMenuOpen && (
                <div className="absolute right-0 mt-2 w-44 bg-white rounded-2xl border border-ivory-border shadow-xl py-1.5 z-40">
                  {SUPPORTED_LANGUAGES.map((item) => (
                    <button
                      key={item.code}
                      type="button"
                      onClick={() => {
                        setLang(item.code);
                        setLangMenuOpen(false);
                      }}
                      className={`w-full text-left px-4 py-2 text-sm flex items-center justify-between hover:bg-ivory-warm ${
                        lang === item.code ? 'font-bold text-maroon-primary bg-gold-soft/40' : 'text-ink-primary'
                      }`}
                    >
                      <span>{item.nativeLabel}</span>
                      <span className="text-xs text-ink-secondary">{item.label}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Owner Profile Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setProfileMenuOpen((o) => !o)}
                className="flex items-center gap-2.5 h-10 pl-1.5 pr-3 rounded-full border border-ivory-border bg-white hover:bg-ivory-warm transition"
              >
                <span className="w-8 h-8 rounded-full bg-maroon-primary text-white font-bold text-xs flex items-center justify-center">
                  {initials}
                </span>
                <span className="hidden sm:inline text-sm font-semibold text-ink-primary">
                  {activeMembership?.role === 'operator' ? 'Counter Operator' : 'Mandapam Owner'}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-ink-secondary" />
              </button>
              {profileMenuOpen && (
                <div className="absolute right-0 mt-2 w-60 bg-white rounded-2xl border border-ivory-border shadow-xl p-2 z-40">
                  <div className="px-3 py-2.5 border-b border-ivory-border">
                    <p className="text-sm font-bold text-ink-primary truncate">{user?.name}</p>
                    <p className="text-xs text-ink-secondary truncate">{user?.email}</p>
                  </div>
                  <Link
                    to="/settings"
                    onClick={() => setProfileMenuOpen(false)}
                    className="flex items-center gap-2.5 px-3 py-2.5 text-sm rounded-xl hover:bg-ivory-warm text-ink-primary mt-1"
                  >
                    <Settings className="w-4 h-4 text-maroon-primary" /> Mandapam Settings
                  </Link>
                  {isSuperAdmin && (
                    <Link
                      to="/admin"
                      onClick={() => setProfileMenuOpen(false)}
                      className="flex items-center gap-2.5 px-3 py-2.5 text-sm rounded-xl hover:bg-ivory-warm text-maroon-primary font-semibold"
                    >
                      <ShieldCheck className="w-4 h-4" /> Super Admin Portal
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      logout();
                      navigate('/login');
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 text-sm rounded-xl hover:bg-red-50 text-status-error font-medium"
                  >
                    <LogOut className="w-4 h-4" /> Sign Out
                  </button>
                </div>
              )}
            </div>
          </div>
          </div>
        </header>

        {/* Unapproved Organization Warning Banner */}
        {activeOrganization && activeOrganization.status !== 'approved' && (
          <div className="bg-gold-soft border-b border-gold-premium/40 px-4 md:px-6 lg:px-10 py-3 flex flex-wrap items-center justify-between gap-2 text-sm text-maroon-deep">
            <span className="font-medium">
              Mandapam status is <strong>{activeOrganization.status.toUpperCase()}</strong>. Live Razorpay payment collection remains locked until approved by Innovation Hacks.
            </span>
            <Link to="/onboarding" className="font-bold underline hover:text-maroon-primary">
              View Approval Status →
            </Link>
          </div>
        )}

        {/* Generously Spaced Main Workspace (40px desktop, 24px tablet, 16px mobile) */}
        <main className="flex-1 p-4 md:p-6 lg:p-10 max-w-[1440px] w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
