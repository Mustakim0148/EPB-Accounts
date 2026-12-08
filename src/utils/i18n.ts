export type Language = 'en' | 'bn';

const EN_TO_BN_DIGITS: Record<string, string> = {
  '0': '০',
  '1': '১',
  '2': '২',
  '3': '৩',
  '4': '৪',
  '5': '৫',
  '6': '৬',
  '7': '৭',
  '8': '৮',
  '9': '৯',
};

export function toLangDigits(value: string | number, lang: Language): string {
  const str = String(value);
  if (lang !== 'bn') return str;
  return str.replace(/[0-9]/g, (d) => EN_TO_BN_DIGITS[d] ?? d);
}

export function formatMoneyForLang(
  amount: number,
  lang: Language,
  currencyPrefix = 'BDT'
): string {
  const safeValue = Number.isFinite(amount) ? amount : 0;
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safeValue);

  if (lang === 'bn') {
    const bnNum = toLangDigits(formatted, 'bn');
    return `${bnNum} টাকা`;
  }
  return currencyPrefix ? `${currencyPrefix} ${formatted}` : formatted;
}

export function formatRawNumberForLang(value: number, lang: Language): string {
  const rounded = Math.round((value + Number.EPSILON) * 100) / 100;
  const formatted = Number.isInteger(rounded)
    ? rounded.toLocaleString('en-US')
    : rounded.toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
  return toLangDigits(formatted, lang);
}

