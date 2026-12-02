import React from 'react';
import { Link } from 'react-router-dom';
import { Clock, CheckCircle2, ShieldAlert, ArrowRight, RefreshCw } from 'lucide-react';
import { Card, Button, StatusBadge } from '../components/ui/index.jsx';
import { MandapamLogo } from '../components/brand/MandapamLogo.jsx';
import { SilkZariBorder, OrnamentalDivider } from '../components/wedding/WeddingArtwork.jsx';
import { useAuth } from '../contexts/AuthContext.jsx';

export default function OnboardingPage() {
  const { activeOrganization, refreshProfile } = useAuth();
  const status = activeOrganization?.status || 'pending';

  return (
    <div className="min-h-screen wedding-ivory-surface flex flex-col justify-between">
      <div className="silk-zari-strip w-full" />
      <div className="max-w-2xl w-full mx-auto py-12 px-4 space-y-6">
        <div className="flex justify-center">
          <MandapamLogo light={false} />
        </div>

        <Card ornate className="text-center space-y-6">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-gold-soft text-maroon-primary flex items-center justify-center">
            {status === 'approved' ? (
              <CheckCircle2 className="w-9 h-9 text-status-success" />
            ) : status === 'suspended' || status === 'rejected' ? (
              <ShieldAlert className="w-9 h-9 text-status-error" />
            ) : (
              <Clock className="w-9 h-9 text-amber-600" />
            )}
          </div>

          <div>
            <div className="flex justify-center mb-3">
              <StatusBadge status={status} />
            </div>
            <h1 className="text-2xl font-bold font-display text-maroon-deep">
              {activeOrganization?.mandapamName || 'Mandapam Onboarding'}
            </h1>
            <OrnamentalDivider className="w-40 mx-auto my-2" />
            <p className="text-sm text-ink-secondary mt-2 max-w-lg mx-auto">
              {status === 'approved'
                ? 'Your mandapam has been approved by Innovation Hacks! You can create events, generate event QR codes, configure bank beneficiaries, and open kiosks.'
                : status === 'suspended'
                ? 'Your organization is currently suspended. Contact Innovation Hacks support for compliance review.'
                : 'Your mandapam registration is awaiting approval by an Innovation Hacks Super Administrator. Live payment collection remains locked until approved.'}
            </p>
          </div>

          <div className="text-left bg-ivory-warm border border-ivory-border rounded-2xl p-5 space-y-3 text-sm">
            <div className="flex justify-between">
              <span className="text-ink-secondary">Organization ID</span>
              <span className="font-mono font-bold text-ink-primary">{activeOrganization?.organizationId || 'Not created'}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-ink-secondary">Location</span>
              <span className="font-semibold text-ink-primary">
                {activeOrganization ? `${activeOrganization.district}, ${activeOrganization.state} — ${activeOrganization.pinCode}` : '—'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-ink-secondary">Number of Halls</span>
              <span className="font-semibold text-ink-primary">{activeOrganization?.numberOfHalls || '—'}</span>
            </div>
          </div>

          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <Button variant="outline" size="sm" onClick={refreshProfile}>
              <RefreshCw className="w-4 h-4" /> Refresh Approval Status
            </Button>
            {activeOrganization ? (
              <Link to="/dashboard">
                <Button variant="primary" size="sm">
                  Go to Dashboard <ArrowRight className="w-4 h-4" />
                </Button>
              </Link>
            ) : (
              <Link to="/register">
                <Button variant="primary" size="sm">
                  Register Mandapam <ArrowRight className="w-4 h-4" />
                </Button>
              </Link>
            )}
          </div>
        </Card>
      </div>
      <SilkZariBorder height={24} />
    </div>
  );
}
