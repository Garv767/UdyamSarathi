import type { Language } from '../types/api';

export interface UIStrings {
  brandTagline: string;
  privacyBadge: string;
  connectedLabel: string;
  offlineLabel: string;
  dbPostgres: string;
  dbFallback: string;
  demoModeBadge: string;
  lightMode: string;
  darkMode: string;
  tabs: {
    advisor: string;
    schemes: string;
    pitch: string;
    ledger: string;
  };
  voice: {
    tapToSpeak: string;
    listening: string;
    listen: string;
    stop: string;
    unsupported: string;
    permissionDenied: string;
    micNotFound: string;
    networkError: string;
    noSpeech: string;
    speechFailed: string;
    ttsFailed: string;
  };
  advisor: {
    title: string;
    subtitle: string;
    personasLabel: string;
    inputPlaceholder: string;
    analyzeBtn: string;
    analyzing: string;
    adviceTitle: string;
    sendToPitchBtn: string;
    assumptionsTitle: string;
    piiMaskedNote: string;
    kpis: {
      projectCost: string;
      workingCapital: string;
      breakEven: string;
      subsidy: string;
      emi: string;
      surplus: string;
      mudraTier: string;
      ownContribution: string;
    };
    unitsPerMonth: string;
    perMonth: string;
    whatIf: {
      title: string;
      subtitle: string;
      resetBtn: string;
      refreshAdviceBtn: string;
      refreshingAdvice: string;
      recalculating: string;
      modifiedBadge: string;
      monthlyUnits: string;
      sellingPrice: string;
      variableCost: string;
      capex: string;
      fixedCost: string;
      tenureMonths: string;
      interestRate: string;
      areaLabel: string;
      areaRural: string;
      areaUrban: string;
      sectorLabel: string;
      sectorMfg: string;
      sectorService: string;
      specialCategory: string;
      monthsUnit: string;
    };
  };
  schemes: {
    title: string;
    subtitle: string;
    placeholder: string;
    searchBtn: string;
    searching: string;
    filters: {
      loans: string;
      subsidies: string;
      compliance: string;
    };
    guidanceTitle: string;
    checklistTitle: string;
    clearChecklist: string;
    portalLink: string;
    maxLimit: string;
    retrievalLabel: string;
  };
  pitch: {
    title: string;
    subtitle: string;
    founderNameLabel: string;
    founderNamePlaceholder: string;
    businessSummaryLabel: string;
    businessSummaryPlaceholder: string;
    regionalLangLabel: string;
    generateBtn: string;
    generating: string;
    printBtn: string;
    regionalHeading: string;
    englishHeading: string;
    prefilledNotice: string;
    noFinancialsWarning: string;
  };
  ledger: {
    title: string;
    subtitle: string;
    founderLabel: string;
    uploadTitle: string;
    uploadHint: string;
    compressing: string;
    unsupportedTypeError: string;
    tooLargeError: string;
    scanBtn: string;
    scanning: string;
    exportCsvBtn: string;
    manualAddToggle: string;
    manualAddTitle: string;
    manualItemPlaceholder: string;
    manualSaveBtn: string;
    manualSavingBtn: string;
    manualInvalidError: string;
    manualAddedMsg: string;
    revenue: string;
    expenses: string;
    netProfit: string;
    entriesCount: string;
    emptyState: string;
    table: {
      item: string;
      type: string;
      qty: string;
      unitPrice: string;
      total: string;
      action: string;
      sale: string;
      expense: string;
    };
    rawOcrTitle: string;
  };
  network: {
    offlineBanner: string;
    retrying: string;
    retryBtn: string;
  };
  errorBoundary: {
    title: string;
    subtitle: string;
    retryBtn: string;
  };
  disclaimer: string;
}

