'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { LocaleCode } from '@fly-foreign/shared';

const dictionaries = {
  en: {
    brand: 'Fly Foreign Enterprise ERP',
    tagline: 'Travel, Visa, Student Consultancy, Ticketing, HRM & Finance',
    dashboard: 'Management Dashboard',
    organization: 'Organization & Branches',
    onboarding: 'Employee & Agent Onboarding',
    attendance: 'Attendance & Shifts',
    payroll: 'Payroll & Benefits',
    commission: 'Commission Engine',
    crm: 'CRM & Leads',
    travelOps: 'Visa, Student, Ticket & Tour',
    accounting: 'Accounting & Invoices',
    documents: 'Documents & Trash',
    portals: 'Portals',
    loginTitle: 'Sign in to Fly Foreign ERP',
    identifier: 'Email or Username',
    password: 'Password',
    mfaCode: 'MFA Code (if enabled)',
    signIn: 'Sign In',
    languageLabel: 'বাংলা',
    whatsappSame: 'WhatsApp number same as Mobile?',
    yes: 'Yes',
    no: 'No',
    legalConsent:
      'I have read and understood all company policies, immediate termination terms, 1-month resignation notice & approval rules, confidentiality, anti-file-theft/sharing, and copyright terms, and I am joining the company.',
    submitOnboarding: 'Submit Registration for Management Approval',
    // Full Onboarding EN keys
    registrationTitle: 'Registration',
    educationLevelLabel: 'Education Level',
    permanentSameAsPresent: 'Is your permanent address the same as your present address?',
    positionLabel: 'Position',
    hasReferenceQuestion: 'Do You Have Any Reference?',
    referenceName: 'Reference Person Name',
    referenceContact: 'Reference Contact Number',
    referenceRelationship: 'Reference Relationship',
    referenceOtherInfo: 'Other Reference Information',
    nomineeWhatsapp: 'Nominee WhatsApp Number',
    nomineeAddress: 'Nominee Address',
    nomineeOtherInfo: 'Other Nominee Info (Optional)',
    termsTitle: 'Terms & Conditions',
    stepLabel: 'Step',
    ofLabel: 'of',
    backToLogin: 'Back to Login',
    back: 'Back',
    continueBtn: 'Continue',
    step1Title: 'Personal',
    step1Desc: 'Identity & Contact',
    step2Title: 'Employment',
    step2Desc: 'Role & Compensation',
    step3Title: 'Nominee',
    step3Desc: 'KYC & Emergency',
    step4Title: 'Bank & Docs',
    step4Desc: 'Password & Consent',
    personalHeading: 'Personal Information',
    personalSub: 'Legal identity, contact numbers, and residential addresses.',
    firstName: 'First Name',
    lastName: 'Last Name',
    fullNamePreview: 'Full Name Preview',
    dob: 'Date of Birth',
    gender: 'Gender',
    emailAddress: 'Email Address',
    mobileNumber: 'Mobile Number',
    whatsappNumber: 'WhatsApp Number',
    nidPassport: 'NID / Passport Number',
    nationality: 'Nationality',
    highestEdu: 'Highest Education',
    presentAddress: 'Present Address',
    permanentAddress: 'Permanent Address',
    empHeading: 'Employment, Contract & Compensation',
    empSub: 'Fields adapt automatically based on the selected job category.',
    jobCategory: 'Job Category',
    department: 'Department',
    designation: 'Designation',
    reportingManager: 'Reporting Manager',
    workSchedule: 'Work Schedule',
    agentLocation: 'Agent Territory / Location',
    commissionCat: 'Commission Category',
    branch: 'Branch',
    empLevel: 'Employment Level',
    contractType: 'Contract Type',
    joiningDate: 'Joining / Contract Start',
    probationPeriod: 'Probation Period',
    basicSalaryCurrency: 'Basic Salary & Currency',
    commissionPanelTitle: 'Commission, Allowance & Benefit Structure',
    viewRates: 'View Rates',
    hideRates: 'Hide Rates',
    nomineeHeading: 'Nominee Verification & Emergency Contacts',
    nomineeSub: 'Smart KYC photo & NID verification for your nominee, plus two emergency contacts.',
    nomineeKycTitle: 'Nominee Information & Smart NID Verification',
    nomineeName: 'Nominee Full Name',
    relationship: 'Relationship',
    nomineeContact: 'Nominee Contact Number',
    nomineeNid: 'Nominee NID Number',
    emergencyTitle: 'Emergency Contact',
    contactName: 'Contact Name',
    phoneNumber: 'Phone Number',
    whatsappOnSame: 'WhatsApp on same number?',
    addressLabel: 'Address',
    bankDocsHeading: 'Bank Account, Documents, Portal Password & Consent',
    bankDocsSub: 'Salary bank details, required verification media, portal password setup, and policy acceptance.',
    bankInfoTitle: 'Bank Information',
    bankName: 'Bank Name',
    branchName: 'Branch Name',
    routingNumber: 'Routing Number',
    accountHolder: 'Account Holder Name',
    accountNumber: 'Account Number',
    accountType: 'Account Type',
    eduMultiTitle: 'Educational Certificates (Multiple Upload)',
    eduMultiSub: 'Select qualification tag, then upload JPG, PNG, WEBP, PDF, or ZIP (Max 10 MB per file), or capture via camera.',
    portalPassTitle: 'Create Portal Password',
    portalPassSub: '(Activates after Management Approval)',
    confirmPassword: 'Confirm Password',
    legalPolicyTitle: 'Legal, Immediate Termination, Confidentiality & 1-Month Notice Policy',
    waitingApproval: 'Status: Waiting for Management Approval',
    congratsPrefix: 'Congratulations',
    congratsSub: 'Your registration and portal password have been securely submitted. Our HR & Management team will review your documents and activate your account shortly.',
    provisionalIdLabel: 'Provisional ID',
    downloadPdfBtn: 'Download Joining Letter (PDF)',
    printBtn: 'Print',
    goToLogin: 'Go to Login Portal',
  },
  bn: {
    brand: 'ফ্লাই ফরেন এন্টারপ্রাইজ ইআরপি',
    tagline: 'ট্রাভেল, ভিসা, স্টুডেন্ট কনসালটেন্সি, এয়ার টিকেটিং, এইচআরএম ও ফিন্যান্স',
    dashboard: 'ম্যানেজমেন্ট ড্যাশবোর্ড',
    organization: 'প্রতিষ্ঠান ও শাখা',
    onboarding: 'কর্মী ও এজেন্ট অনবোর্ডিং',
    attendance: 'উপস্থিতি ও শিফট',
    payroll: 'বেতন ও বেনিফিট',
    commission: 'কমিশন ইঞ্জিন',
    crm: 'সিআরএম ও লিডস',
    travelOps: 'ভিসা, স্টুডেন্ট, টিকেট ও ট্যুর',
    accounting: 'হিসাবরক্ষণ ও ইনভয়েস',
    documents: 'ডকুমেন্টস ও ট্র্যাশ ফাইল',
    portals: 'পোর্টালসমূহ',
    loginTitle: 'ফ্লাই ফরেন ইআরপি-তে লগইন করুন',
    identifier: 'ইমেইল অথবা ইউজারনেম',
    password: 'পাসওয়ার্ড',
    mfaCode: 'এমএফএ কোড (যদি চালু থাকে)',
    signIn: 'লগইন করুন',
    languageLabel: 'English',
    whatsappSame: 'হোয়াটসঅ্যাপ নম্বর কি মোবাইল নম্বরের সাথে একই?',
    yes: 'হ্যাঁ',
    no: 'না',
    legalConsent:
      'আমি কোম্পানির সকল নিয়মকানুন, তাৎক্ষণিক চাকরি অবসান (Immediate Termination) শর্ত, ১ মাসের নোটিশ ও অ্যাপ্রুভাল শর্ত, ফাইল নিরাপত্তা, গোপনীয়তা ও কপিরাইট নীতিমালা সবকিছু বুঝে কোম্পানিতে জয়েন করছি।',
    submitOnboarding: 'ম্যানেজমেন্ট অ্যাপ্রুভালের জন্য রেজিস্ট্রেশন জমা দিন',
    // Full Onboarding BN keys
    registrationTitle: 'রেজিস্ট্রেশন',
    educationLevelLabel: 'শিক্ষাগত যোগ্যতা',
    permanentSameAsPresent: 'আপনার স্থায়ী ঠিকানা কি বর্তমান ঠিকানার সাথে একই?',
    positionLabel: 'পদবি / পজিশন',
    hasReferenceQuestion: 'আপনার কি কোনো রেফারেন্স আছে?',
    referenceName: 'রেফারেন্স ব্যক্তির নাম',
    referenceContact: 'রেফারেন্স যোগাযোগ নম্বর',
    referenceRelationship: 'রেফারেন্সের সাথে সম্পর্ক',
    referenceOtherInfo: 'রেফারেন্সের অন্যান্য তথ্য',
    nomineeWhatsapp: 'নমিনীর হোয়াটসঅ্যাপ নম্বর',
    nomineeAddress: 'নমিনীর ঠিকানা',
    nomineeOtherInfo: 'নমিনীর অন্যান্য তথ্য (ঐচ্ছিক)',
    termsTitle: 'শর্তাবলী ও নীতিমালা',
    stepLabel: 'ধাপ',
    ofLabel: 'এর',
    backToLogin: 'লগইনে ফিরে যান',
    back: 'পেছনে',
    continueBtn: 'পরবর্তী ধাপ',
    step1Title: 'ব্যক্তিগত তথ্য',
    step1Desc: 'পরিচয় ও যোগাযোগ',
    step2Title: 'চাকরি ও বেতন',
    step2Desc: 'পদবি ও কমিশন',
    step3Title: 'নমিনী ও জরুরি',
    step3Desc: 'কেওয়াইসি ও যোগাযোগ',
    step4Title: 'ব্যাংক ও পাসওয়ার্ড',
    step4Desc: 'ডকুমেন্ট ও সম্মতি',
    personalHeading: 'ব্যক্তিগত তথ্য',
    personalSub: 'আইনি পরিচয়, যোগাযোগের নম্বর এবং বর্তমান ও স্থায়ী ঠিকানা।',
    firstName: 'নামের প্রথম অংশ',
    lastName: 'নামের শেষ অংশ',
    fullNamePreview: 'সম্পূর্ণ নাম (প্রিভিউ)',
    dob: 'জন্ম তারিখ',
    gender: 'লিঙ্গ',
    emailAddress: 'ইমেইল ঠিকানা',
    mobileNumber: 'মোবাইল নম্বর',
    whatsappNumber: 'হোয়াটসঅ্যাপ নম্বর',
    nidPassport: 'এনআইডি / পাসপোর্ট নম্বর',
    nationality: 'জাতীয়তা',
    highestEdu: 'সর্বোচ্চ শিক্ষাগত যোগ্যতা',
    presentAddress: 'বর্তমান ঠিকানা',
    permanentAddress: 'স্থায়ী ঠিকানা',
    empHeading: 'চাকরি, চুক্তি ও বেতন-ভাতা',
    empSub: 'নির্বাচিত জব ক্যাটাগরি অনুযায়ী ফর্মের অপশন স্বয়ংক্রিয়ভাবে পরিবর্তিত হবে।',
    jobCategory: 'জব ক্যাটাগরি',
    department: 'ডিপার্টমেন্ট / বিভাগ',
    designation: 'পদবি (Designation)',
    reportingManager: 'রিপোর্টিং ম্যানেজার',
    workSchedule: 'অফিস সময়সূচি',
    agentLocation: 'এজেন্টের এলাকা / লোকেশন',
    commissionCat: 'কমিশন ক্যাটাগরি',
    branch: 'শাখা (Branch)',
    empLevel: 'এমপ্লয়মেন্ট লেভেল',
    contractType: 'চুক্তির ধরন',
    joiningDate: 'যোগদান / চুক্তির তারিখ',
    probationPeriod: 'প্রবেশন পিরিয়ড',
    basicSalaryCurrency: 'মূল বেতন ও মুদ্রা',
    commissionPanelTitle: 'কমিশন, অ্যালাউন্স ও বেনিফিট চার্ট',
    viewRates: 'রেট দেখুন',
    hideRates: 'লুকান',
    nomineeHeading: 'নমিনী ভেরিফিকেশন ও জরুরি যোগাযোগ',
    nomineeSub: 'নমিনীর ছবি ও এনআইডি (উভয় পাশ) স্মার্ট ভেরিফিকেশন এবং ২টি জরুরি যোগাযোগ।',
    nomineeKycTitle: 'নমিনীর তথ্য ও স্মার্ট এনআইডি ভেরিফিকেশন',
    nomineeName: 'নমিনীর পূর্ণ নাম',
    relationship: 'সম্পর্ক',
    nomineeContact: 'নমিনীর মোবাইল নম্বর',
    nomineeNid: 'নমিনীর এনআইডি নম্বর',
    emergencyTitle: 'জরুরি যোগাযোগ',
    contactName: 'যোগাযোগকারীর নাম',
    phoneNumber: 'ফোন নম্বর',
    whatsappOnSame: 'একই নম্বরে কি হোয়াটসঅ্যাপ আছে?',
    addressLabel: 'ঠিকানা',
    bankDocsHeading: 'ব্যাংক তথ্য, ডকুমেন্টস, পোর্টাল পাসওয়ার্ড ও সম্মতি',
    bankDocsSub: 'বেতনের ব্যাংক হিসাব, প্রয়োজনীয় ডকুমেন্ট আপলোড, পাসওয়ার্ড সেটআপ ও নীতিমালা সম্মতি।',
    bankInfoTitle: 'ব্যাংক অ্যাকাউন্ট তথ্য',
    bankName: 'ব্যাংকের নাম',
    branchName: 'শাখার নাম',
    routingNumber: 'রাউটিং নম্বর',
    accountHolder: 'অ্যাকাউন্ট হোল্ডারের নাম',
    accountNumber: 'অ্যাকাউন্ট নম্বর',
    accountType: 'অ্যাকাউন্টের ধরন',
    eduMultiTitle: 'শিক্ষাগত সনদপত্র (একাধিক আপলোড)',
    eduMultiSub: 'সার্টিফিকেটের ধরন সিলেক্ট করে JPG, PNG, WEBP, PDF বা ZIP ফাইল আপলোড করুন অথবা ক্যামেরা ব্যবহার করুন।',
    portalPassTitle: 'পোর্টাল পাসওয়ার্ড তৈরি করুন',
    portalPassSub: '(ম্যানেজমেন্ট অ্যাপ্রুভালের পর সক্রিয় হবে)',
    confirmPassword: 'পাসওয়ার্ড নিশ্চিত করুন',
    legalPolicyTitle: 'আইনি, তাৎক্ষণিক অবসান, গোপনীয়তা ও ১ মাসের নোটিশ নীতিমালা',
    waitingApproval: 'স্ট্যাটাস: ম্যানেজমেন্ট অ্যাপ্রুভালের জন্য অপেক্ষমাণ',
    congratsPrefix: 'অভিনন্দন',
    congratsSub: 'আপনার রেজিস্ট্রেশন ও পোর্টাল পাসওয়ার্ড সফলভাবে জমা হয়েছে। আমাদের এইচআর ও ম্যানেজমেন্ট টিম ডকুমেন্ট যাচাই করে শীঘ্রই অ্যাকাউন্ট সক্রিয় করবে।',
    provisionalIdLabel: 'প্রোভিশনাল আইডি',
    downloadPdfBtn: 'জয়নিং লেটার ডাউনলোড (PDF)',
    printBtn: 'প্রিন্ট',
    goToLogin: 'লগইন পোর্টালে যান',
  },
} as const;

type Dictionary = (typeof dictionaries)[LocaleCode.EN] | (typeof dictionaries)[LocaleCode.BN];

interface I18nContextValue {
  locale: LocaleCode;
  t: Dictionary;
  toggleLocale: () => void;
  setLocale: (next: LocaleCode) => void;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocale] = useState<LocaleCode>(LocaleCode.EN);

  useEffect(() => {
    try {
      const saved = localStorage.getItem('ff_locale');
      if (saved === LocaleCode.EN || saved === LocaleCode.BN) {
        setLocale(saved);
      }
    } catch {}
  }, []);

  const updateLocale = (next: LocaleCode) => {
    setLocale(next);
    try {
      localStorage.setItem('ff_locale', next);
    } catch {}
  };

  const toggleLocale = () => {
    updateLocale(locale === LocaleCode.EN ? LocaleCode.BN : LocaleCode.EN);
  };

  return (
    <I18nContext.Provider
      value={{ locale, t: dictionaries[locale], toggleLocale, setLocale: updateLocale }}
    >
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error('useI18n must be used inside I18nProvider');
  }
  return ctx;
}
