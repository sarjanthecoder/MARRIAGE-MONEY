import React from 'react';
import { Link } from 'react-router-dom';
import {
  QrCode,
  MonitorSmartphone,
  ShieldCheck,
  Printer,
  Landmark,
  FileSpreadsheet,
  ArrowRight,
  CheckCircle2,
  Sparkles,
} from 'lucide-react';
import { MandapamLogo } from '../components/brand/MandapamLogo.jsx';
import { MandapamSkylineArt } from '../components/brand/MandapamSkylineArt.jsx';
import { Button } from '../components/ui/index.jsx';
import {
  MarigoldToran,
  MandalaWatermark,
  SilkZariBorder,
  GoldenCornerOrnament,
} from '../components/wedding/WeddingArtwork.jsx';

const FEATURES = [
  {
    icon: QrCode,
    title: 'Zero-App Guest Website QR',
    desc: 'Every function gets its own secure QR code. Guests scan, enter Name, Native Place & Amount, and pay via UPI without installing any app.',
    bg: 'bg-pastel-peach',
    color: 'text-maroon-primary',
  },
  {
    icon: MonitorSmartphone,
    title: 'Self-Service Smart Moi Kiosk ATM',
    desc: 'Touchscreen ATM experience with single-use fixed-amount Razorpay Dynamic UPI QRs, live countdown timer, and instant thermal receipt.',
    bg: 'bg-pastel-cream',
    color: 'text-amber-700',
  },
  {
    icon: Landmark,
    title: 'Event-Wise Razorpay Route Settlements',
    desc: 'Map each event to its verified family bank beneficiary with strict tenant isolation and automated transfer & UTR reconciliation.',
    bg: 'bg-pastel-lavender',
    color: 'text-indigo-700',
  },
  {
    icon: Printer,
    title: 'Automatic 58mm / 80mm Thermal Receipts',
    desc: 'Silent local ESC/POS bridge prints instant bilingual English & Tamil receipts upon verified payment or confirmed counter cash.',
    bg: 'bg-pastel-green',
    color: 'text-status-success',
  },
  {
    icon: FileSpreadsheet,
    title: 'Tamil & Bilingual A4 PDF + Excel',
    desc: 'Generate Traditional Moi books, Detailed multi-sheet Excel workbooks, Gifts & Seer Varisai registers, and Expense logs on demand.',
    bg: 'bg-pastel-blue',
    color: 'text-sky-700',
  },
  {
    icon: ShieldCheck,
    title: 'Offline Counter Cash + Enterprise Security',
    desc: 'Record cash & Seer Varisai even without internet via IndexedDB sync, protected by Firestore Rules, audit trails, and integer-paise ledgers.',
    bg: 'bg-gold-soft',
    color: 'text-maroon-deep',
  },
];

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-ivory-main text-ink-primary">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 bg-[#FFFDF8]/95 backdrop-blur border-b border-[#E5D2AE] shadow-[0_2px_12px_rgba(92,3,19,0.05)]">
        <div className="silk-zari-strip w-full" />
        <div className="max-w-7xl mx-auto h-[76px] px-6 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-3">
            <MandapamLogo collapsed light={false} size="sm" />
            <div>
              <div className="font-brand font-bold text-xl text-maroon-primary leading-none">
                MandapamPro<sup className="text-[10px] text-gold-premium">®</sup>
              </div>
              <div className="text-[11px] font-medium text-ink-secondary">by Innovation Hacks</div>
            </div>
          </Link>

          <div className="flex items-center gap-3">
            <Link to="/e/karthik-divya-wedding-2026-live" className="hidden md:inline-flex text-sm font-semibold text-maroon-primary hover:underline px-3">
              Guest QR Demo
            </Link>
            <Link to="/kiosk/KSK-CBE-01?token=kiosk-cbe-main-entrance-dev-token" className="hidden md:inline-flex text-sm font-semibold text-ink-secondary hover:text-maroon-primary px-3">
              Smart Kiosk ATM
            </Link>
            <Link to="/login">
              <Button variant="outline" size="sm">Owner Login</Button>
            </Link>
            <Link to="/register">
              <Button variant="primary" size="sm">Register Mandapam</Button>
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden wedding-crimson-surface text-white">
        <MandalaWatermark className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[720px] opacity-65" />
        <div className="hidden md:flex absolute top-0 inset-x-0 h-[92px] overflow-hidden pointer-events-none" aria-hidden="true">
          <MarigoldToran variant="left" seed={73} className="w-1/2 shrink-0 opacity-95" />
          <MarigoldToran variant="left" seed={79} className="w-1/2 shrink-0 opacity-95" />
        </div>
        <div className="relative z-10 max-w-7xl mx-auto px-6 pt-28 pb-20 lg:pt-32 lg:pb-24 grid lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-7 space-y-6">
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-gold-yellow/15 border border-gold-yellow/45 text-gold-yellow text-xs font-bold tracking-wide uppercase">
              <Sparkles className="w-3.5 h-3.5" /> Nationwide Multi-Tenant SaaS for Indian Marriage Halls
            </div>
            <h1 className="font-display text-4xl lg:text-5xl font-bold leading-[1.15] tracking-tight">
              Digitize Wedding Moi, Gifts &amp; Event Settlements with{' '}
              <span className="wedding-gold-text">Royal Precision</span>
            </h1>
            <p className="text-lg text-ivory-warm/85 max-w-2xl leading-relaxed">
              Built by Innovation Hacks for marriage halls across India. Accept verified Razorpay UPI, counter cash, Seer Varisai gifts, and self-service kiosk Moi — with instant Tamil/English thermal receipts and event-wise bank settlements.
            </p>
            <div className="flex flex-wrap gap-4 pt-2">
              <Link to="/login">
                <Button variant="gold" size="lg">
                  Launch Mandapam Dashboard <ArrowRight className="w-5 h-5" />
                </Button>
              </Link>
              <Link to="/e/karthik-divya-wedding-2026-live">
                <Button variant="ivory" size="lg">
                  Try Guest UPI Page
                </Button>
              </Link>
              <Link to="/kiosk/KSK-CBE-01?token=kiosk-cbe-main-entrance-dev-token">
                <Button
                  variant="ghost"
                  size="lg"
                  className="border border-gold-yellow/55 bg-white/10 text-white hover:bg-white/20 hover:text-white"
                >
                  Launch Kiosk ATM
                </Button>
              </Link>
            </div>

            <div className="flex flex-wrap items-center gap-6 pt-4 text-sm text-gold-soft/90">
              <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4 text-gold-yellow" /> Zero Guest App Required</span>
              <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4 text-gold-yellow" /> Razorpay Verified Only</span>
              <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4 text-gold-yellow" /> 6 Indian Languages</span>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="relative luxury-auth-card text-ink-primary p-7 space-y-5">
              <GoldenCornerOrnament position="tl" className="w-7 h-7 absolute top-2 left-2" />
              <GoldenCornerOrnament position="tr" className="w-7 h-7 absolute top-2 right-2" />
              <GoldenCornerOrnament position="bl" className="w-7 h-7 absolute bottom-2 left-2" />
              <GoldenCornerOrnament position="br" className="w-7 h-7 absolute bottom-2 right-2" />
              <div className="relative z-10 flex items-center justify-between border-b border-[#E6D1A5] pb-4">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-maroon-primary">Live Platform Portals</p>
                  <h3 className="text-xl font-bold font-display text-maroon-deep mt-0.5">Quick Interactive Access</h3>
                </div>
                <MandapamLogo collapsed light={false} size="sm" />
              </div>

              <div className="space-y-3">
                <Link to="/login" className="block p-4 rounded-xl bg-white border border-ivory-border hover:border-maroon-primary transition">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-maroon-deep">Mandapam Owner Portal</span>
                    <ArrowRight className="w-4 h-4 text-maroon-primary" />
                  </div>
                  <p className="text-xs text-ink-secondary mt-1">Sri Lakshmi Mahal — Coimbatore • Dashboard, Events, QR, Reports</p>
                </Link>

                <Link to="/e/karthik-divya-wedding-2026-live" className="block p-4 rounded-xl bg-white border border-ivory-border hover:border-maroon-primary transition">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-maroon-deep">Guest Self-Service QR Page</span>
                    <ArrowRight className="w-4 h-4 text-maroon-primary" />
                  </div>
                  <p className="text-xs text-ink-secondary mt-1">Karthik &amp; Divya Wedding • Mobile-first zero-login UPI Moi</p>
                </Link>

                <Link to="/kiosk/KSK-CBE-01?token=kiosk-cbe-main-entrance-dev-token" className="block p-4 rounded-xl bg-white border border-ivory-border hover:border-maroon-primary transition">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-maroon-deep">Smart Moi Kiosk ATM</span>
                    <ArrowRight className="w-4 h-4 text-maroon-primary" />
                  </div>
                  <p className="text-xs text-ink-secondary mt-1">Touchscreen Keypad • Dynamic UPI QR • Countdown &amp; Auto-Print</p>
                </Link>

                <Link to="/login?role=admin" className="block p-4 rounded-xl bg-gold-soft/60 border border-gold-premium/40 hover:border-maroon-primary transition">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-maroon-deep">Innovation Hacks Super Admin</span>
                    <ArrowRight className="w-4 h-4 text-maroon-primary" />
                  </div>
                  <p className="text-xs text-ink-secondary mt-1">Approve Mandapams, Pricing Plans, Nationwide Reconciliation</p>
                </Link>
              </div>
            </div>
          </div>
        </div>
        <SilkZariBorder height={24} className="relative z-10" />
      </section>

      {/* Feature Grid */}
      <section className="max-w-7xl mx-auto px-6 py-20">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-maroon-primary">Enterprise SaaS Architecture</p>
            <h2 className="text-3xl font-extrabold font-heading text-maroon-deep mt-2">
              Built for Thousands of Mandapams Across India
            </h2>
          </div>
          <MandapamSkylineArt className="w-64 h-16 hidden md:block" />
        </div>

        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
          {FEATURES.map(({ icon: Icon, title, desc, bg, color }) => (
            <div key={title} className="bg-white border border-ivory-border rounded-card p-7 shadow-card hover:border-gold-premium/60 transition">
              <div className={`w-12 h-12 rounded-2xl ${bg} ${color} flex items-center justify-center mb-5`}>
                <Icon className="w-6 h-6" />
              </div>
              <h3 className="text-lg font-bold font-heading text-ink-primary">{title}</h3>
              <p className="text-sm text-ink-secondary mt-2 leading-relaxed">{desc}</p>
            </div>
          ))}
        </div>
      </section>

      <footer className="border-t border-ivory-border bg-white py-8 px-6">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-sm text-ink-secondary">
          <p className="font-semibold text-maroon-deep">MandapamPro® — Tradition Meets Technology</p>
          <p>Developed by Innovation Hacks • Firebase Firestore + Razorpay Architecture</p>
        </div>
      </footer>
    </div>
  );
}
