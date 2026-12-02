import React, { useState } from 'react';
import { Plus, Trash2, WifiOff, CheckCircle2, ImageDown } from 'lucide-react';
import { Modal, Button, Input, Select } from '../ui/index.jsx';
import { GIFT_CATEGORIES, EXPENSE_CATEGORIES } from '../../config/constants.js';
import { apiRequest } from '../../lib/api.js';
import { rupeesToPaise } from '../../lib/format.js';
import { queueOfflineContribution } from '../../lib/offlineDb.js';
import { downloadReceiptImage } from '../../lib/receiptImage.js';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { useToast } from '../../contexts/ToastContext.jsx';

const DEFAULT_GIFT = {
  name: '',
  category: 'Silk Saree',
  quantity: 1,
  unit: 'pcs',
  weightGrams: '',
  estimatedValueRupees: '',
  notes: '',
};

export function ManualEntryModal({ open, onClose, events = [], defaultEventId = '', defaultTab = 'cash_only', onSuccess }) {
  const { activeOrgId, activeOrganization, activeMembership, isSuperAdmin, isOnline, refreshOfflineCount } = useAuth();
  const { toast } = useToast();

  const [eventId, setEventId] = useState(defaultEventId || events[0]?.eventId || '');
  const [contributionType, setContributionType] = useState(defaultTab);
  const [guestName, setGuestName] = useState('');
  const [nativePlace, setNativePlace] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [cashRupees, setCashRupees] = useState('');
  const [cashConfirmed, setCashConfirmed] = useState(false);
  const [extUpiRupees, setExtUpiRupees] = useState('');
  const [extUpiRef, setExtUpiRef] = useState('');
  const [gifts, setGifts] = useState([]);
  const [expenseCategory, setExpenseCategory] = useState('Food and Catering');
  const [expenseRupees, setExpenseRupees] = useState('');
  const [expenseRecipient, setExpenseRecipient] = useState('host');
  const [vendorName, setVendorName] = useState('');
  const [notes, setNotes] = useState('');
  const [autoSavePhoto, setAutoSavePhoto] = useState(true);
  const [language, setLanguage] = useState('ta');
  const [submitting, setSubmitting] = useState(false);

  const selectedEventId = eventId || defaultEventId || events[0]?.eventId || '';

  const needsCash = contributionType === 'cash_only' || contributionType === 'cash_plus_gifts';
  const needsExtUpi = contributionType === 'upi_only' || contributionType === 'upi_plus_gifts';
  const needsGifts =
    contributionType === 'gifts_only' ||
    contributionType === 'cash_plus_gifts' ||
    contributionType === 'upi_plus_gifts';
  const isExpense = contributionType === 'expense_sponsorship';

  const addGiftRow = () => setGifts((prev) => [...prev, { ...DEFAULT_GIFT }]);
  const updateGift = (idx, field, val) =>
    setGifts((prev) => prev.map((g, i) => (i === idx ? { ...g, [field]: val } : g)));
  const removeGift = (idx) => setGifts((prev) => prev.filter((_, i) => i !== idx));

  const resetForm = () => {
    setGuestName('');
    setNativePlace('');
    setGuestPhone('');
    setCashRupees('');
    setCashConfirmed(false);
    setExtUpiRupees('');
    setExtUpiRef('');
    setGifts([]);
    setExpenseRupees('');
    setVendorName('');
    setNotes('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!selectedEventId) {
      toast({ title: 'Please select an active event', variant: 'error' });
      return;
    }

    const cashAmountPaise = needsCash ? rupeesToPaise(cashRupees) : 0;
    const externalUpiAmountPaise = needsExtUpi ? rupeesToPaise(extUpiRupees) : 0;

    if (cashAmountPaise > 0 && !cashConfirmed) {
      toast({
        title: 'Cash Confirmation Required',
        description: 'Please confirm that cash was physically received at the counter.',
        variant: 'warning',
      });
      return;
    }

    const formattedGifts = needsGifts
      ? gifts
          .filter((g) => g.name.trim())
          .map((g) => ({
            name: g.name.trim(),
            category: g.category,
            quantity: Number(g.quantity || 1),
            unit: g.unit || 'pcs',
            weightGrams: g.weightGrams ? Number(g.weightGrams) : null,
            estimatedValuePaise: rupeesToPaise(g.estimatedValueRupees || 0),
            notes: g.notes || '',
          }))
      : [];

    const payload = {
      organizationId: activeOrgId,
      eventId: selectedEventId,
      guestName: guestName.trim(),
      nativePlace: nativePlace.trim(),
      guestPhone: guestPhone.trim(),
      contributionType,
      cashAmountPaise,
      externalUpiAmountPaise,
      externalUpiReference: extUpiRef.trim(),
      cashConfirmedReceived: cashConfirmed,
      gifts: formattedGifts,
      expenseSponsorship: isExpense
        ? {
            category: expenseCategory,
            amountPaise: rupeesToPaise(expenseRupees),
            paymentRecipient: expenseRecipient,
            vendorName: vendorName.trim(),
            notes: notes.trim(),
          }
        : null,
      notes: notes.trim(),
      autoPrint: false,
      language,
    };

    const selectedEventObj = events.find((ev) => ev.eventId === selectedEventId);

    setSubmitting(true);
    try {
      // Offline cash/gift resilience via IndexedDB (never verifies online UPI offline!)
      if (!isOnline) {
        if (externalUpiAmountPaise > 0) {
          toast({
            title: 'Offline Mode Restriction',
            description: 'Only cash and gift entries can be recorded while offline.',
            variant: 'warning',
          });
          setSubmitting(false);
          return;
        }
        const queued = await queueOfflineContribution(payload);
        await refreshOfflineCount(activeOrgId);
        if (autoSavePhoto) {
          downloadReceiptImage({
            mandapamName: activeOrganization?.mandapamName || 'MandapamPro',
            mandapamLocation: activeOrganization ? `${activeOrganization.district}, ${activeOrganization.state}` : '',
            eventName: selectedEventObj?.eventName || 'Event',
            eventDate: selectedEventObj?.eventDate,
            receiptNumber: queued.clientEntryId.slice(0, 14),
            serialNumber: 'OFFLINE',
            guestName: payload.guestName,
            nativePlace: payload.nativePlace,
            cashAmountPaise: payload.cashAmountPaise,
            gifts: payload.gifts,
            expenseSponsorship: payload.expenseSponsorship,
            paymentStatus: 'OFFLINE QUEUED',
            providerReference: 'CASH-OFFLINE',
            language,
          });
        }
        toast({
          title: 'Saved Offline + Invoice Photo Downloaded',
          description: 'Entry safely stored in IndexedDB and will auto-sync once internet resumes.',
          variant: 'info',
        });
        resetForm();
        onClose();
        return;
      }

      const isPureDirectUpi = contributionType === 'upi_only' && externalUpiAmountPaise > 0 && cashAmountPaise === 0;
      if (isPureDirectUpi) {
        // Direct-to-Client UPI Moi: recorded as PENDING VERIFICATION — never trusted until matched to an actual receipt/UTR.
        const rec = await apiRequest('/contributions/direct-upi', {
          method: 'POST',
          body: {
            organizationId: activeOrgId,
            eventId: selectedEventId,
            guestName: payload.guestName,
            nativePlace: payload.nativePlace,
            guestPhone: payload.guestPhone,
            amountPaise: externalUpiAmountPaise,
            payerUpiRef: extUpiRef.trim(),
          },
        });
        const canConfirm = activeMembership?.role === 'owner' || isSuperAdmin;
        if (canConfirm && extUpiRef.trim().length >= 6) {
          const conf = await apiRequest(`/contributions/direct-upi/${rec.contribution.contributionId}/confirm`, {
            method: 'POST',
            body: { organizationId: activeOrgId, eventId: selectedEventId, bankReference: extUpiRef.trim() },
          });
          if (autoSavePhoto) {
            downloadReceiptImage({
              mandapamName: activeOrganization?.mandapamName || 'MandapamPro',
              mandapamLocation: activeOrganization ? `${activeOrganization.district}, ${activeOrganization.state}` : '',
              eventName: selectedEventObj?.eventName || 'Event',
              eventDate: selectedEventObj?.eventDate,
              receiptNumber: conf.receiptNumber,
              serialNumber: conf.serialNumber,
              utrNumber: extUpiRef.trim(),
              guestName: payload.guestName,
              nativePlace: payload.nativePlace,
              externalUpiAmountPaise,
              paymentStatus: 'CONFIRMED',
              providerReference: extUpiRef.trim(),
              language,
            });
          }
          toast({ title: `Direct UPI Moi confirmed • Serial #${conf.serialNumber}`, description: 'Received directly by the client — no commission deducted.', variant: 'success' });
        } else {
          toast({
            title: 'Direct UPI Moi saved — pending verification',
            description: 'Confirm it from the event Settlements tab after matching the actual UPI receipt (UTR).',
            variant: 'info',
          });
        }
        resetForm();
        onSuccess?.(rec);
        onClose();
        return;
      }

      const endpoint = contributionType === 'gifts_only' ? '/contributions/gifts' : '/contributions/cash';
      const res = await apiRequest(endpoint, { method: 'POST', body: payload });
      const contrib = res.contribution;

      // Auto-save crisp PNG Invoice Photo immediately upon successful transaction (zero printer required!)
      if (autoSavePhoto && contrib) {
        downloadReceiptImage({
          mandapamName: activeOrganization?.mandapamName || 'MandapamPro',
          mandapamLocation: activeOrganization ? `${activeOrganization.district}, ${activeOrganization.state}` : '',
          eventName: selectedEventObj?.eventName || 'Event',
          eventDate: selectedEventObj?.eventDate,
          receiptNumber: contrib.receiptNumber,
          serialNumber: contrib.serialNumber,
          uniqueMemberId: contrib.uniqueMemberId,
          utrNumber: contrib.utrNumber || contrib.providerReference,
          paymentDate: contrib.paymentDate,
          paymentTimestampDisplay: contrib.paymentTimestampDisplay,
          guestName: contrib.guestName,
          nativePlace: contrib.nativePlace,
          guestPhone: contrib.guestPhone,
          cashAmountPaise: contrib.cashAmountPaise,
          onlineAmountPaise: contrib.onlineAmountPaise,
          externalUpiAmountPaise: contrib.externalUpiAmountPaise,
          gifts: contrib.gifts,
          expenseSponsorship: contrib.expenseSponsorship,
          paymentStatus: contrib.paymentStatus,
          providerReference: contrib.providerReference,
          language,
          createdAt: contrib.createdAt,
        });
      }

      toast({
        title: `Entry Recorded • Serial #${contrib?.serialNumber}`,
        description: autoSavePhoto
          ? `Invoice photo (${contrib?.receiptNumber}.png) saved automatically!`
          : `Receipt ${contrib?.receiptNumber} generated for ${guestName}.`,
        variant: 'success',
      });
      resetForm();
      onSuccess?.(res);
      onClose();
    } catch (err) {
      toast({ title: 'Could not record entry', description: err.message, variant: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Counter Entry — Cash, Gifts & Expenses"
      subtitle="Fast operator entry with sequential serial allocation and automatic PNG invoice photo download."
      maxWidth="max-w-2xl"
    >
      {!isOnline && (
        <div className="mb-5 p-3.5 rounded-xl bg-amber-50 border border-amber-200 flex items-center gap-2.5 text-sm text-amber-900">
          <WifiOff className="w-4 h-4 shrink-0" />
          <span>Offline Mode Active: Cash & gift entries will queue safely in IndexedDB and auto-sync when online.</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Select
            label="Event / Function"
            value={selectedEventId}
            onChange={(e) => setEventId(e.target.value)}
            required
          >
            {events.map((ev) => (
              <option key={ev.eventId} value={ev.eventId}>
                {ev.eventName} ({ev.status})
              </option>
            ))}
          </Select>

          <Select
            label="Contribution Mode"
            value={contributionType}
            onChange={(e) => {
              const next = e.target.value;
              setContributionType(next);
              if (
                (next === 'gifts_only' || next === 'cash_plus_gifts' || next === 'upi_plus_gifts') &&
                gifts.length === 0
              ) {
                setGifts([{ ...DEFAULT_GIFT }]);
              }
            }}
          >
            <option value="cash_only">Cash Only</option>
            <option value="cash_plus_gifts">Cash + Gifts</option>
            <option value="gifts_only">Gifts / Seer Varisai Only</option>
            <option value="upi_only">Direct UPI to Client (pending verification)</option>
            <option value="upi_plus_gifts">External UPI + Gifts</option>
            <option value="expense_sponsorship">Expense Sponsorship</option>
          </Select>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Input
            label="Guest / Sponsor Name"
            placeholder="e.g. Murugan S"
            value={guestName}
            onChange={(e) => setGuestName(e.target.value)}
            required
          />
          <Input
            label="Native Place / Oor"
            placeholder="e.g. Erode"
            value={nativePlace}
            onChange={(e) => setNativePlace(e.target.value)}
            required
          />
        </div>

        {/* Cash Section */}
        {needsCash && (
          <div className="p-4 rounded-xl bg-ivory-warm border border-ivory-border space-y-3">
            <Input
              label="Cash Amount (₹)"
              type="number"
              min="1"
              step="1"
              placeholder="e.g. 5001"
              value={cashRupees}
              onChange={(e) => setCashRupees(e.target.value)}
              required
            />
            <div className="flex flex-wrap gap-2">
              {[101, 201, 501, 1001, 2001, 5001, 10001].map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => setCashRupees(String(amt))}
                  className="px-3 py-1 rounded-full text-xs font-bold bg-white border border-ivory-border hover:border-maroon-primary text-maroon-primary tabular-nums"
                >
                  ₹{amt.toLocaleString('en-IN')}
                </button>
              ))}
            </div>
            <label className="flex items-center gap-2.5 pt-1 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={cashConfirmed}
                onChange={(e) => setCashConfirmed(e.target.checked)}
                className="w-5 h-5 accent-maroon-primary rounded"
              />
              <span className="text-sm font-semibold text-maroon-deep">
                I confirm physical cash has been counted and received at the counter.
              </span>
            </label>
          </div>
        )}

        {/* External Manual UPI Section (Explicitly labeled separate from Razorpay Settlement!) */}
        {needsExtUpi && (
          <div className="p-4 rounded-xl bg-amber-50/70 border border-amber-200 space-y-3">
            <p className="text-xs font-semibold text-amber-900">
              Note: Manually recorded external UPI payments are tracked separately and excluded from Razorpay Route settlements.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Direct UPI Amount (₹)"
                type="number"
                min="1"
                value={extUpiRupees}
                onChange={(e) => setExtUpiRupees(e.target.value)}
                required
              />
              <Input
                label="UPI Reference / UTR"
                placeholder="e.g. GPAY-432198"
                value={extUpiRef}
                onChange={(e) => setExtUpiRef(e.target.value)}
              />
            </div>
          </div>
        )}

        {/* Multiple Gifts / Seer Varisai Items */}
        {needsGifts && (
          <div className="p-4 rounded-xl bg-pastel-lavender/40 border border-indigo-200/70 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="font-bold text-sm text-maroon-deep">Gifts & Seer Varisai Items</h4>
                <p className="text-xs text-ink-secondary">Estimated values are tracked strictly separate from monetary Moi.</p>
              </div>
              <Button variant="outline" size="sm" onClick={addGiftRow}>
                <Plus className="w-4 h-4" /> Add Gift Item
              </Button>
            </div>
            {gifts.map((g, idx) => (
              <div key={idx} className="p-3.5 bg-white rounded-xl border border-ivory-border space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <Input
                    label="Item Name"
                    placeholder="e.g. Kanchipuram Silk Saree"
                    value={g.name}
                    onChange={(e) => updateGift(idx, 'name', e.target.value)}
                    required
                  />
                  <Select
                    label="Category"
                    value={g.category}
                    onChange={(e) => updateGift(idx, 'category', e.target.value)}
                    options={GIFT_CATEGORIES}
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <Input
                      label="Qty"
                      type="number"
                      min="1"
                      value={g.quantity}
                      onChange={(e) => updateGift(idx, 'quantity', e.target.value)}
                    />
                    <Input
                      label="Est. ₹ (Opt.)"
                      type="number"
                      min="0"
                      value={g.estimatedValueRupees}
                      onChange={(e) => updateGift(idx, 'estimatedValueRupees', e.target.value)}
                    />
                  </div>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <input
                    type="text"
                    placeholder="Weight (g) or item notes..."
                    value={g.notes}
                    onChange={(e) => updateGift(idx, 'notes', e.target.value)}
                    className="flex-1 h-9 px-3 text-xs rounded-lg border border-ivory-border"
                  />
                  {gifts.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeGift(idx)}
                      className="text-status-error hover:bg-red-50 p-2 rounded-lg"
                      aria-label="Remove gift"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Expense Sponsorship */}
        {isExpense && (
          <div className="p-4 rounded-xl bg-pastel-blue/50 border border-sky-200 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Select
                label="Expense Category"
                value={expenseCategory}
                onChange={(e) => setExpenseCategory(e.target.value)}
                options={EXPENSE_CATEGORIES}
              />
              <Input
                label="Sponsored Amount (₹)"
                type="number"
                min="1"
                value={expenseRupees}
                onChange={(e) => setExpenseRupees(e.target.value)}
                required
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Select
                label="Payment Recipient"
                value={expenseRecipient}
                onChange={(e) => setExpenseRecipient(e.target.value)}
                options={[
                  { value: 'host', label: 'Received by Host Family' },
                  { value: 'vendor', label: 'Paid Directly to Vendor' },
                ]}
              />
              <Input
                label="Vendor Name (If Paid to Vendor)"
                placeholder="e.g. Annapoorna Caterers"
                value={vendorName}
                onChange={(e) => setVendorName(e.target.value)}
              />
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Input
            label="Guest Mobile (Optional)"
            placeholder="+91 98422..."
            value={guestPhone}
            onChange={(e) => setGuestPhone(e.target.value)}
          />
          <Select
            label="Receipt Language"
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            options={[
              { value: 'en', label: 'English' },
              { value: 'ta', label: 'Tamil (தமிழ்)' },
              { value: 'hi', label: 'Hindi (हिन्दी)' },
            ]}
          />
          <Input label="Notes" placeholder="Optional counter note" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-ivory-border">
          <label className="flex items-center gap-2 text-sm font-medium text-ink-primary cursor-pointer">
            <input
              type="checkbox"
              checked={autoSavePhoto}
              onChange={(e) => setAutoSavePhoto(e.target.checked)}
              className="w-4 h-4 accent-maroon-primary"
            />
            <ImageDown className="w-4 h-4 text-maroon-primary" />
            Auto-save Invoice Photo (PNG)
          </label>

          <div className="flex items-center gap-3">
            <Button variant="outline" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" disabled={submitting}>
              <CheckCircle2 className="w-4 h-4" />
              {submitting ? 'Saving...' : isOnline ? 'Confirm & Record' : 'Queue Offline'}
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
