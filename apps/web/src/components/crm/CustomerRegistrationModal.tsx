'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  FileUp,
  Globe2,
  Phone,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  User,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  findCountryByNameOrCode,
  validatePhoneForCountry,
} from '@fly-foreign/shared';
import { AddressPairFields } from './AddressPairFields';
import {
  AirTicketServiceFields,
  EMPTY_AIR_TICKET,
  type AirTicketDraft,
  type AirTicketLookupState,
} from './AirTicketServiceFields';
import { ApplicantCountSelector } from './ApplicantCountSelector';
import { CustomerPhotoCapture } from './CustomerPhotoCapture';
import { ProfessionSelect } from './ProfessionSelect';
import {
  CountryPhoneInput,
  SearchableCountrySelect,
  SearchableNationalitySelect,
} from '../ui/country-phone-input';

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

export const COUNTRY_CODES = [
  { code: '+880', flag: '🇧🇩', country: 'Bangladesh' },
  { code: '+971', flag: '🇦🇪', country: 'UAE' },
  { code: '+966', flag: '🇸🇦', country: 'Saudi Arabia' },
  { code: '+44', flag: '🇬🇧', country: 'United Kingdom' },
  { code: '+1', flag: '🇺🇸', country: 'USA / Canada' },
  { code: '+60', flag: '🇲🇾', country: 'Malaysia' },
  { code: '+65', flag: '🇸🇬', country: 'Singapore' },
  { code: '+91', flag: '🇮🇳', country: 'India' },
  { code: '+61', flag: '🇦🇺', country: 'Australia' },
];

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

export interface RelationshipOptionItem {
  id: string;
  name: string;
  isDefault: boolean;
  isActive: boolean;
}

export interface CustomerSearchHit {
  id: string;
  customerCode: string;
  barcodeCode?: string | null;
  customerType: string;
  fullName: string;
  phone: string;
  countryCode?: string | null;
  email?: string | null;
  whatsappNumber?: string | null;
  nationality?: string | null;
  passportNumber?: string | null;
  country?: string | null;
  serviceCases?: Array<{
    id: string;
    orderCode?: string | null;
    caseCode: string;
    category: string;
  }>;
  applicants?: Array<{
    id: string;
    applicantCode: string;
    fullName: string;
    relationship: string;
  }>;
}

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

interface UploadedDocDraft {
  docName: string;
  fileName: string;
  dataUrl: string;
}

interface DraftApplicant {
  title: string;
  customTitle: string;
  firstName: string;
  lastName: string;
  relationship: string;
  customRelationship: string;
  gender: string;
  dateOfBirth: string;
  nationality: string;
  passportNumber: string;
  passportExpiry: string;
  countryCode: string;
  phone: string;
  email: string;
  docs: Record<string, UploadedDocDraft>;
  customDocs: Array<{ id: string; docName: string; fileName: string; dataUrl: string }>;
}

const emptyApplicant = (rel = 'Father'): DraftApplicant => ({
  title: 'Mr.',
  customTitle: '',
  firstName: '',
  lastName: '',
  relationship: rel,
  customRelationship: '',
  gender: 'Male',
  dateOfBirth: '',
  nationality: '',
  passportNumber: '',
  passportExpiry: '',
  countryCode: '+880',
  phone: '',
  email: '',
  docs: {},
  customDocs: [],
});

const inputCls =
  'h-10 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-xs text-slate-900 shadow-xs transition placeholder:text-slate-400 focus:border-[#E2136E] focus:outline-none focus:ring-4 focus:ring-[#E2136E]/10';

const labelCls = 'mb-1.5 block text-[11px] font-semibold text-slate-600';

