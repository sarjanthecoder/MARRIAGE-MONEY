import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { LogOut, CalendarDays, Wallet, ArrowLeft } from 'lucide-react';
import { MandapamLogo } from '../components/brand/MandapamLogo.jsx';
import { Card, Button, Badge, Skeleton, EmptyState } from '../components/ui/index.jsx';
import { SettlementPanel } from '../components/finance/SettlementPanel.jsx';
import { useAuth } from '../contexts/AuthContext.jsx';
import { apiRequest } from '../lib/api.js';
import { formatINR, formatDateIN } from '../lib/format.js';

const money = (p) => formatINR(p, { showPaise: true });

/**
 * Event Client Portal (/client/events) — secure, own-events-only view of Cash vs Direct UPI vs Provider-Managed Moi,
 * beneficiary registration, ₹ service charge payment, eligible payout request and report downloads.
 */
export default function ClientEventPortalPage() {
  const { eventId } = useParams();
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [events, setEvents] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    apiRequest('/finance/client/my-events')
      .then((r) => setEvents(r.events))
      .catch((e) => setError(e.message));
  }, []);

  const selected = events?.find((e) => e.eventId === eventId);

  return (
    <div className="min-h-screen wedding-ivory-surface">
      <header className="wedding-crimson-surface text-white">
        <div className="max-w-5xl mx-auto px-5 py-4 flex items-center justify-between gap-3">
          <Link to="/client/events" className="flex items-center gap-2">
            <MandapamLogo collapsed light size="sm" />
            <span className="font-display font-bold text-lg text-gold-soft">MandapamPro® — Event Client</span>
          </Link>
          <div className="flex items-center gap-3 text-sm">
            <span className="hidden sm:inline text-gold-soft/90">{user?.email}</span>
            <button
              type="button"
              onClick={() => { logout(); navigate('/login'); }}
              className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-[#E8B64A]/35"
            >
              <LogOut className="w-4 h-4" /> Sign out
            </button>
          </div>
        </div>
        <div className="silk-zari-strip w-full" />
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        {error && <Card><p className="text-status-error font-semibold">{error}</p></Card>}
        {!events && !error && <Skeleton className="h-64" />}

        {events && !eventId && (
          <>
            <div>
              <h1 className="text-[28px] font-extrabold font-heading text-maroon-deep">Your Events</h1>
              <p className="text-sm text-ink-secondary mt-1">You can only see events registered to your account.</p>
            </div>
            {events.length === 0 ? (
              <EmptyState icon={CalendarDays} title="No events linked to your account" description="Ask your mandapam to grant you event client access using your email." />
            ) : (
              <div className="grid sm:grid-cols-2 gap-4">
                {events.map((ev) => (
                  <Link key={ev.eventId} to={`/client/events/${ev.eventId}`}>
                    <Card className="hover:border-maroon-primary transition space-y-3 h-full">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="font-bold text-lg text-maroon-deep">{ev.eventName}</h3>
                          <p className="text-xs text-ink-secondary">{ev.mandapamName} • {formatDateIN(ev.eventDate)}</p>
                        </div>
                        <Badge variant={ev.status === 'active' ? 'success' : 'neutral'}>{ev.status}</Badge>
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-center">
                        <div className="rounded-xl bg-ivory-warm p-2"><p className="text-[10px] font-bold uppercase text-ink-secondary">Cash</p><p className="text-sm font-extrabold">{money(ev.metrics.cashMoiPaise)}</p></div>
                        <div className="rounded-xl bg-ivory-warm p-2"><p className="text-[10px] font-bold uppercase text-ink-secondary">Direct UPI</p><p className="text-sm font-extrabold">{money(ev.metrics.directToClientUpiMoiPaise)}</p></div>
                        <div className="rounded-xl bg-ivory-warm p-2"><p className="text-[10px] font-bold uppercase text-ink-secondary">Digital</p><p className="text-sm font-extrabold">{money(ev.metrics.providerManagedDigitalMoiPaise)}</p></div>
                      </div>
                      <p className="text-xs text-ink-secondary flex items-center gap-1.5"><Wallet className="w-3.5 h-3.5" /> Payout-eligible: <strong>{money(ev.metrics.availableDigitalPayoutBalancePaise)}</strong></p>
                    </Card>
                  </Link>
                ))}
              </div>
            )}
          </>
        )}

        {events && eventId && (
          <>
            <Link to="/client/events" className="inline-flex items-center gap-2 text-sm font-semibold text-maroon-primary">
              <ArrowLeft className="w-4 h-4" /> All events
            </Link>
            {selected ? (
              <>
                <div>
                  <h1 className="text-[26px] font-extrabold font-heading text-maroon-deep">{selected.eventName}</h1>
                  <p className="text-sm text-ink-secondary">{selected.mandapamName} • {formatDateIN(selected.eventDate)}</p>
                </div>
                <SettlementPanel eventId={selected.eventId} organizationId={selected.organizationId} viewerRole="event_client" />
              </>
            ) : (
              <EmptyState title="Event not found" description="This event is not linked to your account." action={<Link to="/client/events"><Button size="sm">Back</Button></Link>} />
            )}
          </>
        )}
      </main>
    </div>
  );
}
