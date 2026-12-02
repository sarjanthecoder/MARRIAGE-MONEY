import { z } from 'zod';

export const EVENT_CATEGORIES = [
  'Wedding',
  'Reception',
  'Engagement',
  'Puberty Function',
  'Baby Shower',
  'Ear Piercing',
  'Naming Ceremony',
  'Housewarming',
  'Birthday',
  'Anniversary',
  'Religious Function',
  'Family Function',
  'Custom Function',
];

export const GIFT_CATEGORIES = [
  'Saree',
  'Silk Saree',
  'Dhoti',
  'Clothes',
  'Thamboolam Plate',
  'Fruits',
  'Groceries',
  'Vessels',
  'Kitchen Utensils',
  'Gold',
  'Silver',
  'Jewellery',
  'Household Items',
  'Seer Varisai',
  'Other',
];

export const EXPENSE_CATEGORIES = [
  'Food and Catering',
  'Mandapam Expenses',
  'Decoration',
  'Photography',
  'Sound and Lighting',
  'Religious Ceremony Expenses',
  'Transportation',
  'Other Expenses',
];

export const CONTRIBUTION_TYPES = [
  'cash_only',
  'upi_only',
  'cash_plus_gifts',
  'upi_plus_gifts',
  'gifts_only',
  'expense_sponsorship',
];

export const createOrganizationSchema = z.object({
  ownerName: z.string().trim().min(2).max(120),
  mandapamName: z.string().trim().min(2).max(160),
  email: z.string().trim().email(),
  mobileNumber: z.string().trim().min(10).max(15),
  businessAddress: z.string().trim().min(5).max(300),
  state: z.string().trim().min(2).max(80),
  district: z.string().trim().min(2).max(80),
  pinCode: z.string().trim().regex(/^\d{6}$/, 'PIN code must be 6 digits'),
  numberOfHalls: z.coerce.number().int().min(1).max(100),
  preferredLanguage: z.enum(['en', 'ta', 'hi', 'te', 'kn', 'ml']).default('en'),
  gstNumber: z.string().trim().max(20).optional().default(''),
  panNumber: z.string().trim().max(15).optional().default(''),
  businessVerificationNotes: z.string().trim().max(500).optional().default(''),
  payoutBank: z.object({
    ownerLegalName: z.string().trim().optional(),
    accountHolderName: z.string().trim().min(2).max(120),
    bankName: z.string().trim().min(2).max(120),
    accountNumber: z.string().trim().min(9).max(20),
    confirmAccountNumber: z.string().trim().min(9).max(20),
    ifscCode: z.string().trim().min(11).max(11),
    registeredMobileNumber: z.string().trim().optional(),
    email: z.string().trim().optional(),
    upiId: z.string().trim().optional().default(''),
    kycPan: z.string().trim().optional().default(''),
  }).optional(),
});

export const createBeneficiarySchema = z.object({
  organizationId: z.string().min(2),
  accountHolderName: z.string().trim().min(2).max(120),
  bankAccountNumber: z.string().trim().regex(/^\d{9,18}$/, 'Bank account number must be 9 to 18 digits'),
  confirmAccountNumber: z.string().trim(),
  ifscCode: z.string().trim().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, 'Invalid Indian IFSC code'),
  bankName: z.string().trim().min(2).max(120),
  relationship: z.string().trim().min(2).max(80),
  email: z.string().trim().email().optional(),
  phone: z.string().trim().min(10).max(15).optional(),
  kycPan: z.string().trim().max(15).optional().default(''),
  businessType: z.string().trim().max(60).optional().default('individual'),
}).refine((data) => data.bankAccountNumber === data.confirmAccountNumber, {
  message: 'Account numbers do not match',
  path: ['confirmAccountNumber'],
});

export const createEventSchema = z.object({
  organizationId: z.string().min(2),
  eventName: z.string().trim().min(2).max(160),
  eventCategory: z.string().trim().min(2).max(80),
  hostName: z.string().trim().min(2).max(120),
  hostPhone: z.string().trim().min(10).max(15),
  eventDate: z.string().min(4),
  branchId: z.string().trim().min(1),
  hallId: z.string().trim().min(1),
  expectedGuests: z.coerce.number().int().min(1).max(500000).default(500),
  notes: z.string().trim().max(1000).optional().default(''),
  contributionSettings: z.object({
    cashEnabled: z.boolean().default(true),
    upiEnabled: z.boolean().default(true),
    giftsEnabled: z.boolean().default(true),
    cashPlusGiftsEnabled: z.boolean().default(true),
    upiPlusGiftsEnabled: z.boolean().default(true),
    expenseSponsorshipEnabled: z.boolean().default(true),
    selfServiceGuestPayment: z.boolean().default(true),
    kioskModeEnabled: z.boolean().default(true),
    autoReceiptPrinting: z.boolean().default(true),
  }).default({}),
  startAt: z.string().datetime(),
  endAt: z.string().datetime(),
  qrActiveAt: z.string().datetime(),
  qrExpiresAt: z.string().datetime(),
  dynamicQrValiditySeconds: z.coerce.number().int().refine((v) => v === 180 || v === 300, {
    message: 'Dynamic QR validity must be 180 (3 min) or 300 (5 min) seconds',
  }).default(300),
  timezone: z.string().default('Asia/Kolkata'),
  beneficiaryId: z.string().trim().optional().default(''),
  clientName: z.string().trim().max(140).optional().default(''),
  clientMobile: z.string().trim().max(20).optional().default(''),
  clientEmail: z.string().trim().max(160).optional().default(''),
  eventBeneficiaries: z.array(z.any()).optional().default([]),
  pricingPlanId: z.string().trim().default('plan_standard_500'),
  commissionOptIn: z.boolean().default(false),
  activateImmediately: z.boolean().default(false),
});

