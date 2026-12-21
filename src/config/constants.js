export const FOUNDER_EMAIL = 'zayyarmaung34960@gmail.com';
export const INTERNAL_EMAIL_DOMAIN = 'simplecosmetics.app';
export const APP_VERSION = '1.0.0';

export const SUPPORT_CONTACT = {
  name: 'Simple Cosmetics POS Support',
  phone: '09-453735198',
  viber: '09-453735198',
};

export const ROLES = {
  FOUNDER: 'founder',
  OWNER: 'owner',
  AREA_MANAGER: 'area_manager',
  BRANCH_MANAGER: 'branch_manager',
  CASHIER: 'cashier',
};

export const ROLE_LABELS = {
  founder: 'Founder (စနစ်ပိုင်ရှင်)',
  owner: 'Shop Owner (ဆိုင်ပိုင်ရှင်)',
  area_manager: 'Area Manager (ဆိုင်ခွဲများ မန်နေဂျာ)',
  branch_manager: 'Branch Manager (ဆိုင်ခွဲ မန်နေဂျာ)',
  cashier: 'Sales / Cashier (အရောင်းဝန်ထမ်း)',
};

// 14 Granular Manager Permissions (Owner can toggle globally or per branch)
export const DEFAULT_MANAGER_PERMISSIONS = {
  canAddEditStock: true,
  canDeleteStock: false,
  canViewCostPrice: true,
  canTransferStock: true,
  canManageTesterWriteOff: true,
  canGiveDiscount: true,
  canProcessReturn: true,
  canApproveLeaves: true,
  canVerifyAttendance: true,
  canSubmitDailyReport: true,
  canManageHolidays: true,
  canRecordExpenses: true,
  canViewLedger: true,
  canViewLeaderboard: true,
};

export const MANAGER_PERMISSION_LABELS = {
  canAddEditStock: 'ပစ္စည်းအသစ်ထည့် / စတော့ပြင်ခွင့်',
  canDeleteStock: 'ပစ္စည်းဖျက်ခွင့် (Soft Delete)',
  canViewCostPrice: 'ပစ္စည်းအရင်းဈေး (Cost Price) ကြည့်ခွင့်',
  canTransferStock: 'ဆိုင်ခွဲအချင်းချင်း စတော့လွှဲ / လက်ခံခွင့်',
  canManageTesterWriteOff: 'Tester ဖောက်သုံး / ပျက်စီးရက်လွန် ပယ်ဖျက်ခွင့်',
  canGiveDiscount: 'ဘောင်ချာ / Set Discount လျှော့ပေးခွင့်',
  canProcessReturn: 'Sealed ပစ္စည်း လဲလှယ် / ငွေအမ်းခွင့်',
  canApproveLeaves: 'ဝန်ထမ်းခွင့် ခွင့်ပြု / ငြင်းပယ်ခွင့်',
  canVerifyAttendance: 'ဝန်ထမ်းတက်/ဆင်း စိစစ်ပြီး ပိုင်ရှင်ထံတင်ပြခွင့်',
  canSubmitDailyReport: 'တစ်နေ့တာ အရောင်းစာရင်းချုပ် တင်ပြခွင့်',
  canManageHolidays: 'ဆိုင်ပိတ်ရက် / ရုံးဖွင့်ရက် သတ်မှတ်ခွင့်',
  canRecordExpenses: 'အထွေထွေ အသုံးစရိတ် သွင်းခွင့်',
  canViewLedger: 'Master Ledger နှင့် အမြတ်စာရင်း ကြည့်ခွင့်',
  canViewLeaderboard: 'အရောင်းအကောင်းဆုံး ဝန်ထမ်းစာရင်း ကြည့်ခွင့်',
};

export const WEEKDAYS = [
  { id: 0, label: 'တနင်္ဂနွေ (Sun)' },
  { id: 1, label: 'တနင်္လာ (Mon)' },
  { id: 2, label: 'အင်္ဂါ (Tue)' },
  { id: 3, label: 'ဗုဒ္ဓဟူး (Wed)' },
  { id: 4, label: 'ကြာသပတေး (Thu)' },
  { id: 5, label: 'သောကြာ (Fri)' },
  { id: 6, label: 'စနေ (Sat)' },
];

