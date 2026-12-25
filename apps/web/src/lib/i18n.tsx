'use client';

import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { LocaleCode } from '@fly-foreign/shared';
import { localizeText, translatePhraseToBangla } from './bn-phrases';

const dictionaries = {
  en: {
    brand: 'Fly Foreign Enterprise ERP',
    tagline: 'Travel, Visa, Student Consultancy, Ticketing, HRM & Finance',
    dashboard: 'Dashboard',
    organization: 'Branches & Company',
    onboarding: 'Staff Onboarding',
    attendance: 'Attendance & Shifts',
    payroll: 'Payroll & Benefits',
    commission: 'Commissions',
    crm: 'Clients',
    travelOps: 'Visa, Student, Ticket & Tour',
    accounting: 'Finance & Billing',
    documents: 'Documents',
    portals: 'My Portal',
    newRegistration: 'New Client',
    allServiceFiles: 'Service Files',
    biAnalytics: 'Analytics & Reports',
    servicesSection: 'Services',
    orgPortalsSection: 'People & Company',
    branchManagement: 'Branches',
    empDirectory: 'People Directory',
    hrAdminPanel: 'HR Management',
    attendanceLeave: 'Attendance & Leave',
    rolesPermissions: 'Roles & Access',
    adminConfigCenter: 'Settings',
    clientLiveTracker: 'Live Tracker',
    svcTouristVisa: 'Tourist Visa',
    svcTourPackage: 'Tour Package',
    svcIntlStudy: 'International Study',
    svcDigitalProducts: 'Digital Products',
    svcFamilyVisa: 'Family Visa',
    svcAirportPickups: 'Airport Pickups',
    svcAttractionTour: 'Attraction & Tour',
    svcForeignMedical: 'Foreign Medical',
    svcPartnership: 'Partnership',
    svcHotelReservation: 'Hotel Reservation',
    svcAirTicket: 'Air Ticket',
    badgeNew: 'New',
    quickSearch: 'Quick Search...',
    logOut: 'Log Out',
    myProfileWallet: 'My Profile & Wallet',
    languagePref: 'Language',
    signOut: 'Sign Out',
    pageTitleMap: {
      'Management Dashboard': 'Executive Dashboard',
      'Branch & Organization Management': 'Branches & Organization',
      'Branch Management': 'Branches',
      'Customer & Applicant Management': 'Clients',
      'Customer & Applicant Registration': 'New Client Registration',
      'Services & Client Files': 'Service Files',
      'Finance & Invoicing': 'Finance & Billing',
      'BI & Analytics': 'Analytics & Reports',
      'HR & Employee Management Admin Panel': 'HR Management',
      'Employee Directory': 'People Directory',
      'Attendance & Leave': 'Attendance & Leave',
      'Roles & Permissions': 'Roles & Access',
      'Admin Config Center': 'Settings',
      'Documents': 'Documents',
      'Documents & Trash': 'Documents',
      'Client Live Tracker': 'Live Tracker',
      'Portals': 'My Portal',
    } as Record<string, string>,
    financeTabs: {
      invoices: 'Invoices',
      accounting: 'Cash Flow',
      statements: 'Profit & Loss',
      payroll: 'Payroll',
      commissions: 'Commissions',
    },
    dash: {
      title: 'Executive Dashboard',
      addCustomer: 'Add Client',
      billingInvoices: 'Invoices',
      serviceFiles: 'Service Files',
      execView: 'Overview',
      ownerOverview: 'Owner View',
      accCashDue: 'Accounts & Cash',
      myCommFiles: 'My Performance',
      allBranches: 'All Branches',
      from: 'From',
      to: 'To',
      totalRevenue: 'Total income',
      totalServiceFilesSub: 'Service Files',
      totalCost: 'Cost',
      costSub: 'All costs',
      netGrossProfit: 'Profit',
      profitMarginSub: 'Profit Margin',
      outstandingDue: 'Due Balance',
      unpaidBalanceSub: 'Unpaid Invoices',
      registeredClients: 'Total Clients',
      activeCrmProfilesSub: 'Active Clients',
      collectedRevenue: 'Total Collected',
      totalReceivablesDue: 'Due Balance',
      payrollCommLiabilities: 'Salary & Commission',
      earnedCommission: 'My Commission',
      assignedFiles: 'My Files',
      filesUnit: 'Files',
      openMyPortal: 'Open My Portal →',
      contourTitle: 'Revenue & Profit Trend',
      contourSub: 'Live comparison of revenue, cost, and profit',
      sellingRevenueLbl: 'Revenue',
      netProfitLbl: 'Profit',
      supplierCostLbl: 'Cost',
      payrollCommLbl: 'Salary & Commission',
      receivablesDueLbl: 'Due Balance',
      noSalesYet: 'No Revenue Yet',
      otherServicesLbl: 'Other Services',
      statusCompletedLbl: 'Completed',
      statusProcessingLbl: 'In Progress',
      statusNewLbl: 'New',
      statusCancelledLbl: 'Cancelled',
      paidCompletedLbl: 'Completed',
      inProgressLbl: 'In Progress',
      cancelledLbl: 'Cancelled',
      finBreakdownTitle: 'Profit & Cost',
      totalVolLbl: 'Total income',
      salesSectorTitle: 'Revenue by Service',
      totalSalesLbl: 'Total Revenue',
      orderStatusTitle: 'Case Status',
      totalOrdersLbl: 'Total Files',
      recentFilesTitle: 'Recent Service Files',
      searchCasePh: 'Search file or client...',
      viewAll: 'View All',
      colCaseOrder: 'File ID',
      colClient: 'Client',
      colServiceCountry: 'Service & Destination',
      colStage: 'Status',
      colPayment: 'Payment',
      colAmount: 'Amount',
      colDate: 'Date',
      filterAll: 'All',
      filterPaid: 'Paid',
      filterPending: 'Unpaid',
      loadingRecent: 'Loading recent files...',
      noRecentFound: 'No matching service files found.',
    },
    loginTitle: 'Sign in to Fly Foreign',
    identifier: 'Email or Username',
    password: 'Password',
    mfaCode: 'Verification Code (if enabled)',
    signIn: 'Sign In',
    languageLabel: 'English',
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
    step3Desc: 'ID & Emergency',
    step4Title: 'Bank & Docs',
    step4Desc: 'Password & Consent',
    personalHeading: 'Personal Information',
    personalSub: '',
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
    empSub: '',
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
    nomineeSub: 'Nominee photo, NID, and 2 emergency contacts.',
    nomineeKycTitle: 'Nominee Details & NID',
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
    bankDocsSub: '',
    bankInfoTitle: 'Bank Information',
    bankName: 'Bank Name',
    branchName: 'Branch Name',
    routingNumber: 'Routing Number',
    accountHolder: 'Account Holder Name',
    accountNumber: 'Account Number',
    accountType: 'Account Type',
    eduMultiTitle: 'Educational Certificates (Multiple Upload)',
    eduMultiSub: 'Upload certificates (JPG, PNG, PDF, or ZIP, max 10 MB each).',
    portalPassTitle: 'Create Portal Password',
    portalPassSub: '(Activates after Management Approval)',
    confirmPassword: 'Confirm Password',
    legalPolicyTitle: 'Legal, Immediate Termination, Confidentiality & 1-Month Notice Policy',
    waitingApproval: 'Status: Waiting for Management Approval',
    congratsPrefix: 'Congratulations',
    congratsSub: 'Your registration and portal password have been securely submitted. Our HR & Management team will review your documents and activate your account shortly.',
    provisionalIdLabel: 'Temporary Staff ID',
    downloadPdfBtn: 'Download Joining Letter (PDF)',
    printBtn: 'Print',
    goToLogin: 'Go to Login Portal',
  },
  bn: {
    brand: 'ফ্লাই ফরেন এন্টারপ্রাইজ ইআরপি',
    tagline: 'ট্রাভেল, ভিসা, স্টুডেন্ট কনসালটেন্সি, এয়ার টিকেটিং, এইচআরএম ও ফিন্যান্স',
    dashboard: 'ড্যাশবোর্ড',
    organization: 'প্রতিষ্ঠান ও শাখা',
    onboarding: 'নতুন কর্মী যোগদান',
    attendance: 'উপস্থিতি ও শিফট',
    payroll: 'বেতন ও ভাতা',
    commission: 'কমিশন ব্যবস্থাপনা',
    crm: 'ক্লায়েন্ট',
    travelOps: 'ভিসা, স্টুডেন্ট, টিকেট ও ট্যুর',
    accounting: 'অর্থ ও হিসাব',
    documents: 'ডকুমেন্টস',
    portals: 'আমার পোর্টাল',
    newRegistration: 'নতুন ক্লায়েন্ট',
    allServiceFiles: 'সার্ভিস ফাইল',
    biAnalytics: 'রিপোর্ট ও বিশ্লেষণ',
    servicesSection: 'সার্ভিস সমূহ',
    orgPortalsSection: 'প্রতিষ্ঠান ও কর্মী',
    branchManagement: 'শাখা সমূহ',
    empDirectory: 'কর্মী তালিকা',
    hrAdminPanel: 'এইচআর ব্যবস্থাপনা',
    attendanceLeave: 'উপস্থিতি ও ছুটি',
    rolesPermissions: 'রোল ও অনুমতিসমূহ',
    adminConfigCenter: 'সিস্টেম সেটিংস',
    clientLiveTracker: 'লাইভ ট্র্যাকার',
    svcTouristVisa: 'ট্যুরিস্ট ভিসা',
    svcTourPackage: 'ট্যুর প্যাকেজ',
    svcIntlStudy: 'আন্তর্জাতিক স্টুডেন্ট',
    svcDigitalProducts: 'ডিজিটাল প্রোডাক্টস',
    svcFamilyVisa: 'ফ্যামিলি ভিসা',
    svcAirportPickups: 'এয়ারপোর্ট পিকআপ',
    svcAttractionTour: 'অ্যাট্রাকশন ও ট্যুর',
    svcForeignMedical: 'বিদেশি মেডিকেল',
    svcPartnership: 'পার্টনারশিপ',
    svcHotelReservation: 'হোটেল রিজার্ভেশন',
    svcAirTicket: 'এয়ার টিকেট',
    badgeNew: 'নতুন',
    quickSearch: 'দ্রুত খুঁজুন...',
    logOut: 'লগ আউট',
    myProfileWallet: 'আমার প্রোফাইল ও ওয়ালেট',
    languagePref: 'ভাষা',
    signOut: 'সাইন আউট',
    pageTitleMap: {
      'Management Dashboard': 'ড্যাশবোর্ড',
      'Branch & Organization Management': 'শাখা ও প্রতিষ্ঠান',
      'Branch Management': 'শাখা সমূহ',
      'Customer & Applicant Management': 'ক্লায়েন্ট ও লিডস',
      'Customer & Applicant Registration': 'নতুন ক্লায়েন্ট নিবন্ধন',
      'Services & Client Files': 'সার্ভিস ফাইল',
      'Finance & Invoicing': 'অর্থ ও হিসাব',
      'BI & Analytics': 'রিপোর্ট ও বিশ্লেষণ',
      'HR & Employee Management Admin Panel': 'এইচআর ব্যবস্থাপনা',
      'Employee Directory': 'কর্মী তালিকা',
      'Attendance & Leave': 'উপস্থিতি ও ছুটি',
      'Roles & Permissions': 'রোল ও অনুমতিসমূহ',
      'Admin Config Center': 'সিস্টেম সেটিংস',
      'Documents': 'ডকুমেন্টস',
      'Documents & Trash': 'ডকুমেন্টস',
      'Client Live Tracker': 'লাইভ ট্র্যাকার',
      'Portals': 'আমার পোর্টাল',
    } as Record<string, string>,
    financeTabs: {
      invoices: 'ইনভয়েস',
      accounting: 'ক্যাশ ফ্লো',
      statements: 'লাভ-ক্ষতি',
      payroll: 'বেতন ব্যবস্থাপনা',
      commissions: 'কমিশন',
    },
    dash: {
      title: 'ড্যাশবোর্ড',
      addCustomer: 'নতুন ক্লায়েন্ট',
      billingInvoices: 'ইনভয়েস ও বিল',
      serviceFiles: 'সার্ভিস ফাইল',
      execView: 'সারসংক্ষেপ',
      ownerOverview: 'মালিকানা ভিউ',
      accCashDue: 'ক্যাশ ও হিসাব',
      myCommFiles: 'আমার কাজ ও কমিশন',
      allBranches: 'সকল শাখা',
      from: 'থেকে',
      to: 'পর্যন্ত',
      totalRevenue: 'মোট আয়',
      totalServiceFilesSub: 'টি সার্ভিস ফাইল',
      totalCost: 'খরচ',
      costSub: 'সব খরচ',
      netGrossProfit: 'লাভ',
      profitMarginSub: 'লাভের হার',
      outstandingDue: 'বকেয়া টাকা',
      unpaidBalanceSub: 'বাকি থাকা বিল',
      registeredClients: 'মোট ক্লায়েন্ট',
      activeCrmProfilesSub: 'সক্রিয় ক্লায়েন্ট',
      collectedRevenue: 'মোট আদায়',
      totalReceivablesDue: 'বকেয়া টাকা',
      payrollCommLiabilities: 'বেতন ও কমিশন',
      earnedCommission: 'আমার কমিশন',
      assignedFiles: 'আমার ফাইল',
      filesUnit: 'টি ফাইল',
      openMyPortal: 'আমার পোর্টাল খুলুন →',
      contourTitle: 'আয় ও লাভের ধারা',
      contourSub: 'আয়, খরচ ও নিট লাভের লাইভ তুলনা',
      sellingRevenueLbl: 'মোট আয়',
      netProfitLbl: 'লাভ',
      supplierCostLbl: 'খরচ',
      payrollCommLbl: 'বেতন ও কমিশন',
      receivablesDueLbl: 'বকেয়া টাকা',
      noSalesYet: 'এখনো কোনো আয় নেই',
      otherServicesLbl: 'অন্যান্য সার্ভিস',
      statusCompletedLbl: 'সম্পন্ন',
      statusProcessingLbl: 'চলমান',
      statusNewLbl: 'নতুন',
      statusCancelledLbl: 'বাতিল',
      paidCompletedLbl: 'সম্পন্ন',
      inProgressLbl: 'চলমান',
      cancelledLbl: 'বাতিল',
      finBreakdownTitle: 'লাভ ও খরচ',
      totalVolLbl: 'মোট আয়',
      salesSectorTitle: 'সার্ভিস অনুযায়ী আয়',
      totalSalesLbl: 'মোট আয়',
      orderStatusTitle: 'ফাইলের অবস্থান',
      totalOrdersLbl: 'মোট ফাইল',
      recentFilesTitle: 'সাম্প্রতিক সার্ভিস ফাইল',
      searchCasePh: 'ফাইল বা ক্লায়েন্ট খুঁজুন...',
      viewAll: 'সব দেখুন',
      colCaseOrder: 'ফাইল আইডি',
      colClient: 'ক্লায়েন্ট',
      colServiceCountry: 'সার্ভিস ও গন্তব্য',
      colStage: 'অবস্থা',
      colPayment: 'পেমেন্ট',
      colAmount: 'পরিমাণ',
      colDate: 'তারিখ',
      filterAll: 'সকল',
      filterPaid: 'পরিশোধিত',
      filterPending: 'বকেয়া',
      loadingRecent: 'সাম্প্রতিক ফাইল লোড হচ্ছে...',
      noRecentFound: 'কোনো সার্ভিস ফাইল পাওয়া যায়নি।',
    },
    loginTitle: 'ফ্লাই ফরেনে লগইন করুন',
    identifier: 'ইমেইল অথবা ইউজারনেম',
    password: 'পাসওয়ার্ড',
    mfaCode: 'ভেরিফিকেশন কোড (যদি চালু থাকে)',
    signIn: 'লগইন করুন',
    languageLabel: 'বাংলা',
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
    step3Desc: 'আইডি ও জরুরি যোগাযোগ',
    step4Title: 'ব্যাংক ও পাসওয়ার্ড',
    step4Desc: 'ডকুমেন্ট ও সম্মতি',
    personalHeading: 'ব্যক্তিগত তথ্য',
    personalSub: '',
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
    empSub: '',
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
    nomineeSub: 'নমিনীর ছবি, এনআইডি ও ২টি জরুরি যোগাযোগ।',
    nomineeKycTitle: 'নমিনীর তথ্য ও এনআইডি',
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
    bankDocsSub: '',
    bankInfoTitle: 'ব্যাংক অ্যাকাউন্ট তথ্য',
    bankName: 'ব্যাংকের নাম',
    branchName: 'শাখার নাম',
    routingNumber: 'রাউটিং নম্বর',
    accountHolder: 'অ্যাকাউন্ট হোল্ডারের নাম',
    accountNumber: 'অ্যাকাউন্ট নম্বর',
    accountType: 'অ্যাকাউন্টের ধরন',
    eduMultiTitle: 'শিক্ষাগত সনদপত্র (একাধিক আপলোড)',
    eduMultiSub: 'সার্টিফিকেট আপলোড করুন (JPG, PNG, PDF বা ZIP, সর্বোচ্চ ১০ MB)।',
    portalPassTitle: 'পোর্টাল পাসওয়ার্ড তৈরি করুন',
    portalPassSub: '(ম্যানেজমেন্ট অ্যাপ্রুভালের পর সক্রিয় হবে)',
    confirmPassword: 'পাসওয়ার্ড নিশ্চিত করুন',
    legalPolicyTitle: 'আইনি, তাৎক্ষণিক অবসান, গোপনীয়তা ও ১ মাসের নোটিশ নীতিমালা',
    waitingApproval: 'স্ট্যাটাস: ম্যানেজমেন্ট অ্যাপ্রুভালের জন্য অপেক্ষমাণ',
    congratsPrefix: 'অভিনন্দন',
    congratsSub: 'আপনার রেজিস্ট্রেশন ও পোর্টাল পাসওয়ার্ড সফলভাবে জমা হয়েছে। আমাদের এইচআর ও ম্যানেজমেন্ট টিম ডকুমেন্ট যাচাই করে শীঘ্রই অ্যাকাউন্ট সক্রিয় করবে।',
    provisionalIdLabel: 'অস্থায়ী স্টাফ আইডি',
    downloadPdfBtn: 'জয়নিং লেটার ডাউনলোড (PDF)',
    printBtn: 'প্রিন্ট',
    goToLogin: 'লগইন পোর্টালে যান',
  },
} as const;

