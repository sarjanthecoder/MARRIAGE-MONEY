import React, { useEffect, useState, useCallback, useRef } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import {
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Clock,
  AlertTriangle,
  Download,
  Share2,
  Globe,
  Sparkles,
  ArrowRight,
  HeartHandshake,
} from 'lucide-react';
import { MandapamLogo } from '../components/brand/MandapamLogo.jsx';
import { KalashBannerArt } from '../components/brand/KalashBannerArt.jsx';
import {
  MarigoldToran,
  MandalaWatermark,
  SilkZariBorder,
} from '../components/wedding/WeddingArtwork.jsx';
import { Button, Input, Card, StatusBadge, Skeleton } from '../components/ui/index.jsx';
import { SUPPORTED_LANGUAGES } from '../config/constants.js';
import { useTranslation } from '../i18n/index.jsx';
import { useToast } from '../contexts/ToastContext.jsx';
import { apiRequest } from '../lib/api.js';
import { formatINR, formatDateIN, rupeesToPaise } from '../lib/format.js';
import {
  generateReceiptPngDataUrl,
  downloadReceiptImage,
  shareReceiptImage,
} from '../lib/receiptImage.js';

const QUICK_AMOUNTS = [101, 201, 501, 1001, 2001, 5001];

/**
 * /e/:publicToken — Mobile-First Zero-Login Guest Contribution Website (Section 12)
 * Zero app installation, zero registration, strict server validation & Razorpay Checkout!
 */
