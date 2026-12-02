import { db, FieldValue, resetDbForTests } from '../config/firebase.js';
import paths from '../services/firestore/paths.js';
import { hashPassword } from '../routes/auth.js';
import { hashToken, formatReceiptNumber, generateUniqueMemberId, formatISTDateAndTime } from '../utils/tokens.js';
import { normalizeText, maskBankAccount } from '../utils/mask.js';
import { buildReceiptPayload } from '../services/receiptService.js';
import env from '../config/env.js';

export async function runSeed() {
  console.log('[Seed] Seeding MandapamPro multi-tenant development database...');

  // 1. Platform Pricing Plans (Section 21)
  const pricingPlans = [
    {
      planId: 'plan_basic_300',
      name: 'Basic Event Plan',
      type: 'fixed_event',
      fixedFeePaise: 30000,
      commissionBps: 0,
      indicativeGatewayFeeBps: 200,
      description: 'Ideal for intimate family functions & small gatherings.',
      features: ['Unique Event Website QR', 'Cash & Gift Entry', 'A4 PDF & Excel Report', 'Thermal Receipt Printing'],
      active: true,
    },
    {
      planId: 'plan_standard_500',
      name: 'Standard Event Plan',
      type: 'fixed_event',
      fixedFeePaise: 50000,
      commissionBps: 100,
      indicativeGatewayFeeBps: 200,
      description: 'Most popular for weddings, receptions, and puberty functions.',
      features: ['Everything in Basic', 'Razorpay UPI Checkout & Dynamic QR', 'Up to 2 Smart Moi Kiosks', 'Bilingual Tamil & English A4 PDF'],
      active: true,
    },
    {
      planId: 'plan_premium_1000',
      name: 'Premium Grand Plan',
      type: 'fixed_event',
      fixedFeePaise: 100000,
      commissionBps: 100,
      indicativeGatewayFeeBps: 200,
      description: 'Designed for grand convention weddings with multiple counters & kiosks.',
      features: ['Unlimited Counter Operators', 'Up to 6 Smart Moi Kiosks', 'Priority Razorpay Route T+1 Tracking', 'Lifetime Family Ledger Access'],
      active: true,
    },
    {
      planId: 'plan_monthly_sub',
      name: 'Mandapam Monthly Unlimited',
      type: 'subscription_monthly',
      fixedFeePaise: 499900,
      commissionBps: 50,
      indicativeGatewayFeeBps: 200,
      description: 'Unlimited functions per month across one branch with multi-hall support.',
      features: ['Unlimited Monthly Events', 'Multi-hall Management', 'Dedicated Onboarding Support'],
      active: true,
    },
    {
      planId: 'plan_kiosk_rental',
      name: 'Smart Moi Kiosk Hardware Rental',
      type: 'kiosk_rental',
      fixedFeePaise: 250000,
      commissionBps: 0,
      indicativeGatewayFeeBps: 200,
      description: 'Per-event touchscreen ATM kiosk + 80mm ESC/POS thermal printer rental.',
      features: ['Touchscreen ATM Stand', '80mm Silent Thermal Printer', 'On-site Technician Setup'],
      active: true,
    },
  ];

  for (const plan of pricingPlans) {
    await paths.pricingPlan(plan.planId).set({ ...plan, updatedAt: FieldValue.serverTimestamp() });
  }

  // Platform Settings
  await paths.platformSettingsGeneral().set({
    defaultCommissionBps: 100,
    featureFlags: {
      selfServiceKiosk: true,
      offlineCashSync: true,
      familyLedger: true,
      tamilPdfReports: true,
      razorpayRoute: env.razorpay.routeEnabled,
      livePayments: env.razorpay.livePaymentsEnabled,
    },
    announcements: [
      {
        id: 'ANN-001',
        title: 'Bilingual Tamil + English A4 Moi Reports Live',
        body: 'Generate print-ready traditional Moi books and detailed Excel ledgers with one click.',
        active: true,
        createdAt: new Date().toISOString(),
      },
    ],
    updatedAt: FieldValue.serverTimestamp(),
  });

  // 2. Users: Super Admin + Mandapam Owners + Counter Operator
  const passHash = hashPassword('Mandapam@123');
  const users = [
    {
      uid: 'USR-ADMIN-001',
      name: 'Innovation Hacks Admin',
      email: 'admin@innovationhacks.in',
      phone: '+919840000001',
      platformRole: 'super_admin',
      organizationIds: ['ORG-LAKSHMI-CBE'],
      defaultOrganizationId: 'ORG-LAKSHMI-CBE',
      passwordHash: passHash,
    },
    {
      uid: 'USR-OWNER-LAKSHMI',
      name: 'Senthil Kumar',
      email: 'owner@srilakshmimahal.in',
      phone: '+919842211001',
      platformRole: 'user',
      organizationIds: ['ORG-LAKSHMI-CBE'],
      defaultOrganizationId: 'ORG-LAKSHMI-CBE',
      passwordHash: passHash,
    },
    {
      uid: 'USR-OP-LAKSHMI',
      name: 'Karthikeyan Counter',
      email: 'operator@srilakshmimahal.in',
      phone: '+919842211002',
      platformRole: 'user',
      organizationIds: ['ORG-LAKSHMI-CBE'],
      defaultOrganizationId: 'ORG-LAKSHMI-CBE',
      passwordHash: passHash,
    },
    {
      uid: 'USR-OWNER-VENKAT',
      name: 'Ramesh Babu',
      email: 'owner@srivenkateshwara.in',
      phone: '+919842733001',
      platformRole: 'user',
      organizationIds: ['ORG-VENKAT-ERD'],
      defaultOrganizationId: 'ORG-VENKAT-ERD',
      passwordHash: passHash,
    },
    {
      uid: 'USR-OWNER-ROYAL',
      name: 'Lakshmi Narayanan',
      email: 'owner@royalmahal.in',
      phone: '+919840144001',
      platformRole: 'user',
      organizationIds: ['ORG-ROYAL-CHN'],
      defaultOrganizationId: 'ORG-ROYAL-CHN',
      passwordHash: passHash,
    },
    {
      uid: 'USR-OWNER-GRAND',
      name: 'Srinivas Reddy',
      email: 'owner@grandconvention.in',
      phone: '+919849055001',
      platformRole: 'user',
      organizationIds: ['ORG-GRAND-HYD'],
      defaultOrganizationId: 'ORG-GRAND-HYD',
      passwordHash: passHash,
    },
  ];

  for (const u of users) {
    await paths.user(u.uid).set({
      ...u,
      emailVerified: true,
      createdAt: new Date(Date.now() - 45 * 86400000).toISOString(),
      updatedAt: FieldValue.serverTimestamp(),
    });
  }

  // 3. Multi-Tenant Mandapam Organizations (Section 4 examples!)
  const orgs = [
    {
      organizationId: 'ORG-LAKSHMI-CBE',
      ownerUid: 'USR-OWNER-LAKSHMI',
      ownerName: 'Senthil Kumar',
      mandapamName: 'Sri Lakshmi Mahal',
      email: 'owner@srilakshmimahal.in',
      mobileNumber: '+919842211001',
      businessAddress: '142 Avinashi Road, Peelamedu',
      state: 'Tamil Nadu',
      district: 'Coimbatore',
      pinCode: '641004',
      numberOfHalls: 3,
      preferredLanguage: 'en',
      gstNumber: '33AAACS1234F1Z5',
      status: 'approved',
      subscriptionPlan: 'plan_monthly_sub',
      subscriptionStatus: 'active',
      printerConfig: {
        bridgeUrl: 'http://127.0.0.1:9100',
        paperWidthMm: 80,
        autoPrintVerifiedPayments: true,
        autoPrintCashReceipts: true,
      },
    },
    {
      organizationId: 'ORG-VENKAT-ERD',
      ownerUid: 'USR-OWNER-VENKAT',
      ownerName: 'Ramesh Babu',
      mandapamName: 'Sri Venkateshwara Mandapam',
      email: 'owner@srivenkateshwara.in',
      mobileNumber: '+919842733001',
      businessAddress: '88 Perundurai Main Road',
      state: 'Tamil Nadu',
      district: 'Erode',
      pinCode: '638011',
      numberOfHalls: 2,
      preferredLanguage: 'ta',
      gstNumber: '33AABCV5678K1Z2',
      status: 'approved',
      subscriptionPlan: 'plan_standard_500',
      subscriptionStatus: 'active',
    },
    {
      organizationId: 'ORG-ROYAL-CHN',
      ownerUid: 'USR-OWNER-ROYAL',
      ownerName: 'Lakshmi Narayanan',
      mandapamName: 'Royal Mahal',
      email: 'owner@royalmahal.in',
      mobileNumber: '+919840144001',
      businessAddress: '24 Anna Salai, Guindy',
      state: 'Tamil Nadu',
      district: 'Chennai',
      pinCode: '600032',
      numberOfHalls: 4,
      preferredLanguage: 'en',
      gstNumber: '33AADCR9012M1Z8',
      status: 'pending', // Waiting for Super Admin approval!
      subscriptionPlan: 'plan_premium_1000',
      subscriptionStatus: 'trial',
    },
    {
      organizationId: 'ORG-GRAND-HYD',
      ownerUid: 'USR-OWNER-GRAND',
      ownerName: 'Srinivas Reddy',
      mandapamName: 'Grand Convention Centre',
      email: 'owner@grandconvention.in',
      mobileNumber: '+919849055001',
      businessAddress: 'Plot 18, Jubilee Hills Road No. 36',
      state: 'Telangana',
      district: 'Hyderabad',
      pinCode: '500033',
      numberOfHalls: 5,
      preferredLanguage: 'te',
      gstNumber: '36AAECG3456P1Z1',
      status: 'approved',
      subscriptionPlan: 'plan_premium_1000',
      subscriptionStatus: 'active',
    },
  ];

  for (const o of orgs) {
    await paths.organization(o.organizationId).set({
      ...o,
      createdAt: new Date(Date.now() - 40 * 86400000).toISOString(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    await paths.member(o.organizationId, o.ownerUid).set({
      memberId: o.ownerUid,
      uid: o.ownerUid,
      organizationId: o.organizationId,
      name: o.ownerName,
      email: o.email,
      phone: o.mobileNumber,
      role: 'owner',
      status: 'active',
      allEventsAccess: true,
      assignedEventIds: [],
      createdAt: new Date(Date.now() - 40 * 86400000).toISOString(),
    });
  }

  // Add Counter Operator to Sri Lakshmi Mahal
  await paths.member('ORG-LAKSHMI-CBE', 'USR-OP-LAKSHMI').set({
    memberId: 'USR-OP-LAKSHMI',
    uid: 'USR-OP-LAKSHMI',
    organizationId: 'ORG-LAKSHMI-CBE',
    name: 'Karthikeyan Counter',
    email: 'operator@srilakshmimahal.in',
    phone: '+919842211002',
    role: 'operator',
    status: 'active',
    allEventsAccess: true,
    assignedEventIds: ['EVT-2026-KD2026'],
    createdAt: new Date(Date.now() - 25 * 86400000).toISOString(),
  });

  // 4. Branches & Halls for Sri Lakshmi Mahal
  const branches = [
    { branchId: 'BRN-CBE-MAIN', name: 'Peelamedu Main Campus', city: 'Coimbatore', state: 'Tamil Nadu', address: '142 Avinashi Road, Peelamedu', isDefault: true },
    { branchId: 'BRN-CBE-RS', name: 'RS Puram Heritage Annex', city: 'Coimbatore', state: 'Tamil Nadu', address: '19 DB Road, RS Puram', isDefault: false },
  ];
  for (const b of branches) {
    await paths.branch('ORG-LAKSHMI-CBE', b.branchId).set({ ...b, organizationId: 'ORG-LAKSHMI-CBE', createdAt: new Date().toISOString() });
  }
  const halls = [
    { hallId: 'HLL-MAIN', branchId: 'BRN-CBE-MAIN', name: 'Main Hall', capacity: 1500 },
    { hallId: 'HLL-LOTUS', branchId: 'BRN-CBE-MAIN', name: 'Lotus Mini Hall', capacity: 450 },
    { hallId: 'HLL-HERITAGE', branchId: 'BRN-CBE-RS', name: 'Heritage Pavilion', capacity: 800 },
  ];
  for (const h of halls) {
    await paths.hall('ORG-LAKSHMI-CBE', h.hallId).set({ ...h, organizationId: 'ORG-LAKSHMI-CBE', createdAt: new Date().toISOString() });
  }

  // 5. Verified Bank Beneficiaries (masked account numbers ONLY!)
  const beneficiaries = [
    {
      beneficiaryId: 'BEN-KARTHIK-01',
      organizationId: 'ORG-LAKSHMI-CBE',
      accountHolderName: 'Karthik Subramanian',
      maskedAccountNumber: maskBankAccount('50100234894821'),
      accountLast4: '4821',
      ifscCode: 'HDFC0001234',
      bankName: 'HDFC Bank — Coimbatore',
      relationship: 'Groom Father',
      businessType: 'individual',
      razorpayLinkedAccountId: 'acc_dev_route_karthik01',
      routeOnboardingStatus: 'activated',
      status: 'verified',
    },
    {
      beneficiaryId: 'BEN-RANJITH-02',
      organizationId: 'ORG-LAKSHMI-CBE',
      accountHolderName: 'Ranjith Kumar',
      maskedAccountNumber: maskBankAccount('30981122337745'),
      accountLast4: '7745',
      ifscCode: 'SBIN0004567',
      bankName: 'State Bank of India — Peelamedu',
      relationship: 'Host',
      businessType: 'individual',
      razorpayLinkedAccountId: 'acc_dev_route_ranjith02',
      routeOnboardingStatus: 'activated',
      status: 'verified',
    },
  ];
  for (const ben of beneficiaries) {
    await paths.beneficiary('ORG-LAKSHMI-CBE', ben.beneficiaryId).set({
      ...ben,
      createdAt: new Date(Date.now() - 20 * 86400000).toISOString(),
    });
  }

  // 6. Seed Rich Events for Sri Lakshmi Mahal (matching the reference dashboard aesthetic + live demo!)
  const now = Date.now();
  const demoPublicToken = 'karthik-divya-wedding-2026-live';
  const demoTokenHash = hashToken(demoPublicToken);

  const seededEvents = [
    {
      eventId: 'EVT-2026-KD2026',
      organizationId: 'ORG-LAKSHMI-CBE',
      eventName: 'Karthik & Divya — Wedding',
      eventCategory: 'Wedding',
      hostName: 'Subramanian & Meenakshi Family',
      hostPhone: '+919842299100',
      eventDate: new Date().toISOString().slice(0, 10),
      branchId: 'BRN-CBE-MAIN',
      hallId: 'HLL-MAIN',
      hallName: 'Main Hall',
      expectedGuests: 1200,
      status: 'active',
      startAt: new Date(now - 3 * 3600 * 1000).toISOString(),
      endAt: new Date(now + 48 * 3600 * 1000).toISOString(),
      qrActiveAt: new Date(now - 3 * 3600 * 1000).toISOString(),
      qrExpiresAt: new Date(now + 48 * 3600 * 1000).toISOString(),
      dynamicQrValiditySeconds: 300,
      timezone: 'Asia/Kolkata',
      publicToken: demoPublicToken,
      publicTokenHash: demoTokenHash,
      publicUrl: `${env.appUrl.replace(/\/$/, '')}/e/${demoPublicToken}`,
      beneficiaryId: 'BEN-KARTHIK-01',
      razorpayLinkedAccountId: 'acc_dev_route_karthik01',
      beneficiaryLocked: true,
      contributionSettings: {
        cashEnabled: true,
        upiEnabled: true,
        giftsEnabled: true,
        cashPlusGiftsEnabled: true,
        upiPlusGiftsEnabled: true,
        expenseSponsorshipEnabled: true,
        selfServiceGuestPayment: true,
        kioskModeEnabled: true,
        autoReceiptPrinting: true,
      },
      pricingSnapshot: pricingPlans[1],
      summary: {
        lastSerialNumber: 6,
        totalContributionEntries: 6,
        totalCashPaise: 22500000, // ₹2,25,000
        totalVerifiedUpiPaise: 56400000, // ₹5,64,000
        totalExternalUpiPaise: 2500000, // ₹25,000
        totalRefundPaise: 0,
        totalGiftItems: 14,
        estimatedGiftValuePaise: 8700000, // ₹87,000 (strictly separate!)
        sponsoredExpensesPaise: 14500000, // ₹1,45,000
        pendingPaymentCount: 0,
        failedPaymentCount: 0,
        settledAmountPaise: 0,
        pendingSettlementPaise: 56400000,
      },
    },
    {
      eventId: 'EVT-2026-RS0112',
      organizationId: 'ORG-LAKSHMI-CBE',
      eventName: 'Ranjith & Sowmiya — Wedding',
      eventCategory: 'Wedding',
      hostName: 'Shanmugam Family',
      hostPhone: '+919842200112',
      eventDate: new Date(now - 14 * 86400000).toISOString().slice(0, 10),
      branchId: 'BRN-CBE-MAIN',
      hallId: 'HLL-MAIN',
      hallName: 'Main Hall',
      expectedGuests: 950,
      status: 'ended',
      startAt: new Date(now - 15 * 86400000).toISOString(),
      endAt: new Date(now - 14 * 86400000).toISOString(),
      qrActiveAt: new Date(now - 15 * 86400000).toISOString(),
      qrExpiresAt: new Date(now - 14 * 86400000).toISOString(),
      endedAt: new Date(now - 14 * 86400000).toISOString(),
      endedBy: 'USR-OWNER-LAKSHMI',
      dynamicQrValiditySeconds: 300,
      timezone: 'Asia/Kolkata',
      publicToken: 'ranjith-sowmiya-wedding-ended',
      publicTokenHash: hashToken('ranjith-sowmiya-wedding-ended'),
      publicUrl: `${env.appUrl.replace(/\/$/, '')}/e/ranjith-sowmiya-wedding-ended`,
      beneficiaryId: 'BEN-RANJITH-02',
      razorpayLinkedAccountId: 'acc_dev_route_ranjith02',
      beneficiaryLocked: true,
      contributionSettings: { cashEnabled: true, upiEnabled: true, giftsEnabled: true },
      pricingSnapshot: pricingPlans[2],
      summary: {
        lastSerialNumber: 142,
        totalContributionEntries: 142,
        totalCashPaise: 31200000,
        totalVerifiedUpiPaise: 56400000,
        totalExternalUpiPaise: 0,
        totalRefundPaise: 0,
        totalGiftItems: 64,
        estimatedGiftValuePaise: 12400000,
        sponsoredExpensesPaise: 21000000,
        pendingPaymentCount: 0,
        failedPaymentCount: 0,
        settledAmountPaise: 54500000,
        pendingSettlementPaise: 0,
      },
    },
    {
      eventId: 'EVT-2026-HP0105',
      organizationId: 'ORG-LAKSHMI-CBE',
      eventName: 'Harini — Puberty Function',
      eventCategory: 'Puberty Function',
      hostName: 'Palanisamy & Kavitha',
      hostPhone: '+919842200105',
      eventDate: new Date(now - 38 * 86400000).toISOString().slice(0, 10),
      branchId: 'BRN-CBE-MAIN',
      hallId: 'HLL-LOTUS',
      hallName: 'Lotus Mini Hall',
      expectedGuests: 400,
      status: 'ended',
      startAt: new Date(now - 39 * 86400000).toISOString(),
      endAt: new Date(now - 38 * 86400000).toISOString(),
      qrActiveAt: new Date(now - 39 * 86400000).toISOString(),
      qrExpiresAt: new Date(now - 38 * 86400000).toISOString(),
      endedAt: new Date(now - 38 * 86400000).toISOString(),
      endedBy: 'USR-OWNER-LAKSHMI',
      dynamicQrValiditySeconds: 300,
      timezone: 'Asia/Kolkata',
      publicToken: 'harini-puberty-ended',
      publicTokenHash: hashToken('harini-puberty-ended'),
      publicUrl: `${env.appUrl.replace(/\/$/, '')}/e/harini-puberty-ended`,
      beneficiaryId: 'BEN-RANJITH-02',
      beneficiaryLocked: true,
      contributionSettings: { cashEnabled: true, upiEnabled: true, giftsEnabled: true },
      pricingSnapshot: pricingPlans[1],
      summary: {
        lastSerialNumber: 68,
        totalContributionEntries: 68,
        totalCashPaise: 12150000,
        totalVerifiedUpiPaise: 12000000,
        totalExternalUpiPaise: 0,
        totalRefundPaise: 0,
        totalGiftItems: 42,
        estimatedGiftValuePaise: 7800000,
        sponsoredExpensesPaise: 6500000,
        pendingPaymentCount: 0,
        failedPaymentCount: 0,
        settledAmountPaise: 11600000,
        pendingSettlementPaise: 0,
      },
    },
    {
      eventId: 'EVT-2026-SH1228',
      organizationId: 'ORG-LAKSHMI-CBE',
      eventName: 'Suresh Family — Housewarming',
      eventCategory: 'Housewarming',
      hostName: 'Suresh Natarajan',
      hostPhone: '+919842201228',
      eventDate: new Date(now - 72 * 86400000).toISOString().slice(0, 10),
      branchId: 'BRN-CBE-RS',
      hallId: 'HLL-HERITAGE',
      hallName: 'Heritage Pavilion',
      expectedGuests: 300,
      status: 'ended',
      startAt: new Date(now - 73 * 86400000).toISOString(),
      endAt: new Date(now - 72 * 86400000).toISOString(),
      qrActiveAt: new Date(now - 73 * 86400000).toISOString(),
      qrExpiresAt: new Date(now - 72 * 86400000).toISOString(),
      endedAt: new Date(now - 72 * 86400000).toISOString(),
      endedBy: 'USR-OWNER-LAKSHMI',
      dynamicQrValiditySeconds: 300,
      timezone: 'Asia/Kolkata',
      publicToken: 'suresh-housewarming-ended',
      publicTokenHash: hashToken('suresh-housewarming-ended'),
      publicUrl: `${env.appUrl.replace(/\/$/, '')}/e/suresh-housewarming-ended`,
      beneficiaryId: 'BEN-RANJITH-02',
      beneficiaryLocked: true,
      contributionSettings: { cashEnabled: true, upiEnabled: true, giftsEnabled: true },
      pricingSnapshot: pricingPlans[0],
      summary: {
        lastSerialNumber: 44,
        totalContributionEntries: 44,
        totalCashPaise: 6200000,
        totalVerifiedUpiPaise: 7000000,
        totalExternalUpiPaise: 0,
        totalRefundPaise: 0,
        totalGiftItems: 28,
        estimatedGiftValuePaise: 4100000,
        sponsoredExpensesPaise: 3200000,
        pendingPaymentCount: 0,
        failedPaymentCount: 0,
        settledAmountPaise: 6780000,
        pendingSettlementPaise: 0,
      },
    },
    {
      eventId: 'EVT-2026-VP1220',
      organizationId: 'ORG-LAKSHMI-CBE',
      eventName: 'Vignesh & Priya — Wedding',
      eventCategory: 'Wedding',
      hostName: 'Arumugam & Selvi',
      hostPhone: '+919842201220',
      eventDate: new Date(now - 105 * 86400000).toISOString().slice(0, 10),
      branchId: 'BRN-CBE-MAIN',
      hallId: 'HLL-MAIN',
      hallName: 'Main Hall',
      expectedGuests: 1100,
      status: 'ended',
      startAt: new Date(now - 106 * 86400000).toISOString(),
      endAt: new Date(now - 105 * 86400000).toISOString(),
      qrActiveAt: new Date(now - 106 * 86400000).toISOString(),
      qrExpiresAt: new Date(now - 105 * 86400000).toISOString(),
      endedAt: new Date(now - 105 * 86400000).toISOString(),
      endedBy: 'USR-OWNER-LAKSHMI',
      dynamicQrValiditySeconds: 300,
      timezone: 'Asia/Kolkata',
      publicToken: 'vignesh-priya-ended',
      publicTokenHash: hashToken('vignesh-priya-ended'),
      publicUrl: `${env.appUrl.replace(/\/$/, '')}/e/vignesh-priya-ended`,
      beneficiaryId: 'BEN-RANJITH-02',
      beneficiaryLocked: true,
      contributionSettings: { cashEnabled: true, upiEnabled: true, giftsEnabled: true },
      pricingSnapshot: pricingPlans[2],
      summary: {
        lastSerialNumber: 120,
        totalContributionEntries: 120,
        totalCashPaise: 24500000,
        totalVerifiedUpiPaise: 45000000,
        totalExternalUpiPaise: 0,
        totalRefundPaise: 0,
        totalGiftItems: 52,
        estimatedGiftValuePaise: 9600000,
        sponsoredExpensesPaise: 18500000,
        pendingPaymentCount: 0,
        failedPaymentCount: 0,
        settledAmountPaise: 43500000,
        pendingSettlementPaise: 0,
      },
    },
    {
      eventId: 'EVT-2026-SRJ901',
      organizationId: 'ORG-LAKSHMI-CBE',
      eventName: 'Sarjan & Ananya — Reception',
      eventCategory: 'Reception',
      hostName: 'Rajendran Family',
      hostPhone: '+919842209901',
      eventDate: new Date(now + 12 * 86400000).toISOString().slice(0, 10),
      branchId: 'BRN-CBE-MAIN',
      hallId: 'HLL-MAIN',
      hallName: 'Main Hall',
      expectedGuests: 850,
      status: 'scheduled',
      startAt: new Date(now + 12 * 86400000).toISOString(),
      endAt: new Date(now + 13 * 86400000).toISOString(),
      qrActiveAt: new Date(now + 12 * 86400000).toISOString(),
      qrExpiresAt: new Date(now + 13 * 86400000).toISOString(),
      dynamicQrValiditySeconds: 300,
      timezone: 'Asia/Kolkata',
      publicToken: 'sarjan-ananya-scheduled-2026',
      publicTokenHash: hashToken('sarjan-ananya-scheduled-2026'),
      publicUrl: `${env.appUrl.replace(/\/$/, '')}/e/sarjan-ananya-scheduled-2026`,
      beneficiaryId: 'BEN-KARTHIK-01',
      beneficiaryLocked: false,
      contributionSettings: { cashEnabled: true, upiEnabled: true, giftsEnabled: true, kioskModeEnabled: true },
      pricingSnapshot: pricingPlans[1],
      summary: {
        lastSerialNumber: 0,
        totalContributionEntries: 0,
        totalCashPaise: 0,
        totalVerifiedUpiPaise: 0,
        totalExternalUpiPaise: 0,
        totalRefundPaise: 0,
        totalGiftItems: 0,
        estimatedGiftValuePaise: 0,
        sponsoredExpensesPaise: 0,
        pendingPaymentCount: 0,
        failedPaymentCount: 0,
        settledAmountPaise: 0,
        pendingSettlementPaise: 0,
      },
    },
  ];

  for (let idx = 0; idx < seededEvents.length; idx++) {
    const ev = seededEvents[idx];
    const { summary, ...evDoc } = ev;
    const eventSerialNo = seededEvents.length - idx;
    await paths.event(ev.organizationId, ev.eventId).set({
      ...evDoc,
      eventSerialNo,
      createdBy: 'USR-OWNER-LAKSHMI',
      createdAt: ev.startAt,
      updatedAt: FieldValue.serverTimestamp(),
    });
    await paths.organization(ev.organizationId).set(
      { lastEventSerialNo: seededEvents.length },
      { merge: true }
    );
    await paths.eventStatsSummary(ev.organizationId, ev.eventId).set({
      organizationId: ev.organizationId,
      eventId: ev.eventId,
      ...summary,
      updatedAt: FieldValue.serverTimestamp(),
    });
    await paths.publicEventToken(ev.publicTokenHash).set({
      tokenHash: ev.publicTokenHash,
      organizationId: ev.organizationId,
      eventId: ev.eventId,
      revoked: false,
      createdAt: ev.startAt,
    });
    await paths.billing(ev.organizationId).doc(`BIL-${ev.eventId}`).set({
      billingId: `BIL-${ev.eventId}`,
      organizationId: ev.organizationId,
      eventId: ev.eventId,
      eventName: ev.eventName,
      type: 'event_plan_fee',
      planId: ev.pricingSnapshot.planId,
      planName: ev.pricingSnapshot.name,
      amountPaise: ev.pricingSnapshot.fixedFeePaise,
      status: 'paid',
      createdAt: ev.startAt,
    });
  }

  // 7. Sample Contributions for Live Event (Karthik & Divya — Wedding)
  const sampleContributions = [
    {
      contributionId: 'CNT-SEED-001',
      serialNumber: 1,
      guestName: 'Murugan S',
      nativePlace: 'Erode',
      contributionType: 'cash_plus_gifts',
      cashAmountPaise: 500100, // ₹5,001
      onlineAmountPaise: 0,
      externalUpiAmountPaise: 0,
      gifts: [
        { name: 'Kanchipuram Silk Saree', category: 'Silk Saree', quantity: 2, unit: 'pcs', estimatedValuePaise: 3200000, notes: 'Zari border' },
        { name: 'Thamboolam Plate', category: 'Thamboolam Plate', quantity: 5, unit: 'plates', estimatedValuePaise: 500000, notes: 'Fruits & betel' },
        { name: 'Brass Vessel Set', category: 'Vessels', quantity: 1, unit: 'set', estimatedValuePaise: 800000, notes: '5-piece set' },
      ],
      paymentStatus: 'confirmed',
      providerReference: 'CASH-CONFIRMED',
      source: 'operator_counter',
      language: 'ta',
    },
    {
      contributionId: 'CNT-SEED-002',
      serialNumber: 2,
      guestName: 'Lakshmi Narasimhan',
      nativePlace: 'Coimbatore',
      contributionType: 'upi_only',
      cashAmountPaise: 0,
      onlineAmountPaise: 1000100, // ₹10,001
      externalUpiAmountPaise: 0,
      gifts: [],
      paymentStatus: 'captured',
      razorpayPaymentId: 'pay_seed_demo_002',
      providerReference: 'UTR432198760002',
      source: 'guest_website',
      language: 'en',
    },
    {
      contributionId: 'CNT-SEED-003',
      serialNumber: 3,
      guestName: 'Dr. Balakrishnan & Family',
      nativePlace: 'Salem',
      contributionType: 'cash_only',
      cashAmountPaise: 2500100, // ₹25,001
      onlineAmountPaise: 0,
      externalUpiAmountPaise: 0,
      gifts: [],
      paymentStatus: 'confirmed',
      providerReference: 'CASH-CONFIRMED',
      source: 'operator_counter',
      language: 'en',
    },
    {
      contributionId: 'CNT-SEED-004',
      serialNumber: 4,
      guestName: 'Anitha Rajkumar',
      nativePlace: 'Tiruppur',
      contributionType: 'upi_only',
      cashAmountPaise: 0,
      onlineAmountPaise: 500100,
      externalUpiAmountPaise: 0,
      gifts: [],
      paymentStatus: 'captured',
      razorpayPaymentId: 'pay_seed_demo_004',
      razorpayQrId: 'qr_seed_demo_004',
      providerReference: 'UTR432198760004',
      source: 'kiosk_atm',
      language: 'ta',
    },
    {
      contributionId: 'CNT-SEED-005',
      serialNumber: 5,
      guestName: 'Velmurugan Textiles',
      nativePlace: 'Pollachi',
      contributionType: 'gifts_only',
      cashAmountPaise: 0,
      onlineAmountPaise: 0,
      externalUpiAmountPaise: 0,
      gifts: [
        { name: 'Gold Sovereign Coin (8g)', category: 'Gold', quantity: 1, unit: 'coin', weightGrams: 8, estimatedValuePaise: 4200000, notes: '22K Hallmarked' },
      ],
      paymentStatus: 'recorded',
      providerReference: 'GIFT-RECORDED',
      source: 'operator_counter',
      language: 'ta',
    },
    {
      contributionId: 'CNT-SEED-006',
      serialNumber: 6,
      guestName: 'Prakash Sundaram',
      nativePlace: 'Madurai',
      contributionType: 'upi_only',
      cashAmountPaise: 0,
      onlineAmountPaise: 0,
      externalUpiAmountPaise: 2500000, // ₹25,000 external manual UPI (clearly labeled separate from Razorpay!)
      gifts: [],
      paymentStatus: 'confirmed',
      providerReference: 'EXT-UPI:GPAY-998120',
      source: 'operator_counter',
      language: 'en',
    },
  ];

  for (let i = 0; i < sampleContributions.length; i++) {
    const c = sampleContributions[i];
    const receiptId = `RCT-SEED-00${c.serialNumber}`;
    const receiptNumber = formatReceiptNumber(c.serialNumber);
    const createdIso = new Date(now - (6 - i) * 18 * 60 * 1000).toISOString();
    const { paymentDate, paymentTimestamp, paymentTimestampDisplay } = formatISTDateAndTime(createdIso);
    const uniqueMemberId = generateUniqueMemberId(c.serialNumber, new Date(createdIso));
    const utrNumber = c.providerReference && c.providerReference.startsWith('UTR')
      ? c.providerReference
      : c.providerReference?.startsWith('EXT-UPI:')
      ? c.providerReference.replace('EXT-UPI:', '')
      : `CASH-${receiptNumber}`;
    const pubTok = `seed-receipt-${c.serialNumber}`;

    await paths.contribution('ORG-LAKSHMI-CBE', 'EVT-2026-KD2026', c.contributionId).set({
      ...c,
      organizationId: 'ORG-LAKSHMI-CBE',
      eventId: 'EVT-2026-KD2026',
      eventName: 'Karthik & Divya — Wedding',
      uniqueMemberId,
      utrNumber,
      paymentDate,
      paymentTimestamp,
      paymentTimestampDisplay,
      receiptId,
      receiptNumber,
      publicReceiptToken: pubTok,
      normalizedGuestName: normalizeText(c.guestName),
      normalizedNativePlace: normalizeText(c.nativePlace),
      cashConfirmedReceived: c.cashAmountPaise > 0,
      recordedBy: 'USR-OP-LAKSHMI',
      createdAt: createdIso,
      updatedAt: createdIso,
    });

    const payload = buildReceiptPayload({
      mandapamName: 'Sri Lakshmi Mahal',
      eventName: 'Karthik & Divya — Wedding',
      eventDate: new Date().toISOString().slice(0, 10),
      receiptNumber,
      serialNumber: c.serialNumber,
      guestName: c.guestName,
      nativePlace: c.nativePlace,
      cashAmountPaise: c.cashAmountPaise,
      onlineAmountPaise: c.onlineAmountPaise,
      externalUpiAmountPaise: c.externalUpiAmountPaise,
      gifts: c.gifts,
      paymentStatus: 'CONFIRMED',
      providerReference: utrNumber,
      language: c.language,
    });

    await paths.receipt('ORG-LAKSHMI-CBE', 'EVT-2026-KD2026', receiptId).set({
      receiptId,
      receiptNumber,
      serialNumber: c.serialNumber,
      uniqueMemberId,
      utrNumber,
      paymentDate,
      paymentTimestamp,
      paymentTimestampDisplay,
      organizationId: 'ORG-LAKSHMI-CBE',
      eventId: 'EVT-2026-KD2026',
      contributionId: c.contributionId,
      guestName: c.guestName,
      nativePlace: c.nativePlace,
      cashAmountPaise: c.cashAmountPaise,
      onlineAmountPaise: c.onlineAmountPaise,
      externalUpiAmountPaise: c.externalUpiAmountPaise,
      totalMoneyPaise: c.cashAmountPaise + c.onlineAmountPaise + c.externalUpiAmountPaise,
      gifts: c.gifts,
      paymentStatus: 'CONFIRMED',
      providerReference: utrNumber,
      language: c.language,
      printCount: 1,
      payload,
      createdAt: createdIso,
    });

    await paths.publicReceiptToken(hashToken(pubTok)).set({
      tokenHash: hashToken(pubTok),
      organizationId: 'ORG-LAKSHMI-CBE',
      eventId: 'EVT-2026-KD2026',
      contributionId: c.contributionId,
      receiptId,
      createdAt: createdIso,
    });
  }

  // Seed Sponsored Expenses for Karthik & Divya Wedding
  const seedExpenses = [
    {
      expenseId: 'EXP-SEED-001',
      category: 'Food and Catering',
      sponsorName: 'Maternal Uncle — Natarajan',
      nativePlace: 'Erode',
      amountPaise: 9500000,
      paymentRecipient: 'vendor',
      vendorName: 'Annapoorna Grand Caterers',
      notes: 'Evening Reception Dinner Sponsorship',
    },
    {
      expenseId: 'EXP-SEED-002',
      category: 'Decoration',
      sponsorName: 'Sivakumar & Brothers',
      nativePlace: 'Coimbatore',
      amountPaise: 5000000,
      paymentRecipient: 'host',
      vendorName: 'Marigold Floral Decor',
      notes: 'Mandapam stage floral decoration',
    },
  ];
  for (const exp of seedExpenses) {
    await paths.expenses('ORG-LAKSHMI-CBE', 'EVT-2026-KD2026').doc(exp.expenseId).set({
      ...exp,
      organizationId: 'ORG-LAKSHMI-CBE',
      eventId: 'EVT-2026-KD2026',
      recordedBy: 'USR-OWNER-LAKSHMI',
      createdAt: new Date(now - 3600 * 1000).toISOString(),
    });
  }

  // 8. Seed Registered Kiosk Terminal (with deterministic dev token so UI "Open Kiosk Mode" works immediately!)
  const demoKioskToken = 'kiosk-cbe-main-entrance-dev-token';
  await paths.kiosk('ORG-LAKSHMI-CBE', 'KSK-CBE-01').set({
    deviceId: 'KSK-CBE-01',
    organizationId: 'ORG-LAKSHMI-CBE',
    assignedEventId: 'EVT-2026-KD2026',
    deviceName: 'Main Hall Entrance Kiosk #1',
    assignedLocation: 'Main Hall Lobby — Right Wing',
    printerWidthMm: 80,
    authTokenHash: hashToken(demoKioskToken),
    demoLaunchToken: demoKioskToken, // Strictly dev-seed convenience for local testing!
    status: 'active',
    onlineStatus: 'online',
    printerStatus: 'connected',
    lastHeartbeatAt: new Date().toISOString(),
    createdBy: 'USR-OWNER-LAKSHMI',
    createdAt: new Date(now - 10 * 86400000).toISOString(),
  });

  // 9. Seed Consent-based Lifetime Family Ledger (Section 23)
  await paths.familyLedgers('ORG-LAKSHMI-CBE').doc('FAM-MURUGAN-01').set({
    ledgerId: 'FAM-MURUGAN-01',
    familyCode: 'FAM-MURUGAN-01',
    organizationId: 'ORG-LAKSHMI-CBE',
    familyHeadName: 'Murugan S',
    nativePlace: 'Erode',
    phone: '+919842700881',
    consentGranted: true,
    consentGrantedAt: new Date(now - 15 * 86400000).toISOString(),
    notes: 'Family consent verified for multi-year wedding & function Moi ledger.',
    totalReceivedPaise: 700200,
    totalReturnedPaise: 500100,
    entries: [
      {
        entryId: 'FLE-001',
        direction: 'received',
        functionName: 'Karthik & Divya Wedding',
        year: 2026,
        amountPaise: 500100,
        giftsDescription: '2 Silk Sarees, 5 Thamboolam Plates',
        counterpartyName: 'Subramanian Family',
        counterpartyPlace: 'Coimbatore',
        notes: 'Recorded via Counter #1',
        createdAt: new Date(now - 2 * 3600 * 1000).toISOString(),
      },
      {
        entryId: 'FLE-002',
        direction: 'received',
        functionName: 'Housewarming Ceremony',
        year: 2024,
        amountPaise: 200100,
        giftsDescription: 'Silver Lamp',
        counterpartyName: 'Subramanian Family',
        counterpartyPlace: 'Coimbatore',
        notes: '',
        createdAt: new Date(now - 400 * 86400000).toISOString(),
      },
      {
        entryId: 'FLE-003',
        direction: 'returned',
        functionName: 'Murugan Daughter Engagement',
        year: 2025,
        amountPaise: 500100,
        giftsDescription: '1 Kanchipuram Silk Saree',
        counterpartyName: 'Murugan S',
        counterpartyPlace: 'Erode',
        notes: 'Return Moi presented in person',
        createdAt: new Date(now - 180 * 86400000).toISOString(),
      },
    ],
    createdBy: 'USR-OWNER-LAKSHMI',
    createdAt: new Date(now - 15 * 86400000).toISOString(),
  });

  // 10. Seed Sample Support Ticket
  await paths.supportTicket('TKT-2026-01').set({
    ticketId: 'TKT-2026-01',
    organizationId: 'ORG-LAKSHMI-CBE',
    mandapamName: 'Sri Lakshmi Mahal',
    createdBy: 'USR-OWNER-LAKSHMI',
    createdByEmail: 'owner@srilakshmimahal.in',
    subject: 'Requesting Razorpay Route Live KYC Activation',
    category: 'payments',
    priority: 'high',
    description: 'We have submitted GST and bank documents for Peelamedu Main Campus. Kindly assist with Razorpay Route approval.',
    status: 'open',
    replies: [],
    createdAt: new Date(now - 2 * 86400000).toISOString(),
    updatedAt: new Date(now - 2 * 86400000).toISOString(),
  });

  // 11. Production Finance: versioned config, platform account (masked), mandapam banks, Event Client, beneficiaries
  await paths.platformSettingsFinance().set({
    version: 1,
    serviceChargePaise: 40000,
    companySharePct: 60,
    mandapamSharePct: 40,
    operationalCostPaise: 3000,
    gatewayFeeBps: 200,
    gatewayGstBps: 1800,
    softwareGstBps: 0,
    softwareGstInclusive: false,
    routeTransferFeePaise: 43,
    otherSettlementChargesPaise: 0,
    providerManagedMoiFeeBps: 200,
    providerManagedMoiGstBps: 1800,
    history: [],
    updatedBy: 'seed',
    updatedAt: FieldValue.serverTimestamp(),
  });

  // Governance metadata only (masked). Actual Razorpay settlement bank MUST be configured in Razorpay Dashboard.
  await paths.platformSettlementAccount().set({
    companyLegalName: 'Innovation Hacks',
    accountHolderName: 'Innovation Hacks',
    bankName: '(configure in Super Admin > Finance)',
    maskedAccountNumber: '',
    accountLast4: '',
    ifscCode: '',
    accountType: 'current',
    registeredMobileNumber: '9840000001',
    businessEmail: 'admin@innovationhacks.in',
    gstin: '',
    panMasked: '',
    businessKycStatus: 'pending',
    providerMerchantAccountRef: '',
    verificationStatus: 'not_configured',
    updatedAt: FieldValue.serverTimestamp(),
  });

  await paths.organization('ORG-LAKSHMI-CBE').set(
    {
      payoutBankStatus: 'verified',
      payoutAccount: {
        mandapamName: 'Sri Lakshmi Mahal',
        ownerLegalName: 'Senthil Kumar',
        accountHolderName: 'Sri Lakshmi Mahal',
        bankName: 'Indian Bank - Peelamedu',
        maskedAccountNumber: maskBankAccount('6540211987'),
        accountLast4: '1987',
        ifscCode: 'IDIB000P123',
        registeredMobileNumber: '9842211001',
        email: 'owner@srilakshmimahal.in',
        kycStatus: 'verified',
        provider: 'razorpay_route',
        providerLinkedAccountId: 'acc_dev_route_mandapam01',
        verificationStatus: 'verified',
        verifiedAt: new Date().toISOString(),
      },
    },
    { merge: true }
  );
  await paths.organization('ORG-ROYAL-CHN').set(
    {
      payoutBankStatus: 'verification_pending',
      payoutAccount: {
        mandapamName: 'Royal Mahal',
        ownerLegalName: 'Lakshmi Narayanan',
        accountHolderName: 'Royal Mahal',
        bankName: 'HDFC Bank - Guindy',
        maskedAccountNumber: maskBankAccount('50200012345678'),
        accountLast4: '5678',
        ifscCode: 'HDFC0000045',
        email: 'owner@royalmahal.in',
        kycStatus: 'submitted',
        provider: 'razorpay_route',
        providerLinkedAccountId: null,
        verificationStatus: 'verification_pending',
      },
    },
    { merge: true }
  );

  await paths.user('USR-CLIENT-KARTHIK').set({
    uid: 'USR-CLIENT-KARTHIK',
    name: 'Subramanian (Event Client)',
    email: 'client@karthikwedding.in',
    phone: '+919842299100',
    platformRole: 'event_client',
    organizationIds: [],
    defaultOrganizationId: null,
    passwordHash: passHash,
    emailVerified: true,
    createdAt: new Date(now - 20 * 86400000).toISOString(),
    updatedAt: FieldValue.serverTimestamp(),
  });
  await paths.event('ORG-LAKSHMI-CBE', 'EVT-2026-KD2026').set(
    {
      clientUid: 'USR-CLIENT-KARTHIK',
      clientName: 'Subramanian',
      clientEmail: 'client@karthikwedding.in',
      clientMobile: '9842299100',
      serviceChargeStatus: 'unpaid',
      payoutWorkflowStatus: 'event_active',
      primaryBeneficiaryId: 'EBEN-KARTHIK-01',
      beneficiaryCount: 1,
    },
    { merge: true }
  );
  await paths.eventBeneficiary('ORG-LAKSHMI-CBE', 'EVT-2026-KD2026', 'EBEN-KARTHIK-01').set({
    beneficiaryId: 'EBEN-KARTHIK-01',
    organizationId: 'ORG-LAKSHMI-CBE',
    eventId: 'EVT-2026-KD2026',
    destinationType: 'bank_account',
    beneficiaryName: 'Karthik Subramanian',
    accountHolderName: 'Karthik Subramanian',
    bankName: 'HDFC Bank - Coimbatore',
    maskedAccountNumber: maskBankAccount('50100234894821'),
    accountLast4: '4821',
    ifscCode: 'HDFC0001234',
    upiId: 'karthik.subramanian@okhdfcbank',
    registeredMobileNumber: '9842299100',
    allocationPercentage: 100,
    isPrimary: true,
    providerLinkedAccountId: 'acc_dev_route_karthik01',
    verificationStatus: 'verified',
    status: 'active',
    createdAt: new Date(now - 20 * 86400000).toISOString(),
    updatedAt: FieldValue.serverTimestamp(),
  });

  console.log('[Seed] Done! Demo logins (password: Mandapam@123):');
  console.log('  • Mandapam Owner : owner@srilakshmimahal.in');
  console.log('  • Counter Staff  : operator@srilakshmimahal.in');
  console.log('  • Event Client   : client@karthikwedding.in');
  console.log('  • Super Admin    : admin@innovationhacks.in');
  console.log(`  • Live Guest QR  : /e/${demoPublicToken}`);
  console.log(`  • Live Kiosk ATM : /kiosk/KSK-CBE-01?token=${demoKioskToken}`);
}

// Execute when invoked directly via `node src/scripts/seed.js`
if (process.argv[1] && process.argv[1].endsWith('seed.js')) {
  // Always start from a clean local dev store so stale/test data can never shadow demo accounts
  resetDbForTests();
  runSeed()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('[Seed Failed]', err);
      process.exit(1);
    });
}
