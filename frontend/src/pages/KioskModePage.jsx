import React, { useEffect, useState, useCallback, useRef } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import QRCode from 'qrcode';
import {
  ArrowRight,
  Delete,
  CheckCircle2,
  Clock,
  XCircle,
  ImageDown,
  ShieldAlert,
  RotateCcw,
} from 'lucide-react';
import { MandapamLogo } from '../components/brand/MandapamLogo.jsx';
import { KuthuvilakkuArt } from '../components/brand/KuthuvilakkuArt.jsx';
import { Button } from '../components/ui/index.jsx';
import { SUPPORTED_LANGUAGES } from '../config/constants.js';
import { useTranslation } from '../i18n/index.jsx';
import { apiRequest } from '../lib/api.js';
import { formatINR, rupeesToPaise } from '../lib/format.js';
import { downloadReceiptImage } from '../lib/receiptImage.js';

const KIOSK_QUICK_AMOUNTS = [101, 201, 501, 1001, 2001, 5001];

/**
 * /kiosk/:deviceId?token=... — Full-Screen Smart Moi Kiosk Self-Service Digital ATM (Section 13)
 * Zero owner credentials exposed. Strictly authenticated via scoped kiosk device token.
 * Flow: Welcome -> Guest Entry (with accessible touchscreen numeric keypad) -> Dynamic UPI QR + Countdown -> Verified Success + Auto-Print + 5s Auto-Reset -> Welcome
 */