export function PublicGuestEventPage() {
  const { publicToken } = useParams();
  const { lang, setLang, t } = useTranslation();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [event, setEvent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [notFoundErr, setNotFoundErr] = useState('');

  const [guestName, setGuestName] = useState('');
  const [nativePlace, setNativePlace] = useState('');
  const [amountRupees, setAmountRupees] = useState('501');
  const [guestPhone, setGuestPhone] = useState('');
  const [relationship, setRelationship] = useState('');
  const [blessingMessage, setBlessingMessage] = useState('');
  const [paying, setPaying] = useState(false);
  const [method, setMethod] = useState('');
  const [payerUpiRef, setPayerUpiRef] = useState('');
  const [directDone, setDirectDone] = useState(null);

  useEffect(() => {
    setLoading(true);
    apiRequest(`/public/events/${publicToken}`, { skipAuth: true })
      .then((res) => {
        setEvent(res.event);
        setMethod(res.event.directUpiEnabled ? 'direct' : res.event.providerManagedMoiEnabled ? 'provider' : '');
      })
      .catch((err) => setNotFoundErr(err.message || 'Event link is invalid'))
      .finally(() => setLoading(false));
  }, [publicToken]);

  const handleDirectUpi = async () => {
    const amountPaise = rupeesToPaise(amountRupees);
    if (amountPaise < 100) {
      toast({ title: 'Enter an amount of at least ₹1', variant: 'warning' });
      return;
    }
    setPaying(true);
    try {
      const res = await apiRequest(`/public/events/${publicToken}/direct-upi`, {
        method: 'POST',
        skipAuth: true,
        body: { guestName: guestName.trim(), nativePlace: nativePlace.trim(), amountPaise, guestPhone: guestPhone.trim(), payerUpiRef: payerUpiRef.trim() },
      });
      const d = event.directUpiDetails;
      const link = `upi://pay?pa=${encodeURIComponent(d.upiId)}&pn=${encodeURIComponent(d.payeeName)}&am=${(amountPaise / 100).toFixed(2)}&cu=INR&tn=${encodeURIComponent(`Moi ${guestName.trim()}`)}`;
      setDirectDone({ ...res, link, amountPaise });
    } catch (err) {
      toast({ title: 'Unable to record Moi', description: err.message, variant: 'error' });
    } finally {
      setPaying(false);
    }
  };

  const handlePayNow = async (e) => {
    e.preventDefault();
    if (method === 'direct') {
      await handleDirectUpi();
      return;
    }
    if (method !== 'provider') return;
    const amountPaise = rupeesToPaise(amountRupees);
    if (amountPaise < 100) {
      toast({ title: 'Enter an amount of at least ₹1', variant: 'warning' });
      return;
    }

    setPaying(true);
    try {
      const orderRes = await apiRequest('/payments/create-order', {
        method: 'POST',
        skipAuth: true,
        body: {
          publicToken,
          guestName: guestName.trim(),
          nativePlace: nativePlace.trim(),
          amountPaise,
          guestPhone: guestPhone.trim(),
          relationship: relationship.trim(),
          blessingMessage: blessingMessage.trim(),
          language: lang,
        },
      });

      const { checkoutOptions, publicPaymentToken } = orderRes;

      if (typeof window.Razorpay !== 'function') {
        toast({
          title: 'Razorpay Checkout SDK Unavailable',
          description: 'Redirecting to payment status screen...',
          variant: 'warning',
        });
        navigate(`/payment/${publicPaymentToken}`);
        return;
      }

      const rzp = new window.Razorpay({
        ...checkoutOptions,
        handler: async (response) => {
          // NEVER trust frontend success alone — verify HMAC signature & payment API on server!
          try {
            const ver = await apiRequest('/payments/verify', {
              method: 'POST',
              skipAuth: true,
              body: {
                publicPaymentToken,
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
              },
            });
            if (ver.verified && ver.publicReceiptToken) {
              navigate(`/receipt/${ver.publicReceiptToken}`);
            } else {
              navigate(`/payment/${publicPaymentToken}`);
            }
          } catch {
            navigate(`/payment/${publicPaymentToken}`);
          }
        },
        modal: {
          ondismiss: () => {
            setPaying(false);
            toast({ title: 'Payment window closed', description: 'You can try again anytime.', variant: 'info' });
          },
        },
      });

      rzp.on('payment.failed', () => {
        setPaying(false);
        navigate(`/payment/${publicPaymentToken}`);
      });

      rzp.open();
    } catch (err) {
      toast({
        title: err.code === 'RAZORPAY_NOT_CONFIGURED' ? 'Razorpay Test Keys Required' : 'Unable to Start Payment',
        description: err.message,
        variant: 'error',
      });
      setPaying(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-ivory-main flex items-center justify-center p-6">
        <Skeleton className="w-full max-w-lg h-96" />
      </div>
    );
  }

  if (notFoundErr || !event) {
    return (
      <div className="min-h-screen bg-ivory-main flex items-center justify-center p-6">
        <Card className="max-w-md w-full text-center space-y-4">
          <XCircle className="w-12 h-12 text-status-error mx-auto" />
          <h1 className="text-xl font-bold text-maroon-deep">Invalid Event QR Link</h1>
          <p className="text-sm text-ink-secondary">{notFoundErr}</p>
          <Link to="/"><Button variant="primary" size="sm">Return to MandapamPro</Button></Link>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen wedding-ivory-surface pb-14 relative">
      {/* Ceremonial Royal Crimson Header */}
      <div className="wedding-crimson-surface text-white relative overflow-hidden">
        <MandalaWatermark className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[360px] opacity-65" />
        <MarigoldToran variant="left" seed={83} className="absolute top-0 left-0 w-full opacity-95" />
        <div className="max-w-xl mx-auto px-5 pt-14 sm:pt-16 pb-10 relative z-10">
          <div className="flex items-center justify-between gap-2 mb-5">
            <div className="flex items-center gap-2">
              <MandapamLogo collapsed light size="sm" />
              <span className="font-display font-bold text-lg text-gold-soft">MandapamPro®</span>
            </div>

            <div className="flex items-center gap-1.5 bg-white/10 border border-[#E8B64A]/40 rounded-full px-3 py-1.5">
              <Globe className="w-3.5 h-3.5 text-gold-yellow" />
              <select
                value={lang}
                onChange={(e) => setLang(e.target.value)}
                className="bg-transparent text-xs font-semibold text-white focus:outline-none cursor-pointer"
                aria-label="Select Guest Language"
              >
                {SUPPORTED_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code} className="text-ink-primary">
                    {l.nativeLabel}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[linear-gradient(180deg,#FFE89E_0%,#F4B942_100%)] text-maroon-deep text-xs font-extrabold shadow-sm">
            <Sparkles className="w-3.5 h-3.5" /> {event.mandapamName}
          </span>
          <h1 className="text-2xl sm:text-3xl font-bold font-display mt-3 leading-tight wedding-gold-text">
            {event.eventName}
          </h1>
          <p className="text-sm text-gold-soft/90 mt-1.5">
            Host: {event.hostName} • {formatDateIN(event.eventDate)}
          </p>
          <p className="text-xs text-ivory-warm/75 mt-0.5">{event.mandapamLocation}</p>
        </div>
        <KalashBannerArt className="absolute -right-6 bottom-2 w-36 h-36 opacity-25 pointer-events-none" />
        <div className="silk-zari-strip w-full" />
      </div>

      {/* Main Mobile-First Contribution Card */}
      <div className="max-w-xl mx-auto px-4 -mt-4 relative z-20">
        {!event.acceptingContributions ? (
          <Card ornate className="text-center space-y-4 border-2 border-maroon-primary/20">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-red-50 text-status-error flex items-center justify-center">
              <AlertTriangle className="w-8 h-8" />
            </div>
            <h2 className="text-xl font-bold font-display text-maroon-deep">
              {event.statusMessage || 'This event has ended. Contributions are no longer accepted.'}
            </h2>
            <p className="text-sm text-ink-secondary">
              Online UPI payment initiation is closed for <strong>{event.eventName}</strong>. Thank you for being part of the celebration!
            </p>
          </Card>
        ) : (
          <Card ornate className="space-y-6">
            <div>
              <h2 className="text-xl font-bold font-display text-maroon-deep flex items-center gap-2">
                <HeartHandshake className="w-5 h-5 text-maroon-primary" /> {t('guest.heading')}
              </h2>
              <p className="text-xs text-ink-secondary mt-1">
                No app installation • No sign-up • Instant server-verified digital receipt
              </p>
            </div>

            <form onSubmit={handlePayNow} className="space-y-5">
              <Input
                label={`${t('guest.yourName')} *`}
                placeholder="e.g. Murugan S"
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                required
              />

              <Input
                label={`${t('guest.nativePlace')} *`}
                placeholder="e.g. Erode"
                value={nativePlace}
                onChange={(e) => setNativePlace(e.target.value)}
                required
              />

              <div className="space-y-3">
                <Input
                  label={`${t('guest.amount')} *`}
                  type="number"
                  min={1}
                  max={5000000}
                  value={amountRupees}
                  onChange={(e) => setAmountRupees(e.target.value)}
                  className="text-xl font-extrabold tabular-nums text-maroon-deep"
                  required
                />
                <div className="grid grid-cols-3 gap-2.5">
                  {QUICK_AMOUNTS.map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setAmountRupees(String(amt))}
                      className={`h-11 rounded-xl border text-sm font-bold tabular-nums transition ${
                        Number(amountRupees) === amt
                          ? 'bg-maroon-primary text-white border-maroon-primary shadow-sm'
                          : 'bg-ivory-warm text-maroon-deep border-ivory-border hover:border-maroon-primary'
                      }`}
                    >
                      ₹{amt.toLocaleString('en-IN')}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4 pt-2 border-t border-ivory-border">
                <Input
                  label={t('guest.mobile')}
                  type="tel"
                  placeholder="+91 98422..."
                  value={guestPhone}
                  onChange={(e) => setGuestPhone(e.target.value)}
                />
                <Input
                  label={t('guest.relationship')}
                  placeholder="Friend / Relative / Colleague"
                  value={relationship}
                  onChange={(e) => setRelationship(e.target.value)}
                />
              </div>

              <Input
                label={t('guest.blessing')}
                placeholder="Wishing a lifetime of happiness and prosperity!"
                value={blessingMessage}
                onChange={(e) => setBlessingMessage(e.target.value)}
              />

              <div className="space-y-3 pt-2 border-t border-ivory-border">
                <p className="text-sm font-semibold text-ink-primary">Choose Moi method</p>
                <label className={`block p-4 rounded-xl border cursor-pointer ${method === 'direct' ? 'border-maroon-primary bg-gold-soft/40' : 'border-ivory-border bg-white'} ${!event.directUpiEnabled ? 'opacity-60 cursor-not-allowed' : ''}`}>
                  <div className="flex items-start gap-3">
                    <input type="radio" name="moi-method" className="mt-1" disabled={!event.directUpiEnabled} checked={method === 'direct'} onChange={() => setMethod('direct')} />
                    <div>
                      <p className="font-bold text-maroon-deep">Direct UPI to the family</p>
                      <p className="text-xs text-ink-secondary mt-0.5">
                        {event.directUpiEnabled
                          ? event.directUpiNotice
                          : event.directUpiDisabledReason || 'Direct UPI is not available for this event.'}
                      </p>
                    </div>
                  </div>
                </label>
                <label className={`block p-4 rounded-xl border cursor-pointer ${method === 'provider' ? 'border-maroon-primary bg-gold-soft/40' : 'border-ivory-border bg-white'} ${!event.providerManagedMoiEnabled ? 'opacity-60 cursor-not-allowed' : ''}`}>
                  <div className="flex items-start gap-3">
                    <input type="radio" name="moi-method" className="mt-1" disabled={!event.providerManagedMoiEnabled} checked={method === 'provider'} onChange={() => setMethod('provider')} />
                    <div>
                      <p className="font-bold text-maroon-deep">Digital Moi via Razorpay (instant receipt)</p>
                      <p className="text-xs text-ink-secondary mt-0.5">
                        {event.providerManagedMoiEnabled
                          ? event.providerManagedFeeDisclosure
                          : event.providerManagedDisabledReason}
                      </p>
                    </div>
                  </div>
                </label>
              </div>

              {method === 'direct' && (
                <Input
                  label="Your UPI transaction ID (optional)"
                  placeholder="UTR after you pay"
                  value={payerUpiRef}
                  onChange={(e) => setPayerUpiRef(e.target.value)}
                />
              )}

              {method ? (
                <Button type="submit" variant="primary" size="lg" className="w-full" disabled={paying}>
                  {paying
                    ? 'Please wait...'
                    : method === 'direct'
                    ? `Continue to UPI • ₹${Number(amountRupees || 0).toLocaleString('en-IN')}`
                    : `${t('guest.payNow')} • ₹${Number(amountRupees || 0).toLocaleString('en-IN')}`}
                  <ArrowRight className="w-5 h-5" />
                </Button>
              ) : (
                <p className="text-sm text-status-error font-semibold">Online Moi is not available right now. Please give your Moi at the counter.</p>
              )}
            </form>

            {directDone && (
              <div className="p-4 rounded-xl bg-pastel-green border border-green-200 space-y-3">
                <p className="font-bold text-status-success flex items-center gap-2"><CheckCircle2 className="w-5 h-5" /> Moi recorded — pending verification</p>
                <p className="text-sm text-ink-secondary">{directDone.message}</p>
                <a href={directDone.link} className="inline-flex"><Button variant="gold" size="sm">Open UPI app to pay ₹{(directDone.amountPaise / 100).toLocaleString('en-IN')}</Button></a>
                <p className="text-xs text-ink-secondary">Your receipt is issued only after the organizer verifies the actual UPI credit.</p>
              </div>
            )}

            <div className="flex items-center justify-center gap-2 text-xs text-ink-secondary pt-2 border-t border-ivory-border">
              <ShieldCheck className="w-4 h-4 text-status-success shrink-0" />
              <span>Server-verified payments only • Bank details are never shown • Zero data sharing</span>
            </div>
          </Card>
        )}
      </div>
      <SilkZariBorder height={22} className="fixed bottom-0 inset-x-0 z-30" />
    </div>
  );
}

/**
 * /payment/:secureToken — Real-Time Server-Verified Payment Status Screen
 */
export function PaymentStatusPage() {
  const { secureToken } = useParams();
  const [payment, setPayment] = useState(null);
  const [error, setError] = useState('');

  const poll = useCallback(async () => {
    try {
      const res = await apiRequest(`/payments/status/${secureToken}`, { skipAuth: true });
      setPayment(res.payment);
    } catch (err) {
      setError(err.message);
    }
  }, [secureToken]);

  useEffect(() => {
    poll();
    const timer = setInterval(poll, 3000);
    return () => clearInterval(timer);
  }, [poll]);

  return (
    <div className="min-h-screen bg-ivory-main flex items-center justify-center p-5">
      <Card className="max-w-md w-full text-center space-y-5">
        <MandapamLogo light={false} size="sm" />

        {error ? (
          <>
            <XCircle className="w-12 h-12 text-status-error mx-auto" />
            <h1 className="text-xl font-bold text-maroon-deep">Payment Record Not Found</h1>
            <p className="text-sm text-ink-secondary">{error}</p>
          </>
        ) : !payment ? (
          <Skeleton className="h-44 w-full" />
        ) : (
          <>
            <div className="flex justify-center">
              {payment.status === 'captured' ? (
                <CheckCircle2 className="w-16 h-16 text-status-success" />
              ) : payment.status === 'failed' || payment.status === 'expired' || payment.status === 'cancelled' ? (
                <XCircle className="w-16 h-16 text-status-error" />
              ) : (
                <Clock className="w-16 h-16 text-amber-600 animate-pulse" />
              )}
            </div>

            <div>
              <StatusBadge status={payment.status} />
              <h1 className="text-2xl font-extrabold font-heading text-maroon-deep mt-3 tabular-nums">
                {formatINR(payment.amountPaise)}
              </h1>
              <p className="text-sm text-ink-secondary mt-1">
                {payment.guestName} ({payment.nativePlace})
              </p>
            </div>

            <p className="text-xs text-ink-secondary bg-ivory-warm p-3.5 rounded-xl border border-ivory-border">
              {payment.status === 'captured'
                ? 'Verified directly via Razorpay server webhook & payment API. Receipt generated!'
                : payment.status === 'pending'
                ? 'Awaiting authoritative confirmation from Razorpay. This screen refreshes automatically.'
                : payment.failureReason || `Payment status: ${payment.status}`}
            </p>

            {payment.publicReceiptToken && (
              <Link to={`/receipt/${payment.publicReceiptToken}`}>
                <Button variant="primary" className="w-full">
                  View &amp; Download Verified Receipt <ArrowRight className="w-4 h-4" />
                </Button>
              </Link>
            )}
          </>
        )}
      </Card>
    </div>
  );
}

/**
 * /receipt/:secureToken — Guest Scoped Digital Receipt (Auto-Saves PNG Invoice Photo!)
 */
export function PublicReceiptPage() {
  const { secureToken } = useParams();
  const [receipt, setReceipt] = useState(null);
  const [photoUrl, setPhotoUrl] = useState('');
  const [autoSaved, setAutoSaved] = useState(false);
  const [error, setError] = useState('');
  const downloadedRef = useRef(false);

  const toImageData = (r) => ({
    mandapamName: r.mandapamName || 'MandapamPro',
    mandapamLocation: r.mandapamLocation || '',
    eventName: r.eventName || 'Event',
    eventDate: r.eventDate,
    receiptNumber: r.receiptNumber,
    serialNumber: r.serialNumber,
    uniqueMemberId: r.uniqueMemberId || '',
    utrNumber: r.utrNumber || r.providerReference || 'VERIFIED',
    paymentDate: r.paymentDate || '',
    paymentTimestampDisplay: r.paymentTimestampDisplay || '',
    guestName: r.guestName,
    nativePlace: r.nativePlace,
    cashAmountPaise: r.cashAmountPaise || 0,
    onlineAmountPaise: r.onlineAmountPaise || 0,
    gifts: r.gifts || [],
    paymentStatus: r.paymentStatus || 'CONFIRMED',
    providerReference: r.providerReference || 'VERIFIED',
    language: r.language || 'ta',
    createdAt: r.createdAt,
  });

  useEffect(() => {
    apiRequest(`/public/receipts/${secureToken}`, { skipAuth: true })
      .then((res) => {
        const r = res.receipt;
        setReceipt(r);
        const imgData = toImageData(r);
        setPhotoUrl(generateReceiptPngDataUrl(imgData));
        // Auto-save invoice photo PNG once when verified receipt loads
        if (!downloadedRef.current) {
          downloadedRef.current = true;
          downloadReceiptImage(imgData);
          setAutoSaved(true);
        }
      })
      .catch((err) => setError(err.message));
  }, [secureToken]);

  return (
    <div className="min-h-screen bg-ivory-main py-10 px-4 flex items-center justify-center">
      <Card className="max-w-md w-full space-y-5">
        <div className="text-center border-b border-ivory-border pb-4">
          <MandapamLogo light={false} size="sm" />
          <p className="text-xs font-bold uppercase tracking-widest text-maroon-primary mt-2">
            Verified Contribution Invoice
          </p>
          {autoSaved && (
            <p className="mt-2 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-pastel-green text-status-success text-xs font-bold">
              <CheckCircle2 className="w-3.5 h-3.5" /> Invoice Photo Saved Automatically!
            </p>
          )}
        </div>

        {error ? (
          <p className="text-center text-sm text-status-error">{error}</p>
        ) : !receipt ? (
          <Skeleton className="h-80 w-full" />
        ) : (
          <>
            {photoUrl && (
              <img
                src={photoUrl}
                alt="Verified MandapamPro Invoice Photo"
                className="w-full rounded-2xl border border-ivory-border shadow-md"
              />
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 no-print">
              <Button variant="primary" size="sm" onClick={() => downloadReceiptImage(toImageData(receipt))}>
                <Download className="w-4 h-4" /> Save Photo (PNG)
              </Button>
              <Button variant="success" size="sm" onClick={() => shareReceiptImage(toImageData(receipt))}>
                <Share2 className="w-4 h-4" /> Share WhatsApp
              </Button>
            </div>
          </>
        )}
      </Card>
    </div>
  );
}