// Smart Cosmetics Defaults — every single list is 100% editable in Settings -> Full Customizer
export const DEFAULT_CUSTOMIZER = {
  categories: [
    'Cleanser & Micellar',
    'Toner & Essence',
    'Serum & Ampoule',
    'Moisturizer & Gel',
    'Sunscreen / UV Care',
    'Sheet & Sleeping Mask',
    'Lipstick & Lip Tint',
    'Cushion & Foundation',
    'Powder & Blush',
    'Eye Makeup',
    'Perfume & Body Mist',
    'Hair & Body Care',
    'Beauty Tools & Accessories',
    'Skincare Gift Sets',
  ],
  brands: [
    'COSRX',
    'Skin1004',
    'Anua',
    'Medicube',
    'Bioderma',
    'Beauty of Joseon',
    'Laneige',
    'Innisfree',
    'Round Lab',
    'Torriden',
    'Rom&nd',
    '3CE',
    "A'pieu",
    'Hada Labo',
    'Biore',
    'Senka',
    'CeraVe',
    'La Roche-Posay',
    'Cetaphil',
    'The Ordinary',
    'Garnier',
    "L'Oréal",
    'Maybelline',
    'MAC',
    'Dior',
    'Bella',
    'Cute Press',
    'Mistine',
    'Local / Import',
  ],
  skinTypes: [
    'Normal (ပုံမှန်)',
    'Oily (အဆီပြန်)',
    'Dry (အသားခြောက်)',
    'Combination (အဆီပြန်+ခြောက်)',
    'Sensitive (ထိခိုက်လွယ်)',
    'Acne-Prone (ဝက်ခြံထွက်လွယ်)',
    'All Skin Types',
  ],
  shades: [
    'Standard / No Shade',
    '#17 Porcelain',
    '#21 Light Beige',
    '#23 Natural Beige',
    '#25 Sand',
    '01 Nude Rose',
    '02 Coral Peach',
    '03 Velvet Red',
    '04 Brick Brown',
    '05 Berry Plum',
    'Clear / Translucent',
  ],
  volumes: [
    '15ml',
    '30ml',
    '50ml',
    '100ml',
    '150ml',
    '200ml',
    '250ml',
    '500ml',
    'Full Size',
    'Travel / Mini',
    'Refill Pack',
    '1 Box (10 pcs)',
  ],
  units: [
    { id: 'pcs', label: 'ဘူး / ချောင်း / ထုပ် (Pcs)', multiplier: 1 },
    { id: 'pack', label: 'ကတ် / ပါကင် (Pack - 6)', multiplier: 6 },
    { id: 'dozen', label: 'ဒါဇင် (Dozen - 12)', multiplier: 12 },
    { id: 'set', label: 'Set (1 Set)', multiplier: 1 },
  ],
  paymentMethods: [
    { id: 'cash', label: 'ငွေသား (Cash)', enabled: true },
    { id: 'kpay', label: 'KBZPay (KPay)', enabled: true },
    { id: 'wave', label: 'WavePay', enabled: true },
    { id: 'ayapay', label: 'AYA Pay', enabled: true },
    { id: 'cbpay', label: 'CB Pay', enabled: true },
    { id: 'bank', label: 'Bank Transfer', enabled: true },
  ],
  expenseCategories: [
    { id: 'rent', label: 'ဆိုင်ခန်းလခ (Rent)' },
    { id: 'utilities', label: 'မီးဖိုး / ရေဖိုး / အင်တာနက်' },
    { id: 'marketing', label: 'ကြော်ငြာခ / Boost / Live Sale' },
    { id: 'delivery', label: 'ပို့ဆောင်ခ (Delivery)' },
    { id: 'packaging', label: 'အိတ် / ဘူး / Bubble Wrap' },
    { id: 'tester_cost', label: 'Tester / Sample ကုန်ကျစရိတ်' },
    { id: 'other', label: 'အထွေထွေ (Other)' },
  ],
  vipLevels: [
    { id: 'Regular', label: 'Regular', minSpent: 0, discountPercent: 0 },
    { id: 'Silver', label: 'Silver', minSpent: 300000, discountPercent: 3 },
    { id: 'Gold', label: 'Gold', minSpent: 1000000, discountPercent: 5 },
    { id: 'VIP', label: 'VIP', minSpent: 2500000, discountPercent: 10 },
  ],
  expiryAlertDays: {
    critical: 30,
    warning: 60,
    notice: 90,
  },
  defaultLowStockThreshold: 3,
  repurchaseReminderDays: 45,
  securityPinEnabled: true,
  receiptSettings: {
    showLogo: true,
    showInvoiceBarcode: true,
    showBranchInfo: true,
    footerText: 'ဝယ်ယူအားပေးမှုအတွက် ကျေးဇူးတင်ပါသည်',
    exchangePolicy: 'ဖောက်မထားသောပစ္စည်း (Sealed) ကို ၃ ရက်အတွင်း ဘောင်ချာနှင့်တကွ လဲလှယ်နိုင်ပါသည်။',
  },
  modules: {
    preOrder: true,
    testerWriteOff: true,
    vipSkinProfile: true,
    shiftCashDrawer: true,
    suppliersCredit: true,
  },
  hardware: {
    printerMode: 'rawbt', // 'rawbt' | 'bluetooth' | 'usb' | 'browser'
    paperWidth: 58, // 58 | 80 | 148 (A5) | 210 (A4)
    printDarkness: 165, // 120 (light) -> 210 (dark)
    autoCut: true,
    openCashDrawer: false,
    receiptCopies: 1,
    scannerSpeedMs: 85,
    scannerContinuousMode: false,
    scannerAutoNormalizeMyanmar: true,
  },
};

export function mergeCustomizer(shopCustom = {}) {
  return {
    ...DEFAULT_CUSTOMIZER,
    ...shopCustom,
    expiryAlertDays: {
      ...DEFAULT_CUSTOMIZER.expiryAlertDays,
      ...(shopCustom?.expiryAlertDays || {}),
    },
    receiptSettings: {
      ...DEFAULT_CUSTOMIZER.receiptSettings,
      ...(shopCustom?.receiptSettings || {}),
    },
    modules: {
      ...DEFAULT_CUSTOMIZER.modules,
      ...(shopCustom?.modules || {}),
    },
    hardware: {
      ...DEFAULT_CUSTOMIZER.hardware,
      ...(shopCustom?.hardware || {}),
    },
  };
}
