import React, { useEffect, useState, useCallback } from 'react';
import { MonitorSmartphone, Plus, ExternalLink, Printer, KeyRound, Copy } from 'lucide-react';
import { Card, Button, StatusBadge, Modal, Input, Select } from '../components/ui/index.jsx';
import { useAuth } from '../contexts/AuthContext.jsx';
import { useToast } from '../contexts/ToastContext.jsx';
import { apiRequest } from '../lib/api.js';

export default function KiosksPage() {
  const { activeOrgId } = useAuth();
  const { toast } = useToast();
  const [kiosks, setKiosks] = useState([]);
  const [events, setEvents] = useState([]);
  const [addOpen, setAddOpen] = useState(false);
  const [pairedSecret, setPairedSecret] = useState(null);
  const [form, setForm] = useState({ deviceName: '', assignedLocation: 'Main Hall Entrance', eventId: '', printerWidthMm: 80 });

  const load = useCallback(async () => {
    if (!activeOrgId) return;
    const [kRes, evRes] = await Promise.all([
      apiRequest(`/kiosks?organizationId=${activeOrgId}`),
      apiRequest(`/events?organizationId=${activeOrgId}`),
    ]);
    setKiosks(kRes.kiosks || []);
    setEvents(evRes.events || []);
    if (!form.eventId && evRes.events?.[0]) {
      setForm((f) => ({ ...f, eventId: evRes.events[0].eventId }));
    }
  }, [activeOrgId]);

  useEffect(() => { load(); }, [load]);

  const handleRegister = async (e) => {
    e.preventDefault();
    try {
      const res = await apiRequest('/kiosks/register', {
        method: 'POST',
        body: { organizationId: activeOrgId, ...form, printerWidthMm: Number(form.printerWidthMm) },
      });
      setPairedSecret({ deviceId: res.kiosk.deviceId, token: res.deviceToken, path: res.kioskLaunchPath });
      setAddOpen(false);
      setForm({ deviceName: '', assignedLocation: 'Main Hall Entrance', eventId: events[0]?.eventId || '', printerWidthMm: 80 });
      toast({ title: 'Kiosk Registered', description: 'Copy the one-time launch URL to open ATM Mode on your touchscreen.', variant: 'success' });
      load();
    } catch (err) {
      toast({ title: 'Could not register kiosk', description: err.message, variant: 'error' });
    }
  };

  const handleAssignEvent = async (deviceId, assignedEventId) => {
    try {
      await apiRequest(`/kiosks/${deviceId}`, {
        method: 'PATCH',
        body: { organizationId: activeOrgId, assignedEventId },
      });
      toast({ title: 'Kiosk Event Updated', variant: 'success' });
      load();
    } catch (err) {
      toast({ title: 'Update failed', description: err.message, variant: 'error' });
    }
  };

  const handleRotateToken = async (deviceId) => {
    try {
      const res = await apiRequest(`/kiosks/${deviceId}`, {
        method: 'PATCH',
        body: { organizationId: activeOrgId, rotateToken: true },
      });
      setPairedSecret({ deviceId, token: res.deviceToken, path: res.kioskLaunchPath });
      toast({ title: 'New Kiosk Device Token Generated', variant: 'success' });
    } catch (err) {
      toast({ title: 'Token rotation failed', description: err.message, variant: 'error' });
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-[28px] md:text-[32px] font-extrabold font-heading text-maroon-deep">Smart Moi Kiosk Management</h1>
          <p className="text-sm text-ink-secondary mt-1">
            Register self-service touchscreen ATM kiosks with scoped device tokens (never exposing owner credentials).
          </p>
        </div>
        <Button variant="primary" size="md" onClick={() => setAddOpen(true)}>
          <Plus className="w-5 h-5" /> Register New Kiosk
        </Button>
      </div>

      {pairedSecret && (
        <div className="p-6 rounded-card bg-pastel-green border border-green-300 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-status-success">One-Time Kiosk Pairing Launch URL ({pairedSecret.deviceId})</h3>
            <button type="button" onClick={() => setPairedSecret(null)} className="text-xs underline text-ink-secondary">Dismiss</button>
          </div>
          <p className="text-xs text-ink-secondary">Save this launch link on the touchscreen browser. Device tokens are hashed in Firestore.</p>
          <div className="flex flex-wrap items-center gap-3">
            <code className="flex-1 p-2.5 rounded-xl bg-white border border-green-200 text-xs font-mono truncate">
              {window.location.origin}{pairedSecret.path}
            </code>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                navigator.clipboard.writeText(`${window.location.origin}${pairedSecret.path}`);
                toast({ title: 'Kiosk Launch URL Copied', variant: 'success' });
              }}
            >
              <Copy className="w-4 h-4" /> Copy
            </Button>
            <a href={pairedSecret.path} target="_blank" rel="noreferrer">
              <Button variant="primary" size="sm">Launch Kiosk ATM <ExternalLink className="w-4 h-4" /></Button>
            </a>
          </div>
        </div>
      )}

      <div className="grid md:grid-cols-2 gap-6">
        {kiosks.map((k) => {
          const demoLaunch = k.demoLaunchToken ? `/kiosk/${k.deviceId}?token=${encodeURIComponent(k.demoLaunchToken)}` : null;
          return (
            <Card key={k.deviceId} className="space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-2xl bg-pastel-cream text-maroon-primary flex items-center justify-center">
                    <MonitorSmartphone className="w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="font-bold text-lg text-maroon-deep">{k.deviceName}</h3>
                    <p className="text-xs text-ink-secondary">{k.deviceId} • {k.assignedLocation}</p>
                  </div>
                </div>
                <StatusBadge status={k.onlineStatus} />
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs bg-ivory-warm p-3.5 rounded-xl border border-ivory-border">
                <div>
                  <span className="text-ink-secondary">Thermal Printer</span>
                  <p className="font-bold text-ink-primary flex items-center gap-1 mt-0.5">
                    <Printer className="w-3.5 h-3.5 text-maroon-primary" /> {k.printerStatus || 'unknown'} ({k.printerWidthMm || 80}mm)
                  </p>
                </div>
                <div>
                  <span className="text-ink-secondary">Last Heartbeat</span>
                  <p className="font-bold text-ink-primary mt-0.5">
                    {k.lastHeartbeatAt ? new Date(k.lastHeartbeatAt).toLocaleTimeString('en-IN') : 'Never'}
                  </p>
                </div>
              </div>

              <Select
                label="Assigned Event"
                value={k.assignedEventId || ''}
                onChange={(e) => handleAssignEvent(k.deviceId, e.target.value)}
              >
                <option value="">-- Unassigned --</option>
                {events.map((ev) => (
                  <option key={ev.eventId} value={ev.eventId}>{ev.eventName} ({ev.status})</option>
                ))}
              </Select>

              <div className="flex flex-wrap gap-2.5 pt-1">
                {demoLaunch && (
                  <a href={demoLaunch} target="_blank" rel="noreferrer" className="flex-1">
                    <Button variant="gold" size="sm" className="w-full">
                      Open Kiosk ATM <ExternalLink className="w-4 h-4" />
                    </Button>
                  </a>
                )}
                <Button variant="outline" size="sm" onClick={() => handleRotateToken(k.deviceId)}>
                  <KeyRound className="w-4 h-4" /> Generate Launch URL
                </Button>
              </div>
            </Card>
          );
        })}
      </div>

      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Register Smart Moi Kiosk" maxWidth="max-w-lg">
        <form onSubmit={handleRegister} className="space-y-4">
          <Input label="Kiosk Device Name" placeholder="e.g. Main Lobby Kiosk #2" value={form.deviceName} onChange={(e) => setForm({ ...form, deviceName: e.target.value })} required />
          <Input label="Assigned Hall / Location" value={form.assignedLocation} onChange={(e) => setForm({ ...form, assignedLocation: e.target.value })} required />
          <div className="grid sm:grid-cols-2 gap-4">
            <Select label="Assign Active Event" value={form.eventId} onChange={(e) => setForm({ ...form, eventId: e.target.value })}>
              <option value="">Select event...</option>
              {events.map((ev) => <option key={ev.eventId} value={ev.eventId}>{ev.eventName}</option>)}
            </Select>
            <Select
              label="Thermal Printer Width"
              value={form.printerWidthMm}
              onChange={(e) => setForm({ ...form, printerWidthMm: Number(e.target.value) })}
              options={[
                { value: 80, label: '80mm Thermal' },
                { value: 58, label: '58mm Thermal' },
              ]}
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <Button variant="outline" size="sm" onClick={() => setAddOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary" size="sm">Register Kiosk</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