export default function KioskModePage() {
  const { deviceId } = useParams();
  const [searchParams] = useSearchParams();
  const deviceToken = searchParams.get('token') || '';
  const { lang, setLang, t } = useTranslation();

  const [session, setSession] = useState(null);
  const [bootError, setBootError] = useState('');
  const [screen, setScreen] = useState('welcome'); // welcome | entry | qr | success | expired

  // Guest form state (wiped completely on reset!)
  const [guestName, setGuestName] = useState('');
  const [nativePlace, setNativePlace] = useState('');
  const [amountStr, setAmountStr] = useState('');

  // Dynamic QR payment state
  const [qrState, setQrState] = useState(null);
  const [qrImageDataUrl, setQrImageDataUrl] = useState('');
  const [secondsLeft, setSecondsLeft] = useState(300);
  const [generating, setGenerating] = useState(false);
  const [qrError, setQrError] = useState('');
  const [verifiedPayment, setVerifiedPayment] = useState(null);
  const [resetCountdown, setResetCountdown] = useState(5);

  const pollTimerRef = useRef(null);

  const resetToWelcome = useCallback(() => {
    if (pollTimerRef.current) clearInterval(pollTimerRef.current);
    setGuestName('');
    setNativePlace('');
    setAmountStr('');
    setQrState(null);
    setQrImageDataUrl('');
    setQrError('');
    setVerifiedPayment(null);
    setResetCountdown(5);
    setScreen('welcome');
  }, []);

  // Boot kiosk session & start heartbeat ping every 45s
  useEffect(() => {
    if (!deviceId || !deviceToken) {
      setBootError('Kiosk pairing token is missing. Open this terminal from Mandapam Owner -> Kiosk Management.');
      return;
    }

    const headers = { 'X-Kiosk-Token': deviceToken, 'X-Kiosk-Device-Id': deviceId };
    apiRequest(`/kiosks/session/${deviceId}`, { skipAuth: true, headers })
      .then((res) => {
        setSession(res);
        apiRequest('/kiosks/heartbeat', {
          method: 'POST',
          skipAuth: true,
          headers,
          body: { deviceId, printerStatus: 'connected' },
        }).catch(() => {});
      })
      .catch((err) => setBootError(err.message));

    const hb = setInterval(() => {
      apiRequest('/kiosks/heartbeat', {
        method: 'POST',
        skipAuth: true,
        headers,
        body: { deviceId, printerStatus: 'connected' },
      }).catch(() => {});
    }, 45000);

    return () => clearInterval(hb);
  }, [deviceId, deviceToken]);

  // Keypad handlers for touchscreen amount entry
  const pushDigit = (d) => setAmountStr((prev) => (prev.length >= 7 ? prev : prev === '0' ? d : prev + d));
  const backspace = () => setAmountStr((prev) => prev.slice(0, -1));
  const clearAmount = () => setAmountStr('');

  // Step 2 -> Step 3: Generate Dynamic Fixed-Amount Razorpay UPI QR
  const handleGenerateQr = async (e) => {
    e.preventDefault();
    setQrError('');
    const amountPaise = rupeesToPaise(amountStr);
    if (!guestName.trim() || !nativePlace.trim() || amountPaise < 100) {
      setQrError('Please enter your Name, Native Place, and an amount of at least ₹1.');
      return;
    }

    setGenerating(true);
    try {
      const res = await apiRequest('/payments/create-qr', {
        method: 'POST',
        skipAuth: true,
        headers: { 'X-Kiosk-Token': deviceToken, 'X-Kiosk-Device-Id': deviceId },
        body: {
          deviceId,
          guestName: guestName.trim(),
          nativePlace: nativePlace.trim(),
          amountPaise,
          language: lang,
        },
      });

      setQrState(res);
      setSecondsLeft(res.validitySeconds || 300);
      if (res.imageUrl) {
        setQrImageDataUrl(res.imageUrl);
      } else if (res.upiString) {
        const dataUrl = await QRCode.toDataURL(res.upiString, { width: 420, margin: 2 });
        setQrImageDataUrl(dataUrl);
      }
      setScreen('qr');
    } catch (err) {
      setQrError(err.message);
    } finally {
      setGenerating(false);
    }
  };

  // Countdown timer + Server Payment Polling while on QR screen
  useEffect(() => {
    if (screen !== 'qr' || !qrState?.publicPaymentToken) return undefined;

    const countdown = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(countdown);
          // Request provider QR closure on timeout
          apiRequest('/payments/close-qr', {
            method: 'POST',
            skipAuth: true,
            body: { razorpayQrId: qrState.razorpayQrId, reason: 'kiosk_countdown_expired' },
          }).catch(() => {});
          setScreen('expired');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    pollTimerRef.current = setInterval(async () => {
      try {
        const st = await apiRequest(`/payments/status/${qrState.publicPaymentToken}`, { skipAuth: true });
        if (st.payment?.status === 'captured') {
          clearInterval(countdown);
          clearInterval(pollTimerRef.current);
          setVerifiedPayment(st.payment);
          downloadReceiptImage({
            mandapamName: session?.organization?.mandapamName || 'MandapamPro',
            eventName: session?.event?.eventName || 'Event',
            eventDate: session?.event?.eventDate,
            receiptNumber: st.payment.receiptNumber || 'RCP-KIOSK',
            serialNumber: st.payment.serialNumber || 1,
            uniqueMemberId: st.payment.uniqueMemberId || '',
            utrNumber: st.payment.utrNumber || st.payment.razorpayPaymentId || qrState.razorpayQrId,
            paymentDate: st.payment.paymentDate || '',
            paymentTimestampDisplay: st.payment.paymentTimestampDisplay || '',
            guestName: st.payment.guestName || guestName,
            nativePlace: st.payment.nativePlace || nativePlace,
            onlineAmountPaise: st.payment.amountPaise || qrState.amountPaise,
            paymentStatus: 'CONFIRMED',
            providerReference: st.payment.razorpayPaymentId || qrState.razorpayQrId,
            language: lang,
          });
          setScreen('success');
        }
      } catch {
        // continue polling
      }
    }, 2500);

    return () => {
      clearInterval(countdown);
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
    };
  }, [screen, qrState]);

  // 5-second Auto-Reset on Success Screen (clears previous guest data completely!)
  useEffect(() => {
    if (screen !== 'success') return undefined;
    setResetCountdown(5);
    const tmr = setInterval(() => {
      setResetCountdown((prev) => {
        if (prev <= 1) {
          clearInterval(tmr);
          resetToWelcome();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(tmr);
  }, [screen, resetToWelcome]);

  const handleCancelTransaction = async () => {
    if (qrState?.razorpayQrId) {
      await apiRequest('/payments/close-qr', {
        method: 'POST',
        skipAuth: true,
        body: { razorpayQrId: qrState.razorpayQrId, reason: 'guest_cancelled' },
      }).catch(() => {});
    }
    resetToWelcome();
  };

  const formatTimer = (sec) => `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;

  if (bootError) {
    return (
      <div className="min-h-screen bg-maroon-deep text-white flex items-center justify-center p-8 text-center">
        <div className="max-w-md bg-white/10 border border-gold-yellow/30 rounded-card p-8 space-y-4">
          <ShieldAlert className="w-12 h-12 text-gold-yellow mx-auto" />
          <h1 className="text-2xl font-bold">Kiosk Pairing Required</h1>
          <p className="text-sm text-gold-soft/90">{bootError}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen wedding-crimson-surface text-white flex flex-col justify-between select-none">
      {/* Top Kiosk Bar */}
      <header className="bg-[#4B020E]/85 border-b border-[#E8B64A]/35">
        <div className="silk-zari-strip w-full" />
        <div className="px-6 md:px-10 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <MandapamLogo collapsed light size="sm" />
            <div>
              <p className="font-display font-bold text-xl text-gold-soft leading-none">
                {session?.organization?.mandapamName || 'MandapamPro Kiosk'}
              </p>
              <p className="text-xs text-ivory-warm/75 mt-1">
                {session?.event?.eventName || 'Awaiting Assigned Event'} • {session?.kiosk?.assignedLocation || deviceId}
              </p>
            </div>
          </div>

          {/* Large Touch Language Selector */}
          <div className="flex flex-wrap gap-2">
            {SUPPORTED_LANGUAGES.map((l) => (
              <button
                key={l.code}
                type="button"
                onClick={() => setLang(l.code)}
                className={`px-3.5 py-2 rounded-xl text-sm font-bold transition ${
                  lang === l.code
                    ? 'bg-gold-yellow text-maroon-deep shadow-sm'
                    : 'bg-white/10 text-ivory-warm hover:bg-white/20'
                }`}
              >
                {l.nativeLabel}
              </button>
            ))}
          </div>
        </div>
      </header>

      {/* ATM Screen Stage */}
      <main className="flex-1 flex items-center justify-center p-6 md:p-10">
        {/* SCREEN 1 — WELCOME */}
        {screen === 'welcome' && (
          <div className="max-w-3xl w-full text-center space-y-8">
            <div className="inline-block px-5 py-2 rounded-full bg-gold-yellow/15 border border-gold-yellow/40 text-gold-yellow font-bold text-sm uppercase tracking-wider">
              Self-Service Digital Moi ATM
            </div>
            <h1 className="text-4xl md:text-6xl font-extrabold font-heading leading-tight text-white">
              {session?.event?.eventName || t('kiosk.welcomeTitle')}
            </h1>
            <p className="text-lg md:text-xl text-gold-soft/90 max-w-2xl mx-auto">
              {t('kiosk.welcomeHint')}
            </p>

            {!session?.event || session.event.status !== 'active' ? (
              <div className="p-6 rounded-2xl bg-red-900/50 border border-red-400/40 max-w-lg mx-auto text-gold-soft">
                This kiosk is currently standby — active event contributions are not open right now.
              </div>
            ) : (
              <div className="pt-4">
                <button
                  type="button"
                  onClick={() => setScreen('entry')}
                  className="inline-flex items-center justify-center gap-4 px-12 py-6 rounded-2xl bg-gradient-to-r from-gold-yellow to-[#F7C968] hover:brightness-105 text-maroon-deep font-heading font-extrabold text-2xl md:text-3xl shadow-2xl active:scale-[0.98] transition"
                >
                  {t('guest.startContribution')} <ArrowRight className="w-8 h-8" />
                </button>
              </div>
            )}

            <div className="pt-4 max-w-xs mx-auto opacity-90">
              <KuthuvilakkuArt />
            </div>
          </div>
        )}

        {/* SCREEN 2 — GUEST ENTRY + ACCESSIBLE TOUCH NUMERIC KEYPAD */}
        {screen === 'entry' && (
          <div className="max-w-5xl w-full bg-ivory-warm text-ink-primary rounded-3xl p-8 md:p-10 shadow-2xl border-4 border-gold-yellow/60">
            <form onSubmit={handleGenerateQr} className="grid lg:grid-cols-12 gap-8 items-start">
              <div className="lg:col-span-7 space-y-6">
                <div>
                  <p className="text-xs font-extrabold uppercase tracking-wider text-maroon-primary">Step 1 of 2</p>
                  <h2 className="text-3xl font-extrabold font-heading text-maroon-deep mt-1">
                    Enter Your Details
                  </h2>
                </div>

                <div className="space-y-2">
                  <label className="block text-base font-bold text-ink-primary">{t('guest.yourName')}</label>
                  <input
                    type="text"
                    value={guestName}
                    onChange={(e) => setGuestName(e.target.value)}
                    placeholder="Enter your full name"
                    className="w-full h-16 px-5 rounded-2xl border-2 border-ivory-border text-xl font-semibold bg-white focus:border-maroon-primary focus:outline-none"
                    required
                  />
                </div>

                <div className="space-y-2">
                  <label className="block text-base font-bold text-ink-primary">{t('guest.nativePlace')}</label>
                  <input
                    type="text"
                    value={nativePlace}
                    onChange={(e) => setNativePlace(e.target.value)}
                    placeholder="e.g. Coimbatore / Erode"
                    className="w-full h-16 px-5 rounded-2xl border-2 border-ivory-border text-xl font-semibold bg-white focus:border-maroon-primary focus:outline-none"
                    required
                  />
                </div>

                <div className="space-y-3">
                  <label className="block text-base font-bold text-ink-primary">{t('guest.amount')}</label>
                  <div className="h-16 px-5 rounded-2xl border-2 border-maroon-primary bg-white flex items-center justify-between">
                    <span className="text-2xl font-extrabold text-maroon-primary">₹</span>
                    <span className="text-3xl font-extrabold font-heading text-maroon-deep tabular-nums">
                      {amountStr ? Number(amountStr).toLocaleString('en-IN') : '0'}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2.5">
                    {KIOSK_QUICK_AMOUNTS.map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setAmountStr(String(amt))}
                        className="h-12 rounded-xl bg-white border-2 border-ivory-border hover:border-maroon-primary font-extrabold text-maroon-deep tabular-nums text-base"
                      >
                        ₹{amt.toLocaleString('en-IN')}
                      </button>
                    ))}
                  </div>
                </div>

                {qrError && (
                  <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm font-semibold text-status-error">
                    {qrError}
                  </div>
                )}

                <div className="flex gap-3 pt-2">
                  <Button variant="outline" size="lg" onClick={resetToWelcome}>Cancel</Button>
                  <Button type="submit" variant="primary" size="lg" className="flex-1 text-lg" disabled={generating}>
                    {generating ? 'Generating Razorpay UPI QR...' : t('guest.generateQr')}
                  </Button>
                </div>
              </div>

              {/* Large Touch On-Screen Numeric Keypad */}
              <div className="lg:col-span-5 bg-white p-5 rounded-2xl border border-ivory-border shadow-inner">
                <p className="text-xs font-bold uppercase tracking-wider text-ink-secondary mb-3 text-center">
                  Touch Amount Keypad
                </p>
                <div className="grid grid-cols-3 gap-3">
                  {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                    <button
                      key={digit}
                      type="button"
                      onClick={() => pushDigit(digit)}
                      className="h-16 rounded-2xl bg-ivory-warm hover:bg-gold-soft border border-ivory-border text-2xl font-extrabold text-maroon-deep active:scale-95 transition"
                    >
                      {digit}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={clearAmount}
                    className="h-16 rounded-2xl bg-red-50 hover:bg-red-100 border border-red-200 text-base font-bold text-status-error"
                  >
                    Clear
                  </button>
                  <button
                    type="button"
                    onClick={() => pushDigit('0')}
                    className="h-16 rounded-2xl bg-ivory-warm hover:bg-gold-soft border border-ivory-border text-2xl font-extrabold text-maroon-deep"
                  >
                    0
                  </button>
                  <button
                    type="button"
                    onClick={backspace}
                    className="h-16 rounded-2xl bg-ivory-main hover:bg-ivory-border/50 border border-ivory-border flex items-center justify-center text-maroon-deep"
                    aria-label="Backspace"
                  >
                    <Delete className="w-7 h-7" />
                  </button>
                </div>
              </div>
            </form>
          </div>
        )}

        {/* SCREEN 3 — DYNAMIC UPI QR + LIVE COUNTDOWN */}
        {screen === 'qr' && qrState && (
          <div className="max-w-2xl w-full bg-white text-ink-primary rounded-3xl p-8 md:p-10 text-center shadow-2xl border-4 border-gold-yellow space-y-6">
            <div className="flex items-center justify-between border-b border-ivory-border pb-4">
              <div className="text-left">
                <p className="text-sm font-bold text-ink-secondary">{guestName} • {nativePlace}</p>
                <p className="text-3xl font-extrabold text-maroon-deep tabular-nums">{formatINR(qrState.amountPaise)}</p>
              </div>
              <div className={`px-4 py-2 rounded-2xl font-mono text-2xl font-extrabold flex items-center gap-2 ${secondsLeft < 45 ? 'bg-red-100 text-status-error' : 'bg-gold-soft text-maroon-deep'}`}>
                <Clock className="w-6 h-6" /> {formatTimer(secondsLeft)}
              </div>
            </div>

            <div className="flex justify-center">
              {qrImageDataUrl ? (
                <img src={qrImageDataUrl} alt="Razorpay Dynamic UPI QR" className="w-72 h-72 rounded-2xl border-4 border-maroon-primary/20 p-3 bg-white" />
              ) : (
                <div className="w-72 h-72 rounded-2xl bg-ivory-warm flex items-center justify-center text-sm text-ink-secondary">
                  QR ID: {qrState.razorpayQrId}
                </div>
              )}
            </div>

            <div className="space-y-2">
              <p className="text-lg font-extrabold text-maroon-primary">{t('kiosk.scanInstruction')}</p>
              <div className="flex flex-wrap justify-center gap-2 text-xs font-bold text-ink-secondary">
                {['PhonePe', 'Google Pay', 'Paytm', 'BHIM UPI', 'Amazon Pay'].map((app) => (
                  <span key={app} className="px-3 py-1 rounded-full bg-ivory-warm border border-ivory-border">{app}</span>
                ))}
              </div>
              <p className="text-xs text-ink-secondary pt-1">Waiting for verified Razorpay server confirmation...</p>
            </div>

            <Button variant="danger" size="md" className="w-full" onClick={handleCancelTransaction}>
              {t('guest.cancelTransaction')}
            </Button>
          </div>
        )}

        {/* SCREEN 4 — VERIFIED SUCCESS + AUTO PRINT + 5s RESET */}
        {screen === 'success' && (
          <div className="max-w-xl w-full bg-white text-ink-primary rounded-3xl p-10 text-center shadow-2xl border-4 border-status-success space-y-6">
            <CheckCircle2 className="w-24 h-24 text-status-success mx-auto" />
            <h2 className="text-4xl font-extrabold font-heading text-status-success tabular-nums">
              {formatINR(verifiedPayment?.amountPaise || qrState?.amountPaise)}
            </h2>
            <p className="text-xl font-bold text-maroon-deep">
              Receipt No: <span className="font-mono">{verifiedPayment?.receiptNumber}</span>
            </p>
            <p className="text-lg font-bold text-maroon-primary">
              உங்கள் அன்பான மொய் பெறப்பட்டது. மிக்க நன்றி!
            </p>
            <p className="text-sm text-ink-secondary">{t('guest.thankYou')}</p>
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-pastel-green text-status-success text-sm font-bold">
              <ImageDown className="w-4 h-4" /> Invoice Photo Saved Automatically (PNG)!
            </div>
            <p className="text-xs text-ink-secondary">
              {t('kiosk.resetting')} <strong>{resetCountdown}s</strong>...
            </p>
          </div>
        )}

        {/* SCREEN 5 — EXPIRED QR */}
        {screen === 'expired' && (
          <div className="max-w-xl w-full bg-white text-ink-primary rounded-3xl p-10 text-center shadow-2xl border-4 border-amber-400 space-y-6">
            <XCircle className="w-20 h-20 text-amber-600 mx-auto" />
            <h2 className="text-2xl font-extrabold font-heading text-maroon-deep">Payment QR Expired</h2>
            <p className="text-sm text-ink-secondary">
              The countdown ended and Razorpay QR closure has been requested. If you already completed a UPI payment, our server will automatically reconcile and record your receipt.
            </p>
            <Button variant="primary" size="lg" className="w-full" onClick={resetToWelcome}>
              <RotateCcw className="w-5 h-5" /> Return to Welcome Screen
            </Button>
          </div>
        )}
      </main>

      <footer className="px-8 py-3 bg-maroon-deep/60 border-t border-white/10 flex items-center justify-between text-xs text-gold-soft/80">
        <span>MandapamPro Smart Moi Kiosk • Powered by Innovation Hacks</span>
        <span>Device: {deviceId} • Secure Scoped Token Mode</span>
      </footer>
    </div>
  );
}
