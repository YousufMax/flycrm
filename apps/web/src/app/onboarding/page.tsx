'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import {
  CurrencyCode,
  EmploymentLevel,
  EmploymentType,
  LocaleCode,
  UserCategory,
} from '@fly-foreign/shared';
import {
  ArrowLeft,
  BadgePercent,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  Eye,
  EyeOff,
  FileText,
  Globe,
  Lock,
  Mail,
  MapPin,
  Phone,
  Printer,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  CountryPhoneInput,
  SearchableNationalitySelect,
} from '@/components/ui/country-phone-input';
import { SmartMediaUpload, SmartMediaValue } from '@/components/ui/smart-media-upload';
import {
  Stepper,
  StepperDescription,
  StepperIndicator,
  StepperItem,
  StepperSeparator,
  StepperTitle,
  StepperTrigger,
} from '@/components/ui/stepper';
import { useI18n } from '@/lib/i18n';
import { downloadJoiningLetterPdf } from '@/lib/joining-letter-pdf';

const AGENT_CATEGORIES = new Set<UserCategory>([
  UserCategory.B2B_AGENT,
  UserCategory.FIELD_AGENT,
  UserCategory.REFERENCE_AGENT,
]);

interface EmergencyContactState {
  name: string;
  relationship: string;
  phone: string;
  whatsappSame: boolean;
  whatsapp: string;
  address: string;
}

interface EducationUploadItem {
  id: string;
  degreeType: string;
  fileName: string;
  fileSizeKb: number;
  file?: File;
}

const inputCls =
  'border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus-visible:ring-[#E2136E]';
const selectCls =
  'flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#E2136E]';