export const giftItemSchema = z.object({
  name: z.string().trim().min(1).max(120),
  category: z.string().trim().min(1).max(80),
  quantity: z.coerce.number().positive().max(10000).default(1),
  unit: z.string().trim().max(30).default('pcs'),
  weightGrams: z.coerce.number().nonnegative().optional().nullable(),
  estimatedValuePaise: z.coerce.number().int().nonnegative().default(0),
  notes: z.string().trim().max(300).optional().default(''),
});

export const cashContributionSchema = z.object({
  organizationId: z.string().min(2),
  eventId: z.string().min(2),
  clientEntryId: z.string().trim().max(120).optional(),
  guestName: z.string().trim().min(1).max(140),
  nativePlace: z.string().trim().min(1).max(140),
  guestPhone: z.string().trim().max(20).optional().default(''),
  relationship: z.string().trim().max(80).optional().default(''),
  contributionType: z.enum(CONTRIBUTION_TYPES).default('cash_only'),
  cashAmountPaise: z.coerce.number().int().nonnegative().default(0),
  externalUpiAmountPaise: z.coerce.number().int().nonnegative().default(0),
  externalUpiReference: z.string().trim().max(120).optional().default(''),
  cashConfirmedReceived: z.boolean().default(false),
  gifts: z.array(giftItemSchema).max(50).optional().default([]),
  expenseSponsorship: z.object({
    category: z.string().trim().min(1),
    amountPaise: z.coerce.number().int().positive(),
    paymentRecipient: z.enum(['host', 'vendor']),
    vendorName: z.string().trim().max(120).optional().default(''),
    notes: z.string().trim().max(300).optional().default(''),
  }).optional().nullable(),
  notes: z.string().trim().max(500).optional().default(''),
  source: z.enum(['operator_counter', 'offline_sync']).default('operator_counter'),
  autoPrint: z.boolean().optional().default(false),
  language: z.enum(['en', 'ta', 'hi', 'te', 'kn', 'ml']).optional().default('en'),
});

export const adjustmentSchema = z.object({
  organizationId: z.string().min(2),
  eventId: z.string().min(2),
  contributionId: z.string().min(2),
  reason: z.string().trim().min(5).max(500),
  cashDeltaPaise: z.coerce.number().int().default(0),
  externalUpiDeltaPaise: z.coerce.number().int().default(0),
  noteCorrection: z.string().trim().max(300).optional().default(''),
});

export const createPaymentOrderSchema = z.object({
  publicToken: z.string().min(8),
  guestName: z.string().trim().min(1).max(140),
  nativePlace: z.string().trim().min(1).max(140),
  amountPaise: z.coerce.number().int().min(100).max(500000000), // ₹1 to ₹50,00,000
  guestPhone: z.string().trim().max(20).optional().default(''),
  relationship: z.string().trim().max(80).optional().default(''),
  blessingMessage: z.string().trim().max(400).optional().default(''),
  language: z.enum(['en', 'ta', 'hi', 'te', 'kn', 'ml']).optional().default('en'),
});

export const createPaymentQRSchema = z.object({
  organizationId: z.string().min(2).optional(),
  eventId: z.string().min(2).optional(),
  deviceId: z.string().trim().optional(),
  guestName: z.string().trim().min(1).max(140),
  nativePlace: z.string().trim().min(1).max(140),
  amountPaise: z.coerce.number().int().min(100).max(500000000),
  guestPhone: z.string().trim().max(20).optional().default(''),
  validitySeconds: z.coerce.number().int().refine((v) => v === 180 || v === 300).optional(),
  language: z.enum(['en', 'ta', 'hi', 'te', 'kn', 'ml']).optional().default('en'),
});

export const verifyPaymentSchema = z.object({
  publicPaymentToken: z.string().min(8),
  razorpay_order_id: z.string().min(4),
  razorpay_payment_id: z.string().min(4),
  razorpay_signature: z.string().min(8),
});

export const registerKioskSchema = z.object({
  organizationId: z.string().min(2),
  eventId: z.string().min(2).optional().default(''),
  deviceName: z.string().trim().min(2).max(100),
  assignedLocation: z.string().trim().min(2).max(120),
  printerWidthMm: z.coerce.number().refine((v) => v === 58 || v === 80).default(80),
});
