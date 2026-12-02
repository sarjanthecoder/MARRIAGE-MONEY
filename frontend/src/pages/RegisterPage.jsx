import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Building2, CheckCircle2, ArrowRight } from 'lucide-react';
import { MandapamLogo } from '../components/brand/MandapamLogo.jsx';
import { Button, Card, Input, Select } from '../components/ui/index.jsx';
import {
  SilkZariBorder,
  PalaceWatermark,
  OrnamentalDivider,
} from '../components/wedding/WeddingArtwork.jsx';
import { INDIAN_STATES, SUPPORTED_LANGUAGES } from '../config/constants.js';
import { apiRequest } from '../lib/api.js';
import { useAuth } from '../contexts/AuthContext.jsx';
import { useToast } from '../contexts/ToastContext.jsx';
import { BankAccountFields, emptyBankForm, validateBankForm } from '../components/finance/BankAccountFields.jsx';

export default function RegisterPage() {
  const { registerAccount, refreshProfile } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    ownerName: '',
    mandapamName: '',
    email: '',
    password: '',
    mobileNumber: '',
    businessAddress: '',
    state: 'Tamil Nadu',
    district: '',
    pinCode: '',
    numberOfHalls: 1,
    preferredLanguage: 'en',
    gstNumber: '',
    panNumber: '',
    businessVerificationNotes: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [bank, setBank] = useState(emptyBankForm());

  const setField = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    const bankErrors = validateBankForm(bank);
    if (bankErrors.length) {
      toast({ title: 'Commission bank details incomplete', description: bankErrors[0], variant: 'warning' });
      return;
    }
    setSubmitting(true);
    try {
      // 1. Create owner user account
      await registerAccount({
        name: form.ownerName,
        email: form.email,
        password: form.password,
        phone: form.mobileNumber,
      });

      // 2. Register Mandapam organization (status starts as 'pending' awaiting Innovation Hacks approval)
      await apiRequest('/organizations/create', {
        method: 'POST',
        body: {
          ownerName: form.ownerName,
          mandapamName: form.mandapamName,
          email: form.email,
          mobileNumber: form.mobileNumber,
          businessAddress: form.businessAddress,
          state: form.state,
          district: form.district,
          pinCode: form.pinCode,
          numberOfHalls: Number(form.numberOfHalls),
          preferredLanguage: form.preferredLanguage,
          gstNumber: form.gstNumber,
          panNumber: form.panNumber,
          businessVerificationNotes: form.businessVerificationNotes,
          payoutBank: {
            ...bank,
            ownerLegalName: bank.ownerLegalName || form.ownerName,
            registeredMobileNumber: bank.registeredMobileNumber || form.mobileNumber.replace(/^\+?91/, ''),
            email: bank.email || form.email,
            kycPan: bank.kycPan || form.panNumber,
          },
        },
      });

      await refreshProfile();
      toast({
        title: 'Mandapam Registered Successfully!',
        description: 'Your registration has been submitted to Innovation Hacks for platform approval.',
        variant: 'success',
      });
      navigate('/onboarding');
    } catch (err) {
      toast({ title: 'Registration Error', description: err.message, variant: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen wedding-ivory-surface relative overflow-x-hidden pb-16">
      <div className="silk-zari-strip w-full" />
      <PalaceWatermark className="hidden lg:block fixed left-4 top-28 w-40 opacity-75" />
      <PalaceWatermark className="hidden lg:block fixed right-4 top-28 w-40 opacity-75" />
      <div className="relative z-10 max-w-4xl mx-auto py-8 px-4 sm:px-6 space-y-6">
        <div className="flex items-center justify-between">
          <Link to="/" className="flex items-center gap-3">
            <MandapamLogo collapsed light={false} size="sm" />
            <span className="font-display font-bold text-xl text-maroon-primary">MandapamPro®</span>
          </Link>
          <Link to="/login" className="text-sm font-bold text-maroon-primary hover:underline">
            Already registered? Sign In →
          </Link>
        </div>

        <Card ornate className="luxury-fade-in">
          <div className="flex items-start gap-4 pb-6 border-b border-[#E6D1A5] mb-6">
            <div className="w-12 h-12 rounded-2xl bg-[linear-gradient(180deg,#FFF1C2_0%,#F4C965_100%)] border border-[#D4982A]/50 text-maroon-deep flex items-center justify-center shrink-0 shadow-sm">
              <Building2 className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-2xl md:text-3xl font-bold font-display text-maroon-deep">
                Register Your Marriage Hall / Mandapam
              </h1>
              <OrnamentalDivider className="w-40 my-1.5" />
              <p className="text-sm text-ink-secondary mt-1">
                Every mandapam gets an isolated multi-tenant workspace. Innovation Hacks verifies registrations before live online payment collection activates.
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="grid sm:grid-cols-2 gap-6">
              <Input
                label="Owner Full Name"
                placeholder="e.g. Senthil Kumar"
                value={form.ownerName}
                onChange={(e) => setField('ownerName', e.target.value)}
                required
              />
              <Input
                label="Mandapam / Hall Name"
                placeholder="e.g. Sri Lakshmi Mahal"
                value={form.mandapamName}
                onChange={(e) => setField('mandapamName', e.target.value)}
                required
              />
              <Input
                label="Official Email Address"
                type="email"
                placeholder="owner@srilakshmimahal.in"
                value={form.email}
                onChange={(e) => setField('email', e.target.value)}
                required
              />
              <Input
                label="Account Password"
                type="password"
                minLength={8}
                placeholder="Minimum 8 characters"
                value={form.password}
                onChange={(e) => setField('password', e.target.value)}
                required
              />
              <Input
                label="Mobile Number"
                type="tel"
                placeholder="+91 98422 11001"
                value={form.mobileNumber}
                onChange={(e) => setField('mobileNumber', e.target.value)}
                required
              />
              <Select
                label="Preferred Language"
                value={form.preferredLanguage}
                onChange={(e) => setField('preferredLanguage', e.target.value)}
                options={SUPPORTED_LANGUAGES.map((l) => ({ value: l.code, label: `${l.label} (${l.nativeLabel})` }))}
              />
            </div>

            <Input
              label="Business Street Address"
              placeholder="142 Avinashi Road, Peelamedu"
              value={form.businessAddress}
              onChange={(e) => setField('businessAddress', e.target.value)}
              required
            />

            <div className="grid sm:grid-cols-4 gap-6">
              <div className="sm:col-span-1">
                <Select
                  label="State"
                  value={form.state}
                  onChange={(e) => setField('state', e.target.value)}
                  options={INDIAN_STATES}
                />
              </div>
              <Input
                label="District / City"
                placeholder="Coimbatore"
                value={form.district}
                onChange={(e) => setField('district', e.target.value)}
                required
              />
              <Input
                label="PIN Code"
                placeholder="641004"
                maxLength={6}
                pattern="\d{6}"
                value={form.pinCode}
                onChange={(e) => setField('pinCode', e.target.value)}
                required
              />
              <Input
                label="Number of Halls"
                type="number"
                min={1}
                max={100}
                value={form.numberOfHalls}
                onChange={(e) => setField('numberOfHalls', e.target.value)}
                required
              />
            </div>

            <div className="p-5 rounded-2xl bg-ivory-warm border border-ivory-border space-y-4">
              <h3 className="font-bold text-maroon-deep text-base">Business Verification Details (For Platform &amp; Razorpay Compliance)</h3>
              <div className="grid sm:grid-cols-2 gap-4">
                <Input
                  label="GSTIN (Optional)"
                  placeholder="33AAACS1234F1Z5"
                  value={form.gstNumber}
                  onChange={(e) => setField('gstNumber', e.target.value)}
                />
                <Input
                  label="Business / Owner PAN (Optional)"
                  placeholder="AAACS1234F"
                  value={form.panNumber}
                  onChange={(e) => setField('panNumber', e.target.value)}
                />
              </div>
              <Input
                label="Verification Notes (Municipal License / Hall Registration)"
                placeholder="Any verification reference for Innovation Hacks onboarding team"
                value={form.businessVerificationNotes}
                onChange={(e) => setField('businessVerificationNotes', e.target.value)}
              />
            </div>

            <div className="p-5 rounded-2xl bg-ivory-warm border border-ivory-border space-y-4">
              <h3 className="font-bold text-maroon-deep text-base">Commission Settlement Bank Account (Mandatory)</h3>
              <p className="text-xs text-ink-secondary">
                Your 40% share of each event service charge is transferred here via the payment provider once the account is verified.
                Account numbers are never stored in plain text — only masked digits and provider references.
                Commission is never paid to an unverified account.
              </p>
              <BankAccountFields
                value={bank}
                onChange={setBank}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
              <div className="flex items-center gap-2 text-xs text-ink-secondary">
                <CheckCircle2 className="w-4 h-4 text-status-success" />
                <span>Unapproved accounts cannot activate live UPI payments until verified.</span>
              </div>
              <Button type="submit" variant="primary" disabled={submitting}>
                {submitting ? 'Submitting Registration...' : 'Submit Mandapam Application'}
                <ArrowRight className="w-4 h-4" />
              </Button>
            </div>
          </form>
        </Card>
      </div>
      <SilkZariBorder height={24} className="fixed bottom-0 inset-x-0 z-20" />
    </div>
  );
}