export default function OnboardingPage() {
  const { locale, t, setLocale } = useI18n();
  const [step, setStep] = useState(1);

  const wizardSteps = [
    { title: t.step1Title, description: t.step1Desc },
    { title: t.step2Title, description: t.step2Desc },
    { title: t.step3Title, description: t.step3Desc },
    { title: t.step4Title, description: t.step4Desc },
  ];

  // Step 1: Personal
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('1998-01-01');
  const [gender, setGender] = useState<'MALE' | 'FEMALE' | 'OTHER'>('MALE');
  const [email, setEmail] = useState('');
  const [mobileCountryCode, setMobileCountryCode] = useState('BD');
  const [whatsappSameAsMobile, setWhatsappSameAsMobile] = useState(true);
  const [mobileNumber, setMobileNumber] = useState('');
  const [whatsappNumber, setWhatsappNumber] = useState('');
  const [nidOrPassport, setNidOrPassport] = useState('');
  const [nationality, setNationality] = useState('Bangladeshi');
  const [educationLevel, setEducationLevel] = useState("Bachelor's Degree");
  const [presentAddress, setPresentAddress] = useState('');
  const [permanentSameAsPresent, setPermanentSameAsPresent] = useState(false);
  const [permanentAddress, setPermanentAddress] = useState('');

  // Step 2: Dynamic Job Category, Position, Reference & Branch
  const [selectedCategory, setSelectedCategory] = useState<UserCategory>(
    UserCategory.EMPLOYEE,
  );
  const [departmentName, setDepartmentName] = useState('HR & Administration');
  const [jobCategory, setJobCategory] = useState('Operations & Visa');
  const [position, setPosition] = useState('Executive Officer');
  const [reportingManager, setReportingManager] = useState('');
  const [hasReference, setHasReference] = useState(false);
  const [referenceName, setReferenceName] = useState('');
  const [referenceContact, setReferenceContact] = useState('');
  const [referenceRelationship, setReferenceRelationship] = useState('');
  const [referenceNotes, setReferenceNotes] = useState('');
  const [agentLocation, setAgentLocation] = useState('');
  const [commissionCategory, setCommissionCategory] = useState(
    'Air Ticket & Visa Commission',
  );
  const [employmentLevel, setEmploymentLevel] = useState<EmploymentLevel>(
    EmploymentLevel.LEVEL_1,
  );
  const [employmentType, setEmploymentType] = useState<EmploymentType>(
    EmploymentType.CONTRACT_3_MONTHS,
  );
  const [branches, setBranches] = useState<Array<{ id: string; code: string; name: string; address: string }>>([]);
  const [branchId, setBranchId] = useState<string>('');
  const [branchName, setBranchName] = useState(
    'Jessore - Jess Tower (Level 3, Room 309)',
  );
  const [joiningDate, setJoiningDate] = useState(
    new Date().toISOString().slice(0, 10),
  );
  const [probationMonths, setProbationMonths] = useState('3');
  const [basicSalary, setBasicSalary] = useState('20000');
  const [currency, setCurrency] = useState<CurrencyCode>(CurrencyCode.BDT);
  const [showCommissionSchedule, setShowCommissionSchedule] = useState(true);
  const isAgentRole = AGENT_CATEGORIES.has(selectedCategory);

  // Step 3: Nominee & Emergency Contacts
  const [nomineeName, setNomineeName] = useState('');
  const [nomineeRelation, setNomineeRelation] = useState('');
  const [nomineeContact, setNomineeContact] = useState('');
  const [nomineeNid, setNomineeNid] = useState('');
  const [nomineeAddress, setNomineeAddress] = useState('');
  const [nomineeWhatsappCountryCode, setNomineeWhatsappCountryCode] = useState('BD');
  const [nomineeWhatsappNumber, setNomineeWhatsappNumber] = useState('');
  const [nomineeOtherInfo, setNomineeOtherInfo] = useState('');
  const [emergency1, setEmergency1] = useState<EmergencyContactState>({
    name: '',
    relationship: '',
    phone: '',
    whatsappSame: true,
    whatsapp: '',
    address: '',
  });
  const [emergency2, setEmergency2] = useState<EmergencyContactState>({
    name: '',
    relationship: '',
    phone: '',
    whatsappSame: true,
    whatsapp: '',
    address: '',
  });

  // Step 4: Bank, Educational Multi-Upload, Password & Legal Consent
  const [bankName, setBankName] = useState('');
  const [bankBranch, setBankBranch] = useState('');
  const [routingNumber, setRoutingNumber] = useState('');
  const [accountHolderName, setAccountHolderName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [accountType, setAccountType] = useState('SAVINGS');
  const [selectedDegree, setSelectedDegree] = useState('HSC');
  const [eduFiles, setEduFiles] = useState<EducationUploadItem[]>([]);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [legalConsent, setLegalConsent] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Completion State + Generated ID + Direct PDF Download
  const [isCompleted, setIsCompleted] = useState(false);
  const [provisionalId, setProvisionalId] = useState('');
  const [persistedToDb, setPersistedToDb] = useState(false);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [mediaFiles, setMediaFiles] = useState<Record<string, SmartMediaValue>>({});
  const [draftHydrated, setDraftHydrated] = useState(false);

  const DRAFT_KEY = 'ff_onboarding_draft_v1';

  useEffect(() => {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (raw) {
        const d = JSON.parse(raw);
        if (typeof d.step === 'number') setStep(d.step);
        if (d.firstName !== undefined) setFirstName(d.firstName);
        if (d.lastName !== undefined) setLastName(d.lastName);
        if (d.dateOfBirth !== undefined) setDateOfBirth(d.dateOfBirth);
        if (d.gender !== undefined) setGender(d.gender);
        if (d.email !== undefined) setEmail(d.email);
        if (d.mobileCountryCode !== undefined) setMobileCountryCode(d.mobileCountryCode);
        if (d.whatsappSameAsMobile !== undefined) setWhatsappSameAsMobile(d.whatsappSameAsMobile);
        if (d.mobileNumber !== undefined) setMobileNumber(d.mobileNumber);
        if (d.whatsappNumber !== undefined) setWhatsappNumber(d.whatsappNumber);
        if (d.nidOrPassport !== undefined) setNidOrPassport(d.nidOrPassport);
        if (d.nationality !== undefined) setNationality(d.nationality);
        if (d.educationLevel !== undefined) setEducationLevel(d.educationLevel);
        if (d.presentAddress !== undefined) setPresentAddress(d.presentAddress);
        if (d.permanentSameAsPresent !== undefined) setPermanentSameAsPresent(d.permanentSameAsPresent);
        if (d.permanentAddress !== undefined) setPermanentAddress(d.permanentAddress);
        if (d.selectedCategory !== undefined) setSelectedCategory(d.selectedCategory);
        if (d.departmentName !== undefined) setDepartmentName(d.departmentName);
        if (d.jobCategory !== undefined) setJobCategory(d.jobCategory);
        if (d.position !== undefined) setPosition(d.position);
        if (d.reportingManager !== undefined) setReportingManager(d.reportingManager);
        if (d.hasReference !== undefined) setHasReference(d.hasReference);
        if (d.referenceName !== undefined) setReferenceName(d.referenceName);
        if (d.referenceContact !== undefined) setReferenceContact(d.referenceContact);
        if (d.referenceRelationship !== undefined) setReferenceRelationship(d.referenceRelationship);
        if (d.referenceNotes !== undefined) setReferenceNotes(d.referenceNotes);
        if (d.agentLocation !== undefined) setAgentLocation(d.agentLocation);
        if (d.commissionCategory !== undefined) setCommissionCategory(d.commissionCategory);
        if (d.employmentLevel !== undefined) setEmploymentLevel(d.employmentLevel);
        if (d.employmentType !== undefined) setEmploymentType(d.employmentType);
        if (d.branchId !== undefined) setBranchId(d.branchId);
        if (d.branchName !== undefined) setBranchName(d.branchName);
        if (d.joiningDate !== undefined) setJoiningDate(d.joiningDate);
        if (d.probationMonths !== undefined) setProbationMonths(d.probationMonths);
        if (d.basicSalary !== undefined) setBasicSalary(d.basicSalary);
        if (d.currency !== undefined) setCurrency(d.currency);
        if (d.nomineeName !== undefined) setNomineeName(d.nomineeName);
        if (d.nomineeRelation !== undefined) setNomineeRelation(d.nomineeRelation);
        if (d.nomineeContact !== undefined) setNomineeContact(d.nomineeContact);
        if (d.nomineeNid !== undefined) setNomineeNid(d.nomineeNid);
        if (d.nomineeAddress !== undefined) setNomineeAddress(d.nomineeAddress);
        if (d.nomineeWhatsappCountryCode !== undefined) setNomineeWhatsappCountryCode(d.nomineeWhatsappCountryCode);
        if (d.nomineeWhatsappNumber !== undefined) setNomineeWhatsappNumber(d.nomineeWhatsappNumber);
        if (d.nomineeOtherInfo !== undefined) setNomineeOtherInfo(d.nomineeOtherInfo);
        if (d.emergency1 !== undefined) setEmergency1(d.emergency1);
        if (d.emergency2 !== undefined) setEmergency2(d.emergency2);
        if (d.bankName !== undefined) setBankName(d.bankName);
        if (d.bankBranch !== undefined) setBankBranch(d.bankBranch);
        if (d.routingNumber !== undefined) setRoutingNumber(d.routingNumber);
        if (d.accountHolderName !== undefined) setAccountHolderName(d.accountHolderName);
        if (d.accountNumber !== undefined) setAccountNumber(d.accountNumber);
        if (d.accountType !== undefined) setAccountType(d.accountType);
        if (d.selectedDegree !== undefined) setSelectedDegree(d.selectedDegree);
        if (Array.isArray(d.eduFiles)) setEduFiles(d.eduFiles);
      }
    } catch {
      // Ignore corrupt draft
    } finally {
      setDraftHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!draftHydrated || isCompleted) return;
    try {
      localStorage.setItem(
        DRAFT_KEY,
        JSON.stringify({
          step,
          firstName,
          lastName,
          dateOfBirth,
          gender,
          email,
          mobileCountryCode,
          whatsappSameAsMobile,
          mobileNumber,
          whatsappNumber,
          nidOrPassport,
          nationality,
          educationLevel,
          presentAddress,
          permanentSameAsPresent,
          permanentAddress,
          selectedCategory,
          departmentName,
          jobCategory,
          position,
          reportingManager,
          hasReference,
          referenceName,
          referenceContact,
          referenceRelationship,
          referenceNotes,
          agentLocation,
          commissionCategory,
          employmentLevel,
          employmentType,
          branchId,
          branchName,
          joiningDate,
          probationMonths,
          basicSalary,
          currency,
          nomineeName,
          nomineeRelation,
          nomineeContact,
          nomineeNid,
          nomineeAddress,
          nomineeWhatsappCountryCode,
          nomineeWhatsappNumber,
          nomineeOtherInfo,
          emergency1,
          emergency2,
          bankName,
          bankBranch,
          routingNumber,
          accountHolderName,
          accountNumber,
          accountType,
          selectedDegree,
          eduFiles,
        }),
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [
    draftHydrated,
    isCompleted,
    step,
    firstName,
    lastName,
    dateOfBirth,
    gender,
    email,
    mobileCountryCode,
    whatsappSameAsMobile,
    mobileNumber,
    whatsappNumber,
    nidOrPassport,
    nationality,
    educationLevel,
    presentAddress,
    permanentSameAsPresent,
    permanentAddress,
    selectedCategory,
    departmentName,
    jobCategory,
    position,
    reportingManager,
    hasReference,
    referenceName,
    referenceContact,
    referenceRelationship,
    referenceNotes,
    agentLocation,
    commissionCategory,
    employmentLevel,
    employmentType,
    branchId,
    branchName,
    joiningDate,
    probationMonths,
    basicSalary,
    currency,
    nomineeName,
    nomineeRelation,
    nomineeContact,
    nomineeNid,
    nomineeAddress,
    nomineeWhatsappCountryCode,
    nomineeWhatsappNumber,
    nomineeOtherInfo,
    emergency1,
    emergency2,
    bankName,
    bankBranch,
    routingNumber,
    accountHolderName,
    accountNumber,
    accountType,
    selectedDegree,
    eduFiles,
  ]);

  useEffect(() => {
    const apiBase =
      process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';
    fetch(`${apiBase}/organization/branches/public`)
      .then((r) => (r.ok ? r.json() : []))
      .then((data) => {
        if (Array.isArray(data) && data.length > 0) {
          setBranches(data);
          setBranchId(data[0].id);
          setBranchName(`${data[0].name} (${data[0].address})`);
        }
      })
      .catch(() => {});
  }, []);

  const handleEduFileAdd = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const nextItems: EducationUploadItem[] = Array.from(fileList).map((f) => ({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      degreeType: selectedDegree,
      fileName: f.name,
      fileSizeKb: Math.max(1, Math.round(f.size / 1024)),
      file: f,
    }));
    setEduFiles((prev) => [...prev, ...nextItems]);
  };

  const handleFinalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (step < wizardSteps.length) {
      setStep((s) => s + 1);
      return;
    }

    if (password.length < 8) {
      setFormError('Portal password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setFormError('Password and Confirm Password do not match.');
      return;
    }
    if (!legalConsent) {
      setFormError(
        'Please accept the Legal, Immediate Termination, Confidentiality & 1-Month Notice Policy before submitting.',
      );
      return;
    }

    const resolvedPermanentAddress = permanentSameAsPresent
      ? presentAddress
      : permanentAddress;

    setIsSubmitting(true);
    const payload = {
      branchId: branchId || undefined,
      branchName,
      firstName,
      lastName,
      dateOfBirth,
      gender,
      email,
      mobileCountryCode,
      mobileNumber,
      whatsappSameAsMobile,
      whatsappNumber: whatsappSameAsMobile ? mobileNumber : whatsappNumber,
      presentAddress,
      permanentSameAsPresent,
      permanentAddress: resolvedPermanentAddress,
      nationality,
      nidOrPassport,
      educationLevel,
      employeeCategory: selectedCategory,
      departmentName: !isAgentRole ? departmentName : undefined,
      jobCategory: !isAgentRole ? jobCategory : 'Agent / Partner',
      position: !isAgentRole ? position : selectedCategory,
      reportingManager: !isAgentRole && reportingManager ? reportingManager : undefined,
      hasReference,
      referenceName: hasReference ? referenceName : undefined,
      referenceContact: hasReference ? referenceContact : undefined,
      referenceRelationship: hasReference ? referenceRelationship : undefined,
      referenceNotes: hasReference ? referenceNotes : undefined,
      employmentLevel,
      employmentType,
      joiningDate,
      probationMonths: Number(probationMonths),
      agentLocation: isAgentRole ? agentLocation : undefined,
      commissionCategory: isAgentRole ? commissionCategory : undefined,
      nomineeName,
      nomineeRelation,
      nomineeNid,
      nomineeContact,
      nomineeAddress,
      nomineeWhatsappCountryCode,
      nomineeWhatsappNumber,
      nomineeOtherInfo: nomineeOtherInfo || undefined,
      emergencyContacts: [emergency1, emergency2],
      bankName,
      bankBranch,
      routingNumber,
      accountHolderName,
      accountNumber,
      accountType,
      documents: eduFiles.map((f) => ({
        documentType: 'EDUCATIONAL_CERTIFICATE',
        degreeType: f.degreeType,
        fileName: f.fileName,
        fileSizeKb: f.fileSizeKb,
      })),
      basicSalary,
      currency,
      portalPassword: password,
      legalConsentAccepted: true,
    };

    try {
      const apiBase =
        process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';
      const res = await fetch(`${apiBase}/onboarding/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        const created = await res.json();
        // Upload attached KYC photos, NIDs & Educational certificates to DocumentRecord
        const mediaEntries: Array<[string, File | null | undefined]> = [
          ['PERSONAL_PHOTO', mediaFiles.personalPhoto?.file],
          ['FAMILY_PHOTO', mediaFiles.familyPhoto?.file],
          ['NID_FRONT', mediaFiles.applicantNidFront?.file],
          ['NID_BACK', mediaFiles.applicantNidBack?.file],
          ['NOMINEE_PHOTO', mediaFiles.nomineePhoto?.file],
          ['NOMINEE_NID_FRONT', mediaFiles.nomineeNidFront?.file],
          ['NOMINEE_NID_BACK', mediaFiles.nomineeNidBack?.file],
          ...eduFiles.map((ef): [string, File | undefined] => [
            `EDU_${ef.degreeType.toUpperCase()}`,
            ef.file,
          ]),
        ];
        await Promise.all(
          mediaEntries
            .filter(([, file]) => Boolean(file))
            .map(([documentType, file]) => {
              const fd = new FormData();
              fd.append('documentType', documentType);
              fd.append('file', file!);
              return fetch(`${apiBase}/onboarding/${created.id}/documents`, {
                method: 'POST',
                body: fd,
              }).catch(() => {});
            }),
        );
        setProvisionalId(created.generatedEmployeeId ?? 'FF-EMP-2026-0001');
        setPersistedToDb(true);
        try { localStorage.removeItem(DRAFT_KEY); } catch {}
        setIsCompleted(true);
        return;
      }

      const errJson = await res.json().catch(() => ({}));
      if (res.status === 400 || res.status === 409) {
        setFormError(
          typeof errJson.message === 'string'
            ? errJson.message
            : 'Validation failed. Please check all required fields.',
        );
        return;
      }
    } catch {
      // API/DB offline fallback handled below
    } finally {
      setIsSubmitting(false);
    }

    // Fallback preview when PostgreSQL is not running locally yet
    const prefix = isAgentRole ? 'FF-AGT' : 'FF-EMP';
    const rand = Math.floor(1000 + Math.random() * 9000);
    setProvisionalId(`${prefix}-${new Date().getFullYear()}-${rand}`);
    setPersistedToDb(false);
    try { localStorage.removeItem(DRAFT_KEY); } catch {}
    setIsCompleted(true);
  };

  const renderEmergencyCard = (
    index: 1 | 2,
    state: EmergencyContactState,
    setState: React.Dispatch<React.SetStateAction<EmergencyContactState>>,
  ) => (
    <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-5">
      <div className="mb-4 flex items-center justify-between">
        <h3 className="text-sm font-bold tracking-tight text-slate-900">
          {t.emergencyTitle} {index}
        </h3>
        <span className="rounded-full bg-[#E2136E]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#E2136E]">
          Required
        </span>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label className="text-slate-700">{t.contactName}</Label>
          <Input
            required
            placeholder={t.contactName}
            value={state.name}
            onChange={(e) => setState({ ...state, name: e.target.value })}
            className={inputCls}
          />
        </div>
        <div className="space-y-1.5">
          <Label className="text-slate-700">{t.relationship}</Label>
          <select
            aria-label={`${t.emergencyTitle} ${index} ${t.relationship}`}
            required
            value={state.relationship}
            onChange={(e) => setState({ ...state, relationship: e.target.value })}
            className={selectCls}
          >
            <option value="">Select Relationship</option>
            <option value="FATHER">Father</option>
            <option value="MOTHER">Mother</option>
            <option value="SPOUSE">Spouse</option>
            <option value="BROTHER">Brother</option>
            <option value="SISTER">Sister</option>
            <option value="GUARDIAN">Legal Guardian</option>
            <option value="OTHER">Other</option>
          </select>
        </div>
        <div className="space-y-1.5">
          <Label className="text-slate-700">{t.phoneNumber}</Label>
          <Input
            required
            placeholder="+8801XXXXXXXXX"
            value={state.phone}
            onChange={(e) => setState({ ...state, phone: e.target.value })}
            className={inputCls}
          />
        </div>
        <div className="flex flex-col justify-center rounded-xl border border-slate-200 bg-white px-3.5 py-2">
          <span className="text-[11px] font-medium text-slate-600">
            {t.whatsappOnSame}
          </span>
          <div className="mt-1 flex gap-4 text-xs font-medium text-slate-800">
            <label className="inline-flex cursor-pointer items-center gap-1.5">
              <input
                type="radio"
                className="accent-[#E2136E]"
                checked={state.whatsappSame}
                onChange={() => setState({ ...state, whatsappSame: true })}
              />
              {t.yes}
            </label>
            <label className="inline-flex cursor-pointer items-center gap-1.5">
              <input
                type="radio"
                className="accent-[#E2136E]"
                checked={!state.whatsappSame}
                onChange={() => setState({ ...state, whatsappSame: false })}
              />
              {t.no}
            </label>
          </div>
        </div>
        {!state.whatsappSame && (
          <div className="space-y-1.5 sm:col-span-2">
            <Label className="text-slate-700">{t.whatsappNumber}</Label>
            <Input
              required
              placeholder="+8801XXXXXXXXX"
              value={state.whatsapp}
              onChange={(e) => setState({ ...state, whatsapp: e.target.value })}
              className={inputCls}
            />
          </div>
        )}
        <div className="space-y-1.5 sm:col-span-2">
          <Label className="text-slate-700">{t.addressLabel}</Label>
          <Input
            required
            placeholder={t.addressLabel}
            value={state.address}
            onChange={(e) => setState({ ...state, address: e.target.value })}
            className={inputCls}
          />
        </div>
      </div>
    </div>
  );

  // ============================================================================
  // CONGRATULATIONS + WAITING FOR APPROVAL + 1-PAGE CORPORATE JOINING LETTER PDF
  // ============================================================================
  if (isCompleted) {
    const fullName = `${firstName} ${lastName}`.trim() || 'Valued Team Member';
    const roleLabel = isAgentRole
      ? selectedCategory.replace(/_/g, ' ')
      : `${position} (${jobCategory})`;

    const handleDirectPdfDownload = async () => {
      setIsGeneratingPdf(true);
      try {
        await downloadJoiningLetterPdf({
          provisionalId,
          fullName,
          roleLabel,
          branchName,
          joiningDate,
          probationMonths,
          basicSalary,
          currency,
          presentAddress,
          mobileNumber,
          email,
          nidOrPassport,
        });
      } finally {
        setIsGeneratingPdf(false);
      }
    };

    return (
      <div className="min-h-screen bg-slate-50/70 px-4 py-8 text-slate-900 sm:px-6 lg:py-10">
        <div className="mx-auto max-w-4xl space-y-6">
          {/* Congratulations Banner (Company Logo instead of Sparkles icon) */}
          <motion.div
            initial={{ opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.4 }}
            className="no-print overflow-hidden rounded-3xl border border-slate-200 bg-white p-6 shadow-xl sm:p-8"
          >
            <div className="flex flex-col items-center text-center">
              <img
                src="/assets/logo.jpg"
                alt="Fly Foreign Logo"
                className="mb-4 h-16 w-16 rounded-2xl object-cover shadow-md ring-4 ring-[#E2136E]/15"
              />
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-700 ring-1 ring-amber-200">
                <Clock className="h-3.5 w-3.5" />
                {t.waitingApproval}
              </span>
              <h1 className="mt-4 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
                {t.congratsPrefix}, {fullName}!
              </h1>
              <p className="mt-2 max-w-xl text-sm text-slate-600">
                {t.congratsSub}
              </p>

              <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-xs">
                  <span className="text-slate-500">{t.provisionalIdLabel}: </span>
                  <span className="font-mono font-bold text-[#E2136E]">
                    {provisionalId}
                  </span>
                </div>
                {persistedToDb ? (
                  <span className="rounded-xl bg-emerald-50 px-3 py-2 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200">
                    Saved to Database
                  </span>
                ) : (
                  <span className="rounded-xl bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-700 ring-1 ring-amber-200">
                    Preview Mode (Start PostgreSQL to persist)
                  </span>
                )}
                <Button
                  type="button"
                  disabled={isGeneratingPdf}
                  onClick={handleDirectPdfDownload}
                  className="bg-[#E2136E] font-semibold text-white shadow-lg shadow-[#E2136E]/25 hover:bg-[#c81061]"
                >
                  <Download className="mr-2 h-4 w-4" />
                  {isGeneratingPdf ? 'Generating PDF...' : t.downloadPdfBtn}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => window.print()}
                  className="border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Printer className="mr-1.5 h-3.5 w-3.5" />
                  {t.printBtn}
                </Button>
                <Link
                  href="/login"
                  className="btn-zoom inline-flex h-10 items-center rounded-md border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  {t.goToLogin}
                </Link>
              </div>
            </div>
          </motion.div>

          {/* Single-Page Corporate Joining Letter Preview */}
          <div className="print-letter relative overflow-hidden rounded-3xl border border-slate-200 bg-white p-7 shadow-2xl sm:p-10">
            {/* Top Brand Accent Bar */}
            <div className="absolute left-0 right-0 top-0 h-1.5 bg-[#E2136E]" />

            {/* Clearly Visible Diagonal Corporate Watermark */}
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <span className="rotate-[-28deg] select-none text-7xl font-black tracking-[0.22em] text-[#E2136E]/[0.07] sm:text-8xl">
                FLY FOREIGN
              </span>
            </div>

            {/* Letterhead Header */}
            <div className="relative flex flex-wrap items-start justify-between gap-4 border-b-2 border-[#E2136E] pb-4 pt-2">
              <div className="flex items-center gap-3.5">
                <img
                  src="/assets/logo.jpg"
                  alt="Fly Foreign Logo"
                  className="h-14 w-14 rounded-2xl object-cover ring-2 ring-[#E2136E]/20"
                />
                <div>
                  <h2 className="text-xl font-extrabold tracking-tight text-slate-900">
                    FLY FOREIGN
                  </h2>
                  <p className="text-[11px] font-bold uppercase tracking-widest text-[#E2136E]">
                    Travel • Visa • Student Consultancy • Air Ticketing
                  </p>
                  <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-600">
                    <MapPin className="h-3.5 w-3.5 text-[#E2136E]" />
                    Jess Tower, Level-3, Office-309, Jessore, Bangladesh, 7400
                  </p>
                </div>
              </div>

              <div className="space-y-0.5 text-right text-xs text-slate-600">
                <div className="flex items-center justify-end gap-1.5 font-semibold text-slate-800">
                  <Phone className="h-3.5 w-3.5 text-[#E2136E]" />
                  09696-709431
                </div>
                <div>WhatsApp: +60 11-6444 4944</div>
                <div className="flex items-center justify-end gap-1.5">
                  <Mail className="h-3.5 w-3.5 text-[#E2136E]" />
                  flyforeign.info@gmail.com
                </div>
                <div className="font-bold text-[#E2136E]">
                  www.flyforeign.info
                </div>
              </div>
            </div>

            {/* Letter Meta */}
            <div className="relative mt-4 flex flex-wrap justify-between gap-4 text-xs text-slate-600">
              <div>
                <span className="font-semibold text-slate-900">Ref No: </span>
                <span className="font-mono font-semibold">{provisionalId}</span>
              </div>
              <div>
                <span className="font-semibold text-slate-900">Date: </span>
                {new Date().toLocaleDateString('en-GB', {
                  day: '2-digit',
                  month: 'long',
                  year: 'numeric',
                })}
              </div>
            </div>

            {/* Title */}
            <div className="relative mt-4 text-center">
              <h3 className="inline-block border-b-2 border-slate-900 pb-1 text-base font-extrabold uppercase tracking-wider text-slate-900">
                Official Offer &amp; Joining Letter
              </h3>
            </div>

            {/* Recipient & Body */}
            <div className="relative mt-4 space-y-3 text-xs leading-relaxed text-slate-700 sm:text-sm">
              <div>
                <p className="font-bold text-slate-900">To: {fullName}</p>
                {presentAddress && (
                  <p className="text-xs text-slate-600">{presentAddress}</p>
                )}
                <p className="text-xs text-slate-600">
                  Phone: {mobileNumber || 'On Record'} • Email:{' '}
                  {email || 'On Record'}
                  {nidOrPassport ? ` • NID/Passport: ${nidOrPassport}` : ''}
                </p>
              </div>

              <p>
                Dear <span className="font-semibold text-slate-900">{fullName}</span>,
              </p>
              <p>
                We are pleased to offer you an appointment with{' '}
                <span className="font-semibold text-slate-900">Fly Foreign</span> as{' '}
                <span className="font-semibold text-[#E2136E]">{roleLabel}</span>{' '}
                assigned to{' '}
                <span className="font-semibold text-slate-900">{branchName}</span>,
                effective from{' '}
                <span className="font-semibold text-slate-900">{joiningDate}</span>,
                subject to final management verification and approval.
              </p>

              {/* Structured Terms Table */}
              <div className="overflow-hidden rounded-xl border border-slate-200">
                <table className="w-full text-left text-xs">
                  <tbody className="divide-y divide-slate-200">
                    <tr className="bg-slate-50">
                      <td className="px-4 py-2 font-semibold text-slate-700">
                        Employee / Agent ID
                      </td>
                      <td className="px-4 py-2 font-mono font-bold text-[#E2136E]">
                        {provisionalId}
                      </td>
                    </tr>
                    <tr>
                      <td className="px-4 py-2 font-semibold text-slate-700">
                        Position &amp; Category
                      </td>
                      <td className="px-4 py-2">{roleLabel}</td>
                    </tr>
                    <tr className="bg-slate-50">
                      <td className="px-4 py-2 font-semibold text-slate-700">
                        Contract &amp; Probation
                      </td>
                      <td className="px-4 py-2">
                        {probationMonths === '0'
                          ? 'Permanent Appointment'
                          : `${probationMonths} Months Probation / Contract Period (Level 1 → Level 2 review at 6 months)`}
                      </td>
                    </tr>
                    <tr>
                      <td className="px-4 py-2 font-semibold text-slate-700">
                        Working Hours &amp; Holiday
                      </td>
                      <td className="px-4 py-2">
                        10:00 AM – 8:00 PM (1 Hour Break) • Weekly Holiday: Friday
                      </td>
                    </tr>
                    <tr className="bg-slate-50">
                      <td className="px-4 py-2 font-semibold text-slate-700">
                        Basic Compensation
                      </td>
                      <td className="px-4 py-2 font-semibold text-slate-900">
                        {Number(basicSalary || 0).toLocaleString()} {currency} / month
                        + Performance Allowance (৳ 1,000 at ≥60% KPI) &amp; Service Commissions
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div className="rounded-xl border border-[#E2136E]/25 bg-[#E2136E]/[0.04] p-3.5 text-xs leading-relaxed text-slate-700">
                <p className="font-bold text-slate-900">
                  Terms of Employment, Immediate Termination, Notice &amp; Confidentiality:
                </p>
                <ul className="mt-1 list-disc space-y-0.5 pl-4">
                  <li>
                    <strong>Immediate Termination:</strong> The Company reserves the right to terminate employment immediately at any time without prior notice in accordance with company policy.
                  </li>
                  <li>
                    <strong>Resignation Notice:</strong> Voluntary resignation requires a minimum of <strong>1 month prior written notice</strong> and formal company approval.
                  </li>
                  <li>
                    <strong>Confidentiality &amp; Anti-Theft:</strong> Unauthorized sharing, copying, or removal of company files, client data, or intellectual property is strictly prohibited and subject to legal action.
                  </li>
                </ul>
              </div>
            </div>

            {/* Dual Authorized Signatures (CEO + Manager) + Employee Acceptance */}
            <div className="relative mt-10 grid grid-cols-1 gap-6 pt-2 sm:grid-cols-3">
              <div className="text-center">
                <div className="mx-auto mb-1.5 h-8 w-40 border-b border-slate-400" />
                <div className="text-xs font-bold text-slate-900">
                  Chief Executive Officer (CEO)
                </div>
                <div className="text-[11px] text-slate-500">
                  Authorized Signature • Fly Foreign
                </div>
              </div>
              <div className="text-center">
                <div className="mx-auto mb-1.5 h-8 w-40 border-b border-slate-400" />
                <div className="text-xs font-bold text-slate-900">
                  HR / Branch Manager
                </div>
                <div className="text-[11px] text-slate-500">
                  Authorized Signature • Fly Foreign
                </div>
              </div>
              <div className="text-center">
                <div className="mx-auto mb-1.5 h-8 w-40 border-b border-slate-400" />
                <div className="text-xs font-bold text-slate-900">{fullName}</div>
                <div className="text-[11px] text-slate-500">
                  Employee / Agent Acceptance
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50/50 px-4 py-8 text-slate-900 sm:px-6 lg:py-12">
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: 'easeOut' }}
        className="mx-auto max-w-4xl overflow-hidden rounded-3xl border border-slate-200/90 bg-white shadow-2xl shadow-slate-200/70"
      >
        {/* Minimal Premium Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 bg-white px-6 py-5 sm:px-10">
          <div className="flex items-center gap-4">
            <img
              src="/assets/fly-foreign-logo-wide.png"
              alt="Fly Foreign Logo"
              className="-my-2 h-16 w-auto object-contain sm:h-20"
            />
            <div className="border-l border-slate-200 pl-4">
              <div className="flex items-center gap-2.5">
                <h1 className="text-lg font-extrabold tracking-tight text-slate-900">
                  {t.registrationTitle}
                </h1>
                <span className="rounded-full bg-[#E2136E]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#E2136E]">
                  {t.stepLabel} {step} {t.ofLabel} {wizardSteps.length}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex items-center rounded-lg border border-slate-300 bg-slate-100 p-0.5 shadow-sm">
              <button
                type="button"
                onClick={() => setLocale(LocaleCode.EN)}
                className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition ${
                  locale === LocaleCode.EN
                    ? 'bg-[#E2136E] text-white shadow-sm'
                    : 'text-slate-700 hover:text-slate-900'
                }`}
              >
                English
              </button>
              <button
                type="button"
                onClick={() => setLocale(LocaleCode.BN)}
                className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition ${
                  locale === LocaleCode.BN
                    ? 'bg-[#E2136E] text-white shadow-sm'
                    : 'text-slate-700 hover:text-slate-900'
                }`}
              >
                বাংলা
              </button>
            </div>
            <Link
              href="/login"
              className="btn-zoom inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 shadow-sm hover:bg-slate-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>{t.backToLogin}</span>
            </Link>
          </div>
        </div>

        {/* Stepper */}
        <div className="border-b border-slate-100 bg-slate-50/40 px-6 py-6 sm:px-10">
          <Stepper value={step} onValueChange={setStep}>
            {wizardSteps.map((s, idx) => (
              <StepperItem key={s.title} step={idx + 1}>
                <StepperTrigger
                  disabled={idx + 1 > step}
                  onClick={() => {
                    if (idx + 1 <= step) {
                      setStep(idx + 1);
                    }
                  }}
                >
                  <StepperIndicator />
                  <div>
                    <StepperTitle>{s.title}</StepperTitle>
                    <StepperDescription className="max-sm:hidden">
                      {s.description}
                    </StepperDescription>
                  </div>
                </StepperTrigger>
                <StepperSeparator />
              </StepperItem>
            ))}
          </Stepper>
        </div>

        <form onSubmit={handleFinalSubmit} className="px-6 py-8 sm:px-10">
          <AnimatePresence mode="wait">
            {/* STEP 1: PERSONAL INFORMATION */}
            {step === 1 && (
              <motion.div
                key="step1"
                initial={{ opacity: 0, x: 16 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -16 }}
                transition={{ duration: 0.25 }}
                className="space-y-6"
              >
                <div>
                  <h2 className="text-xl font-bold tracking-tight text-slate-900">
                    {t.personalHeading}
                  </h2>
                  <p className="text-xs text-slate-500">{t.personalSub}</p>
                </div>

                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label className="text-slate-700">{t.firstName}</Label>
                    <Input
                      required
                      placeholder={t.firstName}
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      className={inputCls}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-slate-700">{t.lastName}</Label>
                    <Input
                      required
                      placeholder={t.lastName}
                      value={lastName}
                      onChange={(e) => setLastName(e.target.value)}
                      className={inputCls}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-slate-700">{t.fullNamePreview}</Label>
                    <Input
                      readOnly
                      value={`${firstName} ${lastName}`.trim() || 'Auto-generated'}
                      className="border-slate-200 bg-slate-50 text-slate-600"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-slate-700">{t.dob}</Label>
                    <Input
                      required
                      type="date"
                      value={dateOfBirth}
                      onChange={(e) => setDateOfBirth(e.target.value)}
                      className={inputCls}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-slate-700">{t.gender}</Label>
                    <select
                      aria-label={t.gender}
                      required
                      value={gender}
                      onChange={(e) =>
                        setGender(e.target.value as 'MALE' | 'FEMALE' | 'OTHER')
                      }
                      className={selectCls}
                    >
                      <option value="MALE">Male</option>
                      <option value="FEMALE">Female</option>
                      <option value="OTHER">Other</option>
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-slate-700">{t.emailAddress}</Label>
                    <Input
                      required
                      type="email"
                      placeholder="name@flyforeign.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className={inputCls}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-slate-700">{t.mobileNumber}</Label>
                    <CountryPhoneInput
                      id="mobileNumber"
                      required
                      countryCode={mobileCountryCode}
                      onCountryChange={(country) => {
                        setMobileCountryCode(country.code);
                        setNationality(country.nationality);
                      }}
                      value={mobileNumber}
                      onChange={setMobileNumber}
                    />
                  </div>
                  <div className="flex flex-col justify-center rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2">
                    <span className="text-[11px] font-medium text-slate-600">
                      {t.whatsappSame}
                    </span>
                    <div className="mt-1.5 flex gap-5 text-xs font-semibold text-slate-800">
                      <label className="inline-flex cursor-pointer items-center gap-1.5">
                        <input
                          type="radio"
                          className="accent-[#E2136E]"
                          checked={whatsappSameAsMobile}
                          onChange={() => setWhatsappSameAsMobile(true)}
                        />
                        {t.yes}
                      </label>
                      <label className="inline-flex cursor-pointer items-center gap-1.5">
                        <input
                          type="radio"
                          className="accent-[#E2136E]"
                          checked={!whatsappSameAsMobile}
                          onChange={() => setWhatsappSameAsMobile(false)}
                        />
                        {t.no}
                      </label>
                    </div>
                  </div>
                  {!whatsappSameAsMobile && (
                    <div className="space-y-1.5">
                      <Label className="text-slate-700">{t.whatsappNumber}</Label>
                      <Input
                        required
                        placeholder="+8801XXXXXXXXX"
                        value={whatsappNumber}
                        onChange={(e) => setWhatsappNumber(e.target.value)}
                        className={inputCls}
                      />
                    </div>
                  )}
                  <div className="space-y-1.5">
                    <Label className="text-slate-700">{t.nidPassport}</Label>
                    <Input
                      required
                      placeholder="NID / Passport"
                      value={nidOrPassport}
                      onChange={(e) => setNidOrPassport(e.target.value)}
                      className={inputCls}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-slate-700">{t.nationality}</Label>
                    <SearchableNationalitySelect
                      id="nationality"
                      value={nationality}
                      onChange={(nat) => setNationality(nat)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-slate-700">{t.educationLevelLabel}</Label>
                    <select
                      aria-label={t.educationLevelLabel}
                      value={educationLevel}
                      onChange={(e) => setEducationLevel(e.target.value)}
                      className={selectCls}
                    >
                      <option value="SSC">SSC</option>
                      <option value="HSC">HSC</option>
                      <option value="Diploma">Diploma</option>
                      <option value="Bachelor's Degree">Bachelor&apos;s Degree</option>
                      <option value="Master's Degree">Master&apos;s Degree</option>
                    </select>
                  </div>
                  <div className="space-y-1.5 sm:col-span-2">
                    <Label className="text-slate-700">{t.presentAddress}</Label>
                    <Input
                      required
                      placeholder="House, Road, Area, City, Postal Code"
                      value={presentAddress}
                      onChange={(e) => {
                        const val = e.target.value;
                        setPresentAddress(val);
                        if (permanentSameAsPresent) {
                          setPermanentAddress(val);
                        }
                      }}
                      className={inputCls}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="inline-flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-semibold text-slate-800">
                      <input
                        type="checkbox"
                        checked={permanentSameAsPresent}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setPermanentSameAsPresent(checked);
                          if (checked) {
                            setPermanentAddress(presentAddress);
                          }
                        }}
                        className="h-4 w-4 accent-[#E2136E]"
                      />
                      <span>{t.permanentSameAsPresent}</span>
                    </label>
                  </div>
                  {!permanentSameAsPresent && (
                    <div className="space-y-1.5 sm:col-span-2">
                      <Label className="text-slate-700">{t.permanentAddress}</Label>
                      <Input
                        required
                        placeholder="Permanent House / Village, Post Office, Upazila, District"
                        value={permanentAddress}
                        onChange={(e) => setPermanentAddress(e.target.value)}
                        className={inputCls}
                      />
                    </div>
                  )}
                </div>
              </motion.div>
            )}

            {/* STEP 2: DYNAMIC JOB CATEGORY, CONTRACT & COMPENSATION */}
            {step === 2 && (
              <motion.div
                key="step2"
                initial={{ opacity: 0, x: 16 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -16 }}
                transition={{ duration: 0.25 }}
                className="space-y-6"
              >
                <div>
                  <h2 className="text-xl font-bold tracking-tight text-slate-900">
                    {t.empHeading}
                  </h2>
                  <p className="text-xs text-slate-500">{t.empSub}</p>
                </div>

                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label className="text-slate-700">{t.jobCategory}</Label>
                    <select
                      aria-label={t.jobCategory}
                      value={selectedCategory}
                      onChange={(e) =>
                        setSelectedCategory(e.target.value as UserCategory)
                      }
                      className={selectCls}
                    >
                      {Object.values(UserCategory)
                        .filter((c) => c !== UserCategory.CUSTOMER)
                        .map((cat) => (
                          <option key={cat} value={cat}>
                            {cat.replace(/_/g, ' ')}
                          </option>
                        ))}
                    </select>
                  </div>

                  {!isAgentRole ? (
                    <>
                      <div className="space-y-1.5">
                        <Label className="text-slate-700">{t.department}</Label>
                        <select
                          aria-label={t.department}
                          value={departmentName}
                          onChange={(e) => setDepartmentName(e.target.value)}
                          className={selectCls}
                        >
                          <option>HR &amp; Administration</option>
                          <option>Finance &amp; Accounts</option>
                          <option>Visa &amp; Student Consultancy</option>
                          <option>Air Ticketing &amp; Tours</option>
                          <option>Sales &amp; Marketing</option>
                          <option>Customer Support</option>
                        </select>
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-slate-700">{t.jobCategory}</Label>
                        <select
                          aria-label={t.jobCategory}
                          value={jobCategory}
                          onChange={(e) => setJobCategory(e.target.value)}
                          className={selectCls}
                        >
                          <option value="Operations & Visa">Operations &amp; Visa</option>
                          <option value="Student Consultancy">Student Consultancy</option>
                          <option value="Sales & Business Development">Sales &amp; Business Development</option>
                          <option value="Finance & Accounts">Finance &amp; Accounts</option>
                          <option value="HR & Administration">HR &amp; Administration</option>
                          <option value="Marketing & Digital">Marketing &amp; Digital</option>
                          <option value="IT & Systems">IT &amp; Systems</option>
                          <option value="Customer Support">Customer Support</option>
                        </select>
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-slate-700">{t.positionLabel}</Label>
                        <Input
                          required
                          placeholder="e.g. Visa Counselor / Senior Executive"
                          value={position}
                          onChange={(e) => setPosition(e.target.value)}
                          className={inputCls}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-slate-700">{t.reportingManager} (Optional — Assigned by Admin)</Label>
                        <Input
                          placeholder="Assigned by Admin upon approval"
                          value={reportingManager}
                          onChange={(e) => setReportingManager(e.target.value)}
                          className={inputCls}
                        />
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="space-y-1.5">
                        <Label className="text-slate-700">{t.agentLocation}</Label>
                        <Input
                          required
                          placeholder="District / City / Zone"
                          value={agentLocation}
                          onChange={(e) => setAgentLocation(e.target.value)}
                          className={inputCls}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-slate-700">{t.commissionCat}</Label>
                        <select
                          aria-label={t.commissionCat}
                          value={commissionCategory}
                          onChange={(e) => setCommissionCategory(e.target.value)}
                          className={selectCls}
                        >
                          <option>Air Ticket &amp; Visa Commission</option>
                          <option>Student Consultancy Tier (A/B/C)</option>
                          <option>Tour Package Partner</option>
                          <option>Multi-Service Referral</option>
                        </select>
                      </div>
                    </>
                  )}

                  <div className="space-y-1.5">
                    <Label className="text-slate-700">{t.branch}</Label>
                    <select
                      aria-label={t.branch}
                      value={branchId}
                      onChange={(e) => {
                        const id = e.target.value;
                        setBranchId(id);
                        const found = branches.find((b) => b.id === id);
                        if (found) {
                          setBranchName(`${found.name} (${found.address})`);
                        }
                      }}
                      className={selectCls}
                    >
                      {branches.length > 0 ? (
                        branches.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name} — {b.address}
                          </option>
                        ))
                      ) : (
                        <>
                          <option value="">Jessore, Jess Tower, Level 3, Room 309</option>
                          <option value="">Jessore, Jess Tower, Level 4, Rooms 401 and 402</option>
                        </>
                      )}
                    </select>
                  </div>
                  <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:col-span-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-800">
                        {t.hasReferenceQuestion}
                      </span>
                      <div className="flex gap-5 text-xs font-semibold text-slate-800">
                        <label className="inline-flex cursor-pointer items-center gap-1.5">
                          <input
                            type="radio"
                            className="accent-[#E2136E]"
                            checked={hasReference}
                            onChange={() => setHasReference(true)}
                          />
                          {t.yes}
                        </label>
                        <label className="inline-flex cursor-pointer items-center gap-1.5">
                          <input
                            type="radio"
                            className="accent-[#E2136E]"
                            checked={!hasReference}
                            onChange={() => setHasReference(false)}
                          />
                          {t.no}
                        </label>
                      </div>
                    </div>
                    {hasReference && (
                      <div className="mt-3 grid gap-3 sm:grid-cols-2">
                        <div className="space-y-1">
                          <Label className="text-slate-700">{t.referenceName}</Label>
                          <Input
                            required
                            placeholder={t.referenceName}
                            value={referenceName}
                            onChange={(e) => setReferenceName(e.target.value)}
                            className={inputCls}
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-slate-700">{t.referenceContact}</Label>
                          <Input
                            required
                            placeholder="+8801XXXXXXXXX"
                            value={referenceContact}
                            onChange={(e) => setReferenceContact(e.target.value)}
                            className={inputCls}
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-slate-700">{t.referenceRelationship}</Label>
                          <Input
                            required
                            placeholder="e.g. Colleague / Mentor / Relative"
                            value={referenceRelationship}
                            onChange={(e) => setReferenceRelationship(e.target.value)}
                            className={inputCls}
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-slate-700">{t.referenceOtherInfo}</Label>
                          <Input
                            placeholder="Organization, designation, or notes"
                            value={referenceNotes}
                            onChange={(e) => setReferenceNotes(e.target.value)}
                            className={inputCls}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-slate-700">{t.empLevel}</Label>
                    <select
                      aria-label={t.empLevel}
                      value={employmentLevel}
                      onChange={(e) =>
                        setEmploymentLevel(e.target.value as EmploymentLevel)
                      }
                      className={selectCls}
                    >
                      {Object.values(EmploymentLevel).map((lvl) => (
                        <option key={lvl} value={lvl}>
                          {lvl.replace(/_/g, ' ')}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-slate-700">{t.contractType}</Label>
                    <select
                      aria-label={t.contractType}
                      value={employmentType}
                      onChange={(e) =>
                        setEmploymentType(e.target.value as EmploymentType)
                      }
                      className={selectCls}
                    >
                      {Object.values(EmploymentType).map((et) => (
                        <option key={et} value={et}>
                          {et.replace(/_/g, ' ')}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-slate-700">{t.joiningDate}</Label>
                    <Input
                      required
                      type="date"
                      value={joiningDate}
                      onChange={(e) => setJoiningDate(e.target.value)}
                      className={inputCls}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-slate-700">{t.probationPeriod}</Label>
                    <select
                      aria-label={t.probationPeriod}
                      value={probationMonths}
                      onChange={(e) => setProbationMonths(e.target.value)}
                      className={selectCls}
                    >
                      <option value="3">3 Months (Standard)</option>
                      <option value="6">6 Months (Level 1 → Level 2)</option>
                      <option value="0">Immediate Permanent</option>
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-slate-700">{t.basicSalaryCurrency}</Label>
                    <div className="flex gap-2">
                      <Input
                        required
                        placeholder="20000"
                        value={basicSalary}
                        onChange={(e) => setBasicSalary(e.target.value)}
                        className={inputCls}
                      />
                      <select
                        aria-label="Currency"
                        value={currency}
                        onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                        className="h-10 rounded-md border border-slate-300 bg-white px-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
                      >
                        {Object.values(CurrencyCode).map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                {/* View Commission & Benefit Structure Option */}
                <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <BadgePercent className="h-4 w-4 text-[#E2136E]" />
                      <span className="text-xs font-bold text-slate-900">
                        {t.commissionPanelTitle}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowCommissionSchedule((prev) => !prev)}
                      className="btn-zoom inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-[#E2136E] hover:border-[#E2136E]/40"
                    >
                      {showCommissionSchedule ? t.hideRates : t.viewRates}
                      {showCommissionSchedule ? (
                        <ChevronUp className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>

                  {showCommissionSchedule && (
                    <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      <div className="rounded-xl border border-slate-200 bg-white p-3">
                        <div className="text-[11px] font-bold uppercase tracking-wide text-[#E2136E]">
                          Student Consultancy
                        </div>
                        <ul className="mt-2 space-y-1 text-xs text-slate-700">
                          <li className="flex justify-between">
                            <span>Grade A University</span>
                            <span className="font-semibold">৳ 14,500</span>
                          </li>
                          <li className="flex justify-between">
                            <span>Grade B University</span>
                            <span className="font-semibold">৳ 12,500</span>
                          </li>
                          <li className="flex justify-between">
                            <span>Grade C University</span>
                            <span className="font-semibold">৳ 8,500</span>
                          </li>
                        </ul>
                      </div>

                      <div className="rounded-xl border border-slate-200 bg-white p-3">
                        <div className="text-[11px] font-bold uppercase tracking-wide text-[#E2136E]">
                          Air Ticketing
                        </div>
                        <ul className="mt-2 space-y-1 text-xs text-slate-700">
                          <li className="flex justify-between">
                            <span>Domestic</span>
                            <span className="font-semibold">50% Profit</span>
                          </li>
                          <li className="flex justify-between">
                            <span>International</span>
                            <span className="font-semibold">20% Profit</span>
                          </li>
                        </ul>
                      </div>

                      <div className="rounded-xl border border-slate-200 bg-white p-3">
                        <div className="text-[11px] font-bold uppercase tracking-wide text-[#E2136E]">
                          Visa &amp; Tours
                        </div>
                        <ul className="mt-2 space-y-1 text-xs text-slate-700">
                          <li className="flex justify-between">
                            <span>Tourist Visa</span>
                            <span className="font-semibold">৳ 500</span>
                          </li>
                          <li className="flex justify-between">
                            <span>Tour Package</span>
                            <span className="font-semibold">2%</span>
                          </li>
                          <li className="flex justify-between">
                            <span>Other Services</span>
                            <span className="font-semibold">10% Profit</span>
                          </li>
                        </ul>
                      </div>

                      <div className="rounded-xl border border-slate-200 bg-white p-3">
                        <div className="text-[11px] font-bold uppercase tracking-wide text-[#E2136E]">
                          Allowances &amp; Claims
                        </div>
                        <ul className="mt-2 space-y-1 text-xs text-slate-700">
                          <li className="flex justify-between">
                            <span>Performance (≥60% KPI)</span>
                            <span className="font-semibold">৳ 1,000/mo</span>
                          </li>
                          <li className="flex justify-between">
                            <span>Overtime / Holiday</span>
                            <span className="font-semibold">1.5× / 2.0×</span>
                          </li>
                          <li className="flex justify-between">
                            <span>Benefit Claims</span>
                            <span className="font-semibold">Every 2 Weeks</span>
                          </li>
                        </ul>
                      </div>
                    </div>
                  )}
                </div>
              </motion.div>
            )}

            {/* STEP 3: NOMINEE SMART KYC & TWO EMERGENCY CONTACTS */}
            {step === 3 && (
              <motion.div
                key="step3"
                initial={{ opacity: 0, x: 16 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -16 }}
                transition={{ duration: 0.25 }}
                className="space-y-7"
              >
                <div>
                  <h2 className="text-xl font-bold tracking-tight text-slate-900">
                    {t.nomineeHeading}
                  </h2>
                  <p className="text-xs text-slate-500">{t.nomineeSub}</p>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="mb-4 flex items-center justify-between">
                    <h3 className="text-sm font-bold text-slate-900">
                      {t.nomineeKycTitle}
                    </h3>
                    <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                      Smart KYC
                    </span>
                  </div>

                  <div className="grid items-start gap-4 lg:grid-cols-12">
                    <div className="space-y-4 lg:col-span-7">
                      <div className="grid gap-4 sm:grid-cols-2">
                        <div className="space-y-1.5">
                          <Label className="text-slate-700">{t.nomineeName}</Label>
                          <Input
                            required
                            placeholder={t.nomineeName}
                            value={nomineeName}
                            onChange={(e) => setNomineeName(e.target.value)}
                            className={inputCls}
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label className="text-slate-700">{t.relationship}</Label>
                          <Input
                            required
                            placeholder="e.g. Spouse / Parent"
                            value={nomineeRelation}
                            onChange={(e) => setNomineeRelation(e.target.value)}
                            className={inputCls}
                          />
                        </div>
                      </div>
                      <div className="grid gap-4 sm:grid-cols-2">
                        <div className="space-y-1.5">
                          <Label className="text-slate-700">{t.nomineeContact}</Label>
                          <Input
                            required
                            placeholder="+8801XXXXXXXXX"
                            value={nomineeContact}
                            onChange={(e) => setNomineeContact(e.target.value)}
                            className={inputCls}
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label className="text-slate-700">{t.nomineeWhatsapp}</Label>
                          <CountryPhoneInput
                            id="nomineeWhatsapp"
                            required
                            countryCode={nomineeWhatsappCountryCode}
                            onCountryChange={(c) => setNomineeWhatsappCountryCode(c.code)}
                            value={nomineeWhatsappNumber}
                            onChange={setNomineeWhatsappNumber}
                          />
                        </div>
                      </div>
                      <div className="grid gap-4 sm:grid-cols-2">
                        <div className="space-y-1.5">
                          <Label className="text-slate-700">{t.nomineeNid}</Label>
                          <Input
                            required
                            placeholder="10 or 17 digit NID"
                            value={nomineeNid}
                            onChange={(e) => setNomineeNid(e.target.value)}
                            className={inputCls}
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label className="text-slate-700">{t.nomineeOtherInfo}</Label>
                          <Input
                            placeholder="Occupation / Alternate contact"
                            value={nomineeOtherInfo}
                            onChange={(e) => setNomineeOtherInfo(e.target.value)}
                            className={inputCls}
                          />
                        </div>
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-slate-700">{t.nomineeAddress}</Label>
                        <Input
                          required
                          placeholder="Full residential address of nominee"
                          value={nomineeAddress}
                          onChange={(e) => setNomineeAddress(e.target.value)}
                          className={inputCls}
                        />
                      </div>
                    </div>

                    <div className="lg:col-span-5">
                      <SmartMediaUpload
                        label="Nominee Photograph"
                        specText="JPG / PNG • Max 2 MB • Upload or Camera"
                        captureMode="user"
                        compact
                        value={mediaFiles.nomineePhoto}
                        onFileChange={(val) =>
                          setMediaFiles((prev) => ({ ...prev, nomineePhoto: val }))
                        }
                      />
                    </div>
                  </div>

                  <div className="mt-4 grid gap-4 sm:grid-cols-2">
                    <SmartMediaUpload
                      label="Nominee NID — Front Side"
                      specText="Clear front capture • JPG / PNG (Max 5 MB)"
                      captureMode="environment"
                      value={mediaFiles.nomineeNidFront}
                      onFileChange={(val) =>
                        setMediaFiles((prev) => ({ ...prev, nomineeNidFront: val }))
                      }
                    />
                    <SmartMediaUpload
                      label="Nominee NID — Back Side"
                      specText="Clear back capture • JPG / PNG (Max 5 MB)"
                      captureMode="environment"
                      value={mediaFiles.nomineeNidBack}
                      onFileChange={(val) =>
                        setMediaFiles((prev) => ({ ...prev, nomineeNidBack: val }))
                      }
                    />
                  </div>
                </div>

                <div className="grid gap-5 lg:grid-cols-2">
                  {renderEmergencyCard(1, emergency1, setEmergency1)}
                  {renderEmergencyCard(2, emergency2, setEmergency2)}
                </div>
              </motion.div>
            )}

            {/* STEP 4: BANK, DOCUMENTS, PORTAL PASSWORD & LEGAL CONSENT */}
            {step === 4 && (
              <motion.div
                key="step4"
                initial={{ opacity: 0, x: 16 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -16 }}
                transition={{ duration: 0.25 }}
                className="space-y-7"
              >
                <div>
                  <h2 className="text-xl font-bold tracking-tight text-slate-900">
                    {t.bankDocsHeading}
                  </h2>
                  <p className="text-xs text-slate-500">{t.bankDocsSub}</p>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-slate-50/50 p-5">
                  <h3 className="mb-4 text-sm font-bold text-slate-900">
                    {t.bankInfoTitle}
                  </h3>
                  <div className="grid gap-4 sm:grid-cols-3">
                    <div className="space-y-1.5">
                      <Label className="text-slate-700">{t.bankName}</Label>
                      <Input
                        required
                        placeholder="e.g. Dutch-Bangla Bank"
                        value={bankName}
                        onChange={(e) => setBankName(e.target.value)}
                        className={inputCls}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-slate-700">{t.branchName}</Label>
                      <Input
                        required
                        placeholder="e.g. Jessore Branch"
                        value={bankBranch}
                        onChange={(e) => setBankBranch(e.target.value)}
                        className={inputCls}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-slate-700">{t.routingNumber}</Label>
                      <Input
                        required
                        placeholder="9-digit Routing No."
                        value={routingNumber}
                        onChange={(e) => setRoutingNumber(e.target.value)}
                        className={inputCls}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-slate-700">{t.accountHolder}</Label>
                      <Input
                        required
                        placeholder="Name as per Bank"
                        value={accountHolderName}
                        onChange={(e) => setAccountHolderName(e.target.value)}
                        className={inputCls}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-slate-700">{t.accountNumber}</Label>
                      <Input
                        required
                        placeholder={t.accountNumber}
                        value={accountNumber}
                        onChange={(e) => setAccountNumber(e.target.value)}
                        className={inputCls}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-slate-700">{t.accountType}</Label>
                      <select
                        aria-label={t.accountType}
                        value={accountType}
                        onChange={(e) => setAccountType(e.target.value)}
                        className={selectCls}
                      >
                        <option value="SAVINGS">Savings Account</option>
                        <option value="SALARY">Salary Account</option>
                        <option value="CURRENT">Current Account</option>
                      </select>
                    </div>
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <SmartMediaUpload
                    label="Personal Photo (Passport Size)"
                    specText="35×45mm (413×531px) • JPG / PNG • Max 2 MB"
                    accept="image/jpeg,image/png"
                    captureMode="user"
                    value={mediaFiles.personalPhoto}
                    onFileChange={(val) =>
                      setMediaFiles((prev) => ({ ...prev, personalPhoto: val }))
                    }
                  />
                  <SmartMediaUpload
                    label="Family Photograph"
                    specText="Clear group photo • JPG / PNG • Max 5 MB"
                    accept="image/jpeg,image/png"
                    captureMode="environment"
                    value={mediaFiles.familyPhoto}
                    onFileChange={(val) =>
                      setMediaFiles((prev) => ({ ...prev, familyPhoto: val }))
                    }
                  />
                  <SmartMediaUpload
                    label="Applicant NID — Front Side"
                    specText="Smart Verification • JPG / PNG • Max 5 MB"
                    accept="image/jpeg,image/png"
                    captureMode="environment"
                    value={mediaFiles.applicantNidFront}
                    onFileChange={(val) =>
                      setMediaFiles((prev) => ({ ...prev, applicantNidFront: val }))
                    }
                  />
                  <SmartMediaUpload
                    label="Applicant NID — Back Side"
                    specText="Smart Verification • JPG / PNG • Max 5 MB"
                    accept="image/jpeg,image/png"
                    captureMode="environment"
                    value={mediaFiles.applicantNidBack}
                    onFileChange={(val) =>
                      setMediaFiles((prev) => ({ ...prev, applicantNidBack: val }))
                    }
                  />
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-5">
                  <div className="mb-3">
                    <h3 className="text-sm font-bold text-slate-900">
                      {t.eduMultiTitle}
                    </h3>
                    <p className="text-[11px] text-slate-500">{t.eduMultiSub}</p>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <select
                      aria-label="Qualification Type"
                      value={selectedDegree}
                      onChange={(e) => setSelectedDegree(e.target.value)}
                      className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
                    >
                      <option value="SSC">SSC / O-Level</option>
                      <option value="HSC">HSC / A-Level</option>
                      <option value="BACHELORS">Bachelor&apos;s / Honours</option>
                      <option value="MASTERS">Master&apos;s</option>
                      <option value="DIPLOMA">Diploma / Training</option>
                      <option value="OTHER">Other Certificate</option>
                    </select>

                    <label className="btn-zoom inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:border-[#E2136E] hover:text-[#E2136E]">
                      <Upload className="h-3.5 w-3.5" />
                      Upload Files (PDF / ZIP / Images)
                      <input
                        type="file"
                        multiple
                        accept=".pdf,.zip,image/*"
                        className="hidden"
                        onChange={(e) => handleEduFileAdd(e.target.files)}
                      />
                    </label>

                    <label className="btn-zoom inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#E2136E]/10 px-4 py-2.5 text-xs font-semibold text-[#E2136E] hover:bg-[#E2136E]/20">
                      <Camera className="h-3.5 w-3.5" />
                      Take Photo
                      <input
                        type="file"
                        accept="image/*"
                        capture="environment"
                        className="hidden"
                        onChange={(e) => handleEduFileAdd(e.target.files)}
                      />
                    </label>
                  </div>

                  {eduFiles.length > 0 && (
                    <div className="mt-4 space-y-2">
                      {eduFiles.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs"
                        >
                          <div className="flex items-center gap-2.5 truncate">
                            <FileText className="h-4 w-4 shrink-0 text-[#E2136E]" />
                            <span className="rounded bg-[#E2136E]/10 px-2 py-0.5 text-[10px] font-bold text-[#E2136E]">
                              {item.degreeType}
                            </span>
                            <span className="truncate font-medium text-slate-800">
                              {item.fileName}
                            </span>
                            <span className="text-[11px] text-slate-400">
                              ({item.fileSizeKb} KB)
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setEduFiles((prev) =>
                                prev.filter((x) => x.id !== item.id),
                              )
                            }
                            aria-label={`Remove ${item.fileName}`}
                            className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Portal Account Password Setup */}
                <div className="rounded-2xl border border-slate-200 bg-slate-50/50 p-5">
                  <div className="mb-4 flex items-center gap-2">
                    <Lock className="h-4 w-4 text-[#E2136E]" />
                    <h3 className="text-sm font-bold text-slate-900">
                      {t.portalPassTitle}
                    </h3>
                    <span className="text-[11px] text-slate-500">
                      {t.portalPassSub}
                    </span>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label className="text-slate-700">{t.password}</Label>
                      <div className="relative">
                        <Input
                          required
                          type={showPassword ? 'text' : 'password'}
                          placeholder="Minimum 8 characters"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          className={`${inputCls} pr-10`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((p) => !p)}
                          aria-label="Toggle password visibility"
                          className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-700"
                        >
                          {showPassword ? (
                            <EyeOff className="h-4 w-4" />
                          ) : (
                            <Eye className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-slate-700">{t.confirmPassword}</Label>
                      <Input
                        required
                        type={showPassword ? 'text' : 'password'}
                        placeholder={t.confirmPassword}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        className={inputCls}
                      />
                    </div>
                  </div>
                </div>

                {/* Terms and Conditions & Legal Consent */}
                <div className="rounded-2xl border border-[#E2136E]/30 bg-[#E2136E]/5 p-5">
                  <div className="mb-2 flex items-center gap-2 text-xs font-bold text-[#E2136E]">
                    <ShieldCheck className="h-4 w-4" />
                    Terms &amp; Conditions ({t.legalPolicyTitle})
                  </div>
                  <div className="mb-3 max-h-36 overflow-y-auto rounded-xl border border-slate-200 bg-white p-3 text-[11px] leading-relaxed text-slate-600">
                    <p className="font-semibold text-slate-800">
                      Fly Foreign International Ltd. — Employment Terms &amp; Conditions
                    </p>
                    <ul className="mt-1.5 list-disc space-y-1 pl-4">
                      <li>
                        All provided personal, educational, reference, and nominee details must be accurate and verifiable. False declarations may result in immediate termination.
                      </li>
                      <li>
                        Employment contracts follow the assigned level (Level 1: 3 Months, Level 2: 6 Months, Level 3: 12 Months) and compensation policies configured by Management.
                      </li>
                      <li>
                        Strict Non-Disclosure Agreement (NDA) applies to all client, financial, and operational records during and after employment.
                      </li>
                      <li>
                        A minimum 1-month prior written notice is required for voluntary resignation after confirmation.
                      </li>
                    </ul>
                  </div>
                  <label className="flex cursor-pointer items-start gap-3 text-xs leading-relaxed text-slate-700">
                    <input
                      type="checkbox"
                      required
                      checked={legalConsent}
                      onChange={(e) => setLegalConsent(e.target.checked)}
                      className="mt-0.5 h-4 w-4 accent-[#E2136E]"
                    />
                    <span>
                      I have read and accept the Fly Foreign Terms &amp; Conditions ({t.legalConsent}).
                    </span>
                  </label>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {formError && (
            <div className="mt-6 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs font-medium text-rose-700">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-rose-600" />
              <span>{formError}</span>
            </div>
          )}

          {/* Footer Navigation */}
          <div className="mt-8 flex items-center justify-between border-t border-slate-100 pt-6">
            <button
              type="button"
              disabled={step === 1}
              onClick={() => {
                setFormError(null);
                setStep((s) => Math.max(1, s - 1));
              }}
              className="btn-zoom inline-flex h-10 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 shadow-sm hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>{t.back}</span>
            </button>

            <Button
              type="submit"
              disabled={isSubmitting}
              className="bg-[#E2136E] px-7 font-semibold text-white shadow-lg shadow-[#E2136E]/25 hover:bg-[#c81061] disabled:opacity-60"
            >
              {isSubmitting
                ? '...'
                : step < wizardSteps.length
                  ? t.continueBtn
                  : t.submitOnboarding}
            </Button>
          </div>
        </form>
      </motion.div>
    </div>
  );
}