export const COPY: Record<Language, UIStrings> = {
  en: {
    brandTagline: 'Voice-First Vernacular Co-Founder & Compliance Navigator',
    privacyBadge: 'Aadhaar, PAN & Phone auto-masked before AI',
    connectedLabel: 'API Online',
    offlineLabel: 'API Offline',
    dbPostgres: 'PostgreSQL + pgvector',
    dbFallback: 'Local Fallback DB',
    demoModeBadge: 'Demo Mode',
    lightMode: 'Light',
    darkMode: 'Dark',
    tabs: {
      advisor: 'Idea Stress-Test',
      schemes: 'Schemes & Licenses',
      pitch: 'Loan Pitch Builder',
      ledger: 'Photo Ledger',
    },
    voice: {
      tapToSpeak: 'Speak your idea',
      listening: 'Listening... tap to stop',
      listen: 'Listen',
      stop: 'Stop',
      unsupported: 'Voice input is not supported in this browser. Please type below or use Chrome/Edge.',
      permissionDenied: 'Microphone permission was denied. Allow mic access or type below.',
      micNotFound: 'No microphone was detected on this device. Please type below.',
      networkError: 'Voice recognition hit a network dropout. Check connection or type below.',
      noSpeech: 'No speech detected. Tap the microphone and speak clearly.',
      speechFailed: 'Voice recognition encountered an error. Please try again or type below.',
      ttsFailed: 'Audio playback failed in this browser. Please read the summary below.',
    },
    advisor: {
      title: 'Stress-Test Your Business Idea',
      subtitle: 'Speak or type your idea. Python calculates exact costs, break-even, PMEGP subsidy, EMI, and Mudra tier—zero AI guessing.',
      personasLabel: 'Try a sample founder:',
      inputPlaceholder: 'Example: I am a woman entrepreneur in a village starting a papad & dairy unit. Machine costs ₹2,00,000, monthly rent & help ₹15,000, sell 600 packs at ₹120 each, raw material ₹60 per pack.',
      analyzeBtn: 'Run Viability Check',
      analyzing: 'Calculating exact numbers...',
      adviceTitle: 'Co-Founder Advice',
      sendToPitchBtn: 'Send to Loan Pitch Builder',
      assumptionsTitle: 'Assumptions Applied',
      piiMaskedNote: 'Sensitive details masked before sending to AI',
      kpis: {
        projectCost: 'Total Project Cost',
        workingCapital: '3-Mo Working Capital',
        breakEven: 'Break-Even / Month',
        subsidy: 'PMEGP Subsidy',
        emi: 'Estimated EMI (Full Sanction)',
        surplus: 'Net Surplus / Month',
        mudraTier: 'Matched Mudra Tier',
        ownContribution: 'Own Contribution',
      },
      unitsPerMonth: 'units/mo',
      perMonth: '/mo',
      whatIf: {
        title: 'What-If Scenario Sliders',
        subtitle: 'Adjust price, volume, capex, or loan terms — Python updates every figure instantly.',
        resetBtn: 'Reset',
        refreshAdviceBtn: 'Update AI Advice',
        refreshingAdvice: 'Updating advice...',
        recalculating: 'Recalculating...',
        modifiedBadge: 'Modified',
        monthlyUnits: 'Monthly Sales Volume',
        sellingPrice: 'Selling Price / Unit',
        variableCost: 'Variable Cost / Unit',
        capex: 'Machinery / Capex',
        fixedCost: 'Monthly Fixed Cost',
        tenureMonths: 'Loan Tenure',
        interestRate: 'Interest Rate (p.a.)',
        areaLabel: 'Location',
        areaRural: 'Rural',
        areaUrban: 'Urban',
        sectorLabel: 'Sector',
        sectorMfg: 'Manufacturing',
        sectorService: 'Service',
        specialCategory: 'Special Category (Women / SC / ST / OBC / PwD)',
        monthsUnit: 'mo',
      },
    },
    schemes: {
      title: 'Government Schemes & Licenses',
      subtitle: 'Find verified Mudra loans, PMEGP subsidies, free Udyam registration, FSSAI, and GST Composition rules with official portals.',
      placeholder: 'Ask about loans, women subsidy, FSSAI food license, Udyam or GST...',
      searchBtn: 'Find Schemes',
      searching: 'Searching verified catalog...',
      filters: {
        loans: 'Loans (Mudra)',
        subsidies: 'Subsidies (PMEGP)',
        compliance: 'Licenses & GST',
      },
      guidanceTitle: 'Grounded Guidance',
      checklistTitle: 'Interactive Document Checklist',
      clearChecklist: 'Clear checked',
      portalLink: 'Official Portal',
      maxLimit: 'Max Limit',
      retrievalLabel: 'Retrieval',
    },
    pitch: {
      title: 'Bank-Ready Loan Pitch Builder',
      subtitle: 'Generate a bilingual project report in Hindi or Tamil plus formal English using your verified calculator numbers.',
      founderNameLabel: 'Founder Name',
      founderNamePlaceholder: 'e.g., Meena Devi',
      businessSummaryLabel: 'Business Summary',
      businessSummaryPlaceholder: 'Describe your product, location, target buyers, and loan purpose...',
      regionalLangLabel: 'Regional Report Language',
      generateBtn: 'Generate Bilingual Loan Pitch',
      generating: 'Drafting bank-ready report...',
      printBtn: 'Print / Save PDF',
      regionalHeading: 'Regional Language Report',
      englishHeading: 'Bank-Ready English Report',
      prefilledNotice: 'Pre-filled with exact verified financials from Idea Stress-Test.',
      noFinancialsWarning: 'Run the Idea Stress-Test first to attach verified numbers—or we will use a default starter profile.',
    },
    ledger: {
      title: 'Photo Ledger (Bahi-Khata OCR)',
      subtitle: 'Snap or upload a shop bill or handwritten notebook photo. Sensitive IDs are masked automatically before saving.',
      founderLabel: 'Founder / Shop Name',
      uploadTitle: 'Tap to upload bill or take a photo',
      uploadHint: 'JPEG, PNG, or WebP (must be under 4 MB; larger photos auto-compress)',
      compressing: 'Optimizing photo under 4 MB...',
      unsupportedTypeError: 'Unsupported file type. Please upload a JPEG, PNG, or WebP image.',
      tooLargeError: 'Image could not be compressed under 4 MB. Please upload a smaller photo.',
      scanBtn: 'Read Bill & Save Entries',
      scanning: 'Scanning bill with Vision AI...',
      exportCsvBtn: 'Export CSV',
      manualAddToggle: 'Add Manual Entry',
      manualAddTitle: 'Add Sale or Expense Manually',
      manualItemPlaceholder: 'e.g., Besan 10 kg or Papad Sale',
      manualSaveBtn: 'Save Entry',
      manualSavingBtn: 'Saving...',
      manualInvalidError: 'Enter an item name, quantity > 0, and unit price ≥ 0.',
      manualAddedMsg: 'Manual entry saved and daily totals updated.',
      revenue: 'Total Sales',
      expenses: 'Total Expenses',
      netProfit: 'Net Profit',
      entriesCount: 'Entries',
      emptyState: 'No ledger entries yet. Upload a receipt photo to start tracking daily profit.',
      table: {
        item: 'Item',
        type: 'Type',
        qty: 'Qty',
        unitPrice: 'Unit Price',
        total: 'Total',
        action: 'Action',
        sale: 'Sale',
        expense: 'Expense',
      },
      rawOcrTitle: 'Masked OCR Transcript',
    },
    network: {
      offlineBanner: 'You appear to be offline or the network dropped. Cached data remains viewable while disconnected.',
      retrying: 'Checking...',
      retryBtn: 'Retry connection',
    },
    errorBoundary: {
      title: 'Something went wrong in this panel',
      subtitle: 'Your other tabs and saved data are safe. Click retry to recover this section.',
      retryBtn: 'Try again',
    },
    disclaimer:
      'All financial figures are computed deterministically by Python. Confirm final interest rates and eligibility on official portals (JanSamarth, KVIC PMEGP, Udyam, GST) or at your bank branch.',
  },
  hi: {
    brandTagline: 'आवाज़-आधारित देसी सह-संस्थापक और योजना मार्गदर्शक',
    privacyBadge: 'आधार, PAN और फ़ोन नंबर AI से पहले स्वतः छिपाए जाते हैं',
    connectedLabel: 'API चालू',
    offlineLabel: 'API बंद',
    dbPostgres: 'PostgreSQL + pgvector',
    dbFallback: 'लोकल बैकअप DB',
    demoModeBadge: 'डेमो मोड',
    lightMode: 'लाइट',
    darkMode: 'डार्क',
    tabs: {
      advisor: 'बिज़नेस जाँच',
      schemes: 'योजनाएँ व लाइसेंस',
      pitch: 'लोन रिपोर्ट',
      ledger: 'फ़ोटो बही-खाता',
    },
    voice: {
      tapToSpeak: 'बोलकर बताएं',
      listening: 'सुन रहे हैं... रोकने हेतु दबाएं',
      listen: 'सुनें',
      stop: 'रोकें',
      unsupported: 'इस ब्राउज़र में वॉइस इनपुट उपलब्ध नहीं है। कृपया नीचे लिखें या Chrome उपयोग करें।',
      permissionDenied: 'माइक्रोफ़ोन की अनुमति नहीं मिली। ब्राउज़र में अनुमति दें या नीचे लिखें।',
      micNotFound: 'इस डिवाइस पर कोई माइक्रोफ़ोन नहीं मिला। कृपया नीचे टाइप करें।',
      networkError: 'नेटवर्क टूटने से वॉइस पहचान रुक गई। इंटरनेट जांचें या नीचे लिखें।',
      noSpeech: 'कोई आवाज़ नहीं सुनाई दी। माइक दबाएं और स्पष्ट बोलें।',
      speechFailed: 'वॉइस पहचान में त्रुटि आई। कृपया पुनः प्रयास करें या नीचे लिखें।',
      ttsFailed: 'ब्राउज़र में ऑडियो चलाने में समस्या आई। कृपया नीचे सारांश पढ़ें।',
    },
    advisor: {
      title: 'अपने बिज़नेस आइडिया की जाँच करें',
      subtitle: 'अपना आइडिया बोलकर या लिखकर बताएं। सटीक खर्च, ब्रेक-ईवन, PMEGP सब्सिडी, EMI और मुद्रा श्रेणी सीधे Python से गिनी जाती है।',
      personasLabel: 'उदाहरण चुनें:',
      inputPlaceholder: 'उदाहरण: मैं गाँव की महिला उद्यमी हूँ और पापड़ व डेयरी इकाई खोलना चाहती हूँ। मशीन ₹2,00,000, मासिक किराया व मदद ₹15,000, 600 पैकेट ₹120 में बिक्री और कच्चा माल ₹60 प्रति पैकेट।',
      analyzeBtn: 'व्यवसाय जाँचें',
      analyzing: 'सटीक गणना हो रही है...',
      adviceTitle: 'सह-संस्थापक सलाह',
      sendToPitchBtn: 'लोन रिपोर्ट में भेजें',
      assumptionsTitle: 'उपयोग किए गए अनुमान',
      piiMaskedNote: 'संवेदनशील जानकारी AI से पहले सुरक्षित रूप से छिपाई गई',
      kpis: {
        projectCost: 'कुल प्रोजेक्ट लागत',
        workingCapital: '3 माह की कार्यशील पूंजी',
        breakEven: 'ब्रेक-ईवन बिक्री / माह',
        subsidy: 'PMEGP सब्सिडी',
        emi: 'अनुमानित मासिक EMI',
        surplus: 'EMI के बाद शुद्ध बचत',
        mudraTier: 'उपयुक्त मुद्रा श्रेणी',
        ownContribution: 'अपना योगदान',
      },
      unitsPerMonth: 'यूनिट/माह',
      perMonth: '/माह',
      whatIf: {
        title: 'बदलाव करके देखें (What-If स्लाइडर)',
        subtitle: 'कीमत, बिक्री, मशीन खर्च या किस्त की अवधि बदलें — Python तुरंत सटीक आंकड़े अपडेट करेगा।',
        resetBtn: 'मूल मान पर रीसेट करें',
        refreshAdviceBtn: 'नई संख्याओं पर AI सलाह लें',
        refreshingAdvice: 'सलाह अपडेट हो रही है...',
        recalculating: 'गणना हो रही है...',
        modifiedBadge: 'बदला हुआ',
        monthlyUnits: 'मासिक बिक्री मात्रा',
        sellingPrice: 'बिक्री मूल्य / यूनिट',
        variableCost: 'कच्चा माल / यूनिट',
        capex: 'मशीन / सेटअप लागत',
        fixedCost: 'मासिक तय खर्च',
        tenureMonths: 'लोन अवधि',
        interestRate: 'ब्याज दर (वार्षिक)',
        areaLabel: 'क्षेत्र',
        areaRural: 'ग्रामीण',
        areaUrban: 'शहरी',
        sectorLabel: 'श्रेणी',
        sectorMfg: 'निर्माण (Manufacturing)',
        sectorService: 'सेवा (Service)',
        specialCategory: 'विशेष श्रेणी (महिला / SC / ST / OBC / दिव्यांग)',
        monthsUnit: 'माह',
      },
    },
    schemes: {
      title: 'सरकारी योजनाएँ और लाइसेंस',
      subtitle: 'मुद्रा लोन, PMEGP सब्सिडी, मुफ्त उद्यम रजिस्ट्रेशन, FSSAI और GST की सत्यापित जानकारी और आधिकारिक पोर्टल लिंक।',
      placeholder: 'लोन, महिला सब्सिडी, FSSAI फूड लाइसेंस, उद्यम या GST के बारे में पूछें...',
      searchBtn: 'योजना खोजें',
      searching: 'सत्यापित योजनाएँ खोज रहे हैं...',
      filters: {
        loans: 'लोन (मुद्रा)',
        subsidies: 'सब्सिडी (PMEGP)',
        compliance: 'लाइसेंस व GST',
      },
      guidanceTitle: 'सत्यापित मार्गदर्शन',
      checklistTitle: 'दस्तावेज़ चेकलिस्ट',
      clearChecklist: 'निशान हटाएं',
      portalLink: 'आधिकारिक पोर्टल',
      maxLimit: 'अधिकतम सीमा',
      retrievalLabel: 'खोज मोड',
    },
    pitch: {
      title: 'बैंक-तैयार लोन रिपोर्ट निर्माता',
      subtitle: 'अपनी सत्यापित गणनाओं के साथ हिंदी/तमिल और औपचारिक अंग्रेज़ी में बैंक के लिए प्रोजेक्ट रिपोर्ट बनाएं।',
      founderNameLabel: 'उद्यमी का नाम',
      founderNamePlaceholder: 'जैसे: मीना देवी',
      businessSummaryLabel: 'व्यवसाय का संक्षिप्त विवरण',
      businessSummaryPlaceholder: 'अपना उत्पाद, स्थान, ग्राहक और लोन के उपयोग का विवरण लिखें...',
      regionalLangLabel: 'क्षेत्रीय रिपोर्ट भाषा',
      generateBtn: 'द्विभाषी लोन रिपोर्ट बनाएं',
      generating: 'बैंक रिपोर्ट तैयार हो रही है...',
      printBtn: 'प्रिंट / PDF सेव करें',
      regionalHeading: 'क्षेत्रीय भाषा रिपोर्ट',
      englishHeading: 'बैंक-तैयार अंग्रेज़ी रिपोर्ट',
      prefilledNotice: 'बिज़नेस जाँच से सत्यापित संख्याएँ स्वतः भर दी गई हैं।',
      noFinancialsWarning: 'सटीक संख्याएँ जोड़ने के लिए पहले "बिज़नेस जाँच" चलाएँ, अन्यथा डिफ़ॉल्ट उदाहरण उपयोग होगा।',
    },
    ledger: {
      title: 'फ़ोटो बही-खाता (रसीद स्कैनर)',
      subtitle: 'दुकान की पर्ची या हाथ से लिखे खाते की फ़ोटो अपलोड करें। गोपनीय नंबर स्वतः छिपा दिए जाते हैं।',
      founderLabel: 'उद्यमी / दुकान का नाम',
      uploadTitle: 'रसीद अपलोड करें या फ़ोटो खींचें',
      uploadHint: 'JPEG, PNG या WebP (4 MB से कम; बड़ी फ़ोटो स्वतः कंप्रेस होंगी)',
      compressing: 'फ़ोटो को 4 MB से कम आकार में बदला जा रहा है...',
      unsupportedTypeError: 'कृपया केवल JPEG, PNG या WebP फ़ोटो अपलोड करें।',
      tooLargeError: 'फ़ोटो को 4 MB से कम नहीं किया जा सका। कृपया छोटी फ़ोटो अपलोड करें।',
      scanBtn: 'पर्ची पढ़ें और सेव करें',
      scanning: 'AI से पर्ची पढ़ी जा रही है...',
      exportCsvBtn: 'CSV डाउनलोड',
      manualAddToggle: 'हाथ से प्रविष्टि जोड़ें',
      manualAddTitle: 'बिक्री या खर्च हाथ से जोड़ें',
      manualItemPlaceholder: 'जैसे: बेसन 10 किलो या पापड़ बिक्री',
      manualSaveBtn: 'प्रविष्टि सेव करें',
      manualSavingBtn: 'सेव हो रहा है...',
      manualInvalidError: 'सामान का नाम, 0 से अधिक मात्रा और 0 या अधिक दर दर्ज करें।',
      manualAddedMsg: 'नई प्रविष्टि सेव हो गई और कुल हिसाब अपडेट हो गया।',
      revenue: 'कुल बिक्री',
      expenses: 'कुल खर्च',
      netProfit: 'शुद्ध लाभ',
      entriesCount: 'प्रविष्टियाँ',
      emptyState: 'अभी कोई प्रविष्टि नहीं है। लाभ ट्रैक करने के लिए पहली रसीद अपलोड करें।',
      table: {
        item: 'सामान',
        type: 'प्रकार',
        qty: 'मात्रा',
        unitPrice: 'दर',
        total: 'कुल',
        action: 'हटाएं',
        sale: 'बिक्री',
        expense: 'खर्च',
      },
      rawOcrTitle: 'सुरक्षित OCR पाठ',
    },
    network: {
      offlineBanner: 'इंटरनेट कनेक्शन टूट गया है। ऑनलाइन होते ही सेवाएँ स्वतः जुड़ जाएंगी।',
      retrying: 'जाँच हो रही है...',
      retryBtn: 'पुनः जोड़ें',
    },
    errorBoundary: {
      title: 'इस भाग में तकनीकी त्रुटि आई है',
      subtitle: 'आपके अन्य टैब और सहेजा गया डेटा सुरक्षित है। इस अनुभाग को पुनः खोलने के लिए दबाएं।',
      retryBtn: 'पुनः प्रयास करें',
    },
    disclaimer:
      'सभी वित्तीय गणनाएँ Python द्वारा सटीक रूप से की जाती हैं। अंतिम ब्याज दर और पात्रता की पुष्टि आधिकारिक पोर्टल (JanSamarth, KVIC PMEGP, Udyam, GST) या बैंक शाखा से करें।',
  },
  ta: {
    brandTagline: 'குரல் வழித் தொழில் வழிகாட்டி & அரசு திட்ட உதவியாளர்',
    privacyBadge: 'ஆதார், PAN மற்றும் தொலைபேசி எண்கள் AI-க்கு முன் தானாக மறைக்கப்படும்',
    connectedLabel: 'API இணைந்துள்ளது',
    offlineLabel: 'API துண்டிக்கப்பட்டது',
    dbPostgres: 'PostgreSQL + pgvector',
    dbFallback: 'உள்ளூர் மாற்று DB',
    demoModeBadge: 'டெமோ முறை',
    lightMode: 'ஒளி',
    darkMode: 'இருள்',
    tabs: {
      advisor: 'தொழில் ஆய்வு',
      schemes: 'திட்டங்கள் & உரிமம்',
      pitch: 'கடன் அறிக்கை',
      ledger: 'புகைப்படக் கணக்கு',
    },
    voice: {
      tapToSpeak: 'பேசிச் சொல்லுங்கள்',
      listening: 'கேட்கிறோம்... நிறுத்த அழுத்தவும்',
      listen: 'கேளுங்கள்',
      stop: 'நிறுத்து',
      unsupported: 'இந்த உலாவியில் குரல் உள்ளீடு இல்லை. கீழே தட்டச்சு செய்யவும் அல்லது Chrome பயன்படுத்தவும்.',
      permissionDenied: 'மைக்ரோஃபோன் அனுமதி மறுக்கப்பட்டது. உலாவியில் அனுமதிக்கவும் அல்லது கீழே தட்டச்சு செய்யவும்.',
      micNotFound: 'இந்த சாதனத்தில் மைக்ரோஃபோன் கண்டறியப்படவில்லை. தயவுசெய்து கீழே தட்டச்சு செய்யவும்.',
      networkError: 'நெட்வொர்க் துண்டிப்பால் குரல் அங்கீகாரம் தோல்வியடைந்தது. இணைப்பைச் சரிபார்க்கவும்.',
      noSpeech: 'குரல் எதுவும் கேட்கவில்லை. மைக் பொத்தானை அழுத்தித் தெளிவாகப் பேசவும்.',
      speechFailed: 'குரல் அங்கீகாரத்தில் பிழை ஏற்பட்டது. மீண்டும் முயற்சிக்கவும்.',
      ttsFailed: 'ஒலி இயக்கத்தில் பிழை ஏற்பட்டது. கீழே உள்ள சுருக்கத்தைப் படிக்கவும்.',
    },
    advisor: {
      title: 'உங்கள் தொழில் யோசனையைச் சோதியுங்கள்',
      subtitle: 'உங்கள் யோசனையைப் பேசியோ தட்டச்சு செய்தோ சொல்லுங்கள். செலவு, பிரேக்-ஈவன், PMEGP மானியம், EMI அனைத்தும் Python மூலம் துல்லியமாகக் கணக்கிடப்படும்.',
      personasLabel: 'மாதிரி தொழில்முனைவோர்:',
      inputPlaceholder: 'எ.கா: நான் ஒரு கிராமப்புற தையல் மற்றும் மசாலா அலகு தொடங்குகிறேன். இயந்திரச் செலவு ₹1,50,000, மாத வாடகை ₹12,000, மாதம் 300 அலகுகள் ₹250க்கு விற்பனை, மூலப்பொருள் ₹90.',
      analyzeBtn: 'தொழில் சாத்தியக்கூறைச் சோதி',
      analyzing: 'துல்லியமாகக் கணக்கிடுகிறோம்...',
      adviceTitle: 'வழிகாட்டி ஆலோசனை',
      sendToPitchBtn: 'கடன் அறிக்கைக்கு அனுப்பு',
      assumptionsTitle: 'பயன்படுத்தப்பட்ட அனுமானங்கள்',
      piiMaskedNote: 'தனிப்பட்ட தகவல்கள் பாதுகாப்பாக மறைக்கப்பட்டன',
      kpis: {
        projectCost: 'மொத்த திட்டச் செலவு',
        workingCapital: '3 மாத நடைமுறை மூலதனம்',
        breakEven: 'பிரேக்-ஈவன் / மாதம்',
        subsidy: 'PMEGP மானியம்',
        emi: 'மதிப்பிடப்பட்ட மாத EMI',
        surplus: 'EMI-க்குப் பிந்தைய நிகர உபரி',
        mudraTier: 'பொருத்தமான முத்ரா பிரிவு',
        ownContribution: 'சொந்தப் பங்களிப்பு',
      },
      unitsPerMonth: 'அலகு/மாதம்',
      perMonth: '/மாதம்',
      whatIf: {
        title: 'மாற்றம் செய்து பாருங்கள் (What-If)',
        subtitle: 'விலை, விற்பனை அளவு, இயந்திரச் செலவு அல்லது கடன் காலத்தை மாற்றுங்கள் — Python உடனே கணக்கிடும்.',
        resetBtn: 'முதலுக்குத் திரும்பு',
        refreshAdviceBtn: 'புதிய எண்களுக்கு AI ஆலோசனை',
        refreshingAdvice: 'ஆலோசனை புதுப்பிக்கப்படுகிறது...',
        recalculating: 'கணக்கிடுகிறது...',
        modifiedBadge: 'மாற்றப்பட்டது',
        monthlyUnits: 'மாதாந்திர விற்பனை அளவு',
        sellingPrice: 'விற்பனை விலை / அலகு',
        variableCost: 'மூலப்பொருள் செலவு / அலகு',
        capex: 'இயந்திரம் / மூலதனச் செலவு',
        fixedCost: 'மாதாந்திர நிலையான செலவு',
        tenureMonths: 'கடன் காலம்',
        interestRate: 'வட்டி விகிதம் (ஆண்டு)',
        areaLabel: 'பகுதி',
        areaRural: 'கிராமப்புறம்',
        areaUrban: 'நகர்ப்புறம்',
        sectorLabel: 'துறை',
        sectorMfg: 'உற்பத்தி',
        sectorService: 'சேவை',
        specialCategory: 'சிறப்புப் பிரிவு (பெண்கள் / SC / ST / OBC / PwD)',
        monthsUnit: 'மாதம்',
      },
    },
    schemes: {
      title: 'அரசுத் திட்டங்கள் & உரிமங்கள்',
      subtitle: 'முத்ரா கடன், PMEGP மானியம், இலவச உத்யம் பதிவு, FSSAI உணவு உரிமம் மற்றும் GST விதிகளை அதிகாரப்பூர்வ இணைப்புகளுடன் அறிந்துகொள்ளுங்கள்.',
      placeholder: 'கடன், பெண்கள் மானியம், FSSAI உரிமம், உத்யம் அல்லது GST பற்றி கேளுங்கள்...',
      searchBtn: 'திட்டங்களைத் தேடு',
      searching: 'சரிபார்க்கப்பட்ட பட்டியலில் தேடுகிறோம்...',
      filters: {
        loans: 'கடன்கள் (முத்ரா)',
        subsidies: 'மானியம் (PMEGP)',
        compliance: 'உரிமம் & GST',
      },
      guidanceTitle: 'சரிபார்க்கப்பட்ட வழிகாட்டல்',
      checklistTitle: 'ஆவணப் பட்டியல்',
      clearChecklist: 'அனைத்தையும் நீக்கு',
      portalLink: 'அதிகாரப்பூர்வ தளம்',
      maxLimit: 'அதிகபட்ச வரம்பு',
      retrievalLabel: 'தேடல் முறை',
    },
    pitch: {
      title: 'வங்கி கடன் அறிக்கை உருவாக்கி',
      subtitle: 'சரிபார்க்கப்பட்ட எண்களுடன் தமிழ்/இந்தி மற்றும் ஆங்கிலத்தில் வங்கிக்குத் தேவையான திட்ட அறிக்கையை உருவாக்குங்கள்.',
      founderNameLabel: 'தொழில்முனைவோர் பெயர்',
      founderNamePlaceholder: 'எ.கா: லட்சுமி அம்மாள்',
      businessSummaryLabel: 'தொழில் சுருக்கம்',
      businessSummaryPlaceholder: 'உங்கள் தயாரிப்பு, இடம், வாடிக்கையாளர்கள் மற்றும் கடன் நோக்கத்தை எழுதுங்கள்...',
      regionalLangLabel: 'பிராந்திய அறிக்கை மொழி',
      generateBtn: 'இருமொழி கடன் அறிக்கை உருவாக்கு',
      generating: 'அறிக்கை தயாராகிறது...',
      printBtn: 'அச்சிடு / PDF சேமி',
      regionalHeading: 'பிராந்திய மொழி அறிக்கை',
      englishHeading: 'வங்கி ஆங்கில அறிக்கை',
      prefilledNotice: 'தொழில் ஆய்வின் சரிபார்க்கப்பட்ட கணக்கீடுகள் நிரப்பப்பட்டுள்ளன.',
      noFinancialsWarning: 'துல்லிய எண்களை இணைக்க முதலில் தொழில் ஆய்வை இயக்கவும்.',
    },
    ledger: {
      title: 'புகைப்படக் கணக்குப் புத்தகம் (OCR)',
      subtitle: 'கடை ரசீது அல்லது கையெழுத்து கணக்குப் புத்தகத்தைப் பதிவேற்றுங்கள். தனிப்பட்ட எண்கள் தானாக மறைக்கப்படும்.',
      founderLabel: 'உரிமையாளர் / கடை பெயர்',
      uploadTitle: 'ரசீதைப் பதிவேற்றவும் அல்லது புகைப்படம் எடுக்கவும்',
      uploadHint: 'JPEG, PNG, அல்லது WebP (4 MB-க்கு குறைவு; பெரிய படங்கள் தானாகச் சுருக்கப்படும்)',
      compressing: 'படத்தின் அளவு 4 MB-க்குக் கீழ் குறைக்கப்படுகிறது...',
      unsupportedTypeError: 'JPEG, PNG, அல்லது WebP படத்தை மட்டும் பதிவேற்றவும்.',
      tooLargeError: 'படத்தை 4 MB-க்குக் கீழ் சுருக்க முடியவில்லை. சிறிய படத்தைப் பதிவேற்றவும்.',
      scanBtn: 'ரசீதைப் படித்து சேமி',
      scanning: 'AI மூலம் ரசீது படிக்கப்படுகிறது...',
      exportCsvBtn: 'CSV பதிவிறக்கம்',
      manualAddToggle: 'கையால் பதிவு சேர்',
      manualAddTitle: 'விற்பனை அல்லது செலவைக் கையால் சேர்க்கவும்',
      manualItemPlaceholder: 'எ.கா: கடலை மாவு 10 கிலோ அல்லது அப்பளம் விற்பனை',
      manualSaveBtn: 'பதிவைச் சேமி',
      manualSavingBtn: 'சேமிக்கிறது...',
      manualInvalidError: 'பொருளின் பெயர், 0-க்கு மேல் அளவு மற்றும் 0 அல்லது அதற்கு மேல் விலை உள்ளிடவும்.',
      manualAddedMsg: 'பதிவு சேமிக்கப்பட்டு தினசரி கணக்கு புதுப்பிக்கப்பட்டது.',
      revenue: 'மொத்த விற்பனை',
      expenses: 'மொத்த செலவு',
      netProfit: 'நிகர லாபம்',
      entriesCount: 'பதிவுகள்',
      emptyState: 'இன்னும் பதிவுகள் இல்லை. தினசரி லாபத்தைக் கண்காணிக்க ரசீதைப் பதிவேற்றுங்கள்.',
      table: {
        item: 'பொருள்',
        type: 'வகை',
        qty: 'அளவு',
        unitPrice: 'விலை',
        total: 'மொத்தம்',
        action: 'நீக்கு',
        sale: 'விற்பனை',
        expense: 'செலவு',
      },
      rawOcrTitle: 'மறைக்கப்பட்ட OCR உரை',
    },
    network: {
      offlineBanner: 'இணைய இணைப்பு துண்டிக்கப்பட்டுள்ளது. இணைப்பு திரும்பியதும் மீண்டும் முயற்சிக்கவும்.',
      retrying: 'சரிபார்க்கிறது...',
      retryBtn: 'மீண்டும் இணைக்கவும்',
    },
    errorBoundary: {
      title: 'இந்தப் பகுதியில் எதிர்பாராத பிழை ஏற்பட்டது',
      subtitle: 'உங்கள் மற்ற தகவல்கள் பாதுகாப்பாக உள்ளன. இந்தப் பகுதியை மீட்டெடுக்க மீண்டும் முயற்சிக்கவும்.',
      retryBtn: 'மீண்டும் முயற்சி',
    },
    disclaimer:
      'அனைத்து நிதிக் கணக்கீடுகளும் Python மூலம் துல்லியமாகச் செய்யப்படுகின்றன. இறுதி வட்டி விகிதம் மற்றும் தகுதியை அதிகாரப்பூர்வ தளங்களில் (JanSamarth, KVIC PMEGP, Udyam, GST) சரிபார்க்கவும்.',
  },
};