export function CustomerRegistrationModal({
  open,
  onClose,
  onSuccess,
  relationships,
  canCapturePhoto = true,
  initialMode = 'NEW',
}: {
  open: boolean;
  onClose: () => void;
  onSuccess: (msg: string, customerId?: string) => void;
  relationships: RelationshipOptionItem[];
  canCapturePhoto?: boolean;
  initialMode?: 'NEW' | 'EXISTING';
}) {
  const [entryMode, setEntryMode] = useState<'NEW' | 'EXISTING'>(initialMode);
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [categories, setCategories] = useState<ConfigCategory[]>([]);
  const [branches, setBranches] = useState<Array<{ id: string; code: string; name: string; country?: string; city: string; isActive?: boolean }>>([]);
  const [assignedBranchId, setAssignedBranchId] = useState<string>('');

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
  const [existingDestination, setExistingDestination] = useState('UAE / Dubai');
  const [existingSelectedIds, setExistingSelectedIds] = useState<string[]>([]);
  const [existingNewApplicants, setExistingNewApplicants] = useState<
    DraftApplicant[]
  >([]);

  // New customer fields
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

  const [mobileCountryIso, setMobileCountryIso] = useState('BD');
  const [whatsappCountryIso, setWhatsappCountryIso] = useState('BD');
  const [countryCode, setCountryCode] = useState('+880');
  const [phone, setPhone] = useState('');
  const [whatsappSame, setWhatsappSame] = useState(true);
  const [whatsappCountryCode, setWhatsappCountryCode] = useState('+880');
  const [whatsappNumber, setWhatsappNumber] = useState('');
  const [email, setEmail] = useState('');
  const [presentAddress, setPresentAddress] = useState('');
  const [permanentSameAsPresent, setPermanentSameAsPresent] = useState(false);
  const [permanentAddress, setPermanentAddress] = useState('');
  const [country, setCountry] = useState('Bangladesh');
  const [city, setCity] = useState('');
  const [districtState, setDistrictState] = useState('');
  const [postalZipCode, setPostalZipCode] = useState('');

  const [emergencyName, setEmergencyName] = useState('');
  const [emergencyPerson, setEmergencyPerson] = useState('');
  const [emergencyCountryCode, setEmergencyCountryCode] = useState('+880');
  const [emergencyPhone, setEmergencyPhone] = useState('');
  const [emergencyRelation, setEmergencyRelation] = useState('Father');
  const [emergencyCustomRelation, setEmergencyCustomRelation] = useState('');

  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);

  const [applicationMode, setApplicationMode] = useState<'SINGLE' | 'MULTIPLE'>(
    'SINGLE',
  );
  const [applicantCount, setApplicantCount] = useState<number>(2);
  const [orderCategory, setOrderCategory] = useState('TOURIST_VISA');
  const [orderDestination, setOrderDestination] = useState('UAE / Dubai');
  const [airTicket, setAirTicket] = useState<AirTicketDraft>(EMPTY_AIR_TICKET);
  const [airTicketLookup, setAirTicketLookup] = useState<AirTicketLookupState>({
    loading: false,
    configured: false,
    price: null,
    message: null,
  });
  const [primaryRelationship, setPrimaryRelationship] = useState('Self');
  const [primaryCustomRel, setPrimaryCustomRel] = useState('');
  const [primaryDocs, setPrimaryDocs] = useState<Record<string, UploadedDocDraft>>({});
  const [primaryCustomDocs, setPrimaryCustomDocs] = useState<
    Array<{ id: string; docName: string; fileName: string; dataUrl: string }>
  >([]);
  const [extraApplicants, setExtraApplicants] = useState<DraftApplicant[]>([]);
  const [activeApplicantTab, setActiveApplicantTab] = useState<number>(0);

  const [customDocNameMap, setCustomDocNameMap] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [duplicateMatches, setDuplicateMatches] = useState<CustomerSearchHit[]>(
    [],
  );

  const fullName = useMemo(
    () => `${firstName.trim()} ${lastName.trim()}`.trim(),
    [firstName, lastName],
  );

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
    if (!open) return;
    fetch(`${API_BASE}/config-center/categories`, { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : []))
      .then((data: ConfigCategory[]) => setCategories(data.filter((c) => c.isEnabled)))
      .catch(() => {});
    fetch(`${API_BASE}/organization/branches`, { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : []))
      .then((data: Array<{ id: string; code: string; name: string; city: string; isActive?: boolean }>) => {
        const active = Array.isArray(data) ? data.filter((b) => b.isActive !== false) : [];
        setBranches(active);
        if (active.length > 0) setAssignedBranchId((prev) => prev || active[0].id);
      })
      .catch(() => {});
  }, [open]);

  useEffect(() => {
    if (whatsappSame) {
      setWhatsappCountryIso(mobileCountryIso);
      setWhatsappCountryCode(countryCode);
      setWhatsappNumber(phone);
    }
  }, [whatsappSame, mobileCountryIso, countryCode, phone]);

  // Authoritative Branch Country -> Client Country & Phone Code sync (modal)
  const selectedModalBranch = useMemo(
    () => branches.find((b) => b.id === assignedBranchId) ?? null,
    [branches, assignedBranchId],
  );
  const selectedModalBranchCountry = useMemo(
    () => findCountryByNameOrCode(selectedModalBranch?.country),
    [selectedModalBranch?.country],
  );
  const modalBranchCountryMissing = Boolean(
    selectedModalBranch && !selectedModalBranchCountry,
  );
  const syncedModalBranchRef = useRef<string>('');

  useEffect(() => {
    if (!open || !selectedModalBranch || !selectedModalBranchCountry) return;
    if (syncedModalBranchRef.current === selectedModalBranch.id) return;
    syncedModalBranchRef.current = selectedModalBranch.id;
    setCountry(selectedModalBranchCountry.name);
    setMobileCountryIso(selectedModalBranchCountry.code);
    setCountryCode(selectedModalBranchCountry.dialCode);
    setEmergencyCountryCode(selectedModalBranchCountry.dialCode);
    if (whatsappSame) {
      setWhatsappCountryIso(selectedModalBranchCountry.code);
      setWhatsappCountryCode(selectedModalBranchCountry.dialCode);
    }
  }, [open, selectedModalBranch, selectedModalBranchCountry, whatsappSame]);

  const modalPhoneWarning = useMemo(() => {
    if (!phone.trim() || !selectedModalBranchCountry) return null;
    const check = validatePhoneForCountry(phone, mobileCountryIso);
    return check.valid ? null : check.error ?? 'Phone number does not match the selected country code.';
  }, [phone, mobileCountryIso, selectedModalBranchCountry]);

  useEffect(() => {
    if (!open) return;
    setEntryMode(initialMode);
    setStep(1);
    setError(null);
    setDuplicateMatches([]);
    setConfirmedCustomer(null);
    submitLockRef.current = false;
  }, [open, initialMode]);

  const submitLockRef = useRef(false);
  const [confirmedCustomer, setConfirmedCustomer] = useState<{
    customerId: string;
    customerCode: string;
    fullName: string;
    orderCode?: string | null;
  } | null>(null);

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
    if (activeApplicantTab >= safe) {
      setActiveApplicantTab(safe - 1);
    }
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

  const countryDocsList = useMemo(() => {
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
    return [
      { id: 'prev-pp', name: 'Previous Passport (JPG)', isRequired: false, maxSizeMb: 2, isEnabled: true },
      { id: 'new-pp', name: 'New Passport (Digital Image)', isRequired: true, maxSizeMb: 2, isEnabled: true },
      { id: 'hotel', name: 'Hotel Booking', isRequired: true, maxSizeMb: 2, isEnabled: true },
      { id: 'ticket', name: 'Air Ticket', isRequired: true, maxSizeMb: 2, isEnabled: true },
      { id: 'bank', name: 'Bank Statement', isRequired: true, maxSizeMb: 2, isEnabled: true },
      { id: 'biz', name: 'Business Documents / Trade License', isRequired: false, maxSizeMb: 2, isEnabled: true },
    ];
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

  const readFileWithLimit = (
    file: File | undefined,
    maxMb: number,
    onRead: (dataUrl: string, fileName: string) => void,
  ) => {
    if (!file) return;
    if (file.size > maxMb * 1024 * 1024) {
      setError(`"${file.name}" exceeds the ${maxMb} MB maximum file size limit.`);
      return;
    }
    setError(null);
    const reader = new FileReader();
    reader.onload = () => onRead(String(reader.result), file.name);
    reader.readAsDataURL(file);
  };

  const searchExistingCustomers = async (q: string) => {
    setSearchingExisting(true);
    try {
      const res = await fetch(
        `${API_BASE}/operations/customers/dashboard?search=${encodeURIComponent(q)}&limit=8`,
        { credentials: 'include' },
      );
      if (res.ok) {
        const data = await res.json();
        setExistingResults(data.items ?? []);
      }
    } finally {
      setSearchingExisting(false);
    }
  };

  useEffect(() => {
    if (!open || entryMode !== 'EXISTING') return;
    const timer = setTimeout(() => {
      searchExistingCustomers(existingQuery);
    }, 250);
    return () => clearTimeout(timer);
  }, [open, entryMode, existingQuery]);

  const selectExistingCustomer = async (hit: CustomerSearchHit) => {
    const res = await fetch(`${API_BASE}/operations/customers/${hit.id}`, {
      credentials: 'include',
    });
    if (res.ok) {
      const ws = await res.json();
      setSelectedExisting(ws);
      setExistingSelectedIds(
        ws.applicants?.length ? [ws.applicants[0].id] : [],
      );
      setExistingNewApplicants([]);
    }
  };

  const validatePhone = (val: string) => /^\d{6,20}$/.test(val.replace(/\D/g, ''));

  const uploadDocsForApplicant = async (
    orderId: string,
    applicantLabel: string,
    docsMap: Record<string, UploadedDocDraft>,
    customList: Array<{ docName: string; fileName: string; dataUrl: string }>,
  ) => {
    const allDocs = [
      ...Object.values(docsMap),
      ...customList.map((c) => ({
        docName: c.docName,
        fileName: c.fileName,
        dataUrl: c.dataUrl,
      })),
    ];
    for (const d of allDocs) {
      await fetch(`${API_BASE}/operations/cases/${orderId}/documents`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          documentType: `${applicantLabel} — ${d.docName}`,
          fileName: d.fileName,
          dataUrl: d.dataUrl,
        }),
      });
    }
  };

  const handleSubmitNewCustomer = async (forceCreate = false) => {
    if (submitLockRef.current) return;
    if (orderCategory === 'AIR_TICKET') {
      if (!airTicket.fromCountry || !airTicket.toCountry) {
        setStep(2);
        setError('Please select Departure and Arrival countries for Air Ticket.');
        return;
      }
      if (airTicket.fromCountry === airTicket.toCountry) {
        setStep(2);
        setError('Departure and Arrival countries cannot be the same.');
        return;
      }
      if (airTicket.ticketType === 'RETURN' && !airTicket.returnDate) {
        setStep(2);
        setError('Please select Return Date for Return Ticket.');
        return;
      }
      if (!airTicketLookup.configured || airTicketLookup.price === null || airTicketLookup.price <= 0) {
        setStep(2);
        setError(
          airTicketLookup.message ??
            `Air Ticket price is not configured for ${airTicket.fromCountry} → ${airTicket.toCountry}.`,
        );
        return;
      }
    }
    setError(null);
    if (!firstName.trim() || !lastName.trim()) {
      setStep(1);
      setError('First Name and Last Name are required.');
      return;
    }
    if (!validatePhone(phone)) {
      setStep(1);
      setError('Please enter a valid primary phone number (6-20 digits).');
      return;
    }
    if (!whatsappSame && !validatePhone(whatsappNumber)) {
      setStep(1);
      setError('Please enter a valid WhatsApp phone number.');
      return;
    }
    if (applicationMode === 'MULTIPLE') {
      for (let i = 0; i < extraApplicants.length; i++) {
        const a = extraApplicants[i];
        if (!a.firstName.trim() || !a.lastName.trim()) {
          setStep(3);
          setActiveApplicantTab(i + 1);
          setError(`Applicant ${String(i + 2).padStart(2, '0')} requires First Name and Last Name.`);
          return;
        }
      }
    }
    submitLockRef.current = true;

    setSubmitting(true);
    try {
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
          countryCode,
          phone: phone.replace(/\D/g, ''),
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
              dateOfBirth: a.dateOfBirth || undefined,
              gender: a.gender,
              nationality: a.nationality,
              passportNumber: a.passportNumber.trim() || undefined,
              passportExpiry: a.passportExpiry || undefined,
              countryCode: a.countryCode,
              phone: a.phone.trim() || undefined,
              email: a.email.trim() || undefined,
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
          countryCode,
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
              : undefined,
          sellingPrice:
            orderCategory === 'AIR_TICKET' && airTicketLookup.price !== null
              ? String(airTicketLookup.price)
              : undefined,
          applicants: applicantsPayload,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data?.message ?? 'Failed to register customer.');
        return;
      }

      if (
        (data.requiresReview || data.deduplicated) &&
        data.duplicates?.length > 0
      ) {
        setDuplicateMatches(data.duplicates);
        return;
      }

      const createdId = data.customer?.id;
      const createdCode = data.customer?.customerCode;
      const orderId = data.order?.id;

      if (!createdId || !createdCode) {
        setError(
          'Customer record was not confirmed by the server. Please check the CRM list before retrying.',
        );
        return;
      }

      if (createdId && photoDataUrl && canCapturePhoto) {
        await fetch(`${API_BASE}/operations/customers/${createdId}/photo`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ dataUrl: photoDataUrl }),
        });
      }

      if (orderId) {
        await uploadDocsForApplicant(
          orderId,
          `Applicant 01 (${fullName})`,
          primaryDocs,
          primaryCustomDocs,
        );
        if (applicationMode === 'MULTIPLE') {
          for (let i = 0; i < extraApplicants.length; i++) {
            const ap = extraApplicants[i];
            const apName = `${ap.firstName.trim()} ${ap.lastName.trim()}`.trim();
            await uploadDocsForApplicant(
              orderId,
              `Applicant ${String(i + 2).padStart(2, '0')} (${apName} - ${ap.relationship})`,
              ap.docs,
              ap.customDocs,
            );
          }
        }
      }

      onSuccess(
        `Registered ${data.customer?.fullName} (${createdCode})${data.order?.orderCode ? ` • Order ${data.order.orderCode}` : ''}`,
        createdId,
      );
      setConfirmedCustomer({
        customerId: createdId,
        customerCode: createdCode,
        fullName: data.customer?.fullName ?? fullName,
        orderCode: data.order?.orderCode ?? null,
      });
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  const handleSubmitExistingOrder = async () => {
    if (!selectedExisting) return;
    setError(null);
    setSubmitting(true);
    try {
      const applicantIds = [...existingSelectedIds];
      const caseRes = await fetch(`${API_BASE}/operations/cases`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          customerId: selectedExisting.id,
          branchId: assignedBranchId || undefined,
          category: existingCategory,
          applicationType:
            existingAppMode === 'MULTIPLE' || applicantIds.length > 1
              ? 'MULTIPLE'
              : 'SINGLE',
          destination: existingDestination.trim() || undefined,
          supplierCost: '0',
          sellingPrice: '0',
          applicantIds,
        }),
      });
      const caseData = await caseRes.json();
      if (!caseRes.ok) {
        setError(caseData?.message ?? 'Failed to create application.');
        return;
      }

      onSuccess(
        `Added application ${caseData.orderCode ?? caseData.caseCode} for ${selectedExisting.fullName} (${selectedExisting.customerCode}) without creating a duplicate customer.`,
        selectedExisting.id,
      );
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  if (!open) return null;

  if (confirmedCustomer) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
        <div className="w-full max-w-md rounded-2xl border border-emerald-200 bg-white p-6 text-center shadow-xl sm:p-8">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
            <CheckCircle2 className="h-8 w-8" />
          </div>
          <h2 className="mt-4 text-2xl font-extrabold tracking-tight text-slate-900">
            Thank You!
          </h2>
          <p className="mt-2 text-sm text-slate-600">
            Your registration has been completed successfully.
          </p>
          <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
              Customer ID
            </div>
            <div className="mt-1 break-all font-mono text-xl font-extrabold text-slate-900">
              {confirmedCustomer.customerCode}
            </div>
            <div className="mt-1 text-xs font-medium text-slate-600">
              {confirmedCustomer.fullName}
            </div>
          </div>
          <p className="mt-4 text-xs font-medium text-slate-500">
            Your information has been successfully saved.
          </p>
          <button
            type="button"
            onClick={onClose}
            className="mt-6 inline-flex h-10 w-full items-center justify-center rounded-xl bg-[#E2136E] px-5 text-xs font-semibold text-white shadow-sm hover:bg-[#c8105f]"
          >
            Done
          </button>
        </div>
      </div>
    );
  }

  const renderDocUploadGrid = (
    boxKey: string,
    docsMap: Record<string, UploadedDocDraft>,
    onSetDoc: (docName: string, file: File | undefined, maxMb: number) => void,
    customList: Array<{ id: string; docName: string; fileName: string; dataUrl: string }>,
    onAddCustomDoc: (docName: string, file: File | undefined) => void,
    onRemoveCustomDoc: (id: string) => void,
  ) => (
    <div className="mt-4 space-y-3 border-t border-slate-200/80 pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800">
          <Globe2 className="h-3.5 w-3.5 text-[#E2136E]" />
          {orderDestination} Documents ({Object.keys(docsMap).length}/{countryDocsList.length} uploaded)
        </span>
      </div>
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {countryDocsList.map((tpl) => {
          const uploaded = docsMap[tpl.name];
          return (
            <label
              key={tpl.id}
              className={`group flex cursor-pointer items-center justify-between gap-2.5 rounded-xl border p-3 text-xs transition ${
                uploaded
                  ? 'border-emerald-300 bg-emerald-50/80 text-emerald-950 shadow-xs'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-[#E2136E]/60 hover:bg-pink-50/20'
              }`}
            >
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold">
                  {tpl.name} {tpl.isRequired && <span className="text-rose-500">*</span>}
                </div>
                <div className="mt-0.5 truncate text-[11px] text-slate-500">
                  {uploaded ? (
                    <span className="font-medium text-emerald-700">✓ {uploaded.fileName}</span>
                  ) : (
                    `Max ${tpl.maxSizeMb ?? 2} MB`
                  )}
                </div>
              </div>
              <div
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition ${
                  uploaded
                    ? 'bg-emerald-100 text-emerald-700'
                    : 'bg-pink-50 text-[#E2136E] group-hover:bg-[#E2136E] group-hover:text-white'
                }`}
              >
                {uploaded ? <Check className="h-4 w-4" /> : <FileUp className="h-4 w-4" />}
              </div>
              <input
                type="file"
                accept=".pdf,.jpg,.jpeg,.png"
                className="hidden"
                onChange={(e) => onSetDoc(tpl.name, e.target.files?.[0], tpl.maxSizeMb ?? 2)}
              />
            </label>
          );
        })}
      </div>

      {/* Custom Document Uploader */}
      <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/80 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={customDocNameMap[boxKey] ?? ''}
            onChange={(e) =>
              setCustomDocNameMap((prev) => ({ ...prev, [boxKey]: e.target.value }))
            }
            placeholder="Custom document name (e.g. Police Clearance, Invitation Letter)..."
            className="h-9 min-w-[200px] flex-1 rounded-xl border border-slate-200 bg-white px-3 text-xs focus:border-[#E2136E] focus:outline-none"
          />
          <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 text-xs font-semibold text-white transition hover:bg-slate-800">
            <Plus className="h-3.5 w-3.5" /> Upload Custom Doc
            <input
              type="file"
              accept=".pdf,.jpg,.jpeg,.png"
              className="hidden"
              onChange={(e) => {
                const name =
                  (customDocNameMap[boxKey] ?? '').trim() || 'Custom Document';
                onAddCustomDoc(name, e.target.files?.[0]);
                setCustomDocNameMap((prev) => ({ ...prev, [boxKey]: '' }));
              }}
            />
          </label>
        </div>
        {customList.length > 0 && (
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {customList.map((cd) => (
              <span
                key={cd.id}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-900"
              >
                {cd.docName}: {cd.fileName}
                <button
                  type="button"
                  onClick={() => onRemoveCustomDoc(cd.id)}
                  className="text-rose-600 hover:text-rose-800"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );

  const steps = [
    { num: 1 as const, label: 'Customer & Contact', icon: User },
    { num: 2 as const, label: 'Sector, Country & Mode', icon: Globe2 },
    { num: 3 as const, label: 'Applicants & 2MB Docs', icon: Users },
    { num: 4 as const, label: 'Review & Save', icon: ShieldCheck },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 backdrop-blur-xs sm:p-6">
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl border border-slate-200/90 bg-white shadow-2xl">
        {/* Opaque Sticky Header */}
        <div className="shrink-0 border-b border-slate-200 bg-white px-6 py-4">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#E2136E] to-[#ff4d94] text-white shadow-sm">
                <UserPlus className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-extrabold tracking-tight text-slate-900 sm:text-lg">
                  Customer &amp; Applicant Registration
                </h2>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
              aria-label="Close"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Mode Toggle Pills */}
          {branches.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-pink-100 bg-pink-50/40 px-3.5 py-2">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700">
                Registration Branch *
              </span>
              <select
                value={assignedBranchId}
                onChange={(e) => setAssignedBranchId(e.target.value)}
                className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-bold text-slate-900 outline-none focus:border-[#E2136E]"
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.code})
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => setEntryMode('NEW')}
              className={`flex items-center gap-3 rounded-2xl border px-4 py-2.5 text-left transition ${
                entryMode === 'NEW'
                  ? 'border-[#E2136E] bg-pink-50/70 text-[#E2136E] shadow-xs'
                  : 'border-slate-200 bg-slate-50/60 text-slate-700 hover:bg-slate-100/70'
              }`}
            >
              <UserPlus className="h-4 w-4 shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-bold">Option B — New Customer</div>
                <div className="truncate text-[11px] opacity-80">
                  Generate Customer ID, Order ID, Barcode &amp; Upload Docs
                </div>
              </div>
            </button>
            <button
              type="button"
              onClick={() => setEntryMode('EXISTING')}
              className={`flex items-center gap-3 rounded-2xl border px-4 py-2.5 text-left transition ${
                entryMode === 'EXISTING'
                  ? 'border-[#E2136E] bg-pink-50/70 text-[#E2136E] shadow-xs'
                  : 'border-slate-200 bg-slate-50/60 text-slate-700 hover:bg-slate-100/70'
              }`}
            >
              <UserCheck className="h-4 w-4 shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-bold">Option A — Existing Customer</div>
                <div className="truncate text-[11px] opacity-80">
                  Search saved profile &amp; add new order without duplicates
                </div>
              </div>
            </button>
          </div>

          {/* 4-Step Progress Bar (New Customer mode) */}
          {entryMode === 'NEW' && (
            <div className="mt-3 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              {steps.map((s) => {
                const Icon = s.icon;
                const active = step === s.num;
                const done = step > s.num;
                return (
                  <button
                    key={s.num}
                    type="button"
                    onClick={() => setStep(s.num)}
                    className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-[11px] font-semibold transition ${
                      active
                        ? 'border-[#E2136E] bg-[#E2136E] text-white shadow-xs'
                        : done
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">
                      {s.num}. {s.label}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Scrollable Body */}
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto bg-slate-50/50 px-6 py-5">
          {error && (
            <div className="flex items-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              {error}
            </div>
          )}

          {entryMode === 'EXISTING' ? (
            <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div>
                <label className={labelCls}>
                  Search Existing Customer (Name, Phone, Customer ID, or Order ID)
                </label>
                <div className="relative">
                  <Search className="absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                  <input
                    value={existingQuery}
                    onChange={(e) => setExistingQuery(e.target.value)}
                    placeholder="e.g. FF-CUS-..., FF-ORD-..., 017..., or Customer Name"
                    className={`${inputCls} pl-10`}
                  />
                </div>
              </div>

              {searchingExisting && (
                <p className="text-xs text-slate-500">Searching database...</p>
              )}

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {existingResults.map((hit) => (
                  <button
                    key={hit.id}
                    type="button"
                    onClick={() => selectExistingCustomer(hit)}
                    className={`rounded-2xl border p-3.5 text-left transition ${
                      selectedExisting?.id === hit.id
                        ? 'border-[#E2136E] bg-pink-50/40 ring-2 ring-[#E2136E]/15'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[11px] font-bold text-[#E2136E]">
                        {hit.customerCode}
                      </span>
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-semibold text-slate-600">
                        {hit.applicants?.length ?? 0} Applicants
                      </span>
                    </div>
                    <div className="mt-1 text-xs font-bold text-slate-900">
                      {hit.fullName}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {hit.countryCode} {hit.phone}
                    </div>
                  </button>
                ))}
              </div>

              {selectedExisting && (
                <div className="space-y-4 rounded-2xl border border-slate-200 bg-slate-50 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-extrabold text-slate-900">
                      {selectedExisting.fullName} ({selectedExisting.customerCode})
                    </h3>
                    <span className="rounded-full bg-emerald-100 px-3 py-1 text-[11px] font-bold text-emerald-800">
                      No Duplicate Will Be Created
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <select
                      value={existingAppMode}
                      onChange={(e) =>
                        setExistingAppMode(e.target.value as 'SINGLE' | 'MULTIPLE')
                      }
                      className={inputCls}
                    >
                      <option value="SINGLE">Single-Person</option>
                      <option value="MULTIPLE">Multiple-Person</option>
                    </select>
                    <select
                      value={existingCategory}
                      onChange={(e) => setExistingCategory(e.target.value)}
                      className={inputCls}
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
                    <input
                      value={existingDestination}
                      onChange={(e) => setExistingDestination(e.target.value)}
                      placeholder="Application Country"
                      className={inputCls}
                    />
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {(selectedExisting.applicants ?? []).map((ap) => {
                      const checked = existingSelectedIds.includes(ap.id);
                      return (
                        <label
                          key={ap.id}
                          className={`flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs ${
                            checked
                              ? 'border-[#E2136E] bg-white font-semibold text-[#E2136E]'
                              : 'border-slate-200 bg-white text-slate-600'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setExistingSelectedIds((prev) =>
                                prev.includes(ap.id)
                                  ? prev.filter((x) => x !== ap.id)
                                  : [...prev, ap.id],
                              )
                            }
                          />
                          {ap.fullName} ({ap.relationship})
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <>
              {duplicateMatches.length > 0 && (
                <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950">
                  <div className="flex items-center gap-2 font-bold">
                    <AlertTriangle className="h-4 w-4 text-amber-600" />
                    Duplicate Customer Warning
                  </div>
                  <div className="mt-2 space-y-1.5">
                    {duplicateMatches.map((m) => (
                      <div
                        key={m.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white px-3 py-2"
                      >
                        <span>
                          <strong>{m.customerCode}</strong> — {m.fullName} ({m.phone})
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setDuplicateMatches([]);
                            setEntryMode('EXISTING');
                            selectExistingCustomer(m);
                          }}
                          className="rounded-lg bg-[#E2136E] px-2.5 py-1 text-[11px] font-semibold text-white"
                        >
                          Use Existing Customer
                        </button>
                      </div>
                    ))}
                  </div>
                  <div className="mt-3 flex justify-end">
                    <button
                      type="button"
                      onClick={() => handleSubmitNewCustomer(true)}
                      className="rounded-xl border border-amber-400 bg-white px-3 py-1.5 font-semibold text-amber-900"
                    >
                      Create Separate Customer Anyway
                    </button>
                  </div>
                </div>
              )}

              {/* STEP 1: Personal, Contact, Emergency & Staff-Only Photo */}
              {step === 1 && (
                <div className="space-y-4">
                  <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                      <h3 className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-slate-600">
                        <User className="h-4 w-4 text-[#E2136E]" /> Personal Information
                      </h3>
                      <div className="flex gap-2">
                        {(['NEW', 'EXISTING'] as const).map((t) => (
                          <button
                            key={t}
                            type="button"
                            onClick={() => setCustomerType(t)}
                            className={`rounded-lg px-3 py-1 text-[11px] font-semibold transition ${
                              customerType === t
                                ? 'bg-[#E2136E] text-white'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {t === 'NEW' ? 'New Customer' : 'Repeat Walk-In'}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-4">
                      <div>
                        <label className={labelCls}>Title *</label>
                        <select
                          value={title}
                          onChange={(e) => {
                            const v = e.target.value;
                            setTitle(v);
                            if (v === 'Mr.') setGender('Male');
                            else if (v === 'Ms.' || v === 'Mrs.' || v === 'Miss.')
                              setGender('Female');
                          }}
                          className={inputCls}
                        >
                          <option value="Mr.">Mr.</option>
                          <option value="Ms.">Ms.</option>
                          <option value="Mrs.">Mrs.</option>
                          <option value="Miss.">Miss.</option>
                          <option value="Dr.">Dr.</option>
                          <option value="__CUSTOM__">+ Custom Title...</option>
                        </select>
                        {title === '__CUSTOM__' && (
                          <input
                            value={customTitle}
                            onChange={(e) => setCustomTitle(e.target.value)}
                            placeholder="Custom title (e.g. Prof., Engr.)..."
                            className={`${inputCls} mt-1.5 border-[#E2136E]/60`}
                          />
                        )}
                      </div>
                      <div>
                        <label className={labelCls}>First Name *</label>
                        <input
                          value={firstName}
                          onChange={(e) => setFirstName(e.target.value)}
                          placeholder="First Name"
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <label className={labelCls}>Last Name *</label>
                        <input
                          value={lastName}
                          onChange={(e) => setLastName(e.target.value)}
                          placeholder="Last Name"
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <label className={labelCls}>Full Name (Auto)</label>
                        <input
                          value={fullName}
                          readOnly
                          placeholder="Auto-generated"
                          className={`${inputCls} bg-slate-50 font-semibold`}
                        />
                      </div>
                      <div>
                        <label className={labelCls}>Gender</label>
                        <select
                          value={gender}
                          onChange={(e) => setGender(e.target.value)}
                          className={inputCls}
                        >
                          <option value="Male">Male</option>
                          <option value="Female">Female</option>
                          <option value="Other">Other</option>
                          <option value="__CUSTOM__">+ Custom Gender...</option>
                        </select>
                        {(gender === 'Other' || gender === '__CUSTOM__') && (
                          <input
                            value={customGender}
                            onChange={(e) => setCustomGender(e.target.value)}
                            placeholder="Specify custom gender..."
                            className={`${inputCls} mt-1.5 border-[#E2136E]/60`}
                          />
                        )}
                      </div>
                      <div>
                        <label className={labelCls}>Date of Birth</label>
                        <input
                          type="date"
                          value={dateOfBirth}
                          onChange={(e) => setDateOfBirth(e.target.value)}
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <label className={labelCls}>Nationality</label>
                        <SearchableNationalitySelect
                          value={nationality}
                          onChange={setNationality}
                        />
                      </div>
                      <div>
                        <label className={labelCls}>Profession / Occupation</label>
                        <ProfessionSelect
                          value={profession}
                          onChange={setProfession}
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <label className={labelCls}>Passport Number</label>
                        <input
                          value={passportNumber}
                          onChange={(e) => setPassportNumber(e.target.value)}
                          placeholder="Optional"
                          className={inputCls}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                    <h3 className="mb-4 flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-slate-600">
                      <Phone className="h-4 w-4 text-[#E2136E]" /> Contact, WhatsApp &amp; Address
                    </h3>
                    <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
                      <div>
                        <label className={labelCls}>Primary Phone Number *</label>
                        <CountryPhoneInput
                          countryCode={mobileCountryIso}
                          onCountryChange={(c) => {
                            setMobileCountryIso(c.code);
                            setCountryCode(c.dialCode);
                          }}
                          value={phone}
                          onChange={setPhone}
                          required
                        />
                        {modalBranchCountryMissing && (
                          <p className="mt-1 text-[10.5px] font-semibold text-amber-700">
                            Selected branch has no valid country configured. Set it in Organization → Branches.
                          </p>
                        )}
                        {modalPhoneWarning && (
                          <p className="mt-1 text-[10.5px] font-semibold text-rose-600">
                            {modalPhoneWarning}
                          </p>
                        )}
                      </div>
                      <div>
                        <label className={labelCls}>Same WhatsApp Number?</label>
                        <div className="flex h-10 items-center gap-4 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5">
                          <label className="flex cursor-pointer items-center gap-1.5 text-xs font-semibold">
                            <input
                              type="radio"
                              checked={whatsappSame}
                              onChange={() => setWhatsappSame(true)}
                            />
                            Yes
                          </label>
                          <label className="flex cursor-pointer items-center gap-1.5 text-xs font-semibold">
                            <input
                              type="radio"
                              checked={!whatsappSame}
                              onChange={() => setWhatsappSame(false)}
                            />
                            No
                          </label>
                        </div>
                      </div>
                      <div>
                        <label className={labelCls}>WhatsApp Number</label>
                        <CountryPhoneInput
                          countryCode={whatsappCountryIso}
                          onCountryChange={(c) => {
                            setWhatsappCountryIso(c.code);
                            setWhatsappCountryCode(c.dialCode);
                          }}
                          value={whatsappNumber}
                          onChange={setWhatsappNumber}
                          disabled={whatsappSame}
                        />
                      </div>
                      <div>
                        <label className={labelCls}>Email Address</label>
                        <input
                          type="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="customer@email.com"
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <label className={labelCls}>Country</label>
                        <SearchableCountrySelect
                          value={country}
                          onChange={(name) => setCountry(name)}
                        />
                      </div>
                      <div>
                        <label className={labelCls}>City</label>
                        <input
                          value={city}
                          onChange={(e) => setCity(e.target.value)}
                          placeholder="e.g. Dhaka"
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <label className={labelCls}>District / State</label>
                        <input
                          value={districtState}
                          onChange={(e) => setDistrictState(e.target.value)}
                          placeholder="e.g. Dhaka Division"
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <label className={labelCls}>Postal / ZIP Code</label>
                        <input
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
                        labelClassName="text-[11px] font-semibold text-slate-600"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                      <h3 className="mb-3 text-xs font-extrabold uppercase tracking-wider text-slate-600">
                        Emergency Contact
                      </h3>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <input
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
                          className={inputCls}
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
                          <input
                            value={emergencyCustomRelation}
                            onChange={(e) => setEmergencyCustomRelation(e.target.value)}
                            placeholder="Type custom relationship (e.g. Uncle, Friend)..."
                            className={`${inputCls} sm:col-span-2 border-[#E2136E]/60`}
                          />
                        )}
                        <div className="flex gap-1.5 sm:col-span-2">
                          <select
                            value={emergencyCountryCode}
                            onChange={(e) => setEmergencyCountryCode(e.target.value)}
                            className="h-10 w-24 shrink-0 rounded-xl border border-slate-200 bg-white px-1.5 text-xs"
                          >
                            {COUNTRY_CODES.map((c) => (
                              <option key={c.code} value={c.code}>
                                {c.flag} {c.code}
                              </option>
                            ))}
                          </select>
                          <input
                            value={emergencyPhone}
                            onChange={(e) => setEmergencyPhone(e.target.value)}
                            placeholder="Emergency Phone"
                            className={inputCls}
                          />
                        </div>
                      </div>
                    </div>

                    {canCapturePhoto && (
                      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                        <h3 className="mb-1 text-xs font-extrabold uppercase tracking-wider text-slate-600">
                          Customer Photo (Round • Staff Only)
                        </h3>
                        <p className="mb-3 text-[11px] text-slate-500">
                          Visible only to authorized staff; excluded from standard invoices.
                        </p>
                        <CustomerPhotoCapture
                          currentPhotoUrl={photoDataUrl}
                          onPhotoChange={setPhotoDataUrl}
                          canEdit={true}
                        />
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* STEP 2: Sector, Country & Application Mode */}
              {step === 2 && (
                <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
                    Application Mode, Service Category &amp; Country
                  </h3>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                      <label className={labelCls}>Application Mode</label>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setApplicationMode('SINGLE')}
                          className={`h-11 rounded-xl border text-xs font-bold transition ${
                            applicationMode === 'SINGLE'
                              ? 'border-[#E2136E] bg-[#E2136E] text-white shadow-xs'
                              : 'border-slate-200 bg-white text-slate-700'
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
                              ? 'border-[#E2136E] bg-[#E2136E] text-white shadow-xs'
                              : 'border-slate-200 bg-white text-slate-700'
                          }`}
                        >
                          Multiple Apply (2+)
                        </button>
                      </div>

                      {applicationMode === 'MULTIPLE' && (
                        <div className="mt-3">
                          <label className="mb-1 block text-[11px] font-bold text-[#E2136E]">
                            How many applicants? (Opens separate boxes &amp; docs)
                          </label>
                          <ApplicantCountSelector
                            value={applicantCount}
                            onChange={handleApplicantCountChange}
                            compact
                          />
                        </div>
                      )}
                    </div>

                    <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                      <div>
                        <label className={labelCls}>Service Sector *</label>
                        <select
                          value={orderCategory}
                          onChange={(e) => setOrderCategory(e.target.value)}
                          className={inputCls}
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
                        <div>
                          <label className={labelCls}>
                            Application Country (Loads Country-Specific Docs)
                          </label>
                          <select
                            value={orderDestination}
                            onChange={(e) => setOrderDestination(e.target.value)}
                            className={inputCls}
                          >
                            {APPLICATION_COUNTRIES.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                      {orderCategory === 'AIR_TICKET' && (
                        <div className="pt-1">
                          <AirTicketServiceFields
                            value={airTicket}
                            onChange={setAirTicket}
                            onLookupChange={setAirTicketLookup}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* STEP 3: Applicant Boxes + Country & Custom 2 MB Docs */}
              {step === 3 && (
                <div className="space-y-4">
                  {/* Applicant Switcher Pills for Multiple Apply */}
                  {applicationMode === 'MULTIPLE' && (
                    <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-xs">
                      <button
                        type="button"
                        onClick={() => setActiveApplicantTab(0)}
                        className={`rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                          activeApplicantTab === 0
                            ? 'bg-[#E2136E] text-white'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        Applicant 01 ({fullName || 'Primary'})
                      </button>
                      {extraApplicants.map((ap, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setActiveApplicantTab(idx + 1)}
                          className={`rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                            activeApplicantTab === idx + 1
                              ? 'bg-[#E2136E] text-white'
                              : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                          }`}
                        >
                          Applicant {String(idx + 2).padStart(2, '0')} (
                          {ap.firstName.trim() || ap.relationship})
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => handleApplicantCountChange(applicantCount + 1)}
                        className="ml-auto inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:border-[#E2136E]"
                      >
                        <Plus className="h-3.5 w-3.5" /> Add Box
                      </button>
                    </div>
                  )}

                  {/* Active Applicant Box */}
                  {activeApplicantTab === 0 || applicationMode === 'SINGLE' ? (
                    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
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
                            className="h-9 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold"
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
                            <input
                              value={primaryCustomRel}
                              onChange={(e) => setPrimaryCustomRel(e.target.value)}
                              placeholder="Type custom relationship..."
                              className="h-9 w-52 rounded-xl border border-[#E2136E]/60 bg-white px-3 text-xs outline-none focus:border-[#E2136E]"
                            />
                          )}
                        </div>
                      </div>

                      {renderDocUploadGrid(
                        'PRIMARY',
                        primaryDocs,
                        (docName, file, maxMb) =>
                          readFileWithLimit(file, maxMb, (dataUrl, fileName) =>
                            setPrimaryDocs((prev) => ({
                              ...prev,
                              [docName]: { docName, fileName, dataUrl },
                            })),
                          ),
                        primaryCustomDocs,
                        (docName, file) =>
                          readFileWithLimit(file, 10, (dataUrl, fileName) =>
                            setPrimaryCustomDocs((prev) => [
                              ...prev,
                              { id: `${Date.now()}`, docName, fileName, dataUrl },
                            ]),
                          ),
                        (id) =>
                          setPrimaryCustomDocs((prev) =>
                            prev.filter((item) => item.id !== id),
                          ),
                      )}
                    </div>
                  ) : (
                    (() => {
                      const idx = activeApplicantTab - 1;
                      const ap = extraApplicants[idx];
                      if (!ap) return null;
                      return (
                        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                          <div className="mb-4 flex items-center justify-between">
                            <span className="text-sm font-extrabold text-[#E2136E]">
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
                                <Trash2 className="h-3.5 w-3.5" /> Remove Box
                              </button>
                            )}
                          </div>
                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-5">
                            <select
                              value={ap.title}
                              onChange={(e) => {
                                const copy = [...extraApplicants];
                                copy[idx].title = e.target.value;
                                setExtraApplicants(copy);
                              }}
                              className={inputCls}
                            >
                              <option value="Mr.">Mr.</option>
                              <option value="Ms.">Ms.</option>
                              <option value="Mrs.">Mrs.</option>
                              <option value="Miss.">Miss.</option>
                              <option value="Dr.">Dr.</option>
                              <option value="__CUSTOM__">+ Custom Title...</option>
                            </select>
                            <input
                              value={ap.firstName}
                              onChange={(e) => {
                                const copy = [...extraApplicants];
                                copy[idx].firstName = e.target.value;
                                setExtraApplicants(copy);
                              }}
                              placeholder="First Name *"
                              className={inputCls}
                            />
                            <input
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
                              className={`${inputCls} font-semibold`}
                            >
                              {activeRelationships.map((r) => (
                                <option key={r} value={r}>
                                  Rel: {r}
                                </option>
                              ))}
                              <option value="__CUSTOM__">+ Custom Relationship...</option>
                            </select>
                            <input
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
                                <input
                                  value={ap.customTitle}
                                  onChange={(e) => {
                                    const copy = [...extraApplicants];
                                    copy[idx].customTitle = e.target.value;
                                    setExtraApplicants(copy);
                                  }}
                                  placeholder="Type custom title (e.g. Prof., Engr.)..."
                                  className={`${inputCls} border-[#E2136E]/60`}
                                />
                              )}
                              {(ap.relationship === 'Other' ||
                                ap.relationship === '__CUSTOM__') && (
                                <input
                                  value={ap.customRelationship}
                                  onChange={(e) => {
                                    const copy = [...extraApplicants];
                                    copy[idx].customRelationship = e.target.value;
                                    setExtraApplicants(copy);
                                  }}
                                  placeholder="Type custom relationship (e.g. Uncle, Friend, Business Partner)..."
                                  className={`${inputCls} border-[#E2136E]/60`}
                                />
                              )}
                            </div>
                          )}

                          {renderDocUploadGrid(
                            `EXTRA-${idx}`,
                            ap.docs,
                            (docName, file, maxMb) =>
                              readFileWithLimit(file, maxMb, (dataUrl, fileName) =>
                                setExtraApplicants((prev) =>
                                  prev.map((item, i) =>
                                    i === idx
                                      ? {
                                          ...item,
                                          docs: {
                                            ...item.docs,
                                            [docName]: { docName, fileName, dataUrl },
                                          },
                                        }
                                      : item,
                                  ),
                                ),
                              ),
                            ap.customDocs,
                            (docName, file) =>
                              readFileWithLimit(file, 10, (dataUrl, fileName) =>
                                setExtraApplicants((prev) =>
                                  prev.map((item, i) =>
                                    i === idx
                                      ? {
                                          ...item,
                                          customDocs: [
                                            ...item.customDocs,
                                            {
                                              id: `${Date.now()}`,
                                              docName,
                                              fileName,
                                              dataUrl,
                                            },
                                          ],
                                        }
                                      : item,
                                  ),
                                ),
                              ),
                            (docId) =>
                              setExtraApplicants((prev) =>
                                prev.map((item, i) =>
                                  i === idx
                                    ? {
                                        ...item,
                                        customDocs: item.customDocs.filter(
                                          (d) => d.id !== docId,
                                        ),
                                      }
                                    : item,
                                ),
                              ),
                          )}
                        </div>
                      );
                    })()
                  )}
                </div>
              )}

              {/* STEP 4: Review & Save */}
              {step === 4 && (
                <div className="space-y-4 rounded-2xl border border-emerald-200 bg-white p-6 shadow-xs">
                  <div className="flex items-center gap-2 text-sm font-extrabold text-emerald-800">
                    <CheckCircle2 className="h-5 w-5" />
                    Final Review Before Saving
                  </div>
                  <div className="grid grid-cols-1 gap-3 rounded-2xl bg-slate-50 p-4 text-xs sm:grid-cols-2">
                    <div>
                      <span className="text-slate-500">Primary Customer:</span>{' '}
                      <strong className="text-slate-900">
                        {title} {fullName || '—'}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500">Phone / WhatsApp:</span>{' '}
                      <strong className="text-slate-900">
                        {countryCode} {phone || '—'} (
                        {whatsappSame ? 'Same WA' : `${whatsappCountryCode} ${whatsappNumber}`})
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500">Sector &amp; Country:</span>{' '}
                      <strong className="text-slate-900">
                        {orderCategory} •{' '}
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
                      <span className="text-slate-500">Applicants &amp; Documents:</span>{' '}
                      <strong className="text-[#E2136E]">
                        {applicationMode === 'MULTIPLE' ? applicantCount : 1} Applicant(s) •{' '}
                        {totalUploadedDocsCount} File(s) Ready
                      </strong>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Opaque Sticky Footer */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-white px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="h-10 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>

          {entryMode === 'EXISTING' ? (
            <button
              type="button"
              disabled={!selectedExisting || submitting}
              onClick={handleSubmitExistingOrder}
              className="h-10 rounded-xl bg-[#E2136E] px-5 text-xs font-semibold text-white shadow-sm hover:bg-[#c8105f] disabled:opacity-50"
            >
              {submitting ? 'Saving...' : 'Create Application for Existing Customer'}
            </button>
          ) : (
            <div className="flex items-center gap-2">
              {step > 1 && (
                <button
                  type="button"
                  onClick={() => setStep((s) => Math.max(1, s - 1) as 1 | 2 | 3 | 4)}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <ArrowLeft className="h-3.5 w-3.5" /> Back
                </button>
              )}
              {step < 4 ? (
                <button
                  type="button"
                  onClick={() => setStep((s) => Math.min(4, s + 1) as 1 | 2 | 3 | 4)}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-slate-900 px-5 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  Next Step <ArrowRight className="h-3.5 w-3.5" />
                </button>
              ) : (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleSubmitNewCustomer(false)}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#E2136E] px-5 text-xs font-semibold text-white shadow-sm hover:bg-[#c8105f] disabled:opacity-50"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {submitting
                    ? 'Saving Customer & Documents...'
                    : 'Save Customer, Applicants & Documents'}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
