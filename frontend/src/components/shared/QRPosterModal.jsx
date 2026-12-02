import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Download, Printer, Copy, Share2, Maximize2, ExternalLink, Check } from 'lucide-react';
import { Modal, Button } from '../ui/index.jsx';
import { MandapamLogo } from '../brand/MandapamLogo.jsx';
import { useToast } from '../../contexts/ToastContext.jsx';
import { formatDateIN } from '../../lib/format.js';

export function QRPosterModal({ open, onClose, event, organization }) {
  const { toast } = useToast();
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copied, setCopied] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);

  const eventUrl = event?.publicToken
    ? `${window.location.origin}/e/${event.publicToken}`
    : event?.publicUrl || '';

  useEffect(() => {
    if (!open || !eventUrl) return;
    QRCode.toDataURL(eventUrl, {
      errorCorrectionLevel: 'H',
      width: 640,
      margin: 2,
      color: { dark: '#650019', light: '#FFFFFF' },
    })
      .then(setQrDataUrl)
      .catch(() => {});
  }, [open, eventUrl]);

  const handleDownloadPng = () => {
    if (!qrDataUrl) return;
    const a = document.createElement('a');
    a.href = qrDataUrl;
    a.download = `${event?.eventId || 'event'}_website_qr.png`;
    a.click();
    toast({ title: 'QR PNG Downloaded', variant: 'success' });
  };

  const handleCopyLink = async () => {
    await navigator.clipboard.writeText(eventUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    toast({ title: 'Event Link Copied', description: eventUrl, variant: 'success' });
  };

  const handleShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: `${event?.eventName} — Digital Moi`,
          text: `Send your blessings & Moi contribution for ${event?.eventName} at ${organization?.mandapamName}`,
          url: eventUrl,
        });
      } catch {
        // user cancelled
      }
    } else {
      handleCopyLink();
    }
  };

  const handlePrintA4Poster = () => {
    const win = window.open('', '_blank', 'width=840,height=1080');
    if (!win) return;
    win.document.write(`
      <!doctype html>
      <html>
        <head>
          <title>${event?.eventName} — A4 Event QR Poster</title>
          <style>
            @page { size: A4; margin: 14mm; }
            body { font-family: 'Segoe UI', sans-serif; margin: 0; background: #FAF7F2; color: #241B1B; }
            .poster { border: 6px double #800020; border-radius: 20px; background: #FFF9EF; padding: 36px; text-align: center; min-height: 252mm; box-sizing: border-box; display: flex; flex-direction: column; justify-content: space-between; }
            .top { background: #79091D; color: #FFF; padding: 24px; border-radius: 14px; border-bottom: 5px solid #F4B942; }
            .brand { color: #F4B942; font-size: 14px; letter-spacing: 3px; font-weight: 700; }
            .hall { font-size: 28px; margin: 8px 0 4px; }
            .event { font-size: 34px; color: #650019; font-weight: 800; margin: 22px 0 8px; }
            .meta { font-size: 16px; color: #746A65; margin-bottom: 24px; }
            .qr-box { display: inline-block; background: #FFF; padding: 24px; border-radius: 20px; border: 3px solid #D4A437; }
            .qr-box img { width: 320px; height: 320px; display: block; }
            .scan { font-size: 22px; font-weight: 700; color: #800020; margin-top: 22px; }
            .tamil { font-size: 18px; color: #650019; margin-top: 6px; }
            .foot { font-size: 13px; color: #746A65; border-top: 1px solid #E8DED1; padding-top: 14px; }
          </style>
        </head>
        <body>
          <div class="poster">
            <div class="top">
              <div class="brand">MANDAPAMPRO • TRADITION MEETS TECHNOLOGY</div>
              <div class="hall">${organization?.mandapamName || 'Mandapam'}</div>
              <div style="font-size:14px;color:#FFF0C7;">${organization?.district || ''}, ${organization?.state || ''}</div>
            </div>
            <div>
              <div class="event">${event?.eventName || ''}</div>
              <div class="meta">Host: ${event?.hostName || ''} &nbsp;|&nbsp; Date: ${formatDateIN(event?.eventDate)} &nbsp;|&nbsp; ID: ${event?.eventId || ''}</div>
              <div class="qr-box"><img src="${qrDataUrl}" alt="Event Website QR" /></div>
              <div class="scan">Scan to Send Your Blessings & Digital Moi</div>
              <div class="tamil">உங்கள் அன்பான மொய் செலுத்த QR குறியீட்டை ஸ்கேன் செய்யவும்</div>
              <p style="font-size:14px;color:#746A65;margin-top:12px;">No App Installation • No Registration • Instant Verified Digital Receipt</p>
            </div>
            <div class="foot">Powered by MandapamPro (Innovation Hacks) • Secure UPI via Razorpay • ${eventUrl}</div>
          </div>
          <script>window.onload = () => { window.print(); };</script>
        </body>
      </html>
    `);
    win.document.close();
  };

  if (fullscreen && open) {
    return (
      <div className="fixed inset-0 z-[60] bg-maroon-deep text-white flex flex-col items-center justify-center p-8 text-center">
        <MandapamLogo light size="lg" />
        <h1 className="text-4xl font-bold mt-6 font-heading text-gold-soft">{event?.eventName}</h1>
        <p className="text-lg text-white/80 mt-2">{organization?.mandapamName} • {formatDateIN(event?.eventDate)}</p>
        {qrDataUrl && (
          <div className="mt-8 p-6 bg-white rounded-3xl border-4 border-gold-yellow shadow-2xl">
            <img src={qrDataUrl} alt="Event Website QR" className="w-80 h-80" />
          </div>
        )}
        <p className="text-2xl font-bold text-gold-yellow mt-8">Scan with Your Phone Camera to Contribute</p>
        <p className="text-base text-gold-soft/90 mt-1">உங்கள் அன்பான மொய் செலுத்த ஸ்கேன் செய்யவும் • No App Needed</p>
        <Button variant="gold" size="sm" className="mt-8" onClick={() => setFullscreen(false)}>
          Exit Full-Screen Display
        </Button>
      </div>
    );
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Event Website QR Code (Type A)"
      subtitle="Opens the guest self-service contribution webpage — automatically deactivates when event ends."
      maxWidth="max-w-xl"
    >
      {event && (
        <div className="flex flex-col items-center text-center">
          <div className="bg-ivory-warm border-2 border-gold-premium/40 rounded-2xl p-6 inline-flex flex-col items-center">
            {qrDataUrl ? (
              <img src={qrDataUrl} alt="Event Website QR" className="w-60 h-60 rounded-xl bg-white p-2 shadow-sm" />
            ) : (
              <div className="w-60 h-60 bg-white rounded-xl animate-pulse" />
            )}
            <p className="font-bold text-maroon-deep mt-4 text-lg">{event.eventName}</p>
            <p className="text-xs text-ink-secondary mt-0.5">Event ID: {event.eventId} • Valid during active event window</p>
          </div>

          <div className="w-full mt-5 p-3 rounded-xl bg-ivory-main border border-ivory-border flex items-center justify-between gap-2 text-xs">
            <span className="truncate font-mono text-ink-secondary">{eventUrl}</span>
            <a
              href={eventUrl}
              target="_blank"
              rel="noreferrer"
              className="text-maroon-primary font-semibold inline-flex items-center gap-1 shrink-0 hover:underline"
            >
              Open <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 w-full mt-6">
            <Button variant="primary" size="sm" onClick={handleDownloadPng}>
              <Download className="w-4 h-4" /> PNG
            </Button>
            <Button variant="gold" size="sm" onClick={handlePrintA4Poster}>
              <Printer className="w-4 h-4" /> A4 Poster
            </Button>
            <Button variant="outline" size="sm" onClick={() => setFullscreen(true)}>
              <Maximize2 className="w-4 h-4" /> Display
            </Button>
            <Button variant="outline" size="sm" onClick={handleCopyLink}>
              {copied ? <Check className="w-4 h-4 text-status-success" /> : <Copy className="w-4 h-4" />}
              {copied ? 'Copied' : 'Copy'}
            </Button>
          </div>

          <Button variant="ghost" size="sm" className="mt-3 w-full" onClick={handleShare}>
            <Share2 className="w-4 h-4" /> Share Event Link
          </Button>
        </div>
      )}
    </Modal>
  );
}
