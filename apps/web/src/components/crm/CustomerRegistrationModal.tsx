'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileUp,
  Plus,
  Search,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { CustomerPhotoCapture } from './CustomerPhotoCapture';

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
  firstName: string;
  lastName: string;
  relationship: string;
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
  firstName: '',
  lastName: '',
  relationship: rel,
  gender: 'Male',
  dateOfBirth: '',
  nationality: 'Bangladeshi',
  passportNumber: '',
  passportExpiry: '',
  countryCode: '+880',
  phone: '',
  email: '',
  docs: {},
  customDocs: [],
});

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
  const [categories, setCategories] = useState<ConfigCategory[]>([]);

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

  // New customer 9-section state
  const [customerType, setCustomerType] = useState<'NEW' | 'EXISTING'>('NEW');
  const [title, setTitle] = useState<'Mr.' | 'Ms.' | 'Miss.'>('Mr.');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [gender, setGender] = useState('Male');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [nationality, setNationality] = useState('Bangladeshi');
  const [passportNumber, setPassportNumber] = useState('');

  const [countryCode, setCountryCode] = useState('+880');
  const [phone, setPhone] = useState('');
  const [whatsappSame, setWhatsappSame] = useState(true);
  const [whatsappCountryCode, setWhatsappCountryCode] = useState('+880');
  const [whatsappNumber, setWhatsappNumber] = useState('');
  const [email, setEmail] = useState('');
  const [presentAddress, setPresentAddress] = useState('');
  const [country, setCountry] = useState('Bangladesh');
  const [city, setCity] = useState('');

  const [emergencyName, setEmergencyName] = useState('');
  const [emergencyPerson, setEmergencyPerson] = useState('');
  const [emergencyCountryCode, setEmergencyCountryCode] = useState('+880');
  const [emergencyPhone, setEmergencyPhone] = useState('');
  const [emergencyRelation, setEmergencyRelation] = useState('Father');

  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);

  const [applicationMode, setApplicationMode] = useState<'SINGLE' | 'MULTIPLE'>(
    'SINGLE',
  );
  const [applicantCount, setApplicantCount] = useState<number>(2);
  const [orderCategory, setOrderCategory] = useState('TOURIST_VISA');
  const [orderDestination, setOrderDestination] = useState('UAE / Dubai');
  const [primaryRelationship, setPrimaryRelationship] = useState('Self');
  const [primaryDocs, setPrimaryDocs] = useState<Record<string, UploadedDocDraft>>({});
  const [primaryCustomDocs, setPrimaryCustomDocs] = useState<
    Array<{ id: string; docName: string; fileName: string; dataUrl: string }>
  >([]);
  const [extraApplicants, setExtraApplicants] = useState<DraftApplicant[]>([]);

  // Custom doc inline draft input per box ('PRIMARY' or index)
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
    if (!open) return;
    fetch(`${API_BASE}/config-center/categories`, { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : []))
      .then((data: ConfigCategory[]) => setCategories(data.filter((c) => c.isEnabled)))
      .catch(() => {});
  }, [open]);

  // Sync WhatsApp automatically when "Yes" is selected
  useEffect(() => {
    if (whatsappSame) {
      setWhatsappCountryCode(countryCode);
      setWhatsappNumber(phone);
    }
  }, [whatsappSame, countryCode, phone]);

  useEffect(() => {
    if (!open) return;
    setEntryMode(initialMode);
    setError(null);
    setDuplicateMatches([]);
  }, [open, initialMode]);

  // Keep extraApplicants length synced with applicantCount - 1 in MULTIPLE mode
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

  // Country-based document checklist for the selected category & country
  const countryDocsList = useMemo(() => {
    const cat = categories.find((c) => c.code === orderCategory);
    const tpls = (cat?.documentTemplates ?? []).filter((t) => {
      if (!t.isEnabled) return false;
      if (!t.country) return true;
      return orderDestination
        .toLowerCase()
        .includes(t.country.split('/')[0].trim().toLowerCase());
    });
    if (tpls.length > 0) return tpls;
    // Fallback default country-based documents if config hasn't loaded yet
    return [
      { id: 'prev-pp', name: 'Previous Passport (JPG)', isRequired: false, maxSizeMb: 2, isEnabled: true },
      { id: 'new-pp', name: 'New Passport (Digital Image)', isRequired: true, maxSizeMb: 2, isEnabled: true },
      { id: 'hotel', name: 'Hotel Booking', isRequired: true, maxSizeMb: 2, isEnabled: true },
      { id: 'ticket', name: 'Air Ticket', isRequired: true, maxSizeMb: 2, isEnabled: true },
      { id: 'bank', name: 'Bank Statement', isRequired: true, maxSizeMb: 2, isEnabled: true },
      { id: 'biz', name: 'Business Documents / Trade License', isRequired: false, maxSizeMb: 2, isEnabled: true },
    ];
  }, [categories, orderCategory, orderDestination]);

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

  const validatePhone = (val: string) => /^[0-9+\-\s]{6,20}$/.test(val.trim());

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
    setError(null);
    if (!firstName.trim() || !lastName.trim()) {
      setError('First Name and Last Name are required.');
      return;
    }
    if (!validatePhone(phone)) {
      setError('Please enter a valid primary phone number (6-20 digits).');
      return;
    }
    if (!whatsappSame && !validatePhone(whatsappNumber)) {
      setError('Please enter a valid WhatsApp phone number.');
      return;
    }
    if (applicationMode === 'MULTIPLE') {
      for (let i = 0; i < extraApplicants.length; i++) {
        const a = extraApplicants[i];
        if (!a.firstName.trim() || !a.lastName.trim()) {
          setError(`Applicant ${String(i + 2).padStart(2, '0')} requires First Name and Last Name.`);
          return;
        }
      }
    }

    setSubmitting(true);
    try {
      const applicantsPayload = [
        {
          title,
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          fullName,
          relationship: primaryRelationship || 'Self',
          dateOfBirth: dateOfBirth || undefined,
          gender,
          nationality,
          passportNumber: passportNumber.trim() || undefined,
          countryCode,
          phone: phone.trim(),
          email: email.trim() || undefined,
        },
        ...(applicationMode === 'MULTIPLE'
          ? extraApplicants.map((a) => ({
              title: a.title,
              firstName: a.firstName.trim(),
              lastName: a.lastName.trim(),
              fullName: `${a.firstName.trim()} ${a.lastName.trim()}`.trim(),
              relationship: a.relationship,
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
          title,
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          fullName,
          gender,
          dateOfBirth: dateOfBirth || undefined,
          nationality,
          country: country.trim() || undefined,
          city: city.trim() || undefined,
          countryCode,
          phone: phone.trim(),
          whatsappSameAsMobile: whatsappSame,
          whatsappCountryCode,
          whatsappNumber: whatsappSame
            ? phone.trim()
            : whatsappNumber.trim(),
          email: email.trim() || undefined,
          passportNumber: passportNumber.trim() || undefined,
          emergencyContactName: emergencyName.trim() || undefined,
          emergencyContactPerson: emergencyPerson.trim() || undefined,
          emergencyCountryCode,
          emergencyContactPhone: emergencyPhone.trim() || undefined,
          emergencyContactRelation: emergencyRelation,
          presentAddress: presentAddress.trim() || undefined,
          forceCreate,
          applicationMode,
          createOrder: true,
          orderCategory,
          orderDestination: orderDestination.trim() || undefined,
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
      const orderId = data.order?.id;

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
        `Registered ${data.customer?.fullName} (${data.customer?.customerCode})${data.order?.orderCode ? ` • Order ${data.order.orderCode}` : ''}`,
        createdId,
      );
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitExistingOrder = async () => {
    if (!selectedExisting) return;
    setError(null);
    setSubmitting(true);
    try {
      const applicantIds = [...existingSelectedIds];
      for (const a of existingNewApplicants) {
        const appFull = `${a.firstName.trim()} ${a.lastName.trim()}`.trim();
        if (!appFull) continue;
        const appRes = await fetch(
          `${API_BASE}/operations/customers/${selectedExisting.id}/applicants`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({
              title: a.title,
              firstName: a.firstName.trim(),
              lastName: a.lastName.trim(),
              fullName: appFull,
              relationship: a.relationship,
              dateOfBirth: a.dateOfBirth || undefined,
              gender: a.gender,
              nationality: a.nationality,
              passportNumber: a.passportNumber.trim() || undefined,
              passportExpiry: a.passportExpiry || undefined,
              countryCode: a.countryCode,
              phone: a.phone.trim() || undefined,
              email: a.email.trim() || undefined,
            }),
          },
        );
        if (appRes.ok) {
          const createdApp = await appRes.json();
          applicantIds.push(createdApp.id);
        }
      }

      const caseRes = await fetch(`${API_BASE}/operations/cases`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          customerId: selectedExisting.id,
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

  const renderDocUploadGrid = (
    boxKey: string,
    docsMap: Record<string, UploadedDocDraft>,
    onSetDoc: (docName: string, file: File | undefined) => void,
    customList: Array<{ id: string; docName: string; fileName: string; dataUrl: string }>,
    onAddCustomDoc: (docName: string, file: File | undefined) => void,
    onRemoveCustomDoc: (id: string) => void,
  ) => (
    <div className="mt-3 space-y-2 border-t border-slate-200 pt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-bold text-slate-700">
          Country-Based Documents ({orderDestination} • Max 2 MB each)
        </span>
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {countryDocsList.map((tpl) => {
          const uploaded = docsMap[tpl.name];
          return (
            <label
              key={tpl.id}
              className={`flex cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 py-2 text-[11px] transition ${
                uploaded
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-[#E2136E]'
              }`}
            >
              <div className="min-w-0">
                <div className="truncate font-semibold">
                  {tpl.name} {tpl.isRequired && <span className="text-rose-600">*</span>}
                </div>
                <div className="truncate text-[10px] opacity-75">
                  {uploaded ? uploaded.fileName : 'Click to upload (≤2MB)'}
                </div>
              </div>
              <FileUp className="h-3.5 w-3.5 shrink-0 text-[#E2136E]" />
              <input
                type="file"
                accept=".pdf,.jpg,.jpeg,.png"
                className="hidden"
                onChange={(e) => onSetDoc(tpl.name, e.target.files?.[0])}
              />
            </label>
          );
        })}
      </div>

      {/* Custom Document Uploader */}
      <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={customDocNameMap[boxKey] ?? ''}
            onChange={(e) =>
              setCustomDocNameMap((prev) => ({
                ...prev,
                [boxKey]: e.target.value,
              }))
            }
            placeholder="Custom document name (e.g. Police Clearance)..."
            className="h-8 min-w-[180px] flex-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px]"
          />
          <label className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg bg-slate-900 px-3 text-[11px] font-semibold text-white hover:bg-slate-800">
            <Plus className="h-3 w-3" /> Upload Custom Doc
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
          <div className="mt-2 flex flex-wrap gap-1.5">
            {customList.map((cd) => (
              <span
                key={cd.id}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-900"
              >
                {cd.docName}: {cd.fileName}
                <button
                  type="button"
                  onClick={() => onRemoveCustomDoc(cd.id)}
                  className="text-rose-600"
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

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 sm:p-6">
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900">
              Customer &amp; Applicant Registration
            </h2>
            <p className="text-xs text-slate-500">
              Register a customer, choose Single or Multiple Apply (with individual applicant document boxes), or select an existing customer.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-2 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="border-b border-slate-100 bg-slate-50 px-6 py-3">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => setEntryMode('NEW')}
              className={`flex items-center gap-2 rounded-xl border px-4 py-2.5 text-left text-xs font-semibold transition ${
                entryMode === 'NEW'
                  ? 'border-[#E2136E] bg-[#E2136E]/10 text-[#E2136E]'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <UserPlus className="h-4 w-4 shrink-0" />
              <div>
                <div>Option B — New Customer</div>
                <div className="text-[11px] font-normal opacity-80">
                  Generate unique Customer ID, Order ID &amp; Barcode + Upload Country Docs
                </div>
              </div>
            </button>
            <button
              type="button"
              onClick={() => setEntryMode('EXISTING')}
              className={`flex items-center gap-2 rounded-xl border px-4 py-2.5 text-left text-xs font-semibold transition ${
                entryMode === 'EXISTING'
                  ? 'border-[#E2136E] bg-[#E2136E]/10 text-[#E2136E]'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <UserCheck className="h-4 w-4 shrink-0" />
              <div>
                <div>Option A — Existing Customer</div>
                <div className="text-[11px] font-normal opacity-80">
                  Search &amp; select saved profile without duplicating
                </div>
              </div>
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
          {error && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              {error}
            </div>
          )}

          {entryMode === 'EXISTING' ? (
            <div className="space-y-5">
              <div>
                <label className="mb-1.5 block text-xs font-bold text-slate-700">
                  Search Existing Customer (Name, Phone, Customer ID, or Order ID)
                </label>
                <div className="relative">
                  <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    value={existingQuery}
                    onChange={(e) => setExistingQuery(e.target.value)}
                    placeholder="e.g. FF-CUS-..., FF-ORD-..., 017..., or Customer Name"
                    className="h-10 w-full rounded-xl border border-slate-200 pl-9 pr-3 text-xs focus:border-[#E2136E] focus:outline-none"
                  />
                </div>
              </div>

              {searchingExisting && (
                <p className="text-xs text-slate-500">Searching database...</p>
              )}

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {existingResults.map((hit) => (
                  <button
                    key={hit.id}
                    type="button"
                    onClick={() => selectExistingCustomer(hit)}
                    className={`rounded-xl border p-3 text-left transition ${
                      selectedExisting?.id === hit.id
                        ? 'border-[#E2136E] bg-[#E2136E]/5'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[11px] font-bold text-[#E2136E]">
                        {hit.customerCode}
                      </span>
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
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
                    <span className="rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-bold text-emerald-800">
                      No Duplicate Will Be Created
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <select
                      value={existingAppMode}
                      onChange={(e) =>
                        setExistingAppMode(e.target.value as 'SINGLE' | 'MULTIPLE')
                      }
                      className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs"
                    >
                      <option value="SINGLE">Single-Person</option>
                      <option value="MULTIPLE">Multiple-Person</option>
                    </select>
                    <select
                      value={existingCategory}
                      onChange={(e) => setExistingCategory(e.target.value)}
                      className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs"
                    >
                      <option value="TOURIST_VISA">Tourist Visa</option>
                      <option value="FAMILY_VISA">Family Visa</option>
                      <option value="INTERNATIONAL_STUDY">International Study</option>
                      <option value="AIR_TICKET">Air Ticket</option>
                      <option value="FOREIGN_MEDICAL">Foreign Medical</option>
                    </select>
                    <input
                      value={existingDestination}
                      onChange={(e) => setExistingDestination(e.target.value)}
                      placeholder="Application Country"
                      className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs"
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
            <div className="space-y-6">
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

              {/* Section 1: Customer Type */}
              <section className="rounded-2xl border border-slate-200 p-4">
                <h3 className="mb-3 text-xs font-extrabold uppercase tracking-wider text-slate-500">
                  Section 1 — Customer Type
                </h3>
                <div className="flex flex-wrap gap-3">
                  {(['NEW', 'EXISTING'] as const).map((t) => (
                    <label
                      key={t}
                      className={`flex cursor-pointer items-center gap-2 rounded-xl border px-4 py-2 text-xs font-semibold ${
                        customerType === t
                          ? 'border-[#E2136E] bg-[#E2136E]/10 text-[#E2136E]'
                          : 'border-slate-200 text-slate-700'
                      }`}
                    >
                      <input
                        type="radio"
                        checked={customerType === t}
                        onChange={() => setCustomerType(t)}
                      />
                      {t === 'NEW' ? 'New Customer' : 'Existing / Walk-in Repeat'}
                    </label>
                  ))}
                </div>
              </section>

              {/* Section 2: Personal Information */}
              <section className="rounded-2xl border border-slate-200 p-4">
                <h3 className="mb-3 text-xs font-extrabold uppercase tracking-wider text-slate-500">
                  Section 2 — Customer Personal Information
                </h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                      Title *
                    </label>
                    <select
                      value={title}
                      onChange={(e) => {
                        const v = e.target.value as 'Mr.' | 'Ms.' | 'Miss.';
                        setTitle(v);
                        setGender(v === 'Mr.' ? 'Male' : 'Female');
                      }}
                      className="h-9 w-full rounded-xl border border-slate-200 px-3 text-xs"
                    >
                      <option value="Mr.">Mr.</option>
                      <option value="Ms.">Ms.</option>
                      <option value="Miss.">Miss.</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                      First Name *
                    </label>
                    <input
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      placeholder="First Name"
                      className="h-9 w-full rounded-xl border border-slate-200 px-3 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                      Last Name *
                    </label>
                    <input
                      value={lastName}
                      onChange={(e) => setLastName(e.target.value)}
                      placeholder="Last Name"
                      className="h-9 w-full rounded-xl border border-slate-200 px-3 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                      Full Name (Auto)
                    </label>
                    <input
                      value={fullName}
                      readOnly
                      placeholder="Auto-generated"
                      className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-800"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                      Gender
                    </label>
                    <select
                      value={gender}
                      onChange={(e) => setGender(e.target.value)}
                      className="h-9 w-full rounded-xl border border-slate-200 px-3 text-xs"
                    >
                      <option value="Male">Male</option>
                      <option value="Female">Female</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                      Date of Birth
                    </label>
                    <input
                      type="date"
                      value={dateOfBirth}
                      onChange={(e) => setDateOfBirth(e.target.value)}
                      className="h-9 w-full rounded-xl border border-slate-200 px-3 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                      Nationality
                    </label>
                    <input
                      value={nationality}
                      onChange={(e) => setNationality(e.target.value)}
                      className="h-9 w-full rounded-xl border border-slate-200 px-3 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                      Passport Number
                    </label>
                    <input
                      value={passportNumber}
                      onChange={(e) => setPassportNumber(e.target.value)}
                      placeholder="Optional"
                      className="h-9 w-full rounded-xl border border-slate-200 px-3 text-xs"
                    />
                  </div>
                </div>
              </section>

              {/* Section 3: Contact & Address */}
              <section className="rounded-2xl border border-slate-200 p-4">
                <h3 className="mb-3 text-xs font-extrabold uppercase tracking-wider text-slate-500">
                  Section 3 — Contact Information &amp; Address
                </h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                      Primary Phone Number *
                    </label>
                    <div className="flex gap-1.5">
                      <select
                        value={countryCode}
                        onChange={(e) => setCountryCode(e.target.value)}
                        className="h-9 w-28 shrink-0 rounded-xl border border-slate-200 px-2 text-xs"
                      >
                        {COUNTRY_CODES.map((c) => (
                          <option key={c.code} value={c.code}>
                            {c.flag} {c.code}
                          </option>
                        ))}
                      </select>
                      <input
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="01XXXXXXXXX"
                        className="h-9 w-full rounded-xl border border-slate-200 px-3 text-xs"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                      Do you have the same WhatsApp number?
                    </label>
                    <div className="flex h-9 items-center gap-4">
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
                    <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                      WhatsApp Number
                    </label>
                    <div className="flex gap-1.5">
                      <select
                        disabled={whatsappSame}
                        value={whatsappCountryCode}
                        onChange={(e) => setWhatsappCountryCode(e.target.value)}
                        className="h-9 w-28 shrink-0 rounded-xl border border-slate-200 px-2 text-xs disabled:bg-slate-50"
                      >
                        {COUNTRY_CODES.map((c) => (
                          <option key={c.code} value={c.code}>
                            {c.flag} {c.code}
                          </option>
                        ))}
                      </select>
                      <input
                        disabled={whatsappSame}
                        value={whatsappNumber}
                        onChange={(e) => setWhatsappNumber(e.target.value)}
                        placeholder="WhatsApp number"
                        className="h-9 w-full rounded-xl border border-slate-200 px-3 text-xs disabled:bg-slate-50"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                      Email Address
                    </label>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="customer@email.com"
                      className="h-9 w-full rounded-xl border border-slate-200 px-3 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                      Country
                    </label>
                    <input
                      value={country}
                      onChange={(e) => setCountry(e.target.value)}
                      className="h-9 w-full rounded-xl border border-slate-200 px-3 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                      City / District
                    </label>
                    <input
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="e.g. Dhaka"
                      className="h-9 w-full rounded-xl border border-slate-200 px-3 text-xs"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                      Full Address
                    </label>
                    <input
                      value={presentAddress}
                      onChange={(e) => setPresentAddress(e.target.value)}
                      placeholder="House, Road, Area..."
                      className="h-9 w-full rounded-xl border border-slate-200 px-3 text-xs"
                    />
                  </div>
                </div>
              </section>

              {/* Section 4: Emergency Contact */}
              <section className="rounded-2xl border border-slate-200 p-4">
                <h3 className="mb-3 text-xs font-extrabold uppercase tracking-wider text-slate-500">
                  Section 4 — Emergency Contact
                </h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                  <input
                    value={emergencyName}
                    onChange={(e) => setEmergencyName(e.target.value)}
                    placeholder="Emergency Contact Name"
                    className="h-9 rounded-xl border border-slate-200 px-3 text-xs"
                  />
                  <input
                    value={emergencyPerson}
                    onChange={(e) => setEmergencyPerson(e.target.value)}
                    placeholder="Contact Person"
                    className="h-9 rounded-xl border border-slate-200 px-3 text-xs"
                  />
                  <div className="flex gap-1.5">
                    <select
                      value={emergencyCountryCode}
                      onChange={(e) => setEmergencyCountryCode(e.target.value)}
                      className="h-9 w-24 shrink-0 rounded-xl border border-slate-200 px-1.5 text-xs"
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
                      placeholder="Phone"
                      className="h-9 w-full rounded-xl border border-slate-200 px-2.5 text-xs"
                    />
                  </div>
                  <select
                    value={emergencyRelation}
                    onChange={(e) => setEmergencyRelation(e.target.value)}
                    className="h-9 rounded-xl border border-slate-200 px-3 text-xs"
                  >
                    {activeRelationships.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
              </section>

              {/* Section 5: Staff-Only Circular Customer Photo */}
              {canCapturePhoto && (
                <section className="rounded-2xl border border-slate-200 p-4">
                  <h3 className="mb-1 text-xs font-extrabold uppercase tracking-wider text-slate-500">
                    Section 5 — Customer Photo (Round • Authorized Staff Only)
                  </h3>
                  <p className="mb-3 text-[11px] text-slate-500">
                    Only office staff can view this photo; excluded from standard invoices.
                  </p>
                  <CustomerPhotoCapture
                    currentPhotoUrl={photoDataUrl}
                    onPhotoChange={setPhotoDataUrl}
                    canEdit={true}
                  />
                </section>
              )}

              {/* Section 6: Application Mode, Applicant Count, Category & Country */}
              <section className="rounded-2xl border border-slate-200 p-4">
                <h3 className="mb-3 text-xs font-extrabold uppercase tracking-wider text-slate-500">
                  Section 6 — Single / Multiple Apply, Country &amp; Category
                </h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                      Application Mode
                    </label>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setApplicationMode('SINGLE')}
                        className={`flex-1 rounded-xl border px-3 py-2 text-xs font-semibold ${
                          applicationMode === 'SINGLE'
                            ? 'border-[#E2136E] bg-[#E2136E]/10 text-[#E2136E]'
                            : 'border-slate-200 text-slate-700'
                        }`}
                      >
                        Single
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setApplicationMode('MULTIPLE');
                          handleApplicantCountChange(applicantCount < 2 ? 2 : applicantCount);
                        }}
                        className={`flex-1 rounded-xl border px-3 py-2 text-xs font-semibold ${
                          applicationMode === 'MULTIPLE'
                            ? 'border-[#E2136E] bg-[#E2136E]/10 text-[#E2136E]'
                            : 'border-slate-200 text-slate-700'
                        }`}
                      >
                        Multiple
                      </button>
                    </div>
                  </div>

                  {applicationMode === 'MULTIPLE' && (
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-[#E2136E]">
                        How Many Applicants?
                      </label>
                      <input
                        type="number"
                        min={2}
                        max={20}
                        value={applicantCount}
                        onChange={(e) =>
                          handleApplicantCountChange(Number(e.target.value) || 2)
                        }
                        className="h-9 w-full rounded-xl border border-[#E2136E]/50 bg-pink-50/40 px-3 text-xs font-bold text-slate-900"
                      />
                    </div>
                  )}

                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                      Service Category
                    </label>
                    <select
                      value={orderCategory}
                      onChange={(e) => setOrderCategory(e.target.value)}
                      className="h-9 w-full rounded-xl border border-slate-200 px-3 text-xs"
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

                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                      Application Country (Loads Country Docs)
                    </label>
                    <select
                      value={orderDestination}
                      onChange={(e) => setOrderDestination(e.target.value)}
                      className="h-9 w-full rounded-xl border border-slate-200 px-3 text-xs"
                    >
                      {APPLICATION_COUNTRIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </section>

              {/* Sections 7 & 8: Applicant Boxes with Per-Applicant Country & Custom Docs */}
              <section className="rounded-2xl border border-slate-200 p-4">
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                    Sections 7 &amp; 8 — Applicant Boxes (
                    {applicationMode === 'MULTIPLE' ? applicantCount : 1}) &amp; Documents
                  </h3>
                  {applicationMode === 'MULTIPLE' && (
                    <button
                      type="button"
                      onClick={() => handleApplicantCountChange(applicantCount + 1)}
                      className="inline-flex h-8 items-center gap-1 rounded-xl bg-slate-900 px-3 text-xs font-semibold text-white"
                    >
                      <Plus className="h-3.5 w-3.5" /> Add Box
                    </button>
                  )}
                </div>

                {/* Box 01 — Primary Applicant */}
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-extrabold text-slate-900">
                      <Users className="h-4 w-4 text-[#E2136E]" />
                      Applicant 01: {fullName || 'Primary Customer'}
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-semibold text-slate-500">
                        Relationship:
                      </span>
                      <select
                        value={primaryRelationship}
                        onChange={(e) => setPrimaryRelationship(e.target.value)}
                        className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold"
                      >
                        {activeRelationships.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {renderDocUploadGrid(
                    'PRIMARY',
                    primaryDocs,
                    (docName, file) =>
                      readFileUnder2Mb(file, (dataUrl, fileName) =>
                        setPrimaryDocs((prev) => ({
                          ...prev,
                          [docName]: { docName, fileName, dataUrl },
                        })),
                      ),
                    primaryCustomDocs,
                    (docName, file) =>
                      readFileUnder2Mb(file, (dataUrl, fileName) =>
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

                {/* Boxes 02..N — Additional Applicants in Multiple Apply */}
                {applicationMode === 'MULTIPLE' && (
                  <div className="mt-4 space-y-4">
                    {extraApplicants.map((ap, idx) => (
                      <div
                        key={idx}
                        className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
                      >
                        <div className="mb-3 flex items-center justify-between">
                          <span className="text-xs font-extrabold text-[#E2136E]">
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
                              }}
                              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" /> Remove
                            </button>
                          )}
                        </div>
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-5">
                          <select
                            value={ap.title}
                            onChange={(e) => {
                              const copy = [...extraApplicants];
                              copy[idx].title = e.target.value;
                              setExtraApplicants(copy);
                            }}
                            className="h-8 rounded-lg border border-slate-200 px-2 text-xs"
                          >
                            <option value="Mr.">Mr.</option>
                            <option value="Ms.">Ms.</option>
                            <option value="Miss.">Miss.</option>
                          </select>
                          <input
                            value={ap.firstName}
                            onChange={(e) => {
                              const copy = [...extraApplicants];
                              copy[idx].firstName = e.target.value;
                              setExtraApplicants(copy);
                            }}
                            placeholder="First Name *"
                            className="h-8 rounded-lg border border-slate-200 px-2.5 text-xs"
                          />
                          <input
                            value={ap.lastName}
                            onChange={(e) => {
                              const copy = [...extraApplicants];
                              copy[idx].lastName = e.target.value;
                              setExtraApplicants(copy);
                            }}
                            placeholder="Last Name *"
                            className="h-8 rounded-lg border border-slate-200 px-2.5 text-xs"
                          />
                          <select
                            value={ap.relationship}
                            onChange={(e) => {
                              const copy = [...extraApplicants];
                              copy[idx].relationship = e.target.value;
                              setExtraApplicants(copy);
                            }}
                            className="h-8 rounded-lg border border-slate-200 px-2 text-xs font-semibold"
                          >
                            {activeRelationships.map((r) => (
                              <option key={r} value={r}>
                                Rel: {r}
                              </option>
                            ))}
                          </select>
                          <input
                            value={ap.passportNumber}
                            onChange={(e) => {
                              const copy = [...extraApplicants];
                              copy[idx].passportNumber = e.target.value;
                              setExtraApplicants(copy);
                            }}
                            placeholder="Passport Number"
                            className="h-8 rounded-lg border border-slate-200 px-2.5 text-xs"
                          />
                        </div>

                        {renderDocUploadGrid(
                          `EXTRA-${idx}`,
                          ap.docs,
                          (docName, file) =>
                            readFileUnder2Mb(file, (dataUrl, fileName) =>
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
                            readFileUnder2Mb(file, (dataUrl, fileName) =>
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
                    ))}
                  </div>
                )}
              </section>

              {/* Section 9: Review */}
              <section className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4">
                <h3 className="mb-2 flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-emerald-800">
                  <CheckCircle2 className="h-4 w-4" />
                  Section 9 — Review &amp; Save
                </h3>
                <div className="grid grid-cols-1 gap-2 text-xs text-slate-700 sm:grid-cols-3">
                  <div>
                    <span className="font-semibold">Customer:</span>{' '}
                    {title} {fullName || '—'}
                  </div>
                  <div>
                    <span className="font-semibold">Country / Sector:</span>{' '}
                    {orderDestination} ({orderCategory})
                  </div>
                  <div>
                    <span className="font-semibold">Applicants:</span>{' '}
                    {applicationMode === 'MULTIPLE' ? applicantCount : 1} (
                    {applicationMode})
                  </div>
                </div>
              </section>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-6 py-3">
          <button
            type="button"
            onClick={onClose}
            className="h-9 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            Cancel
          </button>
          {entryMode === 'EXISTING' ? (
            <button
              type="button"
              disabled={!selectedExisting || submitting}
              onClick={handleSubmitExistingOrder}
              className="h-9 rounded-xl bg-[#E2136E] px-5 text-xs font-semibold text-white hover:bg-[#c8105f] disabled:opacity-50"
            >
              {submitting ? 'Saving...' : 'Create Application for Existing Customer'}
            </button>
          ) : (
            <button
              type="button"
              disabled={submitting}
              onClick={() => handleSubmitNewCustomer(false)}
              className="h-9 rounded-xl bg-[#E2136E] px-5 text-xs font-semibold text-white hover:bg-[#c8105f] disabled:opacity-50"
            >
              {submitting
                ? 'Saving Customer & Documents...'
                : 'Save Customer, Applicants & Documents'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
