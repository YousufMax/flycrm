'use client';

import React, { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import { amountToWords } from '@/lib/number-to-words';
import {
  CheckCircle2,
  ClipboardList,
  Clock,
  FileUp,
  PackageCheck,
  Plane,
  Plus,
  Printer,
  Trash2,
  X,
} from 'lucide-react';

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

const APPLICATION_STAGES = [
  'NEW',
  'DOCUMENTS_PENDING',
  'DOCUMENTS_SUBMITTED',
  'UNDER_VERIFICATION',
  'APPROVED',
  'IN_PROCESS',
  'BIOMETRIC_SCHEDULED',
  'EMBASSY_SUBMITTED',
  'PROCESSING',
  'DECISION_RECEIVED',
  'PASSPORT_READY_FOR_DELIVERY',
  'DELIVERED',
  'COMPLETED',
  'ON_HOLD',
  'ADDITIONAL_DOCUMENTS_REQUIRED',
  'CANCELLED',
  'REJECTED',
  'CLOSED',
];

interface CustomerOption {
  id: string;
  customerCode: string;
  fullName: string;
  phone?: string;
}

interface CustomFieldDef {
  id: string;
  fieldKey: string;
  label: string;
  fieldType: string;
  isRequired: boolean;
}

interface DocumentTemplateDef {
  id: string;
  sectionName?: string | null;
  country?: string | null;
  name: string;
  isRequired: boolean;
  maxSizeMb: number;
  isEnabled: boolean;
}

interface BusinessCategory {
  id: string;
  code: string;
  name: string;
  isEnabled: boolean;
  customFields: CustomFieldDef[];
  documentTemplates: DocumentTemplateDef[];
}

interface CaseDocumentItem {
  id: string;
  documentType: string;
  fileName: string;
  fileSizeBytes: number;
  createdAt: string;
}

interface ServiceCaseRow {
  id: string;
  caseCode: string;
  orderCode?: string | null;
  category: string;
  applicationType: string;
  destination?: string | null;
  supplierCost: string;
  regularPrice?: string;
  discount?: string;
  sellingPrice: string;
  advancePayment?: string;
  status: string;
  createdAt: string;
  details?: Record<string, unknown>;
  customer: {
    id: string;
    customerCode: string;
    fullName: string;
    phone?: string;
  };
  applicants?: Array<{
    applicant: { id: string; fullName: string; relationship: string };
  }>;
  statusHistory?: Array<{
    id: string;
    newStatus: string;
    description?: string | null;
    nextFollowUpAt?: string | null;
    createdAt: string;
  }>;
  passportCustody?: Array<{
    id: string;
    applicantName: string;
    passportNumber?: string | null;
    barcodeCode: string;
    officeHoldsPassport: boolean;
    officeHoldsDocs: boolean;
    deliveryMethod?: string | null;
    deliveryPhotoUrl?: string | null;
  }>;
}

function formatElapsed(isoDate: string): string {
  const diffMs = Math.max(0, Date.now() - new Date(isoDate).getTime());
  const hrs = Math.floor(diffMs / 3_600_000);
  const days = Math.floor(hrs / 24);
  if (days > 0) return `${days}d ${hrs % 24}h`;
  return `${hrs}h`;
}

function TravelOpsInner() {
  const searchParams = useSearchParams();
  const urlCat = searchParams?.get('category') ?? '';
  const [categories, setCategories] = useState<BusinessCategory[]>([]);
  const [customers, setCustomers] = useState<CustomerOption[]>([]);
  const [cases, setCases] = useState<ServiceCaseRow[]>([]);
  const [activeCat, setActiveCat] = useState<string>(urlCat || 'ALL');
  const [showCreate, setShowCreate] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Create Case Form
  const [customerId, setCustomerId] = useState('');
  const [category, setCategory] = useState(urlCat || 'TOURIST_VISA');

  useEffect(() => {
    if (urlCat) {
      setActiveCat(urlCat);
      setCategory(urlCat);
    } else {
      setActiveCat('ALL');
    }
  }, [urlCat]);
  const [applicationType, setApplicationType] = useState('SINGLE');
  const [destination, setDestination] = useState('');
  const [supplierCost, setSupplierCost] = useState('0');
  const [regularPrice, setRegularPrice] = useState('0');
  const [discount, setDiscount] = useState('0');
  const [sellingPrice, setSellingPrice] = useState('0');
  const [advancePayment, setAdvancePayment] = useState('0');
  const [customDetails, setCustomDetails] = useState<Record<string, string>>({});

  // Air Ticket specific fields
  const [tripType, setTripType] = useState<'ONE_WAY' | 'RETURN' | 'MULTI_CITY'>('ONE_WAY');
  const [flightScope, setFlightScope] = useState<'INTERNATIONAL' | 'DOMESTIC'>('INTERNATIONAL');
  const [flightLegs, setFlightLegs] = useState<
    Array<{ from: string; to: string; travelDate: string; returnDate: string }>
  >([{ from: 'Dhaka (DAC)', to: 'Dubai (DXB)', travelDate: '', returnDate: '' }]);

  // Airport Pickup / Digital Product specific fields
  const [flightNo, setFlightNo] = useState('');
  const [arrivalDateTime, setArrivalDateTime] = useState('');
  const [digitalProductType, setDigitalProductType] = useState('E-Sim Card');

  // Status Timeline Drawer
  const [statusCase, setStatusCase] = useState<ServiceCaseRow | null>(null);
  const [newStatus, setNewStatus] = useState('IN_PROCESS');
  const [statusNote, setStatusNote] = useState('');
  const [customerNote, setCustomerNote] = useState('');
  const [nextFollowUpAt, setNextFollowUpAt] = useState('');

  // Passport Custody Drawer
  const [custodyCase, setCustodyCase] = useState<ServiceCaseRow | null>(null);
  const [custodyName, setCustodyName] = useState('');
  const [custodyPassport, setCustodyPassport] = useState('');
  const [officeHoldsPassport, setOfficeHoldsPassport] = useState(true);
  const [officeHoldsDocs, setOfficeHoldsDocs] = useState(true);
  const [deliveryMethod, setDeliveryMethod] = useState('OFFICE_PICKUP');
  const [deliveryPhotoDataUrl, setDeliveryPhotoDataUrl] = useState<string | null>(null);
  const [latestBarcode, setLatestBarcode] = useState<string | null>(null);

  // 2 MB Document Checklist Drawer
  const [docsCase, setDocsCase] = useState<ServiceCaseRow | null>(null);
  const [caseDocs, setCaseDocs] = useState<CaseDocumentItem[]>([]);
  const [uploadingDoc, setUploadingDoc] = useState<string | null>(null);

  // 2-Copy Print Modal
  const [printCase, setPrintCase] = useState<ServiceCaseRow | null>(null);

  const loadAll = useCallback(async () => {
    const [catRes, custRes, caseRes] = await Promise.all([
      fetch(`${API_BASE}/config-center/categories`, { credentials: 'include' }),
      fetch(`${API_BASE}/operations/customers`, { credentials: 'include' }),
      fetch(`${API_BASE}/operations/cases`, { credentials: 'include' }),
    ]);

    if (catRes.ok) {
      const catData: BusinessCategory[] = await catRes.json();
      setCategories(catData.filter((c) => c.isEnabled));
    }
    if (custRes.ok) {
      const custData: CustomerOption[] = await custRes.json();
      setCustomers(custData);
      if (custData.length > 0 && !customerId) {
        setCustomerId(custData[0].id);
      }
    }
    if (caseRes.ok) {
      setCases(await caseRes.json());
    }
  }, [customerId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // Auto-calculate Net Selling Price = Regular Price - Discount
  useEffect(() => {
    const reg = Number(regularPrice) || 0;
    const disc = Number(discount) || 0;
    if (reg > 0) {
      setSellingPrice(String(Math.max(0, reg - disc)));
    }
  }, [regularPrice, discount]);

  const activeCategoryDef = categories.find((c) => c.code === category);

  const createApplication = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!customerId || !category) return;

    const detailsPayload: Record<string, unknown> = { ...customDetails };
    if (category === 'AIR_TICKET') {
      detailsPayload.tripType = tripType;
      detailsPayload.flightScope = flightScope;
      detailsPayload.flightLegs = flightLegs;
      detailsPayload.amountInWords = amountToWords(Number(sellingPrice) || 0, 'BDT');
    } else if (category === 'AIRPORT_PICKUPS') {
      detailsPayload.flightNo = flightNo;
      detailsPayload.arrivalDateTime = arrivalDateTime;
    } else if (category === 'DIGITAL_PRODUCTS') {
      detailsPayload.digitalProductType = digitalProductType;
    }

    const res = await fetch(`${API_BASE}/operations/cases`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        customerId,
        category,
        applicationType,
        destination:
          destination.trim() ||
          (category === 'AIR_TICKET'
            ? flightLegs.map((l) => `${l.from}->${l.to}`).join(' / ')
            : undefined),
        supplierCost,
        regularPrice,
        discount,
        sellingPrice,
        advancePayment,
        details: detailsPayload,
      }),
    });
    if (res.ok) {
      const created = await res.json();
      setShowCreate(false);
      setDestination('');
      setCustomDetails({});
      setNotice(
        `Application ${created.caseCode} (${created.orderCode ?? ''}) created.`,
      );
      await loadAll();
    } else {
      const data = await res.json();
      setError(data?.message ?? 'Failed to create application.');
    }
  };

  const updateStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!statusCase) return;
    const res = await fetch(
      `${API_BASE}/operations/cases/${statusCase.id}/status`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          newStatus,
          description: statusNote.trim() || undefined,
          customerVisibleNote: customerNote.trim() || undefined,
          nextFollowUpAt: nextFollowUpAt || undefined,
        }),
      },
    );
    if (res.ok) {
      setStatusCase(null);
      setStatusNote('');
      setCustomerNote('');
      setNextFollowUpAt('');
      setNotice(`Application ${statusCase.caseCode} moved to ${newStatus}.`);
      await loadAll();
    }
  };

  const saveCustody = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!custodyCase || !custodyName.trim()) return;
    setError(null);
    const res = await fetch(
      `${API_BASE}/operations/cases/${custodyCase.id}/custody`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          applicantName: custodyName.trim(),
          passportNumber: custodyPassport.trim() || undefined,
          passportReceived: officeHoldsPassport,
          docsReceivedInOffice: officeHoldsDocs,
          officeHoldsPassport,
          officeHoldsDocs,
          deliveryRequired: deliveryMethod !== 'OFFICE_PICKUP',
          deliveryMethod,
          deliveryPhotoDataUrl: deliveryPhotoDataUrl || undefined,
        }),
      },
    );
    if (res.ok) {
      const saved = await res.json();
      setLatestBarcode(saved.barcodeCode);
      setDeliveryPhotoDataUrl(null);
      setNotice(`Physical custody recorded (${saved.barcodeCode}).`);
      await loadAll();
    } else {
      const data = await res.json();
      setError(data?.message ?? 'Failed to save custody.');
    }
  };

  const openDocsDrawer = async (c: ServiceCaseRow) => {
    setDocsCase(c);
    setError(null);
    const res = await fetch(`${API_BASE}/operations/cases/${c.id}/documents`, {
      credentials: 'include',
    });
    if (res.ok) {
      setCaseDocs(await res.json());
    }
  };

  const handleChecklistUpload = async (
    templateName: string,
    file: File | undefined,
  ) => {
    if (!docsCase || !file) return;
    if (file.size > 2 * 1024 * 1024) {
      setError(`"${file.name}" exceeds the 2 MB maximum upload limit.`);
      return;
    }
    setError(null);
    setUploadingDoc(templateName);
    const reader = new FileReader();
    reader.onload = async () => {
      const res = await fetch(
        `${API_BASE}/operations/cases/${docsCase.id}/documents`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            documentType: templateName,
            fileName: file.name,
            dataUrl: String(reader.result),
          }),
        },
      );
      setUploadingDoc(null);
      if (res.ok) {
        setNotice(`Uploaded ${templateName} (${file.name}).`);
        await openDocsDrawer(docsCase);
      } else {
        const data = await res.json();
        setError(data?.message ?? 'Document upload failed.');
      }
    };
    reader.readAsDataURL(file);
  };

  const visibleCases =
    activeCat === 'ALL' ? cases : cases.filter((c) => c.category === activeCat);

  const docsCategoryDef = docsCase
    ? categories.find((cat) => cat.code === docsCase.category)
    : null;

  const groupedTemplates = (docsCategoryDef?.documentTemplates ?? [])
    .filter((t) => {
      if (!t.isEnabled) return false;
      if (!t.country || !docsCase?.destination) return true;
      return docsCase.destination
        .toLowerCase()
        .includes(t.country.split('/')[0].trim().toLowerCase());
    })
    .reduce<Record<string, DocumentTemplateDef[]>>((acc, t) => {
      const sec = t.sectionName || 'General Required Documents';
      if (!acc[sec]) acc[sec] = [];
      acc[sec].push(t);
      return acc;
    }, {});

  return (
    <AppShell title="Services & Applications">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4 print:hidden">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-extrabold tracking-tight text-slate-900">
            <Plane className="h-6 w-6 text-[#E2136E]" />
            Service Sectors, Client Files &amp; Passport Custody
          </h1>
          <p className="text-xs text-slate-500">
            Dedicated modules for Visa, Air Ticket, Students File (Bangladesh &amp; Malaysia), Foreign Medical, Digital Products &amp; Airport Pickups.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowCreate((v) => !v)}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#E2136E] px-4 text-xs font-semibold text-white shadow-sm hover:bg-[#c8105f]"
        >
          <Plus className="h-3.5 w-3.5" />
          New Service File
        </button>
      </div>

      {/* Dedicated Sector Tabs */}
      <div className="mb-5 flex flex-wrap gap-1.5 print:hidden">
        <button
          type="button"
          onClick={() => setActiveCat('ALL')}
          className={`rounded-xl px-3 py-1.5 text-xs font-semibold ${
            activeCat === 'ALL'
              ? 'bg-[#E2136E] text-white'
              : 'border border-slate-200 bg-white text-slate-600'
          }`}
        >
          All Sectors ({cases.length})
        </button>
        {categories.map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => setActiveCat(cat.code)}
            className={`rounded-xl px-3 py-1.5 text-xs font-semibold ${
              activeCat === cat.code
                ? 'bg-[#E2136E] text-white'
                : 'border border-slate-200 bg-white text-slate-600 hover:border-[#E2136E]/40'
            }`}
          >
            {cat.name}
          </button>
        ))}
      </div>

      {notice && (
        <div className="mb-4 flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800 print:hidden">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {notice}
          </span>
          <button type="button" onClick={() => setNotice(null)}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
      {error && (
        <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-800 print:hidden">
          {error}
        </div>
      )}

      {showCreate && (
        <form
          onSubmit={createApplication}
          className="mb-6 space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm print:hidden"
        >
          <h2 className="text-sm font-bold text-slate-900">
            Create New Service File ({activeCategoryDef?.name ?? category})
          </h2>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <select
              value={customerId}
              onChange={(e) => setCustomerId(e.target.value)}
              className="h-9 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs"
            >
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.customerCode} — {c.fullName}
                </option>
              ))}
            </select>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="h-9 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs"
            >
              {categories.map((cat) => (
                <option key={cat.id} value={cat.code}>
                  {cat.name}
                </option>
              ))}
            </select>
            <select
              value={applicationType}
              onChange={(e) => setApplicationType(e.target.value)}
              className="h-9 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs"
            >
              <option value="SINGLE">Single-Person</option>
              <option value="MULTIPLE">Multiple-Person</option>
              <option value="FAMILY">Family</option>
              <option value="GROUP">Group</option>
            </select>
            <input
              value={destination}
              onChange={(e) => setDestination(e.target.value)}
              placeholder="Country / Destination (e.g. Dubai, Malaysia)"
              className="h-9 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs"
            />
          </div>

          {/* Dedicated Air Ticket Trip Section (#34-#45) */}
          {category === 'AIR_TICKET' && (
            <div className="space-y-3 rounded-xl border border-pink-200 bg-pink-50/40 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold text-[#E2136E]">
                  Air Ticket Itinerary (One Way / Return / Multi-City)
                </div>
                <div className="flex gap-2">
                  <select
                    value={tripType}
                    onChange={(e) =>
                      setTripType(e.target.value as 'ONE_WAY' | 'RETURN' | 'MULTI_CITY')
                    }
                    className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold"
                  >
                    <option value="ONE_WAY">One Way</option>
                    <option value="RETURN">Return</option>
                    <option value="MULTI_CITY">Multi-City</option>
                  </select>
                  <select
                    value={flightScope}
                    onChange={(e) =>
                      setFlightScope(e.target.value as 'INTERNATIONAL' | 'DOMESTIC')
                    }
                    className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold"
                  >
                    <option value="INTERNATIONAL">International</option>
                    <option value="DOMESTIC">Domestic</option>
                  </select>
                  {tripType === 'MULTI_CITY' && (
                    <button
                      type="button"
                      onClick={() =>
                        setFlightLegs((prev) => [
                          ...prev,
                          { from: '', to: '', travelDate: '', returnDate: '' },
                        ])
                      }
                      className="h-8 rounded-lg bg-slate-900 px-2.5 text-[11px] font-semibold text-white"
                    >
                      + Add Sector
                    </button>
                  )}
                </div>
              </div>
              {flightLegs.map((leg, idx) => (
                <div key={idx} className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                  <input
                    value={leg.from}
                    onChange={(e) => {
                      const copy = [...flightLegs];
                      copy[idx].from = e.target.value;
                      setFlightLegs(copy);
                    }}
                    placeholder="From (e.g. Dhaka)"
                    className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                  />
                  <input
                    value={leg.to}
                    onChange={(e) => {
                      const copy = [...flightLegs];
                      copy[idx].to = e.target.value;
                      setFlightLegs(copy);
                    }}
                    placeholder="Destination (e.g. Dubai)"
                    className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                  />
                  <input
                    type="date"
                    value={leg.travelDate}
                    onChange={(e) => {
                      const copy = [...flightLegs];
                      copy[idx].travelDate = e.target.value;
                      setFlightLegs(copy);
                    }}
                    className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs"
                    title="Departure Date (Auto Calendar)"
                  />
                  {tripType === 'RETURN' && (
                    <input
                      type="date"
                      value={leg.returnDate}
                      onChange={(e) => {
                        const copy = [...flightLegs];
                        copy[idx].returnDate = e.target.value;
                        setFlightLegs(copy);
                      }}
                      className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs"
                      title="Return Date"
                    />
                  )}
                  {flightLegs.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setFlightLegs((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="inline-flex h-8 items-center justify-center rounded-lg border border-rose-200 bg-white text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Dedicated Digital Products (#69) / Airport Pickups (#70) */}
          {category === 'DIGITAL_PRODUCTS' && (
            <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-2">
              <select
                value={digitalProductType}
                onChange={(e) => setDigitalProductType(e.target.value)}
                className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold"
              >
                <option value="E-Sim Card">E-Sim Card</option>
                <option value="E-Arrival Card">E-Arrival Card</option>
                <option value="Both E-Sim & E-Arrival">Both E-Sim &amp; E-Arrival Card</option>
              </select>
            </div>
          )}

          {category === 'AIRPORT_PICKUPS' && (
            <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-2">
              <input
                value={flightNo}
                onChange={(e) => setFlightNo(e.target.value)}
                placeholder="Flight Number (e.g. EK-583)"
                className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs"
              />
              <input
                type="datetime-local"
                value={arrivalDateTime}
                onChange={(e) => setArrivalDateTime(e.target.value)}
                className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs"
              />
            </div>
          )}

          {/* Pricing: Regular, Discount, Net Selling, Advance, Supplier Cost */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-500">
                Regular Price
              </label>
              <input
                value={regularPrice}
                onChange={(e) => setRegularPrice(e.target.value)}
                type="number"
                className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-500">
                Discount (Customised)
              </label>
              <input
                value={discount}
                onChange={(e) => setDiscount(e.target.value)}
                type="number"
                className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-500">
                Total Selling Price
              </label>
              <input
                value={sellingPrice}
                onChange={(e) => setSellingPrice(e.target.value)}
                type="number"
                className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-bold"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-500">
                Advance Payment
              </label>
              <input
                value={advancePayment}
                onChange={(e) => setAdvancePayment(e.target.value)}
                type="number"
                className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-500">
                Supplier Cost
              </label>
              <input
                value={supplierCost}
                onChange={(e) => setSupplierCost(e.target.value)}
                type="number"
                className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <span>
              In Words:{' '}
              <strong>{amountToWords(Number(sellingPrice) || 0, 'BDT')}</strong>
            </span>
            <button
              type="submit"
              className="inline-flex h-9 items-center justify-center rounded-xl bg-[#E2136E] px-5 text-xs font-semibold text-white hover:bg-[#c8105f]"
            >
              Save Service File
            </button>
          </div>
        </form>
      )}

      {/* Service Files Table */}
      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm print:hidden">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
            <tr>
              <th className="px-4 py-3 font-semibold">App / Order ID</th>
              <th className="px-4 py-3 font-semibold">Customer</th>
              <th className="px-4 py-3 font-semibold">Sector &amp; Country</th>
              <th className="px-4 py-3 font-semibold">Rupok File Time</th>
              <th className="px-4 py-3 font-semibold">Selling / Margin</th>
              <th className="px-4 py-3 font-semibold">Stage</th>
              <th className="px-4 py-3 font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {visibleCases.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                  No files in this sector yet.
                </td>
              </tr>
            ) : (
              visibleCases.map((c) => {
                const margin = Number(c.sellingPrice) - Number(c.supplierCost);
                return (
                  <tr key={c.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="font-mono font-bold text-[#E2136E]">
                        {c.caseCode}
                      </div>
                      <div className="font-mono text-[10px] text-slate-500">
                        {c.orderCode} ({c.applicationType})
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <Link
                        href={`/crm/${c.customer.id}`}
                        className="font-semibold text-slate-900 hover:text-[#E2136E]"
                      >
                        {c.customer?.fullName}
                      </Link>
                      <div className="font-mono text-[10px] text-slate-500">
                        {c.customer?.customerCode}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-800">{c.category}</div>
                      <div className="text-[11px] text-slate-500">
                        {c.destination ?? 'Global'}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                        <Clock className="h-3 w-3 text-[#E2136E]" />
                        {formatElapsed(c.createdAt)}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">
                        ৳{Number(c.sellingPrice).toLocaleString()}
                      </div>
                      <div className="text-[11px] font-bold text-emerald-600">
                        Margin: ৳{margin.toLocaleString()}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded-full bg-pink-50 px-2.5 py-0.5 text-[11px] font-semibold text-[#E2136E]">
                        {c.status}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => openDocsDrawer(c)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:border-[#E2136E] hover:text-[#E2136E]"
                        >
                          <FileUp className="h-3 w-3" /> Docs (2MB)
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setStatusCase(c);
                            setNewStatus(c.status);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:border-[#E2136E] hover:text-[#E2136E]"
                        >
                          <ClipboardList className="h-3 w-3" /> Timeline
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setCustodyCase(c);
                            setCustodyName(c.customer?.fullName ?? '');
                            setLatestBarcode(
                              c.passportCustody?.[0]?.barcodeCode ?? null,
                            );
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:border-[#E2136E] hover:text-[#E2136E]"
                        >
                          <PackageCheck className="h-3 w-3" /> Custody
                        </button>
                        <button
                          type="button"
                          onClick={() => setPrintCase(c)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:border-[#E2136E] hover:text-[#E2136E]"
                        >
                          <Printer className="h-3 w-3" /> 2-Copy Print
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* 2 MB Checklist Document Upload Modal */}
      {docsCase && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 print:hidden">
          <div className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  Document Checklist (Max 2 MB/file) — {docsCase.caseCode}
                </h3>
                <p className="text-[11px] text-slate-500">
                  Sector: {docsCase.category} • Country:{' '}
                  {docsCase.destination ?? 'All Countries'} (Controlled by Admin Config Center)
                </p>
              </div>
              <button type="button" onClick={() => setDocsCase(null)}>
                <X className="h-4 w-4 text-slate-500" />
              </button>
            </div>
            <div className="flex-1 space-y-4 overflow-y-auto p-6 text-xs">
              {Object.entries(groupedTemplates).map(([section, tpls]) => (
                <div key={section} className="space-y-2">
                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#E2136E]">
                    {section}
                  </div>
                  {tpls.map((tpl) => {
                    const uploaded = caseDocs.filter(
                      (d) => d.documentType === tpl.name,
                    );
                    return (
                      <div
                        key={tpl.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3"
                      >
                        <div>
                          <div className="font-bold text-slate-900">
                            {tpl.name}{' '}
                            {tpl.isRequired && (
                              <span className="text-rose-600">*</span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            Max {tpl.maxSizeMb} MB • Uploaded: {uploaded.length}
                            {uploaded[0] ? ` (${uploaded[0].fileName})` : ''}
                          </div>
                        </div>
                        <label className="cursor-pointer rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-800">
                          {uploadingDoc === tpl.name
                            ? 'Uploading...'
                            : 'Upload (≤2MB)'}
                          <input
                            type="file"
                            accept=".pdf,.jpg,.jpeg,.png"
                            className="hidden"
                            onChange={(e) =>
                              handleChecklistUpload(tpl.name, e.target.files?.[0])
                            }
                          />
                        </label>
                      </div>
                    );
                  })}
                </div>
              ))}
              {Object.keys(groupedTemplates).length === 0 && (
                <p className="text-slate-500">
                  No enabled document templates for this sector.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 18-Stage Timeline Modal */}
      {statusCase && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 print:hidden">
          <form
            onSubmit={updateStatus}
            className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl"
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                Update 18-Stage Progress — {statusCase.caseCode}
              </h3>
              <button type="button" onClick={() => setStatusCase(null)}>
                <X className="h-4 w-4 text-slate-400" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <select
                value={newStatus}
                onChange={(e) => setNewStatus(e.target.value)}
                className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3"
              >
                {APPLICATION_STAGES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
              <input
                value={statusNote}
                onChange={(e) => setStatusNote(e.target.value)}
                placeholder="Internal staff remark"
                className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3"
              />
              <input
                value={customerNote}
                onChange={(e) => setCustomerNote(e.target.value)}
                placeholder="Customer-visible status note"
                className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3"
              />
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-500">
                  Next Follow-Up Date &amp; Time (Rupok Progress Timer)
                </label>
                <input
                  type="datetime-local"
                  value={nextFollowUpAt}
                  onChange={(e) => setNextFollowUpAt(e.target.value)}
                  className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3"
                />
              </div>
              <button
                type="submit"
                className="h-9 w-full rounded-xl bg-[#E2136E] font-semibold text-white"
              >
                Record Timeline Update
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Passport Custody, Sticker & Delivery Picture Modal */}
      {custodyCase && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 print:bg-white print:p-0">
          <form
            onSubmit={saveCustody}
            className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl print:shadow-none"
          >
            <div className="mb-4 flex items-center justify-between print:hidden">
              <h3 className="text-sm font-bold text-slate-900">
                Passport Receive / Delivery Sticker — {custodyCase.caseCode}
              </h3>
              <button type="button" onClick={() => setCustodyCase(null)}>
                <X className="h-4 w-4 text-slate-400" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <input
                value={custodyName}
                onChange={(e) => setCustodyName(e.target.value)}
                placeholder="Applicant Full Name *"
                className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 print:hidden"
              />
              <input
                value={custodyPassport}
                onChange={(e) => setCustodyPassport(e.target.value)}
                placeholder="Passport Number"
                className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 print:hidden"
              />
              <div className="flex flex-wrap gap-4 print:hidden">
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={officeHoldsPassport}
                    onChange={(e) => setOfficeHoldsPassport(e.target.checked)}
                  />
                  Office Holds Passport (Yes/No)
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={officeHoldsDocs}
                    onChange={(e) => setOfficeHoldsDocs(e.target.checked)}
                  />
                  Office Holds Original Docs (Yes/No)
                </label>
              </div>
              <select
                value={deliveryMethod}
                onChange={(e) => setDeliveryMethod(e.target.value)}
                className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 print:hidden"
              >
                <option value="OFFICE_PICKUP">Office Pickup (Receive in Office)</option>
                <option value="COURIER">Courier Dispatch (Deliver Passport &amp; Docs)</option>
                <option value="BY_HAND">By Hand Delivery</option>
              </select>
              <div className="print:hidden">
                <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                  Documents Delivery Picture (Optional, ≤2 MB)
                </label>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (!f || f.size > 2 * 1024 * 1024) return;
                    const r = new FileReader();
                    r.onload = () => setDeliveryPhotoDataUrl(String(r.result));
                    r.readAsDataURL(f);
                  }}
                  className="text-[11px]"
                />
              </div>
              <button
                type="submit"
                className="h-9 w-full rounded-xl bg-[#E2136E] font-semibold text-white print:hidden"
              >
                Save Custody &amp; Generate Sticker
              </button>

              {latestBarcode && (
                <div className="mt-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-center">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    Fly Foreign Passport Receive / Delivery Sticker
                  </p>
                  <p className="mt-1 font-mono text-base font-extrabold tracking-widest text-slate-900">
                    {latestBarcode}
                  </p>
                  <p className="text-[11px] text-slate-600">
                    {custodyCase.caseCode} • {custodyName} • Hold Passport:{' '}
                    {officeHoldsPassport ? 'YES' : 'NO'}
                  </p>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="mt-2 inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1 text-[11px] font-semibold text-slate-700 print:hidden"
                  >
                    <Printer className="h-3 w-3" /> Print Sticker
                  </button>
                </div>
              )}
            </div>
          </form>
        </div>
      )}

      {/* 2-Copy File Print Modal (#13: প্রতিটি ফাইল ২ টি করে প্রিন্ট হবে) */}
      {printCase && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 p-4 print:static print:bg-white print:p-0">
          <div className="mx-auto max-w-3xl space-y-6 rounded-2xl bg-white p-6 shadow-2xl print:space-y-0 print:p-0 print:shadow-none">
            <div className="flex justify-end gap-2 print:hidden">
              <button
                type="button"
                onClick={() => setPrintCase(null)}
                className="h-9 rounded-xl border border-slate-200 px-4 text-xs font-semibold"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#E2136E] px-4 text-xs font-semibold text-white"
              >
                <Printer className="h-3.5 w-3.5" /> Print 2 Copies (Office + Client)
              </button>
            </div>

            {['COPY 1 OF 2 — OFFICE COPY', 'COPY 2 OF 2 — CLIENT COPY'].map(
              (copyLabel, idx) => (
                <div
                  key={copyLabel}
                  className={`rounded-xl border border-slate-300 p-6 ${idx === 1 ? 'print:break-before-page' : ''}`}
                >
                  <div className="mb-3 flex items-center justify-between border-b border-slate-200 pb-2">
                    <div>
                      <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#E2136E]">
                        {copyLabel}
                      </div>
                      <h3 className="text-base font-extrabold text-slate-900">
                        Fly Foreign — Client Application File
                      </h3>
                    </div>
                    <div className="text-right font-mono text-xs">
                      <div>{printCase.caseCode}</div>
                      <div>{printCase.orderCode}</div>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <strong>Customer:</strong> {printCase.customer?.fullName} (
                      {printCase.customer?.customerCode})
                    </div>
                    <div>
                      <strong>Phone:</strong> {printCase.customer?.phone ?? '—'}
                    </div>
                    <div>
                      <strong>Sector:</strong> {printCase.category}
                    </div>
                    <div>
                      <strong>Destination:</strong> {printCase.destination ?? '—'}
                    </div>
                    <div>
                      <strong>Stage:</strong> {printCase.status}
                    </div>
                    <div>
                      <strong>Total Price:</strong> ৳
                      {Number(printCase.sellingPrice).toLocaleString()}
                    </div>
                  </div>
                </div>
              ),
            )}
          </div>
        </div>
      )}
    </AppShell>
  );
}

export default function TravelOpsPage() {
  return (
    <Suspense fallback={<div className="p-8 text-xs text-slate-500">Loading service sector...</div>}>
      <TravelOpsInner />
    </Suspense>
  );
}
