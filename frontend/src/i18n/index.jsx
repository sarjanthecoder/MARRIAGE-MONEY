import React, { createContext, useContext, useState, useMemo } from 'react';

const TRANSLATIONS = {
  en: {
    tagline: 'Tradition Meets Technology',
    welcomeBack: 'Welcome Back',
    dashboardSubtitle: 'Manage your events, contributions, gifts, expenses and complete records – all in one place.',
    nav: {
      dashboard: 'Dashboard',
      events: 'Events / Functions',
      contributions: 'Moi & Contributions',
      gifts: 'Gifts & Seer Varisai',
      expenses: 'Expenses',
      familyLedger: 'Family Ledger',
      kiosks: 'Kiosk Management',
      settlements: 'Payments & Settlements',
      reports: 'Reports',
      history: 'History & Records',
      staff: 'Staff Management',
      billing: 'Subscription & Billing',
      settings: 'Mandapam Settings',
      support: 'Help & Support',
    },
    quickActions: {
      title: 'Quick Actions',
      createEvent: 'Create New Event',
      openKiosk: 'Open Kiosk Mode',
      generateQr: 'Generate Event QR',
      printReceipt: 'Save Invoice Photo',
      recordMoi: 'Record Moi',
      addGift: 'Add Gift',
      addExpense: 'Add Expense',
      downloadReport: 'Download Report',
    },
    guest: {
      heading: 'Send Your Blessings & Contribution',
      yourName: 'Your Name',
      nativePlace: 'Native Place',
      amount: 'Contribution Amount (₹)',
      mobile: 'Mobile Number (Optional)',
      relationship: 'Relationship (Optional)',
      blessing: 'Blessing Message (Optional)',
      payNow: 'Pay Securely via UPI / Razorpay',
      startContribution: 'Start Contribution',
      generateQr: 'Generate Payment QR',
      cancelTransaction: 'Cancel Transaction',
      thankYou: 'Thank you for your warm contribution!',
    },
    kiosk: {
      welcomeTitle: 'Welcome to Digital Moi Kiosk',
      welcomeHint: 'Make your wedding & function contribution in seconds via UPI with instant printed receipt.',
      scanInstruction: 'Scan with PhonePe, Google Pay, Paytm, BHIM or any UPI App',
      resetting: 'Resetting for next guest in',
    },
  },
  ta: {
    tagline: 'பாரம்பரியமும் தொழில்நுட்பமும்',
    welcomeBack: 'நல்வரவு',
    dashboardSubtitle: 'நிகழ்ச்சிகள், மொய் வசூல், சீர்வரிசை, செலவுகள் மற்றும் முழு ஆவணங்களை ஒரே இடத்தில் நிர்வகிக்கவும்.',
    nav: {
      dashboard: 'முகப்பு',
      events: 'நிகழ்ச்சிகள்',
      contributions: 'மொய் & வசூல்',
      gifts: 'பரிசுகள் & சீர்வரிசை',
      expenses: 'செலவுகள்',
      familyLedger: 'குடும்ப மொய் கணக்கு',
      kiosks: 'கியோஸ்க் மேலாண்மை',
      settlements: 'பணம் & செட்டில்மென்ட்',
      reports: 'அறிக்கைகள்',
      history: 'பழைய பதிவுகள்',
      staff: 'பணியாளர்கள்',
      billing: 'சந்தா & கட்டணம்',
      settings: 'மண்டபம் அமைப்புகள்',
      support: 'உதவி & ஆதரவு',
    },
    quickActions: {
      title: 'விரைவு செயல்கள்',
      createEvent: 'புதிய நிகழ்ச்சி',
      openKiosk: 'கியோஸ்க் திறக்க',
      generateQr: 'நிகழ்ச்சி QR',
      printReceipt: 'ரசீது படம் சேமி',
      recordMoi: 'மொய் பதிவு',
      addGift: 'பரிசு சேர்',
      addExpense: 'செலவு சேர்',
      downloadReport: 'அறிக்கை பதிவிறக்கு',
    },
    guest: {
      heading: 'உங்கள் அன்பான மொய் செலுத்துங்கள்',
      yourName: 'உங்கள் பெயர்',
      nativePlace: 'உங்கள் ஊர்',
      amount: 'மொய் தொகை (₹)',
      mobile: 'கைபேசி எண் (விருப்பம்)',
      relationship: 'உறவுமுறை (விருப்பம்)',
      blessing: 'வாழ்த்துச் செய்தி (விருப்பம்)',
      payNow: 'UPI மூலம் பாதுகாப்பாக செலுத்தவும்',
      startContribution: 'மொய் செலுத்தத் தொடங்கவும்',
      generateQr: 'கட்டண QR உருவாக்கவும்',
      cancelTransaction: 'ரத்து செய்',
      thankYou: 'உங்கள் அன்பான மொய் பெறப்பட்டது. மிக்க நன்றி!',
    },
    kiosk: {
      welcomeTitle: 'டிஜிட்டல் மொய் கியோஸ்க் நல்வரவு',
      welcomeHint: 'UPI மூலம் சில விநாடிகளில் மொய் செலுத்தி உடனடி அச்சு ரசீது பெறுங்கள்.',
      scanInstruction: 'PhonePe, Google Pay, Paytm, BHIM மூலம் ஸ்கேன் செய்யவும்',
      resetting: 'அடுத்த விருந்தினருக்காக தயாராகிறது',
    },
  },
  hi: {
    tagline: 'परंपरा और तकनीक का संगम',
    welcomeBack: 'पुनः स्वागत है',
    dashboardSubtitle: 'अपने सभी कार्यक्रम, शगुन/योगदान, उपहार, व्यय और संपूर्ण रिकॉर्ड एक ही स्थान पर प्रबंधित करें।',
    nav: {
      dashboard: 'डैशबोर्ड',
      events: 'कार्यक्रम / समारोह',
      contributions: 'योगदान एवं शगुन',
      gifts: 'उपहार एवं भेंट',
      expenses: 'व्यय',
      familyLedger: 'पारिवारिक बहीखाता',
      kiosks: 'कियोस्क प्रबंधन',
      settlements: 'भुगतान एवं सेटलमेंट',
      reports: 'रिपोर्ट्स',
      history: 'इतिहास एवं रिकॉर्ड',
      staff: 'स्टाफ प्रबंधन',
      billing: 'सदस्यता एवं बिलिंग',
      settings: 'मंडपम सेटिंग्स',
      support: 'सहायता एवं समर्थन',
    },
    quickActions: {
      title: 'त्वरित कार्य',
      createEvent: 'नया कार्यक्रम',
      openKiosk: 'कियोस्क खोलें',
      generateQr: 'इवेंट QR बनाएं',
      printReceipt: 'रसीद प्रिंट करें',
      recordMoi: 'नकद योगदान दर्ज करें',
      addGift: 'उपहार जोड़ें',
      addExpense: 'व्यय जोड़ें',
      downloadReport: 'रिपोर्ट डाउनलोड',
    },
    guest: {
      heading: 'अपना स्नेहपूर्ण शगुन एवं योगदान भेजें',
      yourName: 'आपका नाम',
      nativePlace: 'आपका शहर / गाँव',
      amount: 'योगदान राशि (₹)',
      mobile: 'मोबाइल नंबर (वैकल्पिक)',
      relationship: 'संबंध (वैकल्पिक)',
      blessing: 'शुभकामना संदेश (वैकल्पिक)',
      payNow: 'UPI / Razorpay से सुरक्षित भुगतान करें',
      startContribution: 'योगदान शुरू करें',
      generateQr: 'भुगतान QR बनाएं',
      cancelTransaction: 'लेनदेन रद्द करें',
      thankYou: 'आपके स्नेहपूर्ण योगदान के लिए धन्यवाद!',
    },
    kiosk: {
      welcomeTitle: 'डिजिटल शगुन कियोस्क में स्वागत है',
      welcomeHint: 'UPI से सेकंडों में योगदान करें और तुरंत प्रिंटेड रसीद प्राप्त करें।',
      scanInstruction: 'PhonePe, Google Pay, Paytm, BHIM से स्कैन करें',
      resetting: 'अगले अतिथि के लिए रीसेट हो रहा है',
    },
  },
  te: {
    tagline: 'సంప్రదాయం మరియు సాంకేతికత',
    welcomeBack: 'తిరిగి స్వాగతం',
    dashboardSubtitle: 'మీ శుభకార్యాలు, కానుకలు, బహుమతులు, ఖర్చులు మరియు రికార్డులన్నీ ఒకే చోట నిర్వహించండి.',
    guest: {
      heading: 'మీ ఆత్మీయ కానుకను సమర్పించండి',
      yourName: 'మీ పేరు',
      nativePlace: 'మీ ఊరు',
      amount: 'కానుక మొత్తం (₹)',
      payNow: 'UPI ద్వారా సురక్షితంగా చెల్లించండి',
      startContribution: 'కానుక ప్రారంభించండి',
      generateQr: 'చెల్లింపు QR రూపొందించండి',
      cancelTransaction: 'రద్దు చేయండి',
      thankYou: 'మీ ఆత్మీయ కానుకకు హృదయపూర్வక ధన్యవాదాలు!',
    },
  },
  kn: {
    tagline: 'ಸಂಪ್ರದಾಯ ಮತ್ತು ತಂತ್ರಜ್ಞಾನ',
    welcomeBack: 'ಮತ್ತೆ ಸ್ವಾಗತ',
    dashboardSubtitle: 'ನಿಮ್ಮ ಸಮಾರಂಭಗಳು, ಮುಯ್ಯಿ/ಕಾಣಿಕೆಗಳು, ಉಡುಗೊರೆಗಳು ಮತ್ತು ವೆಚ್ಚಗಳನ್ನು ಒಂದೇ ಸ್ಥಳದಲ್ಲಿ ನಿರ್ವಹಿಸಿ.',
    guest: {
      heading: 'ನಿಮ್ಮ ಪ್ರೀತಿಯ ಕಾಣಿಕೆಯನ್ನು ಸಲ್ಲಿಸಿ',
      yourName: 'ನಿಮ್ಮ ಹೆಸರು',
      nativePlace: 'ನಿಮ್ಮ ಊರು',
      amount: 'ಕಾಣಿಕೆ ಮೊತ್ತ (₹)',
      payNow: 'UPI ಮೂಲಕ ಸುರಕ್ಷಿತವಾಗಿ ಪಾವತಿಸಿ',
      startContribution: 'ಕಾಣಿಕೆ ಪ್ರಾರಂಭಿಸಿ',
      generateQr: 'ಪಾವತಿ QR ರಚಿಸಿ',
      cancelTransaction: 'ರದ್ದುಮಾಡಿ',
      thankYou: 'ನಿಮ್ಮ ಪ್ರೀತಿಯ ಕಾಣಿಕೆಗೆ ಹೃತ್ಪೂರ್ವಕ ಧನ್ಯವಾದಗಳು!',
    },
  },
  ml: {
    tagline: 'പാരമ്പര്യവും സാങ്കേതികവിദ്യയും',
    welcomeBack: 'വീണ്ടും സ്വാഗതം',
    dashboardSubtitle: 'നിങ്ങളുടെ ചടങ്ങുകൾ, സംഭാവനകൾ, സമ്മാനങ്ങൾ, ചെലവുകൾ എന്നിവ ഒരിടത്ത് നിയന്ത്രിക്കുക.',
    guest: {
      heading: 'നിങ്ങളുടെ സ്നേഹസമ്മാനം നൽകുക',
      yourName: 'നിങ്ങളുടെ പേര്',
      nativePlace: 'നിങ്ങളുടെ സ്ഥലം',
      amount: 'തുക (₹)',
      payNow: 'UPI വഴി സുരക്ഷിതമായി അടയ്ക്കുക',
      startContribution: 'സംഭാവന ആരംഭിക്കുക',
      generateQr: 'പേയ്‌മെന്റ് QR സൃഷ്‌ടിക്കുക',
      cancelTransaction: 'റദ്ദാക്കുക',
      thankYou: 'നിങ്ങളുടെ സ്നേഹപൂർണ്ണമായ സംഭാവനയ്ക്ക് നന്ദി!',
    },
  },
};

const LanguageContext = createContext(null);

function resolvePath(obj, pathStr) {
  return pathStr.split('.').reduce((acc, part) => (acc && acc[part] !== undefined ? acc[part] : undefined), obj);
}

export function LanguageProvider({ children }) {
  const [lang, setLangState] = useState(() => localStorage.getItem('mandapampro_lang') || 'en');

  const setLang = (next) => {
    setLangState(next);
    localStorage.setItem('mandapampro_lang', next);
  };

  const value = useMemo(() => {
    const t = (key, fallback = '') => {
      const val = resolvePath(TRANSLATIONS[lang], key) ?? resolvePath(TRANSLATIONS.en, key);
      return val ?? fallback ?? key;
    };
    return { lang, setLang, t };
  }, [lang]);

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useTranslation() {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error('useTranslation must be used within LanguageProvider');
  return ctx;
}
