import React from 'react';
import { NavLink, Outlet, Link, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Building2,
  CalendarRange,
  CreditCard,
  Landmark,
  Tags,
  LifeBuoy,
  FileSearch,
  ArrowLeft,
  LogOut,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { MandapamLogo } from '../brand/MandapamLogo.jsx';
import { MandalaWatermark } from '../wedding/WeddingArtwork.jsx';
import { useAuth } from '../../contexts/AuthContext.jsx';

const ADMIN_LINKS = [
  { to: '/admin', end: true, label: 'Platform Overview', icon: LayoutDashboard },
  { to: '/admin/organizations', label: 'Mandapams & Approvals', icon: Building2 },
  { to: '/admin/events', label: 'Nationwide Events', icon: CalendarRange },
  { to: '/admin/payments', label: 'Razorpay Monitoring', icon: CreditCard },
  { to: '/admin/settlements', label: 'Route Settlements', icon: Landmark },
  { to: '/admin/finance', label: 'Finance & Commission', icon: Wallet },
  { to: '/admin/pricing', label: 'Pricing & Feature Flags', icon: Tags },
  { to: '/admin/support', label: 'Support Queue', icon: LifeBuoy },
  { to: '/admin/audit-logs', label: 'Audit & Fraud Alerts', icon: FileSearch },
];

export default function AdminLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-ivory-main flex">
      <aside className="relative w-[280px] shrink-0 wedding-sidebar-velvet text-white sticky top-0 h-screen hidden lg:flex flex-col shadow-xl overflow-hidden">
        <MandalaWatermark className="absolute -bottom-16 left-1/2 -translate-x-1/2 w-[300px] opacity-60" />
        <div className="relative z-10 p-6 border-b border-[#E8B64A]/25">
          <MandapamLogo light />
          <div className="mt-4 flex items-center justify-center gap-2 px-3 py-1.5 rounded-full bg-gold-yellow/15 border border-gold-yellow/40 text-gold-yellow text-xs font-bold">
            <ShieldCheck className="w-3.5 h-3.5" />
            INNOVATION HACKS SUPER ADMIN
          </div>
        </div>
        <nav className="relative z-10 flex-1 p-3 space-y-1 overflow-y-auto">
          {ADMIN_LINKS.map(({ to, end, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex items-center gap-3 px-4 py-3 rounded-xl text-[15px] font-medium transition ${
                  isActive
                    ? 'bg-gradient-to-r from-[#F4B942] to-[#FFE08C] text-[#4B020E] font-bold shadow-sm'
                    : 'text-ivory-warm/85 hover:bg-white/10 hover:text-white'
                }`
              }
            >
              <Icon className="w-[18px] h-[18px] shrink-0" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="relative z-10 p-4 border-t border-[#E8B64A]/20 space-y-2">
          <Link
            to="/dashboard"
            className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-sm font-medium text-gold-soft"
          >
            <ArrowLeft className="w-4 h-4" /> Back to Owner Portal
          </Link>
          <button
            type="button"
            onClick={() => {
              logout();
              navigate('/login');
            }}
            className="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl hover:bg-red-900/40 text-sm text-red-200"
          >
            <LogOut className="w-4 h-4" /> Sign Out
          </button>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="bg-[#FFFDF8]/95 backdrop-blur border-b border-[#E5D2AE] sticky top-0 z-20 shadow-[0_2px_12px_rgba(92,3,19,0.05)]">
          <div className="silk-zari-strip w-full" />
          <div className="h-[76px] px-6 lg:px-10 flex items-center justify-between">
            <div>
              <h1 className="text-lg font-bold text-maroon-deep font-display">
                Innovation Hacks — Nationwide Platform Operations
              </h1>
              <p className="text-xs text-ink-secondary">Audited Super Admin Console • Multi-Tenant Governance</p>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-sm font-semibold text-ink-primary">{user?.email}</span>
            </div>
          </div>
        </header>
        <main className="flex-1 p-4 md:p-6 lg:p-10 max-w-[1440px] w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