type Dictionary = (typeof dictionaries)[LocaleCode.EN] | (typeof dictionaries)[LocaleCode.BN];

interface I18nContextValue {
  locale: LocaleCode;
  t: Dictionary;
  tr: (enText: string) => string;
  toggleLocale: () => void;
  setLocale: (next: LocaleCode) => void;
}

const I18nContext = createContext<I18nContextValue | null>(null);

const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'CODE', 'PRE', 'TEXTAREA', 'SVG']);
const TRANSLATED_ATTRS = ['placeholder', 'title', 'aria-label'] as const;

function shouldSkipElement(el: Element | null): boolean {
  let cur: Element | null = el;
  while (cur) {
    if (SKIP_TAGS.has(cur.tagName.toUpperCase())) return true;
    if (cur.hasAttribute('data-no-translate')) return true;
    if (cur.classList?.contains('font-mono')) return true;
    cur = cur.parentElement;
  }
  return false;
}

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocale] = useState<LocaleCode>(LocaleCode.EN);
  const textStateRef = useRef(new WeakMap<Text, { orig: string; applied: string }>());
  const attrStateRef = useRef(
    new WeakMap<Element, Record<string, { orig: string; applied: string }>>(),
  );

  useEffect(() => {
    try {
      const saved = localStorage.getItem('ff_locale');
      if (saved === LocaleCode.EN || saved === LocaleCode.BN) {
        setLocale(saved);
        document.documentElement.lang = saved;
      }
    } catch {}
  }, []);

  // Centralized, lossless DOM localization sync across all modules & nested components.
  // Restores exact original English strings immediately when switching back to EN.
  useEffect(() => {
    if (typeof document === 'undefined' || !document.body) return;
    document.documentElement.lang = locale;

    const textMap = textStateRef.current;
    const attrMap = attrStateRef.current;

    const processTextNode = (node: Text, toBn: boolean) => {
      const parent = node.parentElement;
      if (!parent || shouldSkipElement(parent)) return;
      const curVal = node.nodeValue ?? '';
      if (!curVal.trim()) return;

      const prev = textMap.get(node);
      if (toBn) {
        if (prev && curVal === prev.applied) return;
        const translated = translatePhraseToBangla(curVal);
        if (translated && translated !== curVal) {
          textMap.set(node, { orig: curVal, applied: translated });
          node.nodeValue = translated;
        }
      } else {
        if (prev && curVal === prev.applied) {
          node.nodeValue = prev.orig;
          textMap.delete(node);
        }
      }
    };

    const processElementAttrs = (el: Element, toBn: boolean) => {
      if (shouldSkipElement(el)) return;
      let rec = attrMap.get(el);
      for (const attr of TRANSLATED_ATTRS) {
        const curVal = el.getAttribute(attr);
        if (!curVal) continue;
        const prev = rec?.[attr];
        if (toBn) {
          if (prev && curVal === prev.applied) continue;
          const translated = translatePhraseToBangla(curVal);
          if (translated && translated !== curVal) {
            if (!rec) {
              rec = {};
              attrMap.set(el, rec);
            }
            rec[attr] = { orig: curVal, applied: translated };
            el.setAttribute(attr, translated);
          }
        } else if (prev && curVal === prev.applied) {
          el.setAttribute(attr, prev.orig);
          delete rec![attr];
        }
      }
    };

    const walkSubtree = (root: Node, toBn: boolean) => {
      if (root.nodeType === Node.TEXT_NODE) {
        processTextNode(root as Text, toBn);
        return;
      }
      if (root.nodeType !== Node.ELEMENT_NODE) return;
      const rootEl = root as Element;
      if (shouldSkipElement(rootEl)) return;
      processElementAttrs(rootEl, toBn);

      const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
      let current: Node | null = walker.nextNode();
      while (current) {
        if (current.nodeType === Node.TEXT_NODE) {
          processTextNode(current as Text, toBn);
        } else if (current.nodeType === Node.ELEMENT_NODE) {
          processElementAttrs(current as Element, toBn);
        }
        current = walker.nextNode();
      }
    };

    const isBn = locale === LocaleCode.BN;
    let isApplying = false;
    const runPass = (toBn: boolean) => {
      if (isApplying) return;
      isApplying = true;
      try {
        walkSubtree(document.body, toBn);
      } finally {
        isApplying = false;
      }
    };

    runPass(isBn);

    if (!isBn) return;

    let timerId = 0;
    const schedulePass = () => {
      if (isApplying || timerId) return;
      timerId = window.setTimeout(() => {
        timerId = 0;
        runPass(true);
      }, 35);
    };

    const observer = new MutationObserver((mutations) => {
      if (isApplying) return;
      if (mutations.length > 0) {
        schedulePass();
      }
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['placeholder', 'title', 'aria-label'],
    });

    return () => {
      observer.disconnect();
      if (timerId) window.clearTimeout(timerId);
    };
  }, [locale]);

  const updateLocale = (next: LocaleCode) => {
    setLocale(next);
    try {
      localStorage.setItem('ff_locale', next);
      document.documentElement.lang = next;
    } catch {}
  };

  const toggleLocale = () => {
    updateLocale(locale === LocaleCode.EN ? LocaleCode.BN : LocaleCode.EN);
  };

  const tr = (enText: string) => localizeText(enText, locale);

  return (
    <I18nContext.Provider
      value={{ locale, t: dictionaries[locale], tr, toggleLocale, setLocale: updateLocale }}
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
