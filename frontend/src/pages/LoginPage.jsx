import React, { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import {
  Mail,
  Lock,
  ArrowRight,
  ShieldCheck,
  KeyRound,
  Eye,
  EyeOff,
  Building2,
  Crown,
  Landmark,
} from 'lucide-react';
import { Button, Input, Modal } from '../components/ui/index.jsx';
import { useAuth } from '../contexts/AuthContext.jsx';
import { useToast } from '../contexts/ToastContext.jsx';
import {
  MandapamPillar,
  WeddingArch,
  MandapamGopuramEmblem,
  MarigoldToran,
  JasmineStrand,
  BrassLamp,
  BananaLeafCluster,
  Kalasam,
  KolamPattern,
  FloralBed,
  OrnamentalDivider,
  SilkZariBorder,
  PalaceWatermark,
  MandalaWatermark,
  FloatingGoldDust,
} from '../components/wedding/WeddingArtwork.jsx';
import {
  LuxuryAuthCard,
  PremiumButton,
  PremiumInput,
} from '../components/wedding/LuxuryPrimitives.jsx';

function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" className="w-[19px] h-[19px] shrink-0" aria-hidden="true">
      <path
        fill="#FFC107"
        d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 8 3l5.7-5.7C34 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.6-.4-3.9z"
      />
      <path
        fill="#FF3D00"
        d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 8 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"
      />
      <path
        fill="#4CAF50"
        d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"
      />
      <path
        fill="#1976D2"
        d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z"
      />
    </svg>
  );
}

const ENTERPRISE_PILLARS = [
  {
    icon: Building2,
    title: 'Multi-Tenant Workspace',
    tag: 'Strict Hall Isolation',
    gold: false,
  },
  {
    icon: Landmark,
    title: 'Razorpay UPI & Moi Ledger',
    tag: '60:40 Settlement',
    gold: false,
  },
  {
    icon: Crown,
    title: 'Tamil & English A4 Suite',
    tag: 'Kiosk & Live QR',
    gold: true,
  },
];

