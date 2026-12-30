'use client';

import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import {
  COUNTRIES,
  PermissionAction,
  findCountryByCode,
  findCountryByNameOrCode,
  validatePhoneForCountry,
} from '@fly-foreign/shared';
import { AppShell } from '@/components/AppShell';
import { AddressPairFields } from '@/components/crm/AddressPairFields';
import {
  AirTicketServiceFields,
  EMPTY_AIR_TICKET,
  type AirTicketDraft,
  type AirTicketLookupState,
} from '@/components/crm/AirTicketServiceFields';
import { ApplicantCountSelector } from '@/components/crm/ApplicantCountSelector';
import { CustomerPhotoCapture } from '@/components/crm/CustomerPhotoCapture';
import { ProfessionSelect } from '@/components/crm/ProfessionSelect';
import {
  CORE_VISA_DOCS,
  DocumentChecklistGrid,
  type ChecklistDocDef,
  type CustomDocItem,
  type UploadedDocItem,
} from '@/components/crm/DocumentChecklistGrid';
import {
  type CustomerSearchHit,
  type RelationshipOptionItem,
} from '@/components/crm/CustomerRegistrationModal';
import {
  EMPTY_PRICING_COMMISSION,
  PricingAndCommissionSection,
  type EmployeeSelectOption,
  type PricingCommissionValue,
} from '@/components/crm/PricingAndCommissionSection';
import {
  AdditionalCurrencyDisplaySection,
  DEFAULT_ADDITIONAL_CURRENCY,
  validateAdditionalCurrencyClient,
  type AdditionalCurrencyValue,
} from '@/components/crm/AdditionalCurrencyDisplaySection';
import { Button } from '@/components/ui/button';
import {
  CountryPhoneInput,
  SearchableCountrySelect,
  SearchableNationalitySelect,
} from '@/components/ui/country-phone-input';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PremiumDatePicker } from '@/components/ui/premium-date-picker';
import {
  Stepper,
  StepperIndicator,
  StepperItem,
  StepperSeparator,
  StepperTitle,
  StepperTrigger,
} from '@/components/ui/stepper';
import { usePermissions } from '@/lib/permissions';
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  Check,
  CheckCircle2,
  FileUp,
  MapPin,
  Plus,
  Search,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

const APPLICATION_COUNTRIES = [
  'UAE / Dubai',
  'Malaysia',
  'Schengen / UK',
  'Saudi Arabia',
  'Thailand',
  'Singapore',
  'USA / Canada',
  'Australia',
  'Turkey',
  'India',
];

const inputCls =
  'border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus-visible:ring-[#E2136E]';
const selectCls =
  'h-10 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm leading-5 text-slate-900 focus:border-[#E2136E] focus:outline-none focus:ring-2 focus:ring-[#E2136E]/20';

interface ConfigTemplate {
  id: string;
  name: string;
  country?: string | null;
  isRequired: boolean;
  maxSizeMb: number;
  isEnabled: boolean;
}

interface ConfigCategory {
  id: string;
  code: string;
  name: string;
  isEnabled: boolean;
  documentTemplates: ConfigTemplate[];
}

interface BranchOptionItem {
  id: string;
  code: string;
  name: string;
  country?: string;
  city: string;
  address: string;
  isActive: boolean;
  customization?: {
    branchType?: string;
    customInvoicePrefix?: string;
    enabledCategories?: string[];
  };
}

interface DraftApplicant {
  title: string;
  customTitle: string;
  firstName: string;
  lastName: string;
  relationship: string;
  customRelationship: string;
  gender: string;
  passportNumber: string;
  docs: Record<string, UploadedDocItem>;
  customDocs: CustomDocItem[];
}

const emptyApplicant = (rel = 'Father'): DraftApplicant => ({
  title: 'Mr.',
  customTitle: '',
  firstName: '',
  lastName: '',
  relationship: rel,
  customRelationship: '',
  gender: 'Male',
  passportNumber: '',
  docs: {},
  customDocs: [],
});

function NewCustomerInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialMode =
    searchParams?.get('mode') === 'EXISTING' ? 'EXISTING' : 'NEW';
  const { ctx, can } = usePermissions();
  const canCapturePhoto =
    ctx?.category !== 'CUSTOMER' && can('crm', PermissionAction.EDIT);

  const [entryMode, setEntryMode] = useState<'NEW' | 'EXISTING'>(initialMode);
  const [step, setStep] = useState(1);

  const wizardSteps = [
    { title: 'Personal & Contact' },
    { title: 'Sector & Country' },
    { title: 'Applicants & Docs' },
    { title: 'Review & Save' },
  ];

  const [categories, setCategories] = useState<ConfigCategory[]>([]);
  const [relationships, setRelationships] = useState<RelationshipOptionItem[]>([]);
  const [branches, setBranches] = useState<BranchOptionItem[]>([]);
  const [assignedBranchId, setAssignedBranchId] = useState<string>('');
  const [branchAutoDetected, setBranchAutoDetected] = useState(false);

  // Existing customer search state
  const [existingQuery, setExistingQuery] = useState('');
  const [existingResults, setExistingResults] = useState<CustomerSearchHit[]>([]);
  const [searchingExisting, setSearchingExisting] = useState(false);
  const [selectedExisting, setSelectedExisting] =
    useState<CustomerSearchHit | null>(null);
  const [existingAppMode, setExistingAppMode] = useState<'SINGLE' | 'MULTIPLE'>(
    'SINGLE',
  );
  const [existingCategory, setExistingCategory] = useState('TOURIST_VISA');
  const [existingPaymentCategory, setExistingPaymentCategory] = useState('');
  const [existingDestination, setExistingDestination] = useState('United Arab Emirates');
  const [existingAirTicket, setExistingAirTicket] = useState<AirTicketDraft>(EMPTY_AIR_TICKET);
  const [existingAirTicketLookup, setExistingAirTicketLookup] = useState<AirTicketLookupState>({
    loading: false,
    configured: false,
    price: null,
    message: null,
  });
  const [existingSelectedIds, setExistingSelectedIds] = useState<string[]>([]);

  // Step 1: Personal & Contact
  const [customerType, setCustomerType] = useState<'NEW' | 'EXISTING'>('NEW');
  const [title, setTitle] = useState<string>('Mr.');
  const [customTitle, setCustomTitle] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [gender, setGender] = useState('Male');
  const [customGender, setCustomGender] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [nationality, setNationality] = useState('');
  const [profession, setProfession] = useState('');
  const [passportNumber, setPassportNumber] = useState('');
  const [convertingLeadId, setConvertingLeadId] = useState<string | null>(null);
  const [convertingLeadFiles, setConvertingLeadFiles] = useState<
    Array<{ id: string; documentType: string; fileName: string }>
  >([]);
  const [mobileCountryIso, setMobileCountryIso] = useState('BD');
  const [phone, setPhone] = useState('');
  const [whatsappSame, setWhatsappSame] = useState(true);
  const [whatsappCountryIso, setWhatsappCountryIso] = useState('BD');
  const [whatsappNumber, setWhatsappNumber] = useState('');
  const [email, setEmail] = useState('');
  const [country, setCountry] = useState('Bangladesh');
  const [city, setCity] = useState('');
  const [districtState, setDistrictState] = useState('');
  const [postalZipCode, setPostalZipCode] = useState('');
  const [presentAddress, setPresentAddress] = useState('');
  const [permanentSameAsPresent, setPermanentSameAsPresent] = useState(false);
  const [permanentAddress, setPermanentAddress] = useState('');
  const [emergencyName, setEmergencyName] = useState('');
  const [emergencyPerson, setEmergencyPerson] = useState('');
  const [emergencyCountryIso, setEmergencyCountryIso] = useState('BD');
  const [emergencyPhone, setEmergencyPhone] = useState('');
  const [emergencyRelation, setEmergencyRelation] = useState('Father');
  const [emergencyCustomRelation, setEmergencyCustomRelation] = useState('');
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);

  // Step 2: Sector, Country & Mode
  const [applicationMode, setApplicationMode] = useState<'SINGLE' | 'MULTIPLE'>(
    'SINGLE',
  );
  const [applicantCount, setApplicantCount] = useState(2);
  const [orderCategory, setOrderCategory] = useState('TOURIST_VISA');
  const [paymentCategory, setPaymentCategory] = useState('');
  const [orderDestination, setOrderDestination] = useState('United Arab Emirates');
  const [airTicket, setAirTicket] = useState<AirTicketDraft>(EMPTY_AIR_TICKET);
  const [airTicketLookup, setAirTicketLookup] = useState<AirTicketLookupState>({
    loading: false,
    configured: false,
    price: null,
    message: null,
  });
  const [employees, setEmployees] = useState<EmployeeSelectOption[]>([]);
  const [pricingCommission, setPricingCommission] =
    useState<PricingCommissionValue>(EMPTY_PRICING_COMMISSION);
  const [additionalCurrency, setAdditionalCurrency] =
    useState<AdditionalCurrencyValue>(DEFAULT_ADDITIONAL_CURRENCY);

  // Step 3: Applicants & 2MB Docs
  const [primaryRelationship, setPrimaryRelationship] = useState('Self');
  const [primaryCustomRel, setPrimaryCustomRel] = useState('');
  const [primaryDocs, setPrimaryDocs] = useState<Record<string, UploadedDocItem>>({});
  const [primaryCustomDocs, setPrimaryCustomDocs] = useState<CustomDocItem[]>([]);
  const [extraApplicants, setExtraApplicants] = useState<DraftApplicant[]>([]);
  const [activeApplicantTab, setActiveApplicantTab] = useState(0);
  const [customDocNameMap, setCustomDocNameMap] = useState<Record<string, string>>({});

  const [submitting, setSubmitting] = useState(false);
  const submitLockRef = useRef(false);
  const [confirmedRegistration, setConfirmedRegistration] = useState<{
    customerId: string;
    customerCode: string;
    fullName?: string;
    orderCode?: string | null;
    attachmentWarnings?: string[];
  } | null>(() => null);

  // Restore Thank You confirmation screen on page refresh without re-submitting.
  useEffect(() => {
    const doneFlag = searchParams.get('completed');
    const code = searchParams.get('customerCode');
    const cid = searchParams.get('customerId');
    if (doneFlag === '1' && code) {
      setConfirmedRegistration((prev) =>
        prev ?? {
          customerId: cid ?? '',
          customerCode: code,
        },
      );
    }
  }, [searchParams]);
  const [authNeeded, setAuthNeeded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [duplicateMatches, setDuplicateMatches] = useState<CustomerSearchHit[]>(
    [],
  );
  const alertRef = useRef<HTMLDivElement | null>(null);

  const scrollToAlert = () => {
    setTimeout(() => {
      alertRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
  };

  const formatApiError = (payload: any, fallback: string) => {
    const raw = payload?.message;
    if (Array.isArray(raw)) return raw.join(', ');
    if (typeof raw === 'string' && raw.trim()) return raw;
    return fallback;
  };

  const fullName = useMemo(
    () => `${firstName.trim()} ${lastName.trim()}`.trim(),
    [firstName, lastName],
  );

  useEffect(() => {
    const leadId = searchParams?.get('leadId');
    const full = (searchParams?.get('leadName') ?? '').trim();
    const leadPhone = (searchParams?.get('leadPhone') ?? '').replace(/\D/g, '');
    const leadWa = (searchParams?.get('leadWhatsapp') ?? '').replace(/\D/g, '');
    const leadEmail = (searchParams?.get('leadEmail') ?? '').trim();
    const leadProf = (searchParams?.get('leadProfession') ?? '').trim();
    const leadNat = (searchParams?.get('leadNationality') ?? '').trim();
    const leadService = (searchParams?.get('leadService') ?? '').trim();
    if (!leadId && !full && !leadPhone) return;
    if (leadId) setConvertingLeadId(leadId);
    if (full) {
      const parts = full.split(/\s+/);
      setFirstName(parts[0] ?? '');
      setLastName(parts.slice(1).join(' '));
    }
    if (leadPhone) setPhone(leadPhone);
    if (leadWa && leadWa !== leadPhone) {
      setWhatsappSame(false);
      setWhatsappNumber(leadWa);
    }
    if (leadEmail) setEmail(leadEmail);
    if (leadProf) setProfession(leadProf);
    if (leadNat) setNationality(leadNat);
    if (leadService) {
      const normalized = leadService.toUpperCase().replace(/[^A-Z0-9]+/g, '_');
      setOrderCategory(normalized);
    }

    if (leadId) {
      let active = true;
      fetch(`${API_BASE}/operations/leads/${leadId}`, { credentials: 'include' })
        .then((r) => (r.ok ? r.json() : null))
        .then(async (lead) => {
          if (!active || !lead) return;
          if (!full && lead.fullName) {
            const parts = String(lead.fullName).trim().split(/\s+/);
            setFirstName(parts[0] ?? '');
            setLastName(parts.slice(1).join(' '));
          }
          if (!leadPhone && lead.phone) {
            setPhone(String(lead.phone).replace(/\D/g, ''));
          }
          if (lead.whatsappNumber && lead.whatsappNumber !== lead.phone) {
            setWhatsappSame(false);
            setWhatsappNumber(String(lead.whatsappNumber).replace(/\D/g, ''));
          }
          if (!leadEmail && lead.email) setEmail(String(lead.email));
          if (!leadProf && lead.profession) setProfession(String(lead.profession));
          if (!leadNat && lead.nationality) setNationality(String(lead.nationality));
          if (Array.isArray(lead.documents)) {
            setConvertingLeadFiles(lead.documents);
          }
          if (lead.photoUrl) {
            const apiOrigin = API_BASE.replace(/\/api\/v1\/?$/, '');
            const photoRes = await fetch(
              lead.photoUrl.startsWith('http')
                ? lead.photoUrl
                : `${apiOrigin}${lead.photoUrl}`,
              { credentials: 'include' },
            );
            if (photoRes.ok) {
              const blob = await photoRes.blob();
              const reader = new FileReader();
              reader.onload = () => {
                if (active && typeof reader.result === 'string') {
                  setPhotoDataUrl(reader.result);
                }
              };
              reader.readAsDataURL(blob);
            }
          }
        })
        .catch(() => {});
      return () => {
        active = false;
      };
    }
  }, [searchParams]);

  const prevOrderCategoryRef = useRef(orderCategory);

  // Keep Air Ticket price automatically synced into Service Pricing below
  useEffect(() => {
    const prevCat = prevOrderCategoryRef.current;
    prevOrderCategoryRef.current = orderCategory;
    if (orderCategory !== 'AIR_TICKET') {
      if (prevCat === 'AIR_TICKET') {
        setPricingCommission((prev) => ({
          ...prev,
          regularPrice: '',
          sellingPrice: '',
        }));
      }
      return;
    }
    if (airTicketLookup.configured && airTicketLookup.price !== null) {
      const unitPrice = airTicketLookup.price;
      setPricingCommission((prev) => {
        const disc = Number(prev.discount || 0) || 0;
        const nextReg = String(unitPrice);
        const nextSell = String(Math.max(0, unitPrice - disc));
        if (prev.regularPrice === nextReg && prev.sellingPrice === nextSell) {
          return prev;
        }
        return {
          ...prev,
          regularPrice: nextReg,
          sellingPrice: nextSell,
        };
      });
    } else if (!airTicketLookup.loading) {
      setPricingCommission((prev) => {
        if (prev.regularPrice === '' && prev.sellingPrice === '') return prev;
        return {
          ...prev,
          regularPrice: '',
          sellingPrice: '',
        };
      });
    }
  }, [
    orderCategory,
    airTicketLookup.configured,
    airTicketLookup.price,
    airTicketLookup.loading,
  ]);

  const prevExistingCategoryRef = useRef(existingCategory);
  useEffect(() => {
    if (entryMode !== 'EXISTING') return;
    const prevCat = prevExistingCategoryRef.current;
    prevExistingCategoryRef.current = existingCategory;
    if (existingCategory !== 'AIR_TICKET') {
      if (prevCat === 'AIR_TICKET') {
        setPricingCommission((prev) => ({
          ...prev,
          regularPrice: '',
          sellingPrice: '',
        }));
      }
      return;
    }
    if (existingAirTicketLookup.configured && existingAirTicketLookup.price !== null) {
      const unitPrice = existingAirTicketLookup.price;
      setPricingCommission((prev) => {
        const disc = Number(prev.discount || 0) || 0;
        const nextReg = String(unitPrice);
        const nextSell = String(Math.max(0, unitPrice - disc));
        if (prev.regularPrice === nextReg && prev.sellingPrice === nextSell) {
          return prev;
        }
        return {
          ...prev,
          regularPrice: nextReg,
          sellingPrice: nextSell,
        };
      });
    } else if (!existingAirTicketLookup.loading) {
      setPricingCommission((prev) => {
        if (prev.regularPrice === '' && prev.sellingPrice === '') return prev;
        return {
          ...prev,
          regularPrice: '',
          sellingPrice: '',
        };
      });
    }
  }, [
    entryMode,
    existingCategory,
    existingAirTicketLookup.configured,
    existingAirTicketLookup.price,
    existingAirTicketLookup.loading,
  ]);

  const primaryDialCode = findCountryByCode(mobileCountryIso)?.dialCode ?? '+880';
  const whatsappCountryCode = findCountryByCode(whatsappCountryIso)?.dialCode ?? '+880';
  const emergencyCountryCode = findCountryByCode(emergencyCountryIso)?.dialCode ?? '+880';

  useEffect(() => {
    if (categories.length === 0) return;
    if (!categories.some((c) => c.code === existingCategory)) {
      setExistingCategory(categories[0].code);
    }
    if (!categories.some((c) => c.code === orderCategory)) {
      setOrderCategory(categories[0].code);
    }
  }, [categories, existingCategory, orderCategory]);

  useEffect(() => {
    Promise.all([
      fetch(`${API_BASE}/config-center/categories`, { credentials: 'include' }),
      fetch(`${API_BASE}/operations/relationships`, { credentials: 'include' }),
      fetch(`${API_BASE}/employees/assignable`, { credentials: 'include' }),
      fetch(`${API_BASE}/organization/branches`, { credentials: 'include' }),
      fetch(`${API_BASE}/organization/branches/public`),
    ])
      .then(async ([catR, relR, empR, brR, pubBrR]) => {
        if (catR.status === 401 || relR.status === 401 || empR.status === 401) {
          setAuthNeeded(true);
        } else {
          setAuthNeeded(false);
        }
        if (catR.ok) {
          const cats: ConfigCategory[] = await catR.json();
          setCategories(cats.filter((c) => c.isEnabled));
        }
        if (relR.ok) {
          setRelationships(await relR.json());
        }
        let loadedEmps: Array<EmployeeSelectOption & { userId?: string; branchId?: string }> = [];
        if (empR.ok) {
          loadedEmps = await empR.json();
          setEmployees(loadedEmps);
          const selfEmp = ctx?.userId
            ? loadedEmps.find((e) => e.userId === ctx.userId)
            : undefined;
          if (selfEmp) {
            setPricingCommission((prev) =>
              prev.assignedEmployeeId ? prev : { ...prev, assignedEmployeeId: selfEmp.id },
            );
          }
        }
        let rawBranches: BranchOptionItem[] = [];
        if (brR.ok) {
          rawBranches = await brR.json();
        } else if (pubBrR.ok) {
          rawBranches = await pubBrR.json();
        }
        const activeBranches = rawBranches.filter((b) => b.isActive !== false);
        setBranches(activeBranches);

        if (activeBranches.length > 0) {
          const staffEmp = ctx?.userId
            ? loadedEmps.find((e) => e.userId === ctx.userId)
            : undefined;
          const permBranchId = ctx?.permissions?.find((p) => p.branchId)?.branchId;
          const staffBranchId = staffEmp?.branchId || permBranchId || '';
          const matched = activeBranches.find((b) => b.id === staffBranchId);
          if (matched) {
            setAssignedBranchId(matched.id);
            setBranchAutoDetected(true);
          } else {
            setAssignedBranchId((prev) => prev || activeBranches[0].id);
          }
        }
      })
      .catch(() => {});
  }, [ctx?.userId, ctx?.permissions]);

  const selectedBranch = useMemo(
    () => branches.find((b) => b.id === assignedBranchId) ?? branches[0] ?? null,
    [branches, assignedBranchId],
  );

  // Authoritative Branch Country -> Client Country & International Phone Code sync
  const selectedBranchCountry = useMemo(
    () => findCountryByNameOrCode(selectedBranch?.country),
    [selectedBranch?.country],
  );
  const branchCountryMissing = Boolean(selectedBranch && !selectedBranchCountry);
  const syncedBranchIdRef = useRef<string>('');

  useEffect(() => {
    if (!selectedBranch || !selectedBranchCountry) return;
    if (syncedBranchIdRef.current === selectedBranch.id) return;
    syncedBranchIdRef.current = selectedBranch.id;
    setCountry(selectedBranchCountry.name);
    setMobileCountryIso(selectedBranchCountry.code);
    setEmergencyCountryIso(selectedBranchCountry.code);
    if (whatsappSame) {
      setWhatsappCountryIso(selectedBranchCountry.code);
    }
  }, [selectedBranch, selectedBranchCountry, whatsappSame]);

  const phoneMismatchWarning = useMemo(() => {
    if (!phone.trim() || !selectedBranchCountry) return null;
    const check = validatePhoneForCountry(phone, mobileCountryIso);
    return check.valid ? null : check.error ?? 'Entered phone number does not match the selected country code.';
  }, [phone, mobileCountryIso, selectedBranchCountry]);

  useEffect(() => {
    const lName = searchParams?.get('leadName');
    const lPhone = searchParams?.get('leadPhone');
    const lEmail = searchParams?.get('leadEmail');
    if (lName) {
      const parts = lName.trim().split(/\s+/);
      setFirstName(parts[0] ?? '');
      setLastName(parts.slice(1).join(' '));
    }
    if (lPhone) {
      setPhone(lPhone.replace(/^\+880/, '').trim());
    }
    if (lEmail) setEmail(lEmail);
  }, [searchParams]);

  useEffect(() => {
    if (whatsappSame) {
      setWhatsappCountryIso(mobileCountryIso);
      setWhatsappNumber(phone);
    }
  }, [whatsappSame, mobileCountryIso, phone]);

  useEffect(() => {
    if (entryMode !== 'EXISTING') return;
    const timer = setTimeout(async () => {
      setSearchingExisting(true);
      try {
        const res = await fetch(
          `${API_BASE}/operations/customers/dashboard?search=${encodeURIComponent(existingQuery)}&limit=8`,
          { credentials: 'include' },
        );
        if (res.ok) {
          const data = await res.json();
          setExistingResults(data.items ?? []);
        }
      } finally {
        setSearchingExisting(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [entryMode, existingQuery]);

  const handleApplicantCountChange = (count: number) => {
    const safe = Math.min(20, Math.max(2, count));
    setApplicantCount(safe);
    const neededExtras = safe - 1;
    setExtraApplicants((prev) => {
      if (prev.length === neededExtras) return prev;
      if (prev.length < neededExtras) {
        const additions = Array.from(
          { length: neededExtras - prev.length },
          (_, i) => emptyApplicant(i === 0 && prev.length === 0 ? 'Wife' : 'Other'),
        );
        return [...prev, ...additions];
      }
      return prev.slice(0, neededExtras);
    });
    if (activeApplicantTab >= safe) setActiveApplicantTab(safe - 1);
  };

  const activeRelationships = useMemo(() => {
    const active = relationships.filter((r) => r.isActive).map((r) => r.name);
    return active.length > 0
      ? active
      : [
          'Self',
          'Father',
          'Mother',
          'Husband',
          'Wife',
          'Son',
          'Daughter',
          'Brother',
          'Sister',
          'Other',
        ];
  }, [relationships]);

  const countryDocsList: ChecklistDocDef[] = useMemo(() => {
    const cat = categories.find((c) => c.code === orderCategory);
    if (cat) {
      return (cat.documentTemplates ?? []).filter((t) => {
        if (!t.isEnabled) return false;
        if (!t.country) return true;
        return orderDestination
          .toLowerCase()
          .includes(t.country.split('/')[0].trim().toLowerCase());
      });
    }
    return CORE_VISA_DOCS;
  }, [categories, orderCategory, orderDestination]);

  const totalUploadedDocsCount = useMemo(() => {
    const pCount = Object.keys(primaryDocs).length + primaryCustomDocs.length;
    const eCount =
      applicationMode === 'MULTIPLE'
        ? extraApplicants.reduce(
            (sum, a) => sum + Object.keys(a.docs).length + a.customDocs.length,
            0,
          )
        : 0;
    return pCount + eCount;
  }, [primaryDocs, primaryCustomDocs, applicationMode, extraApplicants]);

  const readFileUnder2Mb = (
    file: File | undefined,
    onRead: (dataUrl: string, fileName: string) => void,
  ) => {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setError(`"${file.name}" exceeds the 2 MB maximum file size limit.`);
      return;
    }
    setError(null);
    const reader = new FileReader();
    reader.onload = () => onRead(String(reader.result), file.name);
    reader.readAsDataURL(file);
  };

  const selectExistingCustomer = async (hit: CustomerSearchHit) => {
    const res = await fetch(`${API_BASE}/operations/customers/${hit.id}`, {
      credentials: 'include',
    });
    if (res.ok) {
      const ws = await res.json();
      setSelectedExisting(ws);
      if (ws.assignedBranchId && branches.some((b) => b.id === ws.assignedBranchId)) {
        setAssignedBranchId(ws.assignedBranchId);
        setBranchAutoDetected(false);
      }
      setExistingSelectedIds(
        ws.applicants?.length ? [ws.applicants[0].id] : [],
      );
    }
  };

  const uploadDocsForApplicant = async (
    orderId: string,
    applicantLabel: string,
    docsMap: Record<string, UploadedDocItem>,
    customList: CustomDocItem[],
    applicantId?: string,
  ): Promise<string[]> => {
    const failures: string[] = [];
    const allDocs = [
      ...Object.values(docsMap),
      ...customList.map((c) => ({
        docName: c.docName,
        fileName: c.fileName,
        dataUrl: c.dataUrl,
        maxSizeMb: c.maxMb,
      })),
    ];
    for (const d of allDocs) {
      try {
        const res = await fetch(`${API_BASE}/operations/cases/${orderId}/documents`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            documentType: `${applicantLabel} — ${d.docName}`.slice(0, 200),
            fileName: d.fileName,
            dataUrl: d.dataUrl,
            ...(d.maxSizeMb ? { maxSizeMb: d.maxSizeMb } : {}),
            ...(applicantId ? { applicantId } : {}),
          }),
        });
        if (!res.ok) {
          const errPayload = await res.json().catch(() => ({}));
          failures.push(`${d.docName}: ${formatApiError(errPayload, `HTTP ${res.status}`)}`);
        }
      } catch (err) {
        failures.push(
          `${d.docName}: ${err instanceof Error ? err.message : 'Network upload error'}`,
        );
      }
    }
    return failures;
  };

  const handleNext = () => {
    setError(null);
    if (step === 1) {
      if (!firstName.trim() || !lastName.trim()) {
        setError('First Name and Last Name are required.');
        return;
      }
      if (!/^[0-9+\-\s]{6,20}$/.test(phone.trim())) {
        setError('Please enter a valid primary phone number.');
        return;
      }
      if (!whatsappSame && !/^\d{6,20}$/.test(whatsappNumber.replace(/\D/g, ''))) {
        setError('Please enter a valid WhatsApp number.');
        return;
      }
    }
    if (step === 2 && orderCategory === 'AIR_TICKET') {
      if (!airTicket.fromCountry || !airTicket.toCountry) {
        setError('Please select Departure and Arrival countries for Air Ticket.');
        return;
      }
      if (airTicket.fromCountry === airTicket.toCountry) {
        setError('Departure and Arrival countries cannot be the same.');
        return;
      }
      if (airTicket.ticketType === 'RETURN' && !airTicket.returnDate) {
        setError('Please select Return Date for Return Ticket.');
        return;
      }
      if (!airTicketLookup.configured || airTicketLookup.price === null || airTicketLookup.price <= 0) {
        setError(
          airTicketLookup.message ??
            `Air Ticket price is not configured for ${airTicket.fromCountry} → ${airTicket.toCountry}.`,
        );
        return;
      }
    }
    if (step === 2) {
      const currencyErr = validateAdditionalCurrencyClient(additionalCurrency);
      if (currencyErr) {
        setError(currencyErr);
        return;
      }
    }
    if (step === 3 && applicationMode === 'MULTIPLE') {
      for (let i = 0; i < extraApplicants.length; i++) {
        if (!extraApplicants[i].firstName.trim() || !extraApplicants[i].lastName.trim()) {
          setActiveApplicantTab(i + 1);
          setError(`Applicant ${String(i + 2).padStart(2, '0')} requires First Name and Last Name.`);
          return;
        }
      }
    }
    setStep((s) => Math.min(4, s + 1));
  };

  const resolvedTitle =
    title === '__CUSTOM__' ? customTitle.trim() || 'Mr.' : title;
  const resolvedGender =
    (gender === 'Other' || gender === '__CUSTOM__') && customGender.trim()
      ? customGender.trim()
      : gender === '__CUSTOM__'
        ? 'Other'
        : gender;
  const resolvedEmergencyRel =
    (emergencyRelation === 'Other' || emergencyRelation === '__CUSTOM__') &&
    emergencyCustomRelation.trim()
      ? emergencyCustomRelation.trim()
      : emergencyRelation === '__CUSTOM__'
        ? 'Other'
        : emergencyRelation;

  const handleFinalSubmit = async (forceCreate = false) => {
    // Prevent duplicate customer creation from rapid repeated clicks.
    if (submitLockRef.current) return;
    submitLockRef.current = true;
    setError(null);
    setSubmitting(true);
    try {
      const currencyErr = validateAdditionalCurrencyClient(additionalCurrency);
      if (currencyErr) {
        setError(currencyErr);
        scrollToAlert();
        return;
      }
      if (orderCategory === 'AIR_TICKET') {
        if (!airTicket.fromCountry || !airTicket.toCountry) {
          setError('Please select Departure and Arrival countries for Air Ticket.');
          setStep(2);
          return;
        }
        if (airTicket.ticketType === 'RETURN' && !airTicket.returnDate) {
          setError('Please select Return Date for Return Ticket.');
          setStep(2);
          return;
        }
        if (!airTicketLookup.configured || airTicketLookup.price === null || airTicketLookup.price <= 0) {
          setError(
            airTicketLookup.message ??
              `Air Ticket price is not configured for ${airTicket.fromCountry} → ${airTicket.toCountry}.`,
          );
          setStep(2);
          return;
        }
      }

      const resolvedPrimaryRel =
        (primaryRelationship === 'Other' || primaryRelationship === '__CUSTOM__') &&
        primaryCustomRel.trim()
          ? primaryCustomRel.trim()
          : primaryRelationship === '__CUSTOM__'
            ? 'Other'
            : primaryRelationship || 'Self';

      const applicantsPayload = [
        {
          title: resolvedTitle,
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          fullName,
          relationship: resolvedPrimaryRel,
          dateOfBirth: dateOfBirth || undefined,
          gender: resolvedGender,
          nationality,
          passportNumber: passportNumber.trim() || undefined,
          countryCode: primaryDialCode,
          phone: phone.trim(),
          email: email.trim() || undefined,
        },
        ...(applicationMode === 'MULTIPLE'
          ? extraApplicants.map((a) => ({
              title:
                a.title === '__CUSTOM__' ? a.customTitle.trim() || 'Mr.' : a.title,
              firstName: a.firstName.trim(),
              lastName: a.lastName.trim(),
              fullName: `${a.firstName.trim()} ${a.lastName.trim()}`.trim(),
              relationship:
                (a.relationship === 'Other' || a.relationship === '__CUSTOM__') &&
                a.customRelationship.trim()
                  ? a.customRelationship.trim()
                  : a.relationship === '__CUSTOM__'
                    ? 'Other'
                    : a.relationship,
              gender: a.gender,
              nationality,
              passportNumber: a.passportNumber.trim() || undefined,
            }))
          : []),
      ];

      const res = await fetch(`${API_BASE}/operations/customers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          customerType,
          title: resolvedTitle,
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          fullName,
          gender: resolvedGender,
          dateOfBirth: dateOfBirth || undefined,
          nationality: nationality.trim() || undefined,
          profession: profession.trim() || undefined,
          country: country.trim() || undefined,
          city: city.trim() || undefined,
          districtState: districtState.trim() || undefined,
          postalZipCode: postalZipCode.trim() || undefined,
          countryCode: primaryDialCode,
          phone: phone.replace(/\D/g, ''),
          whatsappSameAsMobile: whatsappSame,
          whatsappCountryCode,
          whatsappNumber: whatsappSame
            ? phone.replace(/\D/g, '')
            : whatsappNumber.replace(/\D/g, ''),
          email: email.trim() || undefined,
          passportNumber: passportNumber.trim() || undefined,
          emergencyContactName: emergencyName.trim() || undefined,
          emergencyContactPerson: emergencyPerson.trim() || undefined,
          emergencyCountryCode,
          emergencyContactPhone: emergencyPhone.trim() || undefined,
          emergencyContactRelation: resolvedEmergencyRel,
          presentAddress: presentAddress.trim() || undefined,
          permanentAddress: (
            permanentSameAsPresent ? presentAddress : permanentAddress
          ).trim() || undefined,
          assignedBranchId: assignedBranchId || undefined,
          forceCreate,
          applicationMode,
          createOrder: true,
          orderCategory,
          paymentCategory: paymentCategory.trim() || undefined,
          orderDestination:
            orderCategory === 'AIR_TICKET'
              ? `${airTicket.fromCountry} → ${airTicket.toCountry}`
              : orderDestination.trim() || undefined,
          airTicket:
            orderCategory === 'AIR_TICKET'
              ? {
                  fromCountry: airTicket.fromCountry,
                  toCountry: airTicket.toCountry,
                  ticketType: airTicket.ticketType,
                  departureDate: airTicket.departureDate || undefined,
                  returnDate:
                    airTicket.ticketType === 'RETURN'
                      ? airTicket.returnDate || undefined
                      : undefined,
                  flightInfo: airTicket.flightInfo.trim() || undefined,
                }
              : undefined,
          regularPrice:
            orderCategory === 'AIR_TICKET' && airTicketLookup.price !== null
              ? String(airTicketLookup.price)
              : pricingCommission.regularPrice || '0',
          discount: pricingCommission.discount || '0',
          sellingPrice:
            orderCategory === 'AIR_TICKET' && airTicketLookup.price !== null
              ? String(Math.max(0, airTicketLookup.price - Number(pricingCommission.discount || 0)))
              : pricingCommission.sellingPrice || '0',
          advancePayment: pricingCommission.advancePayment || '0',
          supplierCost: pricingCommission.supplierCost || '0',
          assignedEmployeeId: pricingCommission.assignedEmployeeId || undefined,
          commissionType: pricingCommission.commissionType,
          commissionValue: pricingCommission.commissionValue || undefined,
          showBdt: additionalCurrency.showBdt,
          showAdditionalCurrency: additionalCurrency.showAdditionalCurrency,
          additionalCurrencyCode: additionalCurrency.additionalCurrencyCode || null,
          additionalCurrencyAmount: additionalCurrency.additionalCurrencyAmount || null,
          applicants: applicantsPayload,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        if (res.status === 401) setAuthNeeded(true);
        setError(formatApiError(data, `Failed to register customer (HTTP ${res.status}).`));
        scrollToAlert();
        return;
      }

      if ((data.requiresReview || data.deduplicated) && data.duplicates?.length > 0) {
        setDuplicateMatches(data.duplicates);
        scrollToAlert();
        return;
      }

      const createdId = data.customer?.id;
      const createdCode = data.customer?.customerCode;
      const uploadErrors: string[] = [];
      if (convertingLeadId && createdId) {
        try {
          const leadRes = await fetch(`${API_BASE}/operations/leads/${convertingLeadId}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ stage: 'WON', customerId: createdId }),
          });
          if (!leadRes.ok) {
            const lErr = await leadRes.json().catch(() => ({}));
            uploadErrors.push(
              `Lead Conversion Link: ${formatApiError(lErr, `HTTP ${leadRes.status}`)}`,
            );
          }
        } catch {
          uploadErrors.push('Lead Conversion Link: Network error while linking lead.');
        }
      }
      const orderId = data.order?.id;
      const orderCode = data.order?.orderCode ?? null;
      const createdApplicants: Array<{ id: string }> = data.applicants ?? [];

      if (!createdId || !createdCode) {
        setError(
          'Customer record was not confirmed by the server. Please check the CRM list before trying again.',
        );
        scrollToAlert();
        return;
      }

      if (createdId && photoDataUrl && canCapturePhoto) {
        const photoRes = await fetch(`${API_BASE}/operations/customers/${createdId}/photo`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ dataUrl: photoDataUrl }),
        });
        if (!photoRes.ok) {
          const pErr = await photoRes.json().catch(() => ({}));
          uploadErrors.push(`Photo: ${formatApiError(pErr, `HTTP ${photoRes.status}`)}`);
        }
      }

      if (orderId) {
        const primaryFailures = await uploadDocsForApplicant(
          orderId,
          `Applicant 01 (${fullName})`,
          primaryDocs,
          primaryCustomDocs,
          createdApplicants[0]?.id,
        );
        uploadErrors.push(...primaryFailures);
        if (applicationMode === 'MULTIPLE') {
          for (let i = 0; i < extraApplicants.length; i++) {
            const ap = extraApplicants[i];
            const apName = `${ap.firstName.trim()} ${ap.lastName.trim()}`.trim();
            const apFailures = await uploadDocsForApplicant(
              orderId,
              `Applicant ${String(i + 2).padStart(2, '0')} (${apName} - ${ap.relationship})`,
              ap.docs,
              ap.customDocs,
              createdApplicants[i + 1]?.id,
            );
            uploadErrors.push(...apFailures);
          }
        }
      }

      // Always show the Thank You screen once the customer record is saved in the DB,
      // even if a non-critical attachment upload had a warning (prevents duplicate re-registration).
      setConfirmedRegistration({
        customerId: createdId,
        customerCode: createdCode,
        fullName: data.customer?.fullName ?? fullName,
        orderCode,
        attachmentWarnings: uploadErrors.length > 0 ? uploadErrors : undefined,
      });
      if (typeof window !== 'undefined') {
        const params = new URLSearchParams();
        params.set('completed', '1');
        params.set('customerCode', createdCode);
        params.set('customerId', createdId);
        window.history.replaceState(null, '', `/crm/new?${params.toString()}`);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? `Submission failed: ${err.message}`
          : 'Network error while saving customer registration.',
      );
      scrollToAlert();
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  const handleSubmitExistingOrder = async () => {
    if (!selectedExisting) return;
    setError(null);
    const currencyErr = validateAdditionalCurrencyClient(additionalCurrency);
    if (currencyErr) {
      setError(currencyErr);
      scrollToAlert();
      return;
    }
    if (existingCategory === 'AIR_TICKET') {
      if (!existingAirTicket.fromCountry || !existingAirTicket.toCountry) {
        setError('Please select both Departure and Arrival countries for Air Ticket.');
        scrollToAlert();
        return;
      }
      if (existingAirTicket.fromCountry === existingAirTicket.toCountry) {
        setError('Departure and Arrival countries cannot be the same.');
        scrollToAlert();
        return;
      }
      if (existingAirTicket.ticketType === 'RETURN' && !existingAirTicket.returnDate) {
        setError('Please select Return Date for Return Ticket.');
        scrollToAlert();
        return;
      }
      if (
        !existingAirTicketLookup.configured ||
        existingAirTicketLookup.price === null ||
        existingAirTicketLookup.price <= 0
      ) {
        setError(
          existingAirTicketLookup.message ??
            `Air Ticket price is not configured for ${existingAirTicket.fromCountry} → ${existingAirTicket.toCountry}.`,
        );
        scrollToAlert();
        return;
      }
    }
    setSubmitting(true);
    try {
      const caseRes = await fetch(`${API_BASE}/operations/cases`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          customerId: selectedExisting.id,
          branchId: assignedBranchId || undefined,
          category: existingCategory,
          paymentCategory: existingPaymentCategory.trim() || undefined,
          applicationType:
            existingAppMode === 'MULTIPLE' || existingSelectedIds.length > 1
              ? 'MULTIPLE'
              : 'SINGLE',
          destination:
            existingCategory === 'AIR_TICKET'
              ? `${existingAirTicket.fromCountry} → ${existingAirTicket.toCountry}`
              : existingDestination.trim() || undefined,
          airTicket:
            existingCategory === 'AIR_TICKET'
              ? {
                  fromCountry: existingAirTicket.fromCountry,
                  toCountry: existingAirTicket.toCountry,
                  ticketType: existingAirTicket.ticketType,
                  departureDate: existingAirTicket.departureDate || undefined,
                  returnDate:
                    existingAirTicket.ticketType === 'RETURN'
                      ? existingAirTicket.returnDate || undefined
                      : undefined,
                  flightInfo: existingAirTicket.flightInfo.trim() || undefined,
                }
              : undefined,
          details:
            existingCategory === 'AIR_TICKET'
              ? {
                  airTicket: {
                    fromCountry: existingAirTicket.fromCountry,
                    toCountry: existingAirTicket.toCountry,
                    ticketType: existingAirTicket.ticketType,
                    departureDate: existingAirTicket.departureDate || undefined,
                    returnDate:
                      existingAirTicket.ticketType === 'RETURN'
                        ? existingAirTicket.returnDate || undefined
                        : undefined,
                    flightInfo: existingAirTicket.flightInfo.trim() || undefined,
                  },
                }
              : undefined,
          regularPrice:
            existingCategory === 'AIR_TICKET' && existingAirTicketLookup.price !== null
              ? String(existingAirTicketLookup.price)
              : pricingCommission.regularPrice || '0',
          discount: pricingCommission.discount || '0',
          sellingPrice:
            existingCategory === 'AIR_TICKET' && existingAirTicketLookup.price !== null
              ? String(
                  Math.max(
                    0,
                    existingAirTicketLookup.price - Number(pricingCommission.discount || 0),
                  ),
                )
              : pricingCommission.sellingPrice || '0',
          advancePayment: pricingCommission.advancePayment || '0',
          supplierCost: pricingCommission.supplierCost || '0',
          assignedEmployeeId: pricingCommission.assignedEmployeeId || undefined,
          commissionType: pricingCommission.commissionType,
          commissionValue: pricingCommission.commissionValue || undefined,
          showBdt: additionalCurrency.showBdt,
          showAdditionalCurrency: additionalCurrency.showAdditionalCurrency,
          additionalCurrencyCode: additionalCurrency.additionalCurrencyCode || null,
          additionalCurrencyAmount: additionalCurrency.additionalCurrencyAmount || null,
          applicantIds: existingSelectedIds,
        }),
      });
      if (!caseRes.ok) {
        const err = await caseRes.json().catch(() => ({}));
        if (caseRes.status === 401) setAuthNeeded(true);
        setError(formatApiError(err, 'Failed to create application.'));
        scrollToAlert();
        return;
      }
      if (convertingLeadId) {
        await fetch(`${API_BASE}/operations/leads/${convertingLeadId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ stage: 'WON', customerId: selectedExisting.id }),
        }).catch(() => {});
      }
      router.push(`/crm/${selectedExisting.id}`);
    } catch (err) {
      setError(
        err instanceof Error
          ? `Submission failed: ${err.message}`
          : 'Network error while creating application.',
      );
      scrollToAlert();
    } finally {
      setSubmitting(false);
    }
  };

  if (confirmedRegistration) {
    return (
      <AppShell title="Registration Complete">
        <div className="mx-auto max-w-2xl rounded-2xl border border-emerald-200 bg-white p-6 text-center shadow-sm sm:p-10">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
            <CheckCircle2 className="h-9 w-9" />
          </div>
          <h1 className="mt-5 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            Thank You!
          </h1>
          <p className="mt-2 text-sm text-slate-600 sm:text-base">
            Your registration has been completed successfully.
          </p>

          <div className="mx-auto mt-6 max-w-md rounded-2xl border border-emerald-200 bg-emerald-50/70 px-5 py-4">
            <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
              Customer ID
            </div>
            <div className="mt-1 break-all font-mono text-xl font-extrabold tracking-wide text-slate-900 sm:text-2xl">
              {confirmedRegistration.customerCode}
            </div>
            {confirmedRegistration.fullName ? (
              <div className="mt-1 text-xs font-medium text-slate-600">
                {confirmedRegistration.fullName}
              </div>
            ) : null}
            {confirmedRegistration.orderCode ? (
              <div className="mt-1 text-[11px] font-semibold text-slate-500">
                Order: <span className="font-mono">{confirmedRegistration.orderCode}</span>
              </div>
            ) : null}
          </div>

          <p className="mt-4 text-xs font-medium text-slate-500 sm:text-sm">
            Your information has been successfully saved.
          </p>

          {confirmedRegistration.attachmentWarnings &&
            confirmedRegistration.attachmentWarnings.length > 0 && (
              <div className="mx-auto mt-5 max-w-lg rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-left text-xs text-amber-900">
                <div className="flex items-center gap-1.5 font-bold">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  Some attachments need to be re-uploaded from the client profile:
                </div>
                <p className="mt-1 break-words">
                  {confirmedRegistration.attachmentWarnings.join(' • ')}
                </p>
              </div>
            )}

          <div className="mt-8 flex flex-col justify-center gap-2.5 sm:flex-row">
            {confirmedRegistration.customerId ? (
              <Button
                type="button"
                onClick={() => router.push(`/crm/${confirmedRegistration.customerId}`)}
                className="w-full bg-[#E2136E] text-white hover:bg-[#c8105f] sm:w-auto"
              >
                View Client Profile
              </Button>
            ) : null}
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setConfirmedRegistration(null);
                setStep(1);
                setError(null);
                setDuplicateMatches([]);
                window.history.replaceState(null, '', '/crm/new');
              }}
              className="w-full border-slate-300 bg-white text-slate-800 hover:bg-slate-50 sm:w-auto"
            >
              Register Another Client
            </Button>
            <Link
              href="/crm"
              className="inline-flex h-10 w-full items-center justify-center rounded-md border border-slate-200 bg-slate-50 px-4 text-xs font-semibold text-slate-700 hover:bg-slate-100 sm:w-auto"
            >
              Back to Customer CRM
            </Link>
          </div>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell title="Customer & Applicant Registration">
      <div className="mx-auto max-w-5xl rounded-2xl border border-slate-200 bg-white shadow-sm">
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-6 py-5 sm:px-10">
          <div>
            <Link
              href="/crm"
              className="mb-1.5 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-[#E2136E]"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Back to Customer CRM
            </Link>
            <h1 className="text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
              New Client Registration
            </h1>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setEntryMode('NEW')}
              className={`inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-xl border px-3.5 text-xs font-semibold transition sm:px-4 ${
                entryMode === 'NEW'
                  ? 'border-[#E2136E] bg-[#E2136E] text-white shadow-xs'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <UserPlus className="h-4 w-4 shrink-0" /> New Customer
            </button>
            <button
              type="button"
              onClick={() => setEntryMode('EXISTING')}
              className={`inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-xl border px-3.5 text-xs font-semibold transition sm:px-4 ${
                entryMode === 'EXISTING'
                  ? 'border-[#E2136E] bg-[#E2136E] text-white shadow-xs'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <UserCheck className="h-4 w-4 shrink-0" /> Existing Customer
            </button>
          </div>
        </div>

        {/* Apple-Level Registration Branch Selector & Live Identification Bar */}
        {branches.length > 0 && (
          <div className="border-b border-slate-200/80 bg-gradient-to-r from-pink-50/50 via-white to-slate-50/70 px-6 py-4 sm:px-10">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#E2136E]/10 text-[#E2136E]">
                  <Building2 className="h-4 w-4" />
                </span>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
                      Client Registration Branch *
                    </span>
                    {selectedBranch && (
                      <span className="rounded-md bg-[#E2136E] px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                        {selectedBranch.code}
                      </span>
                    )}
                    {branchAutoDetected && (
                      <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 ring-1 ring-emerald-200">
                        Auto-Selected Your Branch
                      </span>
                    )}
                  </div>
                  {selectedBranch && (
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-600">
                      <span className="inline-flex items-center gap-1 font-medium">
                        <MapPin className="h-3 w-3 text-[#E2136E]" />
                        {selectedBranch.address} ({selectedBranch.city})
                      </span>
                      {selectedBranchCountry && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-slate-700 ring-1 ring-slate-200">
                          <span>{selectedBranchCountry.flag}</span>
                          <span>{selectedBranchCountry.name}</span>
                          <span className="font-mono text-[#E2136E]">{selectedBranchCountry.dialCode}</span>
                        </span>
                      )}
                      {selectedBranch.customization?.customInvoicePrefix && (
                        <span className="font-mono text-[10px] font-bold text-slate-500">
                          • Invoice Prefix: {selectedBranch.customization.customInvoicePrefix}
                        </span>
                      )}
                    </p>
                  )}
                  {branchCountryMissing && (
                    <p className="mt-1.5 flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-900">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                      This branch does not have a valid country configured. Please set the branch country in Organization → Branches for automatic country &amp; phone code sync.
                    </p>
                  )}
                  {phoneMismatchWarning && (
                    <p className="mt-1.5 flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      {phoneMismatchWarning}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {branches.length <= 4 ? (
                  branches.map((b) => {
                    const active = b.id === (selectedBranch?.id ?? assignedBranchId);
                    return (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => {
                          setAssignedBranchId(b.id);
                          setBranchAutoDetected(false);
                        }}
                        className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition ${
                          active
                            ? 'border-[#E2136E] bg-[#E2136E] text-white shadow-xs'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-[#E2136E]/40 hover:bg-pink-50/40'
                        }`}
                      >
                        <Building2 className="h-3.5 w-3.5 shrink-0" />
                        <span className="text-left leading-snug">{b.name}</span>
                        <span
                          className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] ${
                            active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {b.code}
                        </span>
                      </button>
                    );
                  })
                ) : (
                  <select
                    aria-label="Client Registration Branch"
                    value={selectedBranch?.id ?? assignedBranchId}
                    onChange={(e) => {
                      setAssignedBranchId(e.target.value);
                      setBranchAutoDetected(false);
                    }}
                    className={`${selectCls} min-w-[260px] font-semibold`}
                  >
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} ({b.code}) — {b.city}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Stepper (Exact Onboarding Design + Mobile Step Pill) */}
        {entryMode === 'NEW' && (
          <div className="border-b border-slate-100 bg-slate-50/40 px-6 py-5 sm:px-10 sm:py-6">
            <Stepper value={step} onValueChange={setStep}>
              {wizardSteps.map((s, idx) => (
                <StepperItem key={s.title} step={idx + 1}>
                  <StepperTrigger
                    disabled={idx + 1 > step}
                    onClick={() => {
                      if (idx + 1 <= step) setStep(idx + 1);
                    }}
                  >
                    <StepperIndicator />
                    <div>
                      <StepperTitle>{s.title}</StepperTitle>
                    </div>
                  </StepperTrigger>
                  <StepperSeparator />
                </StepperItem>
              ))}
            </Stepper>
            <div className="mt-3 flex items-center justify-center sm:hidden">
              <span className="rounded-full bg-pink-50 px-3 py-1 text-xs font-bold text-[#E2136E] ring-1 ring-[#E2136E]/15">
                Step {step} of 4 — {wizardSteps[step - 1]?.title}
              </span>
            </div>
          </div>
        )}

        <div ref={alertRef} className="px-6 py-8 sm:px-10">
          {authNeeded && (
            <div className="mb-6 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-900">
              <span className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                Please sign in first to save this registration.
              </span>
              <Link
                href="/login"
                target="_blank"
                className="rounded-lg bg-[#E2136E] px-3 py-1.5 text-white hover:bg-[#c8105f]"
              >
                Sign In Now
              </Link>
            </div>
          )}
          {error && (
            <div className="mb-6 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              {error}
            </div>
          )}

          {entryMode === 'EXISTING' ? (
            <div className="space-y-6">
              <div className="space-y-1.5">
                <Label className="text-slate-700">
                  Search Existing Customer (Name, Phone, Customer ID, or Order ID)
                </Label>
                <div className="relative">
                  <Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
                  <Input
                    value={existingQuery}
                    onChange={(e) => setExistingQuery(e.target.value)}
                    placeholder="e.g. FF-CUS-..., FF-ORD-..., 017..., or Name"
                    className={`${inputCls} pl-9`}
                  />
                </div>
              </div>

              {searchingExisting && (
                <p className="text-xs text-slate-500">Searching database...</p>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                {existingResults.map((hit) => (
                  <button
                    key={hit.id}
                    type="button"
                    onClick={() => selectExistingCustomer(hit)}
                    className={`rounded-xl border p-4 text-left transition ${
                      selectedExisting?.id === hit.id
                        ? 'border-[#E2136E] bg-pink-50/40 ring-2 ring-[#E2136E]/15'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs font-bold text-[#E2136E]">
                        {hit.customerCode}
                      </span>
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                        {hit.applicants?.length ?? 0} Applicants
                      </span>
                    </div>
                    <div className="mt-1 text-sm font-bold text-slate-900">
                      {hit.fullName}
                    </div>
                    <div className="text-xs text-slate-500">
                      {hit.countryCode} {hit.phone}
                    </div>
                  </button>
                ))}
              </div>

              {selectedExisting && (
                <div className="hide-input-placeholders space-y-4 rounded-2xl border border-emerald-200/80 bg-emerald-50/30 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">
                        {selectedExisting.fullName} ({selectedExisting.customerCode})
                      </h3>
                      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
                        <span>Phone: <strong>{selectedExisting.phone}</strong></span>
                        {selectedExisting.nationality && (
                          <span>Nationality: <strong>{selectedExisting.nationality}</strong></span>
                        )}
                        {selectedExisting.passportNumber && (
                          <span>Passport: <strong className="font-mono">{selectedExisting.passportNumber}</strong></span>
                        )}
                      </div>
                    </div>
                    <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">
                      Details Loaded
                    </span>
                  </div>

                  {selectedExisting.applicants && selectedExisting.applicants.length > 0 && (
                    <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3.5">
                      <div className="text-xs font-bold text-slate-700">
                        Saved Applicants (Auto-Loaded — select who is applying):
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {selectedExisting.applicants.map((ap) => {
                          const checked = existingSelectedIds.includes(ap.id);
                          return (
                            <label
                              key={ap.id}
                              className={`inline-flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                                checked
                                  ? 'border-[#E2136E] bg-pink-50/70 text-[#E2136E]'
                                  : 'border-slate-200 bg-slate-50 text-slate-700'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) => {
                                  setExistingSelectedIds((prev) =>
                                    e.target.checked
                                      ? [...prev, ap.id]
                                      : prev.filter((x) => x !== ap.id),
                                  );
                                }}
                                className="accent-[#E2136E]"
                              />
                              <span>{ap.fullName}</span>
                              <span className="rounded bg-white px-1.5 py-0.5 text-[10px] text-slate-500">
                                {ap.relationship}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="grid gap-3 sm:grid-cols-3">
                    <select
                      value={existingAppMode}
                      onChange={(e) =>
                        setExistingAppMode(e.target.value as 'SINGLE' | 'MULTIPLE')
                      }
                      className={selectCls}
                    >
                      <option value="SINGLE">Single-Person</option>
                      <option value="MULTIPLE">Multiple-Person</option>
                    </select>
                    <select
                      value={existingCategory}
                      onChange={(e) => setExistingCategory(e.target.value)}
                      className={selectCls}
                    >
                      {categories.length > 0 ? (
                        categories.map((c) => (
                          <option key={c.code} value={c.code}>
                            {c.name}
                          </option>
                        ))
                      ) : (
                        <>
                          <option value="TOURIST_VISA">Tourist Visa</option>
                          <option value="FAMILY_VISA">Family Visa</option>
                          <option value="INTERNATIONAL_STUDY">International Study</option>
                          <option value="AIR_TICKET">Air Ticket</option>
                          <option value="FOREIGN_MEDICAL">Foreign Medical</option>
                        </>
                      )}
                    </select>
                    {existingCategory !== 'AIR_TICKET' && (
                      <SearchableCountrySelect
                        value={existingDestination}
                        onChange={(name) => setExistingDestination(name)}
                        placeholder="Application Country"
                      />
                    )}
                  </div>
                  {existingCategory === 'AIR_TICKET' && (
                    <AirTicketServiceFields
                      value={existingAirTicket}
                      onChange={setExistingAirTicket}
                      onLookupChange={setExistingAirTicketLookup}
                    />
                  )}
                  <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4">
                    <Label htmlFor="existingPaymentCategory" className="mb-1.5 block text-xs font-bold text-slate-800">
                      Payment Category
                    </Label>
                    <Input
                      id="existingPaymentCategory"
                      value={existingPaymentCategory}
                      onChange={(e) => setExistingPaymentCategory(e.target.value)}
                      maxLength={200}
                      placeholder="e.g. Air Ticket, Student Visa, Tour & Tourist, International Student, Other Service"
                      className={inputCls}
                    />
                    <p className="mt-1 text-[11px] text-slate-500">
                      This text will appear directly on the customer&apos;s Invoice and Payment Receipt.
                    </p>
                  </div>
                  <PricingAndCommissionSection
                    value={pricingCommission}
                    onChange={setPricingCommission}
                    employees={employees}
                    lockRegularPrice={existingCategory === 'AIR_TICKET'}
                  />
                  <AdditionalCurrencyDisplaySection
                    value={additionalCurrency}
                    onChange={setAdditionalCurrency}
                    bdtPreviewAmount={Number(pricingCommission.sellingPrice) || 0}
                  />
                  <div className="flex justify-end">
                    <Button
                      type="button"
                      disabled={submitting}
                      onClick={handleSubmitExistingOrder}
                      className="bg-[#E2136E] text-white hover:bg-[#c8105f]"
                    >
                      {submitting ? 'Creating...' : 'Create Application for Existing Customer'}
                    </Button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="hide-input-placeholders">
            <AnimatePresence mode="wait">
              {step === 1 && (
                <motion.div
                  key="step1"
                  initial={{ opacity: 0, x: 16 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -16 }}
                  transition={{ duration: 0.2 }}
                  className="space-y-6"
                >
                  <div>
                    <h2 className="text-xl font-bold tracking-tight text-slate-900">
                      Client Information (Personal &amp; Contact)
                    </h2>
                    {convertingLeadId && (
                      <div className="mt-2 space-y-1.5 rounded-xl border border-pink-200 bg-pink-50/60 px-3.5 py-2.5 text-xs">
                        <div className="font-semibold text-[#E2136E]">
                          Converting Lead → Client: Personal details &amp; photo auto-filled. Review and continue to Service Information &amp; Pricing.
                        </div>
                        {convertingLeadFiles.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-700">
                            <span className="font-bold">Files to auto-transfer:</span>
                            {convertingLeadFiles.map((f) => (
                              <span
                                key={f.id}
                                className="rounded-md border border-pink-200 bg-white px-2 py-0.5 font-semibold"
                              >
                                {f.documentType} ({f.fileName})
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="space-y-1.5">
                      <Label className="text-slate-700">Title *</Label>
                      <select
                        value={title}
                        onChange={(e) => {
                          const v = e.target.value;
                          setTitle(v);
                          if (v === 'Mr.') setGender('Male');
                          else if (v === 'Ms.' || v === 'Mrs.' || v === 'Miss.')
                            setGender('Female');
                        }}
                        className={selectCls}
                      >
                        <option value="Mr.">Mr.</option>
                        <option value="Ms.">Ms.</option>
                        <option value="Mrs.">Mrs.</option>
                        <option value="Miss.">Miss.</option>
                        <option value="Dr.">Dr.</option>
                        <option value="__CUSTOM__">+ Custom Title...</option>
                      </select>
                      {title === '__CUSTOM__' && (
                        <Input
                          value={customTitle}
                          onChange={(e) => setCustomTitle(e.target.value)}
                          placeholder="Custom title (e.g. Prof., Engr.)..."
                          className="mt-1.5 h-9 border-[#E2136E]/60 bg-white text-xs focus-visible:ring-[#E2136E]"
                        />
                      )}
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-slate-700">First Name *</Label>
                      <Input
                        value={firstName}
                        onChange={(e) => setFirstName(e.target.value)}
                        placeholder="First Name"
                        className={inputCls}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-slate-700">Last Name *</Label>
                      <Input
                        value={lastName}
                        onChange={(e) => setLastName(e.target.value)}
                        placeholder="Last Name"
                        className={inputCls}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-slate-700">Full Name (Auto)</Label>
                      <Input
                        readOnly
                        value={fullName || 'Auto-generated'}
                        className="border-slate-200 bg-slate-50 font-semibold text-slate-700"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-slate-700">Gender</Label>
                      <select
                        value={gender}
                        onChange={(e) => setGender(e.target.value)}
                        className={selectCls}
                      >
                        <option value="Male">Male</option>
                        <option value="Female">Female</option>
                        <option value="Other">Other</option>
                        <option value="__CUSTOM__">+ Custom Gender...</option>
                      </select>
                      {(gender === 'Other' || gender === '__CUSTOM__') && (
                        <Input
                          value={customGender}
                          onChange={(e) => setCustomGender(e.target.value)}
                          placeholder="Specify custom gender (optional)..."
                          className="mt-1.5 h-9 border-[#E2136E]/60 bg-white text-xs focus-visible:ring-[#E2136E]"
                        />
                      )}
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-slate-700">Date of Birth</Label>
                      <PremiumDatePicker
                        value={dateOfBirth}
                        onChange={setDateOfBirth}
                        placeholder="Select Date of Birth"
                        maxYear={new Date().getFullYear()}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-slate-700">Nationality</Label>
                      <SearchableNationalitySelect
                        value={nationality}
                        onChange={setNationality}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-slate-700">Profession / Occupation</Label>
                      <ProfessionSelect
                        value={profession}
                        onChange={setProfession}
                        className={selectCls}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-slate-700">Passport Number</Label>
                      <Input
                        value={passportNumber}
                        onChange={(e) => setPassportNumber(e.target.value)}
                        placeholder="Optional"
                        className={inputCls}
                      />
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    <div className="space-y-1.5">
                      <Label className="text-slate-700">Primary Phone Number *</Label>
                      <CountryPhoneInput
                        countryCode={mobileCountryIso}
                        onCountryChange={(c) => setMobileCountryIso(c.code)}
                        value={phone}
                        onChange={setPhone}
                        required
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-slate-700">Same WhatsApp Number?</Label>
                      <div className="flex h-10 items-center gap-4 rounded-md border border-slate-300 px-3">
                        <label className="flex cursor-pointer items-center gap-1.5 text-sm font-medium">
                          <input
                            type="radio"
                            checked={whatsappSame}
                            onChange={() => setWhatsappSame(true)}
                          />
                          Yes
                        </label>
                        <label className="flex cursor-pointer items-center gap-1.5 text-sm font-medium">
                          <input
                            type="radio"
                            checked={!whatsappSame}
                            onChange={() => setWhatsappSame(false)}
                          />
                          No
                        </label>
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-slate-700">WhatsApp Number</Label>
                      <CountryPhoneInput
                        countryCode={whatsappCountryIso}
                        onCountryChange={(c) => setWhatsappCountryIso(c.code)}
                        value={whatsappNumber}
                        onChange={setWhatsappNumber}
                        disabled={whatsappSame}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-slate-700">Email Address</Label>
                      <Input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="customer@email.com"
                        className={inputCls}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-slate-700">Country</Label>
                      <SearchableCountrySelect
                        value={country}
                        onChange={(name) => setCountry(name)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-slate-700">City</Label>
                      <Input
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        placeholder="e.g. Dhaka"
                        className={inputCls}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-slate-700">District / State</Label>
                      <Input
                        value={districtState}
                        onChange={(e) => setDistrictState(e.target.value)}
                        placeholder="e.g. Dhaka Division"
                        className={inputCls}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-slate-700">Postal / ZIP Code</Label>
                      <Input
                        value={postalZipCode}
                        onChange={(e) => setPostalZipCode(e.target.value)}
                        placeholder="e.g. 1207"
                        className={inputCls}
                      />
                    </div>
                    <AddressPairFields
                      presentAddress={presentAddress}
                      onPresentAddressChange={setPresentAddress}
                      permanentAddress={permanentAddress}
                      onPermanentAddressChange={setPermanentAddress}
                      sameAsPresent={permanentSameAsPresent}
                      onSameAsPresentChange={setPermanentSameAsPresent}
                      inputClassName={inputCls}
                    />
                  </div>

                  <div className="grid gap-6 lg:grid-cols-2">
                    <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/50 p-4">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                        Emergency Contact
                      </h3>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <Input
                          value={emergencyPerson || emergencyName}
                          onChange={(e) => {
                            setEmergencyName(e.target.value);
                            setEmergencyPerson(e.target.value);
                          }}
                          placeholder="Contact Person Name"
                          className={inputCls}
                        />
                        <select
                          aria-label="Emergency Contact Relationship"
                          value={emergencyRelation}
                          onChange={(e) => setEmergencyRelation(e.target.value)}
                          className={selectCls}
                        >
                          {activeRelationships.map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                          <option value="__CUSTOM__">+ Custom Relationship...</option>
                        </select>
                        {(emergencyRelation === 'Other' ||
                          emergencyRelation === '__CUSTOM__') && (
                          <Input
                            value={emergencyCustomRelation}
                            onChange={(e) => setEmergencyCustomRelation(e.target.value)}
                            placeholder="Type custom relationship (e.g. Uncle, Friend)..."
                            className="h-10 border-[#E2136E]/60 bg-white text-xs focus-visible:ring-[#E2136E] sm:col-span-2"
                          />
                        )}
                        <div className="sm:col-span-2">
                          <CountryPhoneInput
                            countryCode={emergencyCountryIso}
                            onCountryChange={(c) => setEmergencyCountryIso(c.code)}
                            value={emergencyPhone}
                            onChange={setEmergencyPhone}
                          />
                        </div>
                      </div>
                    </div>

                    {canCapturePhoto && (
                      <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/50 p-4">
                        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                          Client Photo
                        </h3>
                        <CustomerPhotoCapture
                          currentPhotoUrl={photoDataUrl}
                          onPhotoChange={setPhotoDataUrl}
                          canEdit={true}
                        />
                      </div>
                    )}
                  </div>
                </motion.div>
              )}

              {step === 2 && (
                <motion.div
                  key="step2"
                  initial={{ opacity: 0, x: 16 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -16 }}
                  transition={{ duration: 0.2 }}
                  className="space-y-6"
                >
                  <div>
                    <h2 className="text-xl font-bold tracking-tight text-slate-900">
                      Service Information (Service, Pricing &amp; Payment)
                    </h2>
                  </div>

                  <div className="grid gap-6 sm:grid-cols-2">
                    <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/50 p-5">
                      <Label className="text-slate-700">Application Mode</Label>
                      <div className="grid grid-cols-2 gap-3">
                        <button
                          type="button"
                          onClick={() => setApplicationMode('SINGLE')}
                          className={`h-11 rounded-xl border text-xs font-bold transition ${
                            applicationMode === 'SINGLE'
                              ? 'border-[#E2136E] bg-[#E2136E] text-white'
                              : 'border-slate-300 bg-white text-slate-700'
                          }`}
                        >
                          Single Apply (1)
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setApplicationMode('MULTIPLE');
                            handleApplicantCountChange(
                              applicantCount < 2 ? 2 : applicantCount,
                            );
                          }}
                          className={`h-11 rounded-xl border text-xs font-bold transition ${
                            applicationMode === 'MULTIPLE'
                              ? 'border-[#E2136E] bg-[#E2136E] text-white'
                              : 'border-slate-300 bg-white text-slate-700'
                          }`}
                        >
                          Multiple Apply (2+)
                        </button>
                      </div>

                      {applicationMode === 'MULTIPLE' && (
                        <div className="space-y-2 pt-2">
                          <Label className="text-[#E2136E]">
                            Number of Applicants
                          </Label>
                          <ApplicantCountSelector
                            value={applicantCount}
                            onChange={handleApplicantCountChange}
                          />
                        </div>
                      )}
                    </div>

                    <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/50 p-5">
                      <div className="space-y-1.5">
                        <Label className="text-slate-700">Service Sector *</Label>
                        <select
                          value={orderCategory}
                          onChange={(e) => setOrderCategory(e.target.value)}
                          className={selectCls}
                        >
                          {(categories.length > 0
                            ? categories
                            : [
                                { code: 'TOURIST_VISA', name: 'Tourist Visa' },
                                { code: 'FAMILY_VISA', name: 'Family Visa' },
                                { code: 'INTERNATIONAL_STUDY', name: 'International Study' },
                                { code: 'AIR_TICKET', name: 'Air Ticket' },
                                { code: 'FOREIGN_MEDICAL', name: 'Foreign Medical' },
                              ]
                          ).map((cat) => (
                            <option key={cat.code} value={cat.code}>
                              {cat.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      {orderCategory !== 'AIR_TICKET' && (
                        <div className="space-y-1.5">
                          <Label className="text-slate-700">
                            Application Country
                          </Label>
                          <SearchableCountrySelect
                            value={orderDestination}
                            onChange={(name) => setOrderDestination(name)}
                            placeholder="Select Application Country"
                          />
                        </div>
                      )}
                    </div>
                  </div>

                  {orderCategory === 'AIR_TICKET' && (
                    <AirTicketServiceFields
                      value={airTicket}
                      onChange={setAirTicket}
                      onLookupChange={setAirTicketLookup}
                    />
                  )}

                  <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-5">
                    <Label htmlFor="paymentCategory" className="mb-1.5 block text-xs font-bold text-slate-800">
                      Payment Category
                    </Label>
                    <Input
                      id="paymentCategory"
                      value={paymentCategory}
                      onChange={(e) => setPaymentCategory(e.target.value)}
                      maxLength={200}
                      placeholder="e.g. Air Ticket, Student Visa, Tour & Tourist, International Student, Other Service"
                      className={inputCls}
                    />
                    <p className="mt-1.5 text-[11px] text-slate-500">
                      Specify what the client is paying for. This will be printed on the Invoice and Payment Receipt.
                    </p>
                  </div>

                  <PricingAndCommissionSection
                    value={pricingCommission}
                    onChange={setPricingCommission}
                    employees={employees}
                    lockRegularPrice={orderCategory === 'AIR_TICKET'}
                  />
                  <AdditionalCurrencyDisplaySection
                    value={additionalCurrency}
                    onChange={setAdditionalCurrency}
                    bdtPreviewAmount={Number(pricingCommission.sellingPrice) || 0}
                  />
                </motion.div>
              )}

              {step === 3 && (
                <motion.div
                  key="step3"
                  initial={{ opacity: 0, x: 16 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -16 }}
                  transition={{ duration: 0.2 }}
                  className="space-y-5"
                >
                  <div>
                    <h2 className="text-xl font-bold tracking-tight text-slate-900">
                      Applicants &amp; Documents
                    </h2>
                    <p className="text-xs text-slate-500">
                      Upload required files (max 2 MB each).
                    </p>
                  </div>

                  {applicationMode === 'MULTIPLE' && (
                    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                      <button
                        type="button"
                        onClick={() => setActiveApplicantTab(0)}
                        className={`rounded-lg px-3.5 py-2 text-xs font-bold transition ${
                          activeApplicantTab === 0
                            ? 'bg-[#E2136E] text-white'
                            : 'bg-white text-slate-700 border border-slate-200'
                        }`}
                      >
                        Applicant 01 ({fullName || 'Primary'})
                      </button>
                      {extraApplicants.map((ap, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setActiveApplicantTab(idx + 1)}
                          className={`rounded-lg px-3.5 py-2 text-xs font-bold transition ${
                            activeApplicantTab === idx + 1
                              ? 'bg-[#E2136E] text-white'
                              : 'bg-white text-slate-700 border border-slate-200'
                          }`}
                        >
                          Applicant {String(idx + 2).padStart(2, '0')} (
                          {ap.firstName.trim() || ap.relationship})
                        </button>
                      ))}
                    </div>
                  )}

                  {activeApplicantTab === 0 || applicationMode === 'SINGLE' ? (
                    <div className="rounded-xl border border-slate-200 bg-white p-5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                          <Users className="h-4 w-4 text-[#E2136E]" />
                          Applicant 01: {fullName || 'Primary Customer'}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-semibold text-slate-500">
                            Relationship:
                          </span>
                          <select
                            value={primaryRelationship}
                            onChange={(e) => setPrimaryRelationship(e.target.value)}
                            className="h-9 rounded-md border border-slate-300 bg-white px-3 text-xs font-semibold"
                          >
                            {activeRelationships.map((r) => (
                              <option key={r} value={r}>
                                {r}
                              </option>
                            ))}
                            <option value="__CUSTOM__">+ Custom Relationship...</option>
                          </select>
                          {(primaryRelationship === 'Other' ||
                            primaryRelationship === '__CUSTOM__') && (
                            <Input
                              value={primaryCustomRel}
                              onChange={(e) => setPrimaryCustomRel(e.target.value)}
                              placeholder="Type custom relationship..."
                              className="h-9 w-52 border-[#E2136E]/60 bg-white text-xs focus-visible:ring-[#E2136E]"
                            />
                          )}
                        </div>
                      </div>
                      <DocumentChecklistGrid
                        countryLabel={orderDestination}
                        docsList={countryDocsList}
                        uploadedMap={primaryDocs}
                        onUploadDoc={(docName, item) =>
                          setPrimaryDocs((prev) => ({ ...prev, [docName]: item }))
                        }
                        onRemoveDoc={(docName) =>
                          setPrimaryDocs((prev) => {
                            const copy = { ...prev };
                            delete copy[docName];
                            return copy;
                          })
                        }
                        customDocs={primaryCustomDocs}
                        onAddCustomDoc={(item) =>
                          setPrimaryCustomDocs((prev) => [...prev, item])
                        }
                        onRemoveCustomDoc={(id) =>
                          setPrimaryCustomDocs((prev) =>
                            prev.filter((item) => item.id !== id),
                          )
                        }
                        onError={(msg) => setError(msg || null)}
                      />
                    </div>
                  ) : (
                    (() => {
                      const idx = activeApplicantTab - 1;
                      const ap = extraApplicants[idx];
                      if (!ap) return null;
                      return (
                        <div className="rounded-xl border border-slate-200 bg-white p-5">
                          <div className="mb-4 flex items-center justify-between">
                            <span className="text-sm font-bold text-[#E2136E]">
                              Applicant {String(idx + 2).padStart(2, '0')}
                            </span>
                            {extraApplicants.length > 1 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setExtraApplicants((prev) =>
                                    prev.filter((_, i) => i !== idx),
                                  );
                                  setApplicantCount((c) => Math.max(2, c - 1));
                                  setActiveApplicantTab(Math.max(0, activeApplicantTab - 1));
                                }}
                                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold text-rose-600 hover:bg-rose-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" /> Remove
                              </button>
                            )}
                          </div>
                          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                            <select
                              value={ap.title}
                              onChange={(e) => {
                                const copy = [...extraApplicants];
                                copy[idx].title = e.target.value;
                                setExtraApplicants(copy);
                              }}
                              className={selectCls}
                            >
                              <option value="Mr.">Mr.</option>
                              <option value="Ms.">Ms.</option>
                              <option value="Mrs.">Mrs.</option>
                              <option value="Miss.">Miss.</option>
                              <option value="Dr.">Dr.</option>
                              <option value="__CUSTOM__">+ Custom Title...</option>
                            </select>
                            <Input
                              value={ap.firstName}
                              onChange={(e) => {
                                const copy = [...extraApplicants];
                                copy[idx].firstName = e.target.value;
                                setExtraApplicants(copy);
                              }}
                              placeholder="First Name *"
                              className={inputCls}
                            />
                            <Input
                              value={ap.lastName}
                              onChange={(e) => {
                                const copy = [...extraApplicants];
                                copy[idx].lastName = e.target.value;
                                setExtraApplicants(copy);
                              }}
                              placeholder="Last Name *"
                              className={inputCls}
                            />
                            <select
                              value={ap.relationship}
                              onChange={(e) => {
                                const copy = [...extraApplicants];
                                copy[idx].relationship = e.target.value;
                                setExtraApplicants(copy);
                              }}
                              className={selectCls}
                            >
                              {activeRelationships.map((r) => (
                                <option key={r} value={r}>
                                  Rel: {r}
                                </option>
                              ))}
                              <option value="__CUSTOM__">+ Custom Relationship...</option>
                            </select>
                            <Input
                              value={ap.passportNumber}
                              onChange={(e) => {
                                const copy = [...extraApplicants];
                                copy[idx].passportNumber = e.target.value;
                                setExtraApplicants(copy);
                              }}
                              placeholder="Passport No."
                              className={inputCls}
                            />
                          </div>
                          {(ap.title === '__CUSTOM__' ||
                            ap.relationship === 'Other' ||
                            ap.relationship === '__CUSTOM__') && (
                            <div className="mt-3 grid gap-3 sm:grid-cols-2">
                              {ap.title === '__CUSTOM__' && (
                                <Input
                                  value={ap.customTitle}
                                  onChange={(e) => {
                                    const copy = [...extraApplicants];
                                    copy[idx].customTitle = e.target.value;
                                    setExtraApplicants(copy);
                                  }}
                                  placeholder="Type custom title (e.g. Prof., Engr.)..."
                                  className="border-[#E2136E]/60 bg-white text-xs focus-visible:ring-[#E2136E]"
                                />
                              )}
                              {(ap.relationship === 'Other' ||
                                ap.relationship === '__CUSTOM__') && (
                                <Input
                                  value={ap.customRelationship}
                                  onChange={(e) => {
                                    const copy = [...extraApplicants];
                                    copy[idx].customRelationship = e.target.value;
                                    setExtraApplicants(copy);
                                  }}
                                  placeholder="Type custom relationship (e.g. Uncle, Friend, Business Partner)..."
                                  className="border-[#E2136E]/60 bg-white text-xs focus-visible:ring-[#E2136E]"
                                />
                              )}
                            </div>
                          )}
                          <DocumentChecklistGrid
                            countryLabel={orderDestination}
                            docsList={countryDocsList}
                            uploadedMap={ap.docs}
                            onUploadDoc={(docName, item) =>
                              setExtraApplicants((prev) =>
                                prev.map((entry, i) =>
                                  i === idx
                                    ? { ...entry, docs: { ...entry.docs, [docName]: item } }
                                    : entry,
                                ),
                              )
                            }
                            onRemoveDoc={(docName) =>
                              setExtraApplicants((prev) =>
                                prev.map((entry, i) => {
                                  if (i !== idx) return entry;
                                  const next = { ...entry.docs };
                                  delete next[docName];
                                  return { ...entry, docs: next };
                                }),
                              )
                            }
                            customDocs={ap.customDocs}
                            onAddCustomDoc={(item) =>
                              setExtraApplicants((prev) =>
                                prev.map((entry, i) =>
                                  i === idx
                                    ? { ...entry, customDocs: [...entry.customDocs, item] }
                                    : entry,
                                ),
                              )
                            }
                            onRemoveCustomDoc={(docId) =>
                              setExtraApplicants((prev) =>
                                prev.map((entry, i) =>
                                  i === idx
                                    ? {
                                        ...entry,
                                        customDocs: entry.customDocs.filter(
                                          (d) => d.id !== docId,
                                        ),
                                      }
                                    : entry,
                                ),
                              )
                            }
                            onError={(msg) => setError(msg || null)}
                          />
                        </div>
                      );
                    })()
                  )}
                </motion.div>
              )}

              {step === 4 && (
                <motion.div
                  key="step4"
                  initial={{ opacity: 0, x: 16 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -16 }}
                  transition={{ duration: 0.2 }}
                  className="space-y-6"
                >
                  {duplicateMatches.length > 0 && (
                    <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950">
                      <div className="font-bold">Duplicate Customer Warning</div>
                      <div className="mt-2 space-y-1.5">
                        {duplicateMatches.map((m) => (
                          <div
                            key={m.id}
                            className="flex items-center justify-between rounded-lg bg-white px-3 py-2"
                          >
                            <span>
                              <strong>{m.customerCode}</strong> — {m.fullName} ({m.phone})
                            </span>
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => router.push(`/crm/${m.id}`)}
                              className="bg-[#E2136E] text-white"
                            >
                              Open Existing Profile
                            </Button>
                          </div>
                        ))}
                      </div>
                      <div className="mt-3 flex justify-end">
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => handleFinalSubmit(true)}
                          className="border-amber-400 bg-white text-slate-900 hover:bg-amber-100"
                        >
                          Create Separate Customer Anyway
                        </Button>
                      </div>
                    </div>
                  )}

                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-6">
                    <h2 className="flex items-center gap-2 text-lg font-bold text-emerald-900">
                      <CheckCircle2 className="h-5 w-5" /> Review &amp; Confirm Registration
                    </h2>
                    <div className="mt-4 grid gap-4 rounded-xl bg-white p-4 text-sm sm:grid-cols-2">
                      <div>
                        <span className="text-slate-500">Customer:</span>{' '}
                        <strong className="text-slate-900">
                          {resolvedTitle} {fullName}
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-500">Phone / WhatsApp:</span>{' '}
                        <strong className="text-slate-900">
                          {primaryDialCode} {phone}
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-500">Sector &amp; Country:</span>{' '}
                        <strong className="text-slate-900">
                          {orderCategory
                            .replace(/_/g, ' ')
                            .toLowerCase()
                            .replace(/\b\w/g, (ch) => ch.toUpperCase())}{' '}
                          •{' '}
                          {orderCategory === 'AIR_TICKET'
                            ? `${airTicket.fromCountry || '—'} → ${airTicket.toCountry || '—'} (${
                                airTicket.ticketType === 'RETURN'
                                  ? 'Return Ticket'
                                  : 'One-Way / Single Ticket'
                              }${
                                airTicketLookup.price !== null
                                  ? ` • ${airTicketLookup.price.toLocaleString('en-US')}`
                                  : ''
                              })`
                            : orderDestination}
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-500">Registration Branch:</span>{' '}
                        <strong className="text-slate-900">
                          {selectedBranch
                            ? `${selectedBranch.name} (${selectedBranch.code})`
                            : 'Default Branch'}
                        </strong>
                      </div>
                      {paymentCategory.trim() && (
                        <div>
                          <span className="text-slate-500">Payment Category:</span>{' '}
                          <strong className="text-[#E2136E]">{paymentCategory.trim()}</strong>
                        </div>
                      )}
                      <div>
                        <span className="text-slate-500">Applicants &amp; Files:</span>{' '}
                        <strong className="text-[#E2136E]">
                          {applicationMode === 'MULTIPLE' ? applicantCount : 1} Applicant(s) •{' '}
                          {totalUploadedDocsCount} File(s) Ready
                        </strong>
                      </div>
                      {presentAddress.trim() && (
                        <div>
                          <span className="text-slate-500">Present Address:</span>{' '}
                          <strong className="text-slate-900">{presentAddress.trim()}</strong>
                        </div>
                      )}
                      {(permanentSameAsPresent ? presentAddress : permanentAddress).trim() && (
                        <div>
                          <span className="text-slate-500">Permanent Address:</span>{' '}
                          <strong className="text-slate-900">
                            {(permanentSameAsPresent ? presentAddress : permanentAddress).trim()}
                          </strong>
                        </div>
                      )}
                    </div>
                  </div>

                  <PricingAndCommissionSection
                    value={pricingCommission}
                    onChange={setPricingCommission}
                    employees={employees}
                  />
                  <AdditionalCurrencyDisplaySection
                    value={additionalCurrency}
                    onChange={setAdditionalCurrency}
                    bdtPreviewAmount={Number(pricingCommission.sellingPrice) || 0}
                  />
                </motion.div>
              )}
            </AnimatePresence>
            </div>
          )}

          {/* Inline Action Feedback right above Submit Footer */}
          {entryMode === 'NEW' && (authNeeded || error || duplicateMatches.length > 0) && (
            <div className="mt-6 space-y-2">
              {authNeeded && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-900">
                  <span className="flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                    Sign in required before saving. Log in, then click Submit again.
                  </span>
                  <Link
                    href="/login"
                    target="_blank"
                    className="rounded-lg bg-[#E2136E] px-3 py-1.5 text-white hover:bg-[#c8105f]"
                  >
                    Sign In Now
                  </Link>
                </div>
              )}
              {error && (
                <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  {error}
                </div>
              )}
              {duplicateMatches.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950">
                  <span className="font-semibold">
                    Existing customer matched ({duplicateMatches[0].customerCode} — {duplicateMatches[0].fullName}). Open existing profile or create separate anyway.
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => router.push(`/crm/${duplicateMatches[0].id}`)}
                      className="bg-[#E2136E] text-white"
                    >
                      Open Existing Profile
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => handleFinalSubmit(true)}
                      className="border-amber-400 bg-white text-slate-900 hover:bg-amber-100"
                    >
                      Create Separate Anyway
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Wizard Navigation Footer */}
          {entryMode === 'NEW' && (
            <div className="mt-8 flex flex-col-reverse gap-2.5 border-t border-slate-200 pt-6 sm:flex-row sm:items-center sm:justify-between">
              <Button
                type="button"
                variant="outline"
                disabled={step === 1}
                onClick={() => setStep((s) => Math.max(1, s - 1))}
                className="w-full border-slate-300 bg-white text-slate-800 hover:bg-slate-50 disabled:opacity-40 sm:w-auto"
              >
                Previous
              </Button>
              {step < 4 ? (
                <Button
                  type="button"
                  onClick={handleNext}
                  className="w-full bg-[#E2136E] text-white hover:bg-[#c8105f] sm:w-auto"
                >
                  Continue to Step {step + 1}
                </Button>
              ) : (
                <Button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleFinalSubmit(false)}
                  className="h-auto min-h-[40px] w-full whitespace-normal bg-[#E2136E] px-4 py-2 text-center text-white hover:bg-[#c8105f] sm:w-auto"
                >
                  {submitting
                    ? 'Saving Customer & Documents...'
                    : 'Submit & Generate Customer ID'}
                </Button>
              )}
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}

export default function NewCustomerPage() {
  return (
    <Suspense fallback={<div className="p-8 text-xs text-slate-500">Loading registration...</div>}>
      <NewCustomerInner />
    </Suspense>
  );
}