export const TRANSLATIONS = {
  en: {
    brandTitle: 'EPB Accounts',
    govLine: "Government of the People's Republic of Bangladesh",
    bureauName: 'Export Promotion Bureau (EPB)',
    heroTitle: 'Export Promotion Bureau (EPB) — EPB Accounts',
    accountsDivision: 'Accounts & Finance Division · General Provident Fund (GPF) Section',
    selectVolumeLabel: 'Select Volume',
    selectVolumePlaceholder: 'Select Volume',
    selectSheetLabel: 'Select Year',
    searchByNameLabel: 'Search by Name',
    searchPlaceholder: 'Type name in English or Bangla...',
    clearSearch: 'Clear search',
    tableSl: 'Sl.',
    tableName: 'Name',
    tableVolume: 'Volume',
    tableDetails: 'Details',
    openBtn: 'Open',
    noMatchingNames: 'No matching names found',
    resetFilter: 'Reset Filter',
    noRecordsTitle: 'No records available yet',
    noRecordsSubtitle: 'Please upload the subscriber Excel (.xlsx) ledger from the Admin Panel.',
    backToList: 'Back to List',
    printPdf: 'Print / Save PDF',
    financialYear: 'Financial Year',
    interestRate: 'Interest Rate',
    perAnnum: 'p.a.',
    memoNo: 'Memo No',
    dateLabel: 'Date',
    toLabel: 'To',
    volumeLabel: 'Volume',
    accountSlLabel: 'Account / Sl.',
    letterSubjectPrefix:
      'Subject: General Provident Fund (GPF) Account Statement & Interest Certificate for Financial Year',
    salutation: 'Dear Sir/Madam,',
    recordDetailsTitle: 'Account & Ledger Information (From Excel Record)',
    interestSummaryTitle: 'GPF Interest Summary',
    openingBalance: 'Opening Balance',
    totalAnnualDeposits: 'Total Annual Deposits',
    advanceAdjustment: 'Advance / Sanction Adjustment',
    withdrawalsLoans: 'Withdrawals / Loans',
    annualGpfInterest: 'Annual GPF Interest',
    closingBalance: 'Closing Balance',
    statusNoteLabel: 'Account Remark',
    preparedBy: 'Prepared By',
    preparedByRole: 'Accountant, EPB',
    checkedBy: 'Checked By',
    checkedByRole: 'Accounts Officer, EPB',
    approvedBy: 'Approved By',
    approvedByRole: 'Deputy Director (Finance & Accounts), EPB',
    footerLeft: 'EPB Accounts · Export Promotion Bureau, Bangladesh',
    footerRight: "Government of the People's Republic of Bangladesh",
    adminPanel: 'Admin Panel',
    viewWebsite: 'View Website',
    signOut: 'Sign Out',
    checkingSession: 'Checking admin session...',
    adminSignIn: 'Admin Panel Sign In',
    adminInitialSetup: 'Admin Panel Initial Setup',
    adminSignInDesc:
      'Enter the administrator password to upload or replace the Excel (.xlsx) file.',
    adminSetupDesc:
      'Enter your administrator password (e.g. epb) to initialize and enter the Admin Panel.',
    adminPasswordLabel: 'Admin Password',
    setAdminPasswordLabel: 'Set Admin Password',
    enterPasswordPlaceholder: 'Enter password',
    setPasswordPlaceholder: 'Enter passcode (e.g. epb)',
    verifyingBtn: 'Verifying...',
    signInBtn: 'Sign In',
    savePasscodeBtn: 'Save Passcode & Enter',
    returnToSite: 'Return to EPB Accounts',
    uploadExcelTitle: 'Upload Excel (.xlsx) File',
    replaceExcelTitle: 'Replace Excel (.xlsx) File',
    uploadExcelDesc:
      'Upload your department .xlsx file to publish subscriber names and GPF letters on the website.',
    replaceExcelDesc:
      'Upload a new .xlsx file to replace the current subscriber list on the website.',
    currentFile: 'Current File',
    detectedYearsLabel: 'Financial Years / Sheets',
    reuploadMultiSheetHint:
      'Only 1 sheet is currently cached. If your Excel workbook has multiple years (e.g. 22-23, 23-24, 24-25), click Replace Excel (.xlsx) to import all sheets.',
    recordsLoaded: 'Records Loaded',
    lastUpdated: 'Last Updated',
    uploadingBtn: 'Uploading & Parsing...',
    uploadExcelBtn: 'Upload Excel (.xlsx)',
    replaceExcelBtn: 'Replace Excel (.xlsx)',
    cloudSyncTitle: 'Multi-Device Cloud Sync',
    cloudSyncConnectedDesc: 'Signed in as {email}. Any Excel file uploaded here automatically syncs to all devices.',
    cloudSyncNeededDesc: 'Connect your authorized Google Admin account so uploaded Excel files appear on all devices.',
    cloudSyncUnauthorizedDesc: 'Signed in as {email}, which does not have cloud publish permission. Please switch to the authorized admin account.',
    cloudSyncConnectBtn: 'Connect Google Account',
    cloudSyncSwitchBtn: 'Switch Google Account',
    cloudSyncDisconnectBtn: 'Disconnect Cloud',
    cloudSyncStatusSynced: 'Synced Across All Devices',
    cloudSyncStatusLocalOnly: 'Local / Not Synced to Cloud Yet',
    cloudSyncPushExistingBtn: 'Sync Current File to All Devices',
    cloudSyncPushingBtn: 'Syncing to Cloud...',
    cloudSyncSuccessMsg: 'Published "{file}" ({count} records) to all devices.',
    cloudSyncLocalWarning: 'Saved on this device only. Connect your authorized Google account above and click "Sync Current File to All Devices" so everyone sees it.',
    cloudSyncUnauthorizedDomain: 'This domain ({host}) must be added to Firebase Console -> Authentication -> Settings -> Authorized domains before Google sign-in will work here.',
  },
  bn: {
    brandTitle: 'ইপিবি অ্যাকাউন্টস',
    govLine: 'গণপ্রজাতন্ত্রী বাংলাদেশ সরকার',
    bureauName: 'রপ্তানি উন্নয়ন ব্যুরো (ইপিবি)',
    heroTitle: 'রপ্তানি উন্নয়ন ব্যুরো (ইপিবি) — ইপিবি অ্যাকাউন্টস',
    accountsDivision: 'হিসাব ও অর্থ বিভাগ · সাধারণ ভবিষ্য তহবিল (জিপিএফ) শাখা',
    selectVolumeLabel: 'ভলিউম নির্বাচন করুন',
    selectVolumePlaceholder: 'ভলিউম নির্বাচন করুন',
    selectSheetLabel: 'অর্থ বছর নির্বাচন করুন',
    searchByNameLabel: 'নাম দিয়ে খুঁজুন',
    searchPlaceholder: 'বাংলা বা ইংরেজিতে নাম লিখুন...',
    clearSearch: 'অনুসন্ধান মুছুন',
    tableSl: 'ক্রমিক',
    tableName: 'নাম',
    tableVolume: 'ভলিউম',
    tableDetails: 'বিস্তারিত',
    openBtn: 'দেখুন',
    noMatchingNames: 'কোনো মিল পাওয়া যায়নি',
    resetFilter: 'ফিল্টার রিসেট করুন',
    noRecordsTitle: 'এখনো কোনো তথ্য পাওয়া যায়নি',
    noRecordsSubtitle: 'অনুগ্রহ করে অ্যাডমিন প্যানেল থেকে এক্সেল (.xlsx) ফাইল আপলোড করুন।',
    backToList: 'তালিকায় ফিরে যান',
    printPdf: 'প্রিন্ট / পিডিএফ সংরক্ষণ',
    financialYear: 'অর্থ বছর',
    interestRate: 'মুনাফার হার',
    perAnnum: 'বার্ষিক',
    memoNo: 'স্মারক নং',
    dateLabel: 'তারিখ',
    toLabel: 'প্রাপক',
    volumeLabel: 'ভলিউম',
    accountSlLabel: 'হিসাব / ক্রমিক নং',
    letterSubjectPrefix:
      'বিষয়: সাধারণ ভবিষ্য তহবিল (জিপিএফ) হিসাব বিবরণী ও মুনাফা প্রত্যয়নপত্র — অর্থ বছর',
    salutation: 'মহোদয় / মহোদয়া,',
    recordDetailsTitle: 'হিসাব ও লেজার তথ্য (এক্সেল নথি অনুযায়ী)',
    interestSummaryTitle: 'জিপিএফ মুনাফার সারসংক্ষেপ',
    openingBalance: 'প্রারম্ভিক স্থিতি',
    totalAnnualDeposits: 'বার্ষিক মোট জমা',
    advanceAdjustment: 'অগ্রীম মঞ্জুরি সমন্বয়',
    withdrawalsLoans: 'উত্তোলন / অগ্রিম',
    annualGpfInterest: 'বার্ষিক জিপিএফ মুনাফা',
    closingBalance: 'সমাপনী স্থিতি',
    statusNoteLabel: 'মন্তব্য / অবস্থা',
    preparedBy: 'প্রস্তুতকারী',
    preparedByRole: 'হিসাব রক্ষক, ইপিবি',
    checkedBy: 'যাচাইকারী',
    checkedByRole: 'হিসাবরক্ষণ কর্মকর্তা, ইপিবি',
    approvedBy: 'অনুমোদনকারী',
    approvedByRole: 'উপপরিচালক (অর্থ ও হিসাব), ইপিবি',
    footerLeft: 'ইপিবি অ্যাকাউন্টস · রপ্তানি উন্নয়ন ব্যুরো, বাংলাদেশ',
    footerRight: 'গণপ্রজাতন্ত্রী বাংলাদেশ সরকার',
    adminPanel: 'অ্যাডমিন প্যানেল',
    viewWebsite: 'ওয়েবসাইট দেখুন',
    signOut: 'সাইন আউট',
    checkingSession: 'অ্যাডমিন সেশন যাচাই করা হচ্ছে...',
    adminSignIn: 'অ্যাডমিন প্যানেল সাইন ইন',
    adminInitialSetup: 'অ্যাডমিন প্যানেল প্রাথমিক সেটআপ',
    adminSignInDesc:
      'এক্সেল (.xlsx) ফাইল আপলোড বা পরিবর্তন করতে অ্যাডমিন পাসওয়ার্ড দিন।',
    adminSetupDesc:
      'অ্যাডমিন প্যানেল চালু করতে আপনার পাসওয়ার্ড (যেমন: epb) সেট করুন।',
    adminPasswordLabel: 'অ্যাডমিন পাসওয়ার্ড',
    setAdminPasswordLabel: 'অ্যাডমিন পাসওয়ার্ড সেট করুন',
    enterPasswordPlaceholder: 'পাসওয়ার্ড লিখুন',
    setPasswordPlaceholder: 'পাসওয়ার্ড লিখুন (যেমন: epb)',
    verifyingBtn: 'যাচাই করা হচ্ছে...',
    signInBtn: 'সাইন ইন',
    savePasscodeBtn: 'পাসওয়ার্ড সংরক্ষণ ও প্রবেশ',
    returnToSite: 'ইপিবি অ্যাকাউন্টস-এ ফিরে যান',
    uploadExcelTitle: 'এক্সেল (.xlsx) ফাইল আপলোড করুন',
    replaceExcelTitle: 'এক্সেল (.xlsx) ফাইল পরিবর্তন করুন',
    uploadExcelDesc:
      'ওয়েবসাইটে নাম ও জিপিএফ চিঠি প্রকাশ করতে আপনার অফিসের .xlsx ফাইল আপলোড করুন।',
    replaceExcelDesc:
      'ওয়েবসাইটের বর্তমান তালিকা পরিবর্তন করতে নতুন একটি .xlsx ফাইল আপলোড করুন।',
    currentFile: 'বর্তমান ফাইল',
    detectedYearsLabel: 'অর্থ বছর / শিটসমূহ',
    reuploadMultiSheetHint:
      'বর্তমানে শুধু ১টি শিট সংরক্ষিত আছে। আপনার এক্সেল ফাইলে একাধিক বছরের শিট (যেমন: 22-23, 23-24, 24-25) থাকলে সব বছর দেখাতে ফাইলটি পুনরায় আপলোড করুন।',
    recordsLoaded: 'মোট তথ্য',
    lastUpdated: 'সর্বশেষ হালনাগাদ',
    uploadingBtn: 'আপলোড ও প্রক্রিয়াকরণ হচ্ছে...',
    uploadExcelBtn: 'এক্সেল (.xlsx) আপলোড করুন',
    replaceExcelBtn: 'এক্সেল (.xlsx) পরিবর্তন করুন',
    cloudSyncTitle: 'সকল ডিভাইসে ক্লাউড সিঙ্ক',
    cloudSyncConnectedDesc: '{email} হিসেবে সংযুক্ত। এখান থেকে আপলোড করা যেকোনো এক্সেল ফাইল স্বয়ংক্রিয়ভাবে সব ডিভাইসে দেখাবে।',
    cloudSyncNeededDesc: 'আপলোড করা এক্সেল ফাইল সব ডিভাইসে দেখাতে আপনার অনুমোদিত গুগল অ্যাডমিন অ্যাকাউন্ট সংযুক্ত করুন।',
    cloudSyncUnauthorizedDesc: '{email} অ্যাকাউন্টে ক্লাউডে প্রকাশ করার অনুমতি নেই। অনুগ্রহ করে অনুমোদিত অ্যাডমিন অ্যাকাউন্ট দিয়ে সাইন ইন করুন।',
    cloudSyncConnectBtn: 'গুগল অ্যাকাউন্ট সংযুক্ত করুন',
    cloudSyncSwitchBtn: 'অন্য গুগল অ্যাকাউন্ট দিন',
    cloudSyncDisconnectBtn: 'ক্লাউড সংযোগ বিচ্ছিন্ন',
    cloudSyncStatusSynced: 'সকল ডিভাইসে সিঙ্ক করা আছে',
    cloudSyncStatusLocalOnly: 'শুধু এই ডিভাইসে সংরক্ষিত (ক্লাউডে নেই)',
    cloudSyncPushExistingBtn: 'বর্তমান ফাইলটি সব ডিভাইসে সিঙ্ক করুন',
    cloudSyncPushingBtn: 'ক্লাউডে সিঙ্ক হচ্ছে...',
    cloudSyncSuccessMsg: '"{file}" ({count}টি তথ্য) সফলভাবে সব ডিভাইসে প্রকাশিত হয়েছে।',
    cloudSyncLocalWarning: 'এটি শুধু এই ডিভাইসে সংরক্ষিত হয়েছে। সব ডিভাইসে দেখাতে উপরে গুগল অ্যাকাউন্ট সংযুক্ত করে "বর্তমান ফাইলটি সব ডিভাইসে সিঙ্ক করুন" বাটনে ক্লিক করুন।',
    cloudSyncUnauthorizedDomain: 'গুগল সাইন-ইন চালু করতে Firebase Console -> Authentication -> Settings -> Authorized domains-এ ({host}) ডোমেইনটি যোগ করতে হবে।',
  },
} as const;
