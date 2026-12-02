import React, { useEffect, useState } from 'react';
import { Download, Share2, CopyCheck, Printer } from 'lucide-react';
import { Modal, Button, Select } from '../ui/index.jsx';
import { apiRequest } from '../../lib/api.js';
import {
  generateReceiptPngDataUrl,
  downloadReceiptImage,
  shareReceiptImage,
} from '../../lib/receiptImage.js';
import { useAuth } from '../../contexts/AuthContext.jsx';
import { useToast } from '../../contexts/ToastContext.jsx';

export function ReceiptModal({ open, onClose, contribution, event, organization }) {
  const { activeOrgId } = useAuth();
  const { toast } = useToast();
  const [receiptLang, setReceiptLang] = useState(contribution?.language || 'ta');
  const [previewUrl, setPreviewUrl] = useState('');
  const [saving, setSaving] = useState(false);

  const buildData = (isDuplicate = false) => ({
    mandapamName: organization?.mandapamName || 'Sri Lakshmi Mahal',
    mandapamLocation: organization ? `${organization.district || ''}, ${organization.state || ''}` : '',
    eventName: event?.eventName || contribution?.eventName || 'Event',
    eventDate: event?.eventDate || contribution?.eventDate || contribution?.createdAt,
    receiptNumber: contribution?.receiptNumber || 'RCP-000001',
    serialNumber: contribution?.serialNumber || 1,
    uniqueMemberId: contribution?.uniqueMemberId || '',
    utrNumber: contribution?.utrNumber || contribution?.providerReference || contribution?.razorpayPaymentId || 'CASH-CONFIRMED',
    paymentDate: contribution?.paymentDate || '',
    paymentTimestampDisplay: contribution?.paymentTimestampDisplay || '',
    guestName: contribution?.guestName || 'Guest',
    nativePlace: contribution?.nativePlace || '',
    guestPhone: contribution?.guestPhone || '',
    cashAmountPaise: contribution?.cashAmountPaise || 0,
    onlineAmountPaise:
      contribution?.paymentStatus === 'captured' ? contribution?.onlineAmountPaise || 0 : 0,
    externalUpiAmountPaise: contribution?.externalUpiAmountPaise || 0,
    gifts: contribution?.gifts || [],
    expenseSponsorship: contribution?.expenseSponsorship || null,
    paymentStatus: contribution?.paymentStatus || 'CONFIRMED',
    providerReference: contribution?.providerReference || contribution?.razorpayPaymentId || 'CASH-CONFIRMED',
    language: receiptLang,
    isDuplicate,
    createdAt: contribution?.createdAt,
  });

  useEffect(() => {
    if (!open || !contribution) return;
    setPreviewUrl(generateReceiptPngDataUrl(buildData(false)));
  }, [open, contribution, receiptLang]);

  if (!contribution) return null;

  const handleSavePhoto = (isDuplicate = false) => {
    setSaving(true);
    try {
      const { filename } = downloadReceiptImage(buildData(isDuplicate));
      if (isDuplicate && contribution.receiptId) {
        apiRequest('/receipts/reprint', {
          method: 'POST',
          body: {
            organizationId: activeOrgId,
            eventId: contribution.eventId || event?.eventId,
            receiptId: contribution.receiptId,
            language: receiptLang,
            reason: 'Duplicate invoice photo downloaded',
          },
        }).catch(() => {});
      }
      toast({
        title: isDuplicate ? 'Duplicate Invoice Photo Saved' : 'Invoice Photo Saved (PNG)',
        description: filename,
        variant: 'success',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleShareWhatsApp = async () => {
    try {
      const res = await shareReceiptImage(buildData(false));
      toast({
        title: res.sharedNative ? 'Invoice Photo Shared' : 'Photo Saved & WhatsApp Opened',
        description: res.sharedNative ? 'Sent via system share.' : 'Attach the saved PNG photo in WhatsApp!',
        variant: 'success',
      });
    } catch {
      // user cancelled share sheet
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Digital Invoice Photo — ${contribution.receiptNumber || 'Preview'}`}
      subtitle="Paperless HD PNG invoice — saves directly to device & shares cleanly on WhatsApp (no printer needed)."
      maxWidth="max-w-lg"
    >
      <div className="flex flex-col items-center">
        {previewUrl && (
          <img
            src={previewUrl}
            alt="MandapamPro Digital Invoice Photo"
            className="w-full max-w-[360px] rounded-2xl border border-ivory-border shadow-md"
          />
        )}

        <div className="w-full mt-5">
          <Select
            label="Invoice Language"
            value={receiptLang}
            onChange={(e) => setReceiptLang(e.target.value)}
            options={[
              { value: 'ta', label: 'Tamil + English (தமிழ்)' },
              { value: 'en', label: 'English' },
              { value: 'hi', label: 'Hindi + English (हिन्दी)' },
              { value: 'te', label: 'Telugu + English (తెలుగు)' },
              { value: 'kn', label: 'Kannada + English (ಕನ್ನಡ)' },
              { value: 'ml', label: 'Malayalam + English (മലയാളം)' },
            ]}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full mt-5">
          <Button variant="primary" size="sm" onClick={() => handleSavePhoto(false)} disabled={saving}>
            <Download className="w-4 h-4" /> Save Invoice Photo (PNG)
          </Button>
          <Button variant="success" size="sm" onClick={handleShareWhatsApp}>
            <Share2 className="w-4 h-4" /> Share on WhatsApp
          </Button>
          <Button variant="gold" size="sm" onClick={() => handleSavePhoto(true)} disabled={saving}>
            <CopyCheck className="w-4 h-4" /> Save Duplicate Copy
          </Button>
          <Button variant="outline" size="sm" onClick={() => window.print()}>
            <Printer className="w-4 h-4" /> Optional Print
          </Button>
        </div>
      </div>
    </Modal>
  );
}