export default function LoginPage() {
  const { login, loginWithGoogle, sendPasswordReset } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetSending, setResetSending] = useState(false);

  const redirectAfterAuth = (res) => {
    if (res?.user?.platformRole === 'event_client') {
      navigate('/client/events');
    } else if (
      res?.user?.platformRole === 'super_admin' &&
      (location.search.includes('admin') || (res.organizations || []).length === 0)
    ) {
      navigate('/admin');
    } else if ((res?.organizations || []).length === 0 && res?.user?.platformRole !== 'super_admin') {
      navigate('/onboarding');
    } else {
      navigate(location.state?.from || '/dashboard');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!email.trim() || !password) return;
    setLoading(true);
    try {
      const res = await login(email.trim(), password);
      toast({
        title: `Welcome back, ${res.user?.name || 'Mandapam Owner'}!`,
        variant: 'success',
      });
      redirectAfterAuth(res);
    } catch (err) {
      toast({ title: 'Sign in failed', description: err.message, variant: 'error' });
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setGoogleLoading(true);
    try {
      const res = await loginWithGoogle();
      toast({
        title: 'Signed in with Google',
        description: `Welcome, ${res?.user?.name || res?.user?.email}!`,
        variant: 'success',
      });
      redirectAfterAuth(res);
    } catch (err) {
      if (err?.code !== 'auth/popup-closed-by-user') {
        toast({ title: 'Google sign in failed', description: err.message, variant: 'error' });
      }
    } finally {
      setGoogleLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#FDF3DC] overflow-x-hidden">
      {/* =====================================================================
          LEFT CEREMONIAL ROYAL CRIMSON PANEL (Desktop Split — 100% Inline SVG)
         ===================================================================== */}
      <aside className="hidden lg:flex lg:w-[42.5%] xl:w-[42.2%] shrink-0 relative min-h-screen wedding-crimson-surface overflow-hidden flex-col justify-center">
        {/* Decorative Architectural & Ceremonial Background Layers */}
        <div className="absolute inset-0 pointer-events-none select-none" aria-hidden="true">
          {/* Subtle Mandala Radial Watermark */}
          <MandalaWatermark className="absolute left-[54.4%] top-[47%] -translate-x-1/2 -translate-y-1/2 w-[112%] max-w-[660px]" />

          {/* Controlled Warm Golden Motes */}
          <FloatingGoldDust />

          {/* Continuous Grand Golden Entrance Arch Framing Whole Brand Stack */}
          <WeddingArch className="absolute left-[11.2%] right-[2.4%] top-[9.5%] bottom-[3.2%] w-[86.4%] h-[87.3%]" />

          {/* Warm Floor Lamp Reflection Gradient */}
          <div
            className="absolute bottom-[24px] inset-x-0 h-[165px]"
            style={{
              background:
                'linear-gradient(180deg, transparent 0%, rgba(74, 4, 14, 0.40) 45%, rgba(45, 2, 9, 0.86) 100%)',
            }}
          />

          {/* Top Scalloped Marigold & Mango-Leaf Toran */}
          <MarigoldToran variant="left" seed={19} className="absolute top-0 left-0 w-full z-[4]" />

          {/* Hanging Jasmine-Marigold Strands & Brass Temple Bells */}
          <JasmineStrand length={94} seed={11} withBell className="absolute top-[36px] left-[11%] w-[32px] z-[3]" />
          <JasmineStrand length={48} seed={13} withBell className="absolute top-[48px] left-[20%] w-[28px] z-[3]" />
          <JasmineStrand length={66} seed={17} withBell className="absolute top-[48px] right-[11.5%] w-[28px] z-[3]" />
          <JasmineStrand length={122} seed={23} withBell className="absolute top-[34px] right-[2.5%] w-[32px] z-[3]" />

          {/* Mid-Lower Broad Banana Leaf Clusters Flanking Arch Sides (Clear of Lamp Flames) */}
          <BananaLeafCluster className="absolute left-[38px] bottom-[31%] w-[108px] xl:w-[122px] z-[2] opacity-95" />
          <BananaLeafCluster flip className="absolute -right-5 bottom-[32%] w-[112px] xl:w-[126px] z-[2] opacity-95" />

          {/* Far-Left Sculpted 3D Golden Temple Mandapam Pillar */}
          <MandapamPillar className="absolute left-0 top-0 bottom-[26px] w-[60px] xl:w-[68px] z-[5]" />

          {/* Bottom Floor: Symmetrical Twin Brass Kuthuvilakku Lamps + Flower Beds + Tamil Kolam */}
          <FloralBed seed={31} className="absolute bottom-[20px] left-[12%] w-[114px] z-[3]" />
          <BrassLamp className="absolute bottom-[22px] left-[15.5%] w-[62px] xl:w-[70px] z-[4]" />

          <KolamPattern className="absolute bottom-[22px] left-[54.4%] -translate-x-1/2 w-[205px] xl:w-[248px] z-[3]" />

          <FloralBed seed={47} className="absolute bottom-[20px] right-[2%] w-[114px] z-[3]" />
          <BrassLamp className="absolute bottom-[22px] right-[6.2%] w-[62px] xl:w-[70px] z-[4]" />

          {/* Continuous Woven Kanchipuram Silk Zari Floor Border */}
          <SilkZariBorder height={26} className="absolute bottom-0 inset-x-0 z-[6]" />
        </div>

        {/* Centered Brand Hierarchy Framed Inside the Continuous Wedding Arch */}
        <div className="relative z-10 w-full pl-[12.8%] pr-[3.8%] pt-[66px] xl:pt-[94px] pb-[104px] xl:pb-[138px] flex flex-col items-center text-center">
          {/* Sculpted 3D Golden Gopuram Crest + Arched Logo Banner */}
          <div className="flex flex-col items-center mb-2.5 xl:mb-3.5 luxury-fade-in">
            <MandapamGopuramEmblem className="w-[96px] xl:w-[116px] -mb-1.5 relative z-10" />
            <div
              className="px-5 xl:px-6 py-2 xl:py-2.5 rounded-2xl border border-[#E8B64A]/75"
              style={{
                background: 'linear-gradient(180deg, rgba(102, 5, 22, 0.88) 0%, rgba(64, 2, 13, 0.94) 100%)',
                boxShadow:
                  'inset 0 1px 0 rgba(255, 240, 190, 0.3), 0 8px 20px rgba(34, 0, 6, 0.45)',
              }}
            >
              <div className="font-display font-bold text-[24px] xl:text-[30px] leading-none text-white tracking-wide [text-shadow:0_2px_6px_rgba(32,0,6,0.75)]">
                MandapamPro<sup className="text-[11px] font-semibold align-super ml-0.5">&reg;</sup>
              </div>
              <OrnamentalDivider light className="my-1.5 w-40 xl:w-44 mx-auto" />
              <p className="text-[11px] xl:text-[12.5px] font-semibold tracking-[0.06em] text-[#FCE6B4]">
                Tradition Meets Technology
              </p>
            </div>
          </div>

          {/* Primary Gold Serif Headline (Balanced 3-Line Royal Composition) */}
          <h1 className="wedding-gold-text font-display font-bold text-[22px] xl:text-[29px] leading-[1.14] tracking-tight mb-2 xl:mb-3">
            Enterprise Digital Moi &amp;
            <br />
            Settlement Platform for
            <br />
            Marriage Halls
          </h1>

          {/* Supporting Description */}
          <p className="text-[11.5px] xl:text-[13px] leading-[1.52] text-[#FCEAD0]/95 max-w-[365px] mb-3.5 xl:mb-5 [text-shadow:0_1px_3px_rgba(38,0,8,0.72)]">
            Strict multi-tenant isolation, server-verified Razorpay UPI, offline counter cash resilience, and
            Tamil/English A4 reporting.
          </p>

          {/* Lower Double-Bordered Translucent Maroon Platform Plaque */}
          <div className="luxury-maroon-plaque w-full max-w-[392px] px-3 xl:px-3.5 py-3 xl:py-3.5 text-left">
            <p className="wedding-gold-text text-center font-extrabold text-[10.5px] xl:text-[11.5px] tracking-[0.11em] uppercase mb-2">
              Enterprise Mandapam Capabilities
            </p>
            <div className="space-y-1.5 xl:space-y-2">
              {ENTERPRISE_PILLARS.map(({ icon: Icon, title, tag, gold }) => (
                <div
                  key={title}
                  className={`flex items-center gap-2 px-2.5 xl:px-3 py-1.5 xl:py-2 rounded-xl border text-[11px] xl:text-[12px] ${
                    gold
                      ? 'border-[#F4B942]/80 bg-[linear-gradient(180deg,rgba(244,185,66,0.24),rgba(196,128,22,0.12))]'
                      : 'border-[#E5AB3B]/55 bg-[linear-gradient(180deg,rgba(138,14,34,0.72),rgba(88,5,19,0.85))]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 xl:w-4 xl:h-4 text-[#F8CB5D] shrink-0" />
                  <span className={`font-bold truncate ${gold ? 'text-[#FFE79E]' : 'text-white'}`}>
                    {title}
                  </span>
                  <span className="ml-auto text-[#F9E3B1]/90 font-medium text-[10px] xl:text-[11px] shrink-0">
                    {tag}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </aside>

      {/* =====================================================================
          MOBILE & TABLET LUXURY CEREMONIAL HEADER (< 1024px)
         ===================================================================== */}
      <header className="lg:hidden relative wedding-crimson-surface overflow-hidden text-center pt-16 sm:pt-[92px] pb-5 px-4">
        <div className="absolute inset-0 pointer-events-none select-none" aria-hidden="true">
          <MandalaWatermark className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[300px] opacity-75" />
          <div className="absolute top-0 inset-x-0 h-[66px] sm:h-[82px] overflow-hidden">
            <MarigoldToran variant="left" seed={29} preserveAspectRatio="xMidYMin slice" className="w-full h-full" />
          </div>
        </div>
        <div className="relative z-10 flex flex-col items-center">
          <MandapamGopuramEmblem className="w-[78px] -mb-1" />
          <div className="font-display font-bold text-[24px] leading-tight text-white tracking-wide [text-shadow:0_2px_5px_rgba(32,0,6,0.7)]">
            MandapamPro<sup className="text-[10px] align-super ml-0.5">&reg;</sup>
          </div>
          <OrnamentalDivider light className="my-1 w-36" />
          <p className="text-[11.5px] font-semibold tracking-[0.08em] text-[#FCE6B4]">
            Tradition Meets Technology
          </p>
        </div>
        <div className="silk-zari-strip absolute bottom-0 inset-x-0" />
      </header>

      {/* =====================================================================
          RIGHT SUNLIT IVORY AUTHENTICATION PANEL
         ===================================================================== */}
      <main className="flex-1 relative lg:min-h-screen wedding-ivory-surface overflow-hidden flex flex-col justify-center">
        {/* Decorative Architectural & Ceremonial Background Layers */}
        <div className="absolute inset-0 pointer-events-none select-none" aria-hidden="true">
          {/* Subtle Engraved Palace Arch Watermarks */}
          <PalaceWatermark className="hidden sm:block absolute left-[2%] top-[22%] w-[145px] xl:w-[178px]" />
          <PalaceWatermark className="hidden sm:block absolute right-[2.5%] top-[22%] w-[145px] xl:w-[178px]" />

          {/* Top Scalloped Marigold Toran + Kalasam Crown (Desktop Split Only — No Double Toran on Tablet!) */}
          <MarigoldToran
            variant="right"
            seed={37}
            className="hidden lg:block absolute top-0 left-0 w-full z-[3]"
          />
          <Kalasam
            variant="crown"
            className="hidden lg:block absolute top-[6px] left-1/2 -translate-x-1/2 w-[164px] xl:w-[196px] z-[4]"
          />

          {/* Lush Cascading White Jasmine & Marigold Garlands Hanging Below Top Toran */}
          <JasmineStrand
            length={182}
            seed={41}
            jasmineHeavy
            className="hidden lg:block absolute top-[34px] left-[1.2%] w-[38px] xl:w-[44px] z-[2]"
          />
          <JasmineStrand
            length={112}
            seed={43}
            jasmineHeavy
            className="hidden xl:block absolute top-[40px] left-[6.2%] w-[34px] z-[2]"
          />
          <JasmineStrand
            length={116}
            seed={53}
            jasmineHeavy
            className="hidden xl:block absolute top-[40px] right-[6.2%] w-[34px] z-[2]"
          />
          <JasmineStrand
            length={176}
            seed={59}
            jasmineHeavy
            className="hidden lg:block absolute top-[34px] right-[1.2%] w-[38px] xl:w-[44px] z-[2]"
          />

          {/* Bottom-Right Broad Banana Leaf + Hammered Brass Kalasam + Hugged Floral Bed */}
          <BananaLeafCluster className="hidden md:block absolute -right-6 bottom-[10%] w-[146px] lg:w-[162px] xl:w-[218px] z-[2]" />
          <Kalasam
            variant="full"
            className="hidden md:block absolute right-[10px] xl:right-[16px] bottom-[20px] w-[88px] lg:w-[92px] xl:w-[118px] z-[4]"
          />
          <FloralBed
            seed={67}
            className="hidden md:block absolute right-[24px] lg:right-[28px] xl:right-[48px] bottom-[19px] w-[108px] lg:w-[114px] xl:w-[152px] z-[5]"
          />

          {/* Continuous Woven Kanchipuram Silk Zari Floor Border */}
          <SilkZariBorder height={26} className="absolute bottom-0 inset-x-0 z-[6]" />
        </div>

        {/* Centered Authentication Container */}
        <div className="relative z-10 w-full flex-1 flex items-center justify-center px-4 sm:px-8 pt-6 sm:pt-9 lg:pt-[86px] xl:pt-[118px] pb-12 sm:pb-14 lg:pb-[40px] xl:pb-[54px]">
          <div className="w-full max-w-[436px] xl:max-w-[462px]">
            {/* Heading Block */}
            <div className="text-center mb-4 xl:mb-5">
              <h2 className="font-display font-bold text-[26px] sm:text-[32px] xl:text-[37px] leading-[1.14] text-[#5C0313] [text-shadow:0_1px_0_rgba(255,255,255,0.85)]">
                Sign in to MandapamPro
              </h2>
              <p className="text-[13px] sm:text-[13.5px] xl:text-[14px] text-[#6B584F] mt-1.5 leading-snug max-w-[390px] mx-auto">
                Access your mandapam events, live Moi ledger, kiosks, and Razorpay settlements.
              </p>
            </div>

            {/* Wedding-Invitation Sculpted Auth Card */}
            <LuxuryAuthCard className="p-5 sm:p-6 xl:p-7">
              <form onSubmit={handleSubmit} className="space-y-3.5 xl:space-y-4">
                <PremiumInput
                  id="login-email"
                  label="Work Email"
                  type="email"
                  icon={Mail}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="owner@yourmandapam.in"
                  autoComplete="email"
                  required
                />

                <div>
                  <PremiumInput
                    id="login-password"
                    label="Password"
                    type={showPw ? 'text' : 'password'}
                    icon={Lock}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    autoComplete="current-password"
                    required
                    trailing={
                      <button
                        type="button"
                        onClick={() => setShowPw((v) => !v)}
                        aria-label={showPw ? 'Hide password' : 'Show password'}
                        className="text-ink-secondary hover:text-maroon-primary transition p-1"
                      >
                        {showPw ? <EyeOff className="w-[18px] h-[18px]" /> : <Eye className="w-[18px] h-[18px]" />}
                      </button>
                    }
                  />
                  <div className="flex justify-end mt-1.5">
                    <button
                      type="button"
                      onClick={() => setResetOpen(true)}
                      className="text-[12.5px] font-bold text-[#7D071B] hover:text-[#5C0313] hover:underline transition"
                    >
                      Forgot password?
                    </button>
                  </div>
                </div>

                <PremiumButton
                  type="submit"
                  variant="crimson"
                  ornate
                  disabled={loading || googleLoading}
                  className="w-full"
                >
                  <span>{loading ? 'Signing in...' : 'Sign In'}</span>
                  <ArrowRight className="w-5 h-5" />
                </PremiumButton>
              </form>

              {/* Firebase Auth Divider */}
              <div className="flex items-center gap-3 my-4 xl:my-5">
                <span className="h-px flex-1 bg-gradient-to-r from-transparent to-[#D4982A]/70" />
                <span className="text-[10.5px] sm:text-[11px] font-bold tracking-[0.09em] text-[#7A6658] uppercase">
                  Or sign in via Firebase Auth
                </span>
                <span className="h-px flex-1 bg-gradient-to-l from-transparent to-[#D4982A]/70" />
              </div>

              {/* Google Sign-In Only (Firebase Auth configured for Email & Google) */}
              <PremiumButton
                type="button"
                variant="ivory"
                disabled={googleLoading || loading}
                onClick={handleGoogleSignIn}
                className="w-full"
              >
                <GoogleMark />
                <span>{googleLoading ? 'Connecting to Google...' : 'Continue with Google'}</span>
              </PremiumButton>
            </LuxuryAuthCard>

            {/* Footer Registration & Security Strip */}
            <p className="text-center text-[13.5px] xl:text-[14px] text-[#3B2620] mt-4 xl:mt-5">
              New marriage hall owner?{' '}
              <Link
                to="/register"
                className="font-bold text-[#7D071B] hover:text-[#5C0313] hover:underline transition"
              >
                Register Your Mandapam &rarr;
              </Link>
            </p>
            <div className="flex items-center justify-center gap-1.5 text-[11.5px] xl:text-[12px] text-[#6B584F] mt-2 text-center">
              <ShieldCheck className="w-4 h-4 text-status-success shrink-0" />
              <span>Protected by Role-Based Multi-Tenant Security &amp; Audit Logging</span>
            </div>
          </div>
        </div>
      </main>

      {/* Password Reset Modal (Wired to Firebase sendPasswordReset) */}
      <Modal open={resetOpen} onClose={() => setResetOpen(false)} title="Password Reset" maxWidth="max-w-md">
        <div className="space-y-4">
          <Input
            label="Registered Email Address"
            type="email"
            value={resetEmail}
            onChange={(e) => setResetEmail(e.target.value)}
            placeholder="owner@yourmandapam.in"
          />
          <Button
            variant="primary"
            size="sm"
            className="w-full"
            disabled={resetSending || !resetEmail.trim()}
            onClick={async () => {
              setResetSending(true);
              try {
                await sendPasswordReset(resetEmail);
                toast({
                  title: 'Password Reset Email Sent',
                  description: `Check ${resetEmail.trim()} for the Firebase password reset link.`,
                  variant: 'success',
                });
                setResetOpen(false);
                setResetEmail('');
              } catch (err) {
                toast({ title: 'Could not send reset email', description: err.message, variant: 'error' });
              } finally {
                setResetSending(false);
              }
            }}
          >
            <KeyRound className="w-4 h-4" /> {resetSending ? 'Sending...' : 'Send Reset Link'}
          </Button>
        </div>
      </Modal>
    </div>
  );
}