export const SAMPLE_PERSONAS: Array<{
  id: string;
  label: string;
  language: Language;
  text: string;
}> = [
  {
    id: 'hi-papad',
    label: 'हिंदी: ग्रामीण पापड़/डेयरी',
    language: 'hi',
    text: 'मैं गाँव की महिला उद्यमी हूँ और पापड़ व डेयरी इकाई शुरू करना चाहती हूँ। मशीन की कीमत ₹2,00,000 है, मासिक किराया व मदद ₹15,000 है। मैं हर महीने 600 पैकेट ₹120 प्रति पैकेट बेचूँगी और प्रति पैकेट कच्चा माल ₹60 है।',
  },
  {
    id: 'ta-tailor',
    label: 'தமிழ்: தையல் & மசாலா',
    language: 'ta',
    text: 'நான் கிராமப்புற பெண் தொழில்முனைவோர். தையல் மற்றும் மசாலா அலகு தொடங்குகிறேன். இயந்திரச் செலவு ₹1,40,000, மாத வாடகை மற்றும் நிலையான செலவு ₹10,000. மாதம் 280 அலகுகள் ₹260 விலையில் விற்பனை, ஒரு அலகு மூலப்பொருள் செலவு ₹95.',
  },
  {
    id: 'en-bakery',
    label: 'English: Urban Bakery',
    language: 'en',
    text: 'I am starting a small urban bakery in Chennai as a woman entrepreneur. Oven and equipment capex is ₹3,50,000, monthly rent and staff fixed cost is ₹32,000. Expected sales are 900 cake boxes/month at ₹180 each with ₹90 variable ingredient cost per box.',
  },
];
