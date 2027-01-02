'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { PermissionAction } from '@fly-foreign/shared';
import { AppShell } from '@/components/AppShell';
import { useCompanySettings } from '@/lib/company-settings';
import { usePermissions } from '@/lib/permissions';
import {
  CustomerRegistrationModal,
  type RelationshipOptionItem,
} from '@/components/crm/CustomerRegistrationModal';
import {
  CORE_VISA_DOCS,
  DocumentChecklistGrid,
  type ChecklistDocDef,
  type CustomDocItem,
  type UploadedDocItem,
} from '@/components/crm/DocumentChecklistGrid';
import {
  OldCustomerAutoFillCard,
  type AutoFilledCustomerDetail,
} from '@/components/crm/OldCustomerAutoFillCard';
import {
  EMPTY_PRICING_COMMISSION,
  PricingAndCommissionSection,
  toEditableAmount,
  type EmployeeSelectOption,
  type PricingCommissionValue,
} from '@/components/crm/PricingAndCommissionSection';
import { SearchableCountrySelect } from '@/components/ui/country-phone-input';
import { InteractiveDonutCard } from '@/components/ui/interactive-donut-card';
import {
  CustodyPhotoPreview,
  CustodyStatusBadge,
  getCustodyState,
} from '@/components/ui/custody-badge';
import { amountToWords } from '@/lib/number-to-words';
import { buildWhatsAppUrl } from '@/lib/whatsapp';
import { WebcamCaptureModal } from '@/components/ui/WebcamCaptureModal';
import {
  buildCode39Bars,
  downloadBarcodeOnlyPdf,
  downloadCustodyBarcodeStickerPdf,
  downloadServiceFile2CopyPdf,
} from '@/lib/service-file-pdf';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ClipboardList,
  PieChart,
  Clock,
  Coins,
  Download,
  Eye,
  FileText,
  FileUp,
  ImagePlus,
  MessageCircle,
  FolderOpen,
  MoreHorizontal,
  PackageCheck,
  Plus,
  Printer,
  Search,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

interface CaseDeletePreview {
  id: string;
  caseCode: string;
  orderCode: string | null;
  category: string;
  status: string;
  currency: string;
  customerId: string;
  customerCode: string | null;
  customerName: string | null;
  remainingCustomerCaseCount: number;
  sellingPrice: number;
  supplierCost: number;
  profitAmount: number;
  invoiceCount: number;
  activeInvoiceTotal: number;
  activePaidTotal: number;
  paymentCount: number;
  paymentTotal: number;
  creditNoteCount: number;
  refundTotal: number;
  commissionCount: number;
  totalCommissionRecords: number;
  commissionTotal: number;
  settledCommissionCount: number;
  settledCommissionTotal: number;
  unsettledCommissionTotal: number;
  passportHeld: boolean;
  docsHeld: boolean;
  custodyCount: number;
  requiresSuperAdmin: boolean;
  canDelete: boolean;
}

const APPLICATION_STAGES = [
  'NEW',
  'DOCUMENTS_PENDING',
  'IN_PROCESS',
  'EMBASSY_SUBMITTED',
  'ON_HOLD',
  'APPROVED',
  'DELIVERED',
  'REJECTED',
  'CANCELLED',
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

const FALLBACK_CATEGORIES: BusinessCategory[] = [
  { id: 'cat-1', code: 'TOURIST_VISA', name: 'Tourist Visa', isEnabled: true, customFields: [], documentTemplates: [
    { id: 't1', sectionName: 'Passport & Identity', name: 'Previous Passport (JPG)', isRequired: false, maxSizeMb: 2, isEnabled: true },
    { id: 't2', sectionName: 'Passport & Identity', name: 'New Passport (Digital Image)', isRequired: true, maxSizeMb: 2, isEnabled: true },
    { id: 't3', sectionName: 'Travel & Financial', name: 'Hotel Booking', isRequired: true, maxSizeMb: 2, isEnabled: true },
    { id: 't4', sectionName: 'Travel & Financial', name: 'Air Ticket', isRequired: true, maxSizeMb: 2, isEnabled: true },
    { id: 't5', sectionName: 'Travel & Financial', name: 'Bank Statement', isRequired: true, maxSizeMb: 2, isEnabled: true },
    { id: 't6', sectionName: 'Business / Employment', name: 'Business Documents / Trade License', isRequired: false, maxSizeMb: 2, isEnabled: true },
  ] },
  { id: 'cat-2', code: 'TOUR_PACKAGE', name: 'Tour Package', isEnabled: true, customFields: [], documentTemplates: [] },
  { id: 'cat-3', code: 'INTERNATIONAL_STUDY', name: 'International Study', isEnabled: true, customFields: [], documentTemplates: [] },
  { id: 'cat-4', code: 'DIGITAL_PRODUCTS', name: 'Digital Products', isEnabled: true, customFields: [], documentTemplates: [] },
  { id: 'cat-5', code: 'FAMILY_VISA', name: 'Family Visa', isEnabled: true, customFields: [], documentTemplates: [] },
  { id: 'cat-6', code: 'AIRPORT_PICKUPS', name: 'Airport Pickups', isEnabled: true, customFields: [], documentTemplates: [] },
  { id: 'cat-7', code: 'ATTRACTION_TOUR', name: 'Attraction & Tour', isEnabled: true, customFields: [], documentTemplates: [] },
  { id: 'cat-8', code: 'FOREIGN_MEDICAL', name: 'Foreign Medical', isEnabled: true, customFields: [], documentTemplates: [] },
  { id: 'cat-9', code: 'PARTNERSHIP', name: 'Partnership', isEnabled: true, customFields: [], documentTemplates: [] },
  { id: 'cat-10', code: 'HOTEL_RESERVATION', name: 'Hotel Reservation', isEnabled: true, customFields: [], documentTemplates: [] },
  { id: 'cat-11', code: 'AIR_TICKET', name: 'Air Ticket', isEnabled: true, customFields: [], documentTemplates: [] },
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
  placeholder?: string | null;
  optionsJson?: string[];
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
  version?: number;
  reviewStatus?: string;
  isCurrentVersion?: boolean;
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
  branchId?: string;
  branchName?: string | null;
  branchCode?: string | null;
  branchAddress?: string | null;
  branchPhone?: string | null;
  branchEmail?: string | null;
  details?: Record<string, unknown>;
  invoices?: Array<{
    id: string;
    invoiceNumber: string;
    totalAmount: string;
    paidAmount: string;
    status: string;
  }>;
  customer: {
    id: string;
    customerCode: string;
    fullName: string;
    phone?: string;
    passportNumber?: string | null;
  };
  applicants?: Array<{
    applicant: {
      id: string;
      fullName: string;
      relationship: string;
      passportNumber?: string | null;
    };
  }>;
  statusHistory?: Array<{
    id: string;
    newStatus: string;
    description?: string | null;
    nextFollowUpAt?: string | null;
    createdAt: string;
  }>;
  branchRequireCustodyPhoto?: boolean;
  passportCustody?: Array<{
    id: string;
    applicantId?: string | null;
    applicantName: string;
    passportNumber?: string | null;
    barcodeCode: string;
    officeHoldsPassport: boolean;
    officeHoldsDocs: boolean;
    heldCategories?: string[] | null;
    submittedByName?: string | null;
    receivedByName?: string | null;
    deliveredDate?: string | null;
    deliveryMethod?: string | null;
    deliveryAddress?: string | null;
    receivedPhotoUrl?: string | null;
    deliveryPhotoUrl?: string | null;
    receiverName?: string | null;
    receiverPhone?: string | null;
    internalRemarks?: string | null;
  }>;
}

const HELD_BY_FLY_FOREIGN_PRESETS = [
  'Office Document',
  'Original Certificate',
  'Result',
  'Passport',
] as const;

function formatElapsed(isoDate: string): string {
  const diffMs = Math.max(0, Date.now() - new Date(isoDate).getTime());
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return 'Now';
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  const days = Math.floor(hrs / 24);
  if (days < 14) return `${days}d`;
  const weeks = Math.floor(days / 7);
  if (days < 60) return `${weeks}w`;
  return `${Math.floor(days / 30)}mo`;
}

function getAgeTone(isoDate: string, status: string): string {
  const norm = status.trim().toUpperCase().replace(/\s+/g, '_');
  if (['APPROVED', 'DELIVERED', 'COMPLETED', 'CLOSED', 'CANCELLED', 'REJECTED'].includes(norm)) {
    return 'bg-slate-100 text-slate-500';
  }
  const days = Math.floor(Math.max(0, Date.now() - new Date(isoDate).getTime()) / 86_400_000);
  if (days >= 7) return 'bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-200/70';
  if (days >= 3) return 'bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-200/70';
  return 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200/70';
}

function formatCreatedTooltip(isoDate: string): string {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function formatEnumLabel(val: string): string {
  return val
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function TravelOpsInner() {
  const { settings: company } = useCompanySettings();
  const searchParams = useSearchParams();
  const urlCat = searchParams?.get('category') ?? '';
  const { ctx, can, canAny } = usePermissions();
  const canCreateClient = Boolean(ctx?.isOwnership) || canAny(['crm', 'customers'], PermissionAction.CREATE);
  const canCreateCase = Boolean(ctx?.isOwnership) || can('travel_ops', PermissionAction.CREATE);
  const canEditCase = Boolean(ctx?.isOwnership) || can('travel_ops', PermissionAction.EDIT);
  const canDeleteCase = Boolean(ctx?.isOwnership) || can('travel_ops', PermissionAction.DELETE);

  const [categories, setCategories] = useState<BusinessCategory[]>(FALLBACK_CATEGORIES);
  const [customers, setCustomers] = useState<CustomerOption[]>([]);
  const [employees, setEmployees] = useState<EmployeeSelectOption[]>([]);
  const [branches, setBranches] = useState<Array<{ id: string; code: string; name: string; city: string; isActive?: boolean }>>([]);
  const [branchFilter, setBranchFilter] = useState<string>('ALL');
  const [custodyFilter, setCustodyFilter] = useState<string>('ALL');
  const [createBranchId, setCreateBranchId] = useState<string>('');
  const [cases, setCases] = useState<ServiceCaseRow[]>([]);
  const [activeCat, setActiveCat] = useState<string>(urlCat || 'ALL');
  const [tableSearch, setTableSearch] = useState('');
  const [showCharts, setShowCharts] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [autoFilledDetail, setAutoFilledDetail] = useState<AutoFilledCustomerDetail | null>(null);
  const [showAddClient, setShowAddClient] = useState(false);
  const [relationships, setRelationships] = useState<RelationshipOptionItem[]>([]);
  const [authNeeded, setAuthNeeded] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openRowMenuId, setOpenRowMenuId] = useState<string | null>(null);
  const [deleteTargetCase, setDeleteTargetCase] = useState<ServiceCaseRow | null>(null);
  const [deletePreview, setDeletePreview] = useState<CaseDeletePreview | null>(null);
  const [deletePreviewLoading, setDeletePreviewLoading] = useState(false);
  const [deleteModalError, setDeleteModalError] = useState<string | null>(null);
  const [deletingCase, setDeletingCase] = useState(false);

  // Create Case Form
  const [customerId, setCustomerId] = useState('');
  const [category, setCategory] = useState(urlCat || 'TOURIST_VISA');
  const [applicationType, setApplicationType] = useState('SINGLE');
  const [destination, setDestination] = useState('United Arab Emirates');
  const [supplierCost, setSupplierCost] = useState('');
  const [regularPrice, setRegularPrice] = useState('');
  const [discount, setDiscount] = useState('');
  const [sellingPrice, setSellingPrice] = useState('');
  const [advancePayment, setAdvancePayment] = useState('');
  const [assignedEmployeeId, setAssignedEmployeeId] = useState('');
  const [commissionType, setCommissionType] = useState<
    'NONE' | 'FIXED' | 'PERCENT_SELLING' | 'PERCENT_MARGIN'
  >('NONE');
  const [commissionValue, setCommissionValue] = useState('');
  const [editPriceCase, setEditPriceCase] = useState<ServiceCaseRow | null>(null);
  const [editPricing, setEditPricing] =
    useState<PricingCommissionValue>(EMPTY_PRICING_COMMISSION);

  const openEditPriceModal = (c: ServiceCaseRow) => {
    setEditPriceCase(c);
    setEditPricing({
      regularPrice: toEditableAmount(c.regularPrice ?? c.sellingPrice),
      discount: toEditableAmount(c.discount),
      sellingPrice: toEditableAmount(c.sellingPrice),
      advancePayment: toEditableAmount(c.advancePayment),
      supplierCost: toEditableAmount(c.supplierCost),
      assignedEmployeeId: '',
      commissionType: 'NONE',
      commissionValue: '',
    });
  };
  const [customDetails, setCustomDetails] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  // Inline Document Uploads during Create
  const [draftDocs, setDraftDocs] = useState<Record<string, UploadedDocItem>>({});
  const [customDraftDocs, setCustomDraftDocs] = useState<CustomDocItem[]>([]);

  // Inline Physical Custody during Create
  const [initHoldsPassport, setInitHoldsPassport] = useState(false);
  const [initHoldsDocs, setInitHoldsDocs] = useState(false);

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
  const [customDigitalProduct, setCustomDigitalProduct] = useState('');

  // Status Timeline Drawer
  const [statusCase, setStatusCase] = useState<ServiceCaseRow | null>(null);
  const [newStatus, setNewStatus] = useState('IN_PROCESS');
  const [customStatus, setCustomStatus] = useState('');
  const [statusNote, setStatusNote] = useState('');
  const [customerNote, setCustomerNote] = useState('');
  const [nextFollowUpAt, setNextFollowUpAt] = useState('');

  // Passport Custody Drawer
  const [custodyCase, setCustodyCase] = useState<ServiceCaseRow | null>(null);
  const [custodyApplicantId, setCustodyApplicantId] = useState<string>('');
  const [custodyName, setCustodyName] = useState('');
  const [custodyPassport, setCustodyPassport] = useState('');
  const [custodySubmittedBy, setCustodySubmittedBy] = useState('');
  const [custodyReceivedBy, setCustodyReceivedBy] = useState('');
  const [heldCategories, setHeldCategories] = useState<string[]>(['Passport']);
  const [customHeldEnabled, setCustomHeldEnabled] = useState(false);
  const [customHeldDraft, setCustomHeldDraft] = useState('');
  const [officeHoldsPassport, setOfficeHoldsPassport] = useState(true);
  const [officeHoldsDocs, setOfficeHoldsDocs] = useState(false);
  const [deliveryMethod, setDeliveryMethod] = useState('OFFICE_PICKUP');
  const [customDeliveryMethod, setCustomDeliveryMethod] = useState('');
  const [custodyDeliveryAddress, setCustodyDeliveryAddress] = useState('');
  const [custodyRemarks, setCustodyRemarks] = useState('');
  const [receivedPhotoDataUrl, setReceivedPhotoDataUrl] = useState<string | null>(null);
  const [savedReceivedPhotoUrl, setSavedReceivedPhotoUrl] = useState<string | null>(null);
  const [clearReceivedPhoto, setClearReceivedPhoto] = useState(false);
  const [deliveryPhotoDataUrl, setDeliveryPhotoDataUrl] = useState<string | null>(null);
  const [savedCustodyPhotoUrl, setSavedCustodyPhotoUrl] = useState<string | null>(null);
  const [clearDeliveryPhoto, setClearDeliveryPhoto] = useState(false);
  const [custodyPhotoExceptionReason, setCustodyPhotoExceptionReason] = useState('');
  const [cameraTarget, setCameraTarget] = useState<'RECEIVED' | 'DELIVERED' | null>(null);
  const [custodyMarkDelivered, setCustodyMarkDelivered] = useState(false);
  const [custodyReceiverName, setCustodyReceiverName] = useState('');
  const [custodyReceiverPhone, setCustodyReceiverPhone] = useState('');
  const [latestBarcode, setLatestBarcode] = useState<string | null>(null);
  const [savingCustody, setSavingCustody] = useState(false);
  const [custodyModalError, setCustodyModalError] = useState<string | null>(null);
  const [custodyModalNotice, setCustodyModalNotice] = useState<string | null>(null);
  const [printing2Copy, setPrinting2Copy] = useState(false);

  // 2 MB Document Checklist Drawer
  const [docsCase, setDocsCase] = useState<ServiceCaseRow | null>(null);
  const [caseDocs, setCaseDocs] = useState<CaseDocumentItem[]>([]);
  const [loadingDocs, setLoadingDocs] = useState(false);
  const [uploadingDoc, setUploadingDoc] = useState<string | null>(null);
  const [docsModalError, setDocsModalError] = useState<string | null>(null);
  const [docsModalNotice, setDocsModalNotice] = useState<string | null>(null);
  const [customDocType, setCustomDocType] = useState('');
  const [customDocMaxMb, setCustomDocMaxMb] = useState<number>(5);
  const [docsTab, setDocsTab] = useState<'FILES' | 'UPLOAD'>('FILES');
  const [previewDoc, setPreviewDoc] = useState<CaseDocumentItem | null>(null);
  const [previewBlobUrl, setPreviewBlobUrl] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  // 2-Copy Print Modal
  const [printCase, setPrintCase] = useState<ServiceCaseRow | null>(null);

  useEffect(() => {
    if (urlCat) {
      setActiveCat(urlCat);
      setCategory(urlCat);
    } else {
      setActiveCat('ALL');
    }
  }, [urlCat]);

  const loadAll = useCallback(async () => {
    const [catRes, custRes, caseRes, relRes, empRes, brRes] = await Promise.all([
      fetch(`${API_BASE}/config-center/categories`, { credentials: 'include' }),
      fetch(`${API_BASE}/operations/customers`, { credentials: 'include' }),
      fetch(`${API_BASE}/operations/cases`, { credentials: 'include' }),
      fetch(`${API_BASE}/operations/relationships`, { credentials: 'include' }),
      fetch(`${API_BASE}/employees/assignable`, { credentials: 'include' }),
      fetch(`${API_BASE}/organization/branches`, { credentials: 'include' }),
    ]);

    if (empRes.ok) {
      setEmployees(await empRes.json());
    }
    if (brRes.ok) {
      const brList = await brRes.json();
      const activeBrs = Array.isArray(brList)
        ? brList.filter((b: { isActive?: boolean }) => b.isActive !== false)
        : [];
      setBranches(activeBrs);
      if (activeBrs.length > 0) {
        setCreateBranchId((prev) => prev || activeBrs[0].id);
      }
    }
    if (relRes.ok) {
      setRelationships(await relRes.json());
    }

    if (catRes.status === 401 || custRes.status === 401 || caseRes.status === 401) {
      setAuthNeeded(true);
    } else {
      setAuthNeeded(false);
    }

    if (catRes.ok) {
      const catData: BusinessCategory[] = await catRes.json();
      const enabled = catData.filter((c) => c.isEnabled);
      if (enabled.length > 0) setCategories(enabled);
    }
    if (custRes.ok) {
      const custData: CustomerOption[] = await custRes.json();
      setCustomers(custData);
      if (custData.length > 0) {
        setCustomerId((prev) => prev || custData[0].id);
      }
    }
    if (caseRes.ok) {
      setCases(await caseRes.json());
    } else if (caseRes.status !== 401) {
      const err = await caseRes.json().catch(() => null);
      setError(err?.message ?? `Unable to load service files (HTTP ${caseRes.status}).`);
    }
  }, []);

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

  // Checklist templates filtered by selected Category + Application Country
  const createChecklistGrouped = useMemo(() => {
    const tpls = (activeCategoryDef?.documentTemplates ?? []).filter((t) => {
      if (!t.isEnabled) return false;
      if (!t.country || !destination.trim()) return true;
      return destination
        .toLowerCase()
        .includes(t.country.split('/')[0].trim().toLowerCase());
    });
    return tpls.reduce<Record<string, DocumentTemplateDef[]>>((acc, t) => {
      const sec = t.sectionName || 'Required Documents';
      if (!acc[sec]) acc[sec] = [];
      acc[sec].push(t);
      return acc;
    }, {});
  }, [activeCategoryDef, destination]);

  const createDocsList: ChecklistDocDef[] = useMemo(() => {
    const items: ChecklistDocDef[] = Object.entries(createChecklistGrouped).flatMap(
      ([sectionName, list]) =>
        list.map((t) => ({
          id: t.id,
          name: t.name,
          sectionName,
          formatLabel: `PDF / JPG / PNG • Max ${t.maxSizeMb ?? 2} MB`,
          isRequired: t.isRequired,
          maxSizeMb: t.maxSizeMb ?? 2,
        })),
    );
    if (activeCategoryDef && !activeCategoryDef.id.startsWith('cat-')) {
      return items;
    }
    return items.length > 0 ? items : CORE_VISA_DOCS;
  }, [createChecklistGrouped, activeCategoryDef]);

  const createApplication = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!customerId) {
      setError('Please select a Customer first (or register one in CRM & Leads).');
      return;
    }
    if (!category) return;

    setSubmitting(true);
    try {
      const detailsPayload: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(customDetails)) {
        if (k.endsWith('__custom')) continue;
        detailsPayload[k] =
          v === '__CUSTOM__'
            ? (customDetails[`${k}__custom`] ?? '').trim() || 'Custom'
            : v;
      }
      if (category === 'AIR_TICKET') {
        detailsPayload.tripType = tripType;
        detailsPayload.flightScope = flightScope;
        detailsPayload.flightLegs = flightLegs;
        detailsPayload.amountInWords = amountToWords(Number(sellingPrice) || 0, 'BDT');
      } else if (category === 'AIRPORT_PICKUPS') {
        detailsPayload.flightNo = flightNo;
        detailsPayload.arrivalDateTime = arrivalDateTime;
      } else if (category === 'DIGITAL_PRODUCTS') {
        detailsPayload.digitalProductType =
          digitalProductType === '__CUSTOM__'
            ? customDigitalProduct.trim() || 'Custom Digital Product'
            : digitalProductType;
      }

      const res = await fetch(`${API_BASE}/operations/cases`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          customerId,
          branchId: createBranchId || undefined,
          category,
          applicationType,
          destination:
            destination.trim() ||
            (category === 'AIR_TICKET'
              ? flightLegs.map((l) => `${l.from}->${l.to}`).join(' / ')
              : undefined),
          supplierCost: supplierCost || '0',
          regularPrice: regularPrice || '0',
          discount: discount || '0',
          sellingPrice: sellingPrice || '0',
          advancePayment: advancePayment || '0',
          assignedEmployeeId: assignedEmployeeId || undefined,
          commissionType,
          commissionValue: commissionValue || undefined,
          details: detailsPayload,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        setError(data?.message ?? 'Failed to create service file.');
        return;
      }

      const created = await res.json();

      // Upload all attached checklist + custom documents (<= 2 MB)
      const allUploads = [
        ...Object.values(draftDocs),
        ...customDraftDocs.map((c) => ({
          docName: c.docName,
          fileName: c.fileName,
          dataUrl: c.dataUrl,
          maxSizeMb: c.maxMb,
        })),
      ];
      let uploadedCount = 0;
      const uploadFailures: string[] = [];
      for (const doc of allUploads) {
        const upRes = await fetch(`${API_BASE}/operations/cases/${created.id}/documents`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            documentType: doc.docName,
            fileName: doc.fileName,
            dataUrl: doc.dataUrl,
            ...(doc.maxSizeMb ? { maxSizeMb: doc.maxSizeMb } : {}),
          }),
        });
        if (upRes.ok) {
          uploadedCount += 1;
        } else {
          const upErr = await upRes.json().catch(() => null);
          uploadFailures.push(`${doc.docName}: ${upErr?.message ?? `HTTP ${upRes.status}`}`);
        }
      }

      // Record initial passport/docs custody if checked
      let custodyWarning = '';
      if (initHoldsPassport || initHoldsDocs) {
        const cust = customers.find((c) => c.id === customerId);
        const custRes = await fetch(`${API_BASE}/operations/cases/${created.id}/custody`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            applicantName: cust?.fullName ?? 'Primary Applicant',
            passportReceived: initHoldsPassport,
            docsReceivedInOffice: initHoldsDocs,
            officeHoldsPassport: initHoldsPassport,
            officeHoldsDocs: initHoldsDocs,
            deliveryRequired: false,
            deliveryMethod: 'OFFICE_PICKUP',
            skipPhotoPolicy: true,
          }),
        });
        if (!custRes.ok) {
          const custErr = await custRes.json().catch(() => null);
          custodyWarning = custErr?.message ?? `Custody record failed (HTTP ${custRes.status})`;
        }
      }

      setDraftDocs({});
      setCustomDraftDocs([]);
      setCustomDetails({});
      setInitHoldsPassport(false);
      setInitHoldsDocs(false);
      setSupplierCost('');
      setRegularPrice('');
      setDiscount('');
      setSellingPrice('');
      setAdvancePayment('');
      setAssignedEmployeeId('');
      setCommissionType('NONE');
      setCommissionValue('');
      setShowCreate(false);
      if (uploadFailures.length > 0 || custodyWarning) {
        setError(
          [
            uploadFailures.length > 0
              ? `Some documents failed to upload: ${uploadFailures.join('; ')}`
              : null,
            custodyWarning ? `Passport custody warning: ${custodyWarning}` : null,
          ]
            .filter(Boolean)
            .join(' • '),
        );
      }
      setNotice(
        `Service File ${created.caseCode} (${created.orderCode ?? ''}) created with ${uploadedCount}/${allUploads.length} uploaded document(s).`,
      );
      await loadAll();
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveEditedPricing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editPriceCase) return;
    setError(null);
    const res = await fetch(
      `${API_BASE}/operations/cases/${editPriceCase.id}/pricing`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          regularPrice: editPricing.regularPrice || '0',
          discount: editPricing.discount || '0',
          sellingPrice: editPricing.sellingPrice || '0',
          advancePayment: editPricing.advancePayment || '0',
          supplierCost: editPricing.supplierCost || '0',
          assignedEmployeeId: editPricing.assignedEmployeeId || undefined,
          commissionType: editPricing.commissionType,
          commissionValue: editPricing.commissionValue || undefined,
        }),
      },
    );
    if (res.ok) {
      setNotice(`Updated pricing & commission for ${editPriceCase.caseCode}.`);
      setEditPriceCase(null);
      await loadAll();
    } else {
      const data = await res.json().catch(() => null);
      setError(data?.message ?? 'Failed to update pricing.');
    }
  };

  const handleDeleteCase = async (c: ServiceCaseRow) => {
    setError(null);
    setDeleteTargetCase(c);
    setDeletePreview(null);
    setDeleteModalError(null);
    setDeletePreviewLoading(true);
    try {
      const res = await fetch(`${API_BASE}/operations/cases/${c.id}/delete-preview`, {
        credentials: 'include',
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data) {
        setDeletePreview(data as CaseDeletePreview);
      } else {
        setDeleteModalError(data?.message ?? 'Could not load delete impact preview.');
      }
    } catch {
      setDeleteModalError('Network error while loading delete impact preview.');
    } finally {
      setDeletePreviewLoading(false);
    }
  };

  const closeDeleteModal = () => {
    if (deletingCase) return;
    setDeleteTargetCase(null);
    setDeletePreview(null);
    setDeleteModalError(null);
  };

  const confirmDeleteCase = async () => {
    if (!deleteTargetCase || deletingCase) return;
    setDeletingCase(true);
    setDeleteModalError(null);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/operations/cases/${deleteTargetCase.id}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      const data = await res.json().catch(() => null);
      if (res.ok) {
        const parts: string[] = [`Service file ${deleteTargetCase.caseCode} deleted.`];
        if (data?.deletedInvoiceCount > 0) {
          parts.push(`Invoices removed: ${data.deletedInvoiceCount}`);
        }
        if (data?.deletedCommissionCount > 0) {
          parts.push(`Commissions removed: ${Number(data.deletedCommissionTotal || 0).toLocaleString()}`);
        }
        if (data?.reversedJournalCount > 0) {
          parts.push(`Ledger entries auto-reversed: ${data.reversedJournalCount}`);
        }
        setNotice(parts.join(' • '));
        setDeleteTargetCase(null);
        setDeletePreview(null);
        await loadAll();
      } else {
        setDeleteModalError(data?.message ?? 'Could not delete service file.');
      }
    } catch {
      setDeleteModalError('Network error while deleting service file.');
    } finally {
      setDeletingCase(false);
    }
  };

  const handleDeleteCaseDocument = async (docId: string, fileName: string) => {
    if (!docsCase) return;
    if (!window.confirm(`Remove document "${fileName}"?`)) return;
    setError(null);
    const res = await fetch(
      `${API_BASE}/operations/cases/${docsCase.id}/documents/${docId}`,
      {
        method: 'DELETE',
        credentials: 'include',
      },
    );
    if (res.ok) {
      const msg = `Removed "${fileName}".`;
      setNotice(msg);
      setDocsModalNotice(msg);
      await openDocsDrawer(docsCase, true);
    } else {
      const data = await res.json().catch(() => null);
      const msg = data?.message ?? 'Could not remove document.';
      setError(msg);
      setDocsModalError(msg);
    }
  };

  const updateStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!statusCase) return;
    const resolvedStatus =
      newStatus === '__CUSTOM__'
        ? customStatus.trim() || 'In Process'
        : newStatus;
    const res = await fetch(
      `${API_BASE}/operations/cases/${statusCase.id}/status`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          newStatus: resolvedStatus,
          description: statusNote.trim() || undefined,
          customerVisibleNote: customerNote.trim() || undefined,
          nextFollowUpAt: nextFollowUpAt || undefined,
        }),
      },
    );
    if (res.ok) {
      setStatusCase(null);
      setCustomStatus('');
      setStatusNote('');
      setCustomerNote('');
      setNextFollowUpAt('');
      setNotice(`Application ${statusCase.caseCode} moved to ${formatEnumLabel(resolvedStatus)}.`);
      await loadAll();
    } else {
      const data = await res.json().catch(() => null);
      setError(data?.message ?? 'Failed to update status. Please try again.');
    }
  };

  const syncHeldFlagsFromCategories = (cats: string[]) => {
    const holdsPass = cats.some((c) => c.toLowerCase() === 'passport');
    const holdsOther = cats.some((c) => c.toLowerCase() !== 'passport');
    setOfficeHoldsPassport(holdsPass);
    setOfficeHoldsDocs(holdsOther);
  };

  const toggleHeldCategory = (label: string) => {
    setHeldCategories((prev) => {
      const exists = prev.some((x) => x.toLowerCase() === label.toLowerCase());
      const next = exists
        ? prev.filter((x) => x.toLowerCase() !== label.toLowerCase())
        : [...prev, label];
      syncHeldFlagsFromCategories(next);
      return next;
    });
  };

  const addCustomHeldCategory = () => {
    const clean = customHeldDraft.trim();
    if (!clean) return;
    setHeldCategories((prev) => {
      if (prev.some((x) => x.toLowerCase() === clean.toLowerCase())) {
        return prev;
      }
      const next = [...prev, clean];
      syncHeldFlagsFromCategories(next);
      return next;
    });
    setCustomHeldDraft('');
  };

  const loadCustodyFormForApplicant = (
    c: ServiceCaseRow,
    selectedAppId?: string,
  ) => {
    const appList = c.applicants ?? [];
    const targetApp = selectedAppId
      ? appList.find((a) => a.applicant.id === selectedAppId)?.applicant
      : appList[0]?.applicant;
    const resolvedAppId = targetApp?.id ?? '';

    const existing = resolvedAppId
      ? c.passportCustody?.find((pc) => pc.applicantId === resolvedAppId) ??
        (appList.length <= 1 ? c.passportCustody?.[0] : undefined)
      : c.passportCustody?.[0];

    const autoName =
      existing?.applicantName?.trim() ||
      targetApp?.fullName?.trim() ||
      c.customer?.fullName?.trim() ||
      '';
    const autoPassport =
      existing?.passportNumber?.trim() ||
      targetApp?.passportNumber?.trim() ||
      (appList.length <= 1 ? c.customer?.passportNumber?.trim() : '') ||
      '';

    const presetSet = new Set(
      HELD_BY_FLY_FOREIGN_PRESETS.map((p) => p.toLowerCase()),
    );
    const derivedCats: string[] = existing
      ? Array.isArray(existing.heldCategories) && existing.heldCategories.length > 0
        ? existing.heldCategories.filter(
            (v): v is string => typeof v === 'string' && v.trim().length > 0,
          )
        : [
            ...(existing.officeHoldsPassport ? ['Passport'] : []),
            ...(existing.officeHoldsDocs ? ['Office Document'] : []),
          ]
      : ['Passport'];
    const hasCustom = derivedCats.some((item) => !presetSet.has(item.toLowerCase()));

    setCustodyApplicantId(resolvedAppId);
    setCustodyName(autoName);
    setCustodyPassport(autoPassport);
    setCustodySubmittedBy(existing?.submittedByName ?? '');
    setCustodyReceivedBy(existing?.receivedByName ?? '');
    setHeldCategories(derivedCats);
    setCustomHeldEnabled(hasCustom);
    setCustomHeldDraft('');
    setOfficeHoldsPassport(
      existing ? Boolean(existing.officeHoldsPassport) : true,
    );
    setOfficeHoldsDocs(existing ? Boolean(existing.officeHoldsDocs) : false);
    const dm = existing?.deliveryMethod || 'OFFICE_PICKUP';
    if (dm === 'OFFICE_PICKUP' || dm === 'COURIER' || dm === 'BY_HAND') {
      setDeliveryMethod(dm);
      setCustomDeliveryMethod('');
    } else {
      setDeliveryMethod('__CUSTOM__');
      setCustomDeliveryMethod(dm);
    }
    setCustodyDeliveryAddress(existing?.deliveryAddress ?? '');
    setCustodyRemarks(existing?.internalRemarks ?? '');
    setReceivedPhotoDataUrl(null);
    setSavedReceivedPhotoUrl(existing?.receivedPhotoUrl ?? null);
    setClearReceivedPhoto(false);
    setDeliveryPhotoDataUrl(null);
    setSavedCustodyPhotoUrl(existing?.deliveryPhotoUrl ?? null);
    setClearDeliveryPhoto(false);
    setCustodyPhotoExceptionReason('');
    setCustodyMarkDelivered(Boolean(existing?.deliveredDate));
    setCustodyReceiverName(existing?.receiverName ?? '');
    setCustodyReceiverPhone(existing?.receiverPhone ?? '');
    setLatestBarcode(existing?.barcodeCode ?? null);
    setCustodyModalError(null);
    setCustodyModalNotice(null);
  };

  const openCustodyModal = (c: ServiceCaseRow) => {
    setCustodyCase(c);
    loadCustodyFormForApplicant(c, c.applicants?.[0]?.applicant?.id);
  };

  const saveCustody = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!custodyCase || !custodyName.trim()) {
      setCustodyModalError('Applicant Full Name is required.');
      return;
    }
    // Auto-include any pending custom category text the staff typed without clicking + Add
    const pendingCustom = customHeldEnabled ? customHeldDraft.trim() : '';
    const finalHeldCategories =
      pendingCustom &&
      !heldCategories.some((x) => x.toLowerCase() === pendingCustom.toLowerCase())
        ? [...heldCategories, pendingCustom]
        : heldCategories;
    const finalHoldsPassport = custodyMarkDelivered
      ? false
      : finalHeldCategories.some((c) => c.toLowerCase() === 'passport');
    const finalHoldsDocs = custodyMarkDelivered
      ? false
      : finalHeldCategories.some((c) => c.toLowerCase() !== 'passport');

    const effectiveReceivedPhoto =
      receivedPhotoDataUrl || (!clearReceivedPhoto ? savedReceivedPhotoUrl : null);
    const effectiveDeliveryPhoto =
      deliveryPhotoDataUrl || (!clearDeliveryPhoto ? savedCustodyPhotoUrl : null);
    if (custodyCase.branchRequireCustodyPhoto) {
      if (
        custodyMarkDelivered &&
        !effectiveDeliveryPhoto &&
        !custodyPhotoExceptionReason.trim()
      ) {
        setCustodyModalError(
          'Branch policy requires a Delivery Proof Photo (or enter an exception reason below).',
        );
        return;
      }
      if (
        !custodyMarkDelivered &&
        finalHoldsPassport &&
        !effectiveReceivedPhoto &&
        !custodyPhotoExceptionReason.trim()
      ) {
        setCustodyModalError(
          'Branch policy requires a Received Passport Photo (or enter an exception reason below).',
        );
        return;
      }
    }
    setError(null);
    setCustodyModalError(null);
    setCustodyModalNotice(null);
    setSavingCustody(true);
    const resolvedDelivery =
      deliveryMethod === '__CUSTOM__'
        ? customDeliveryMethod.trim() || 'CUSTOM_DELIVERY'
        : deliveryMethod;
    try {
      const res = await fetch(
        `${API_BASE}/operations/cases/${custodyCase.id}/custody`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            applicantId: custodyApplicantId || undefined,
            applicantName: custodyName.trim(),
            passportNumber: custodyPassport.trim() || undefined,
            submittedByName: custodySubmittedBy.trim() || undefined,
            receivedByName: custodyReceivedBy.trim() || undefined,
            heldCategories: finalHeldCategories,
            passportReceived: finalHoldsPassport,
            docsReceivedInOffice: finalHoldsDocs,
            officeHoldsPassport: finalHoldsPassport,
            officeHoldsDocs: finalHoldsDocs,
            deliveryRequired: custodyMarkDelivered && resolvedDelivery !== 'OFFICE_PICKUP',
            deliveryMethod: resolvedDelivery,
            deliveryAddress: custodyMarkDelivered
              ? custodyDeliveryAddress.trim() || undefined
              : undefined,
            receivedPhotoDataUrl: receivedPhotoDataUrl || undefined,
            clearReceivedPhoto: clearReceivedPhoto || undefined,
            deliveryPhotoDataUrl:
              custodyMarkDelivered && deliveryPhotoDataUrl
                ? deliveryPhotoDataUrl
                : undefined,
            clearDeliveryPhoto: clearDeliveryPhoto || undefined,
            markDelivered: custodyMarkDelivered,
            receiverName: custodyMarkDelivered
              ? custodyReceiverName.trim() || undefined
              : undefined,
            receiverPhone: custodyMarkDelivered
              ? custodyReceiverPhone.trim() || undefined
              : undefined,
            internalRemarks: custodyRemarks.trim() || undefined,
            photoPolicyExceptionReason:
              custodyPhotoExceptionReason.trim() || undefined,
          }),
        },
      );
      if (res.ok) {
        const saved = await res.json();
        setLatestBarcode(saved.barcodeCode);
        if (saved.applicantName) setCustodyName(saved.applicantName);
        if (saved.passportNumber) setCustodyPassport(saved.passportNumber);
        setCustodySubmittedBy(saved.submittedByName ?? '');
        setCustodyReceivedBy(saved.receivedByName ?? '');
        if (Array.isArray(saved.heldCategories)) {
          setHeldCategories(saved.heldCategories);
          syncHeldFlagsFromCategories(saved.heldCategories);
        }
        setCustomHeldDraft('');
        setSavedReceivedPhotoUrl(saved.receivedPhotoUrl ?? null);
        setReceivedPhotoDataUrl(null);
        setClearReceivedPhoto(false);
        setSavedCustodyPhotoUrl(saved.deliveryPhotoUrl ?? null);
        setDeliveryPhotoDataUrl(null);
        setClearDeliveryPhoto(false);
        setCustodyRemarks(saved.internalRemarks ?? '');
        setCustodyPhotoExceptionReason('');
        setCustodyCase((prev) => {
          if (!prev) return prev;
          const prevList = prev.passportCustody ?? [];
          const idx = prevList.findIndex((x) => x.id === saved.id);
          const nextList =
            idx >= 0
              ? prevList.map((x, i) => (i === idx ? { ...x, ...saved } : x))
              : [saved, ...prevList];
          return { ...prev, passportCustody: nextList };
        });
        const msg = `Custody saved & barcode verified (${saved.barcodeCode}).`;
        setNotice(msg);
        setCustodyModalNotice(msg);
        await loadAll();
      } else {
        const data = await res.json().catch(() => ({}));
        const rawMsg = data?.message;
        const msg = Array.isArray(rawMsg)
          ? rawMsg.join(', ')
          : rawMsg ?? 'Failed to save custody.';
        setError(msg);
        setCustodyModalError(msg);
      }
    } catch {
      const msg = 'Network error while saving custody.';
      setError(msg);
      setCustodyModalError(msg);
    } finally {
      setSavingCustody(false);
    }
  };

  const matchesTemplateDoc = (docType: string, tplName: string) => {
    const d = docType.trim().toLowerCase();
    const t = tplName.trim().toLowerCase();
    return d === t || d.endsWith(`— ${t}`) || d.endsWith(`- ${t}`);
  };

  const openDocsDrawer = async (c: ServiceCaseRow, preserveFeedback = false) => {
    setDocsCase(c);
    setCaseDocs([]);
    setLoadingDocs(true);
    setError(null);
    if (!preserveFeedback) {
      setDocsModalError(null);
      setDocsModalNotice(null);
      setCustomDocType('');
      setDocsTab('FILES');
      setPreviewDoc(null);
      setPreviewBlobUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
    }
    try {
      const res = await fetch(`${API_BASE}/operations/cases/${c.id}/documents`, {
        credentials: 'include',
      });
      if (res.ok) {
        setCaseDocs(await res.json());
      } else {
        const data = await res.json().catch(() => ({}));
        setDocsModalError(data?.message ?? `Failed to load documents (HTTP ${res.status}).`);
      }
    } catch {
      setDocsModalError('Network error while loading documents.');
    } finally {
      setLoadingDocs(false);
    }
  };

  const handleChecklistUpload = async (
    templateName: string,
    file: File | undefined,
    maxSizeMb = 2,
  ) => {
    if (!docsCase || !file) return;
    const cleanType = templateName.trim();
    if (!cleanType) {
      setDocsModalError('Please enter a document name before uploading.');
      return;
    }
    if (file.size > maxSizeMb * 1024 * 1024) {
      const msg = `"${file.name}" exceeds the ${maxSizeMb} MB maximum upload limit.`;
      setDocsModalError(msg);
      setError(msg);
      return;
    }
    setError(null);
    setDocsModalError(null);
    setDocsModalNotice(null);
    setUploadingDoc(cleanType);
    const reader = new FileReader();
    reader.onerror = () => {
      setUploadingDoc(null);
      setDocsModalError(`Could not read "${file.name}". Please try again.`);
    };
    reader.onload = async () => {
      try {
        const res = await fetch(
          `${API_BASE}/operations/cases/${docsCase.id}/documents`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({
              documentType: cleanType,
              fileName: file.name,
              dataUrl: String(reader.result),
              maxSizeMb,
            }),
          },
        );
        if (res.ok) {
          const msg = `Uploaded ${cleanType} (${file.name}).`;
          setNotice(msg);
          setDocsModalNotice(msg);
          setCustomDocType('');
          setDocsTab('FILES');
          await openDocsDrawer(docsCase, true);
        } else {
          const data = await res.json().catch(() => ({}));
          const msg = data?.message ?? `Document upload failed (HTTP ${res.status}).`;
          setError(msg);
          setDocsModalError(msg);
        }
      } catch {
        const msg = 'Network error while uploading document.';
        setError(msg);
        setDocsModalError(msg);
      } finally {
        setUploadingDoc(null);
      }
    };
    reader.readAsDataURL(file);
  };

  const openDocPreview = async (doc: CaseDocumentItem) => {
    setPreviewDoc(doc);
    setPreviewLoading(true);
    setDocsModalError(null);
    setPreviewBlobUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    try {
      const res = await fetch(`${API_BASE}/documents/${doc.id}/file`, {
        credentials: 'include',
      });
      if (!res.ok) {
        setDocsModalError('Could not load document preview.');
        setPreviewDoc(null);
        return;
      }
      const blob = await res.blob();
      setPreviewBlobUrl(URL.createObjectURL(blob));
    } catch {
      setDocsModalError('Failed to open document preview.');
      setPreviewDoc(null);
    } finally {
      setPreviewLoading(false);
    }
  };

  const closeDocPreview = () => {
    setPreviewBlobUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setPreviewDoc(null);
  };

  const closeDocsModal = () => {
    closeDocPreview();
    setDocsCase(null);
  };

  const handleUpdateDocReviewStatus = async (docId: string, reviewStatus: string) => {
    if (!docsCase) return;
    setDocsModalError(null);
    try {
      const res = await fetch(`${API_BASE}/documents/${docId}/review-status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ reviewStatus }),
      });
      if (res.ok) {
        const msg = `Updated document status to ${reviewStatus}.`;
        setNotice(msg);
        setDocsModalNotice(msg);
        await openDocsDrawer(docsCase, true);
      } else {
        const data = await res.json().catch(() => ({}));
        setDocsModalError(data?.message ?? 'Failed to update review status.');
      }
    } catch {
      setDocsModalError('Network error while updating review status.');
    }
  };

  const handleRestoreDocVersion = async (docId: string) => {
    if (!docsCase) return;
    setDocsModalError(null);
    try {
      const res = await fetch(`${API_BASE}/documents/${docId}/restore-version`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ reason: 'Restored via Travel Ops checklist' }),
      });
      if (res.ok) {
        const msg = 'Restored selected document version.';
        setNotice(msg);
        setDocsModalNotice(msg);
        await openDocsDrawer(docsCase, true);
      } else {
        const data = await res.json().catch(() => ({}));
        setDocsModalError(data?.message ?? 'Failed to restore document version.');
      }
    } catch {
      setDocsModalError('Network error while restoring document version.');
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowCreate(false);
        setDocsCase(null);
        setStatusCase(null);
        setCustodyCase(null);
        setEditPriceCase(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const visibleCases = useMemo(() => {
    const byCat =
      activeCat === 'ALL' ? cases : cases.filter((c) => c.category === activeCat);
    const byBranch =
      branchFilter === 'ALL' ? byCat : byCat.filter((c) => c.branchId === branchFilter);
    const byCustody =
      custodyFilter === 'ALL'
        ? byBranch
        : byBranch.filter((c) => getCustodyState(c.passportCustody?.[0]) === custodyFilter);
    const q = tableSearch.trim().toLowerCase();
    if (!q) return byCustody;
    return byCustody.filter(
      (c) =>
        c.caseCode.toLowerCase().includes(q) ||
        (c.orderCode ?? '').toLowerCase().includes(q) ||
        (c.customer?.fullName ?? '').toLowerCase().includes(q) ||
        (c.customer?.customerCode ?? '').toLowerCase().includes(q) ||
        (c.customer?.phone ?? '').toLowerCase().includes(q) ||
        (c.customer?.passportNumber ?? '').toLowerCase().includes(q) ||
        (c.destination ?? '').toLowerCase().includes(q) ||
        (c.branchName ?? '').toLowerCase().includes(q) ||
        (c.branchCode ?? '').toLowerCase().includes(q) ||
        (c.applicants ?? []).some(
          (a) =>
            (a.applicant.fullName ?? '').toLowerCase().includes(q) ||
            (a.applicant.passportNumber ?? '').toLowerCase().includes(q),
        ) ||
        (c.passportCustody ?? []).some(
          (pc) =>
            (pc.barcodeCode ?? '').toLowerCase().includes(q) ||
            (pc.passportNumber ?? '').toLowerCase().includes(q) ||
            (pc.applicantName ?? '').toLowerCase().includes(q),
        ),
    );
  }, [cases, activeCat, branchFilter, custodyFilter, tableSearch]);

  const kpiStats = useMemo(() => {
    const norm = (s: string) => s.trim().toUpperCase().replace(/\s+/g, '_');
    const isExcluded = (c: ServiceCaseRow) => {
      const st = norm(c.status);
      const invSt = norm(c.invoices?.[0]?.status ?? '');
      return (
        ['CANCELLED', 'REJECTED', 'REFUNDED'].includes(st) ||
        invSt === 'REFUNDED' ||
        invSt === 'CANCELLED'
      );
    };
    const isDeliveredOrApproved = (c: ServiceCaseRow) => {
      if (isExcluded(c)) return false;
      return (
        ['COMPLETED', 'DELIVERED', 'APPROVED'].includes(norm(c.status)) ||
        Boolean(c.passportCustody?.[0]?.deliveredDate)
      );
    };
    const total = visibleCases.length;
    const completed = visibleCases.filter(isDeliveredOrApproved).length;
    const pendingDocs = visibleCases.filter(
      (c) =>
        !isDeliveredOrApproved(c) &&
        [
          'NEW',
          'NEW_APPLICATION',
          'INFORMATION_PENDING',
          'DOCUMENTS_PENDING',
          'ADDITIONAL_DOCUMENTS_REQUIRED',
        ].includes(norm(c.status)),
    ).length;
    const totalMargin = visibleCases.reduce((sum, c) => {
      if (isExcluded(c)) return sum;
      return sum + (Number(c.sellingPrice) - Number(c.supplierCost));
    }, 0);
    return { total, completed, pendingDocs, totalMargin };
  }, [visibleCases]);

  const sectorSalesDonut = useMemo(() => {
    const palette = ['#E2136E', '#2563eb', '#10b981', '#f59e0b', '#8b5cf6', '#06b6d4'];
    const map = new Map<string, number>();
    for (const c of visibleCases) {
      const st = c.status.trim().toUpperCase();
      const invs = c.invoices ?? [];
      const allRefunded = invs.length > 0 && invs.every((i) => i.status === 'REFUNDED');
      if (st === 'CANCELLED' || st === 'REJECTED' || st === 'REFUNDED' || allRefunded) {
        continue;
      }
      const label = formatEnumLabel(c.category);
      map.set(label, (map.get(label) ?? 0) + (Number(c.sellingPrice) || 0));
    }
    const items = Array.from(map.entries())
      .map(([label, value], i) => ({
        label,
        value,
        color: palette[i % palette.length],
      }))
      .sort((a, b) => b.value - a.value);
    return items.length > 0 ? items : [{ label: 'No Revenue Yet', value: 0, color: '#94a3b8' }];
  }, [visibleCases]);

  const stageDonut = useMemo(() => {
    const palette = ['#E2136E', '#10b981', '#2563eb', '#f59e0b', '#8b5cf6', '#64748b'];
    const map = new Map<string, number>();
    for (const c of visibleCases) {
      const normSt = c.status.trim().toUpperCase().replace(/\s+/g, '_');
      const effectiveStatus =
        c.passportCustody?.[0]?.deliveredDate &&
        !['CANCELLED', 'REJECTED', 'REFUNDED', 'APPROVED', 'COMPLETED', 'DELIVERED'].includes(normSt)
          ? 'DELIVERED'
          : c.status;
      const label = formatEnumLabel(effectiveStatus);
      map.set(label, (map.get(label) ?? 0) + 1);
    }
    const items = Array.from(map.entries())
      .map(([label, value], i) => ({
        label,
        value,
        color: palette[i % palette.length],
      }))
      .sort((a, b) => b.value - a.value);
    return items.length > 0 ? items : [{ label: 'No Files Yet', value: 0, color: '#94a3b8' }];
  }, [visibleCases]);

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

  const pageCatDef = categories.find((c) => c.code === activeCat);

  return (
    <AppShell title={activeCat === 'ALL' ? 'Service Files' : pageCatDef?.name ?? formatEnumLabel(activeCat)}>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4 print:hidden">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-extrabold tracking-tight text-slate-900">
            <FolderOpen className="h-6 w-6 text-[#E2136E]" />
            {activeCat === 'ALL'
              ? 'Service Files'
              : pageCatDef?.name ?? formatEnumLabel(activeCat)}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canCreateClient && (
            <Link
              href="/crm/new"
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 shadow-sm transition hover:border-[#E2136E]/40 hover:text-[#E2136E]"
            >
              <UserPlus className="h-3.5 w-3.5" />
              Add Client
            </Link>
          )}
          {canCreateCase && (
            <button
              type="button"
              onClick={() => setShowCreate(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#E2136E] px-4 text-xs font-semibold text-white shadow-sm transition hover:bg-[#c8105f]"
            >
              <Plus className="h-3.5 w-3.5" />
              New File
            </button>
          )}
        </div>
      </div>

      {authNeeded && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-900 print:hidden">
          <span className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-600" />
            Please sign in to view service files.
          </span>
          <Link
            href="/login"
            className="rounded-lg bg-[#E2136E] px-3 py-1.5 text-white hover:bg-[#c8105f]"
          >
            Sign In Now
          </Link>
        </div>
      )}

      {/* Apple-Style KPI Summary Strip + Search */}
      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4 print:hidden">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Total Files
          </div>
          <div className="mt-1 text-2xl font-extrabold text-slate-900">
            {kpiStats.total}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Pending / New
          </div>
          <div className="mt-1 text-2xl font-extrabold text-amber-600">
            {kpiStats.pendingDocs}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Approved / Delivered
          </div>
          <div className="mt-1 text-2xl font-extrabold text-emerald-600">
            {kpiStats.completed}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Net Margin
          </div>
          <div className="mt-1 text-2xl font-extrabold text-[#E2136E]">
            {kpiStats.totalMargin.toLocaleString()}
          </div>
        </div>
      </div>

      {/* Apple-Model Single-Line Toolbar */}
      <div className="mb-4 flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-2.5 shadow-sm print:hidden">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
          <input
            type="text"
            value={tableSearch}
            onChange={(e) => setTableSearch(e.target.value)}
            placeholder="Search client, ID, phone, passport or barcode (FF-DOC-...)..."
            className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 pl-8 pr-3 text-xs text-slate-800 outline-none focus:border-[#E2136E] focus:bg-white"
          />
        </div>
        <select
          aria-label="Filter by Service"
          value={activeCat}
          onChange={(e) => {
            const val = e.target.value;
            setActiveCat(val);
            if (val !== 'ALL') setCategory(val);
          }}
          className="h-9 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 outline-none focus:border-[#E2136E]"
        >
          <option value="ALL">All Services ({cases.length})</option>
          {categories.map((cat) => (
            <option key={cat.id} value={cat.code}>
              {cat.name}
            </option>
          ))}
        </select>
        {branches.length > 0 && (
          <select
            aria-label="Filter by Branch"
            value={branchFilter}
            onChange={(e) => setBranchFilter(e.target.value)}
            className="h-9 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 outline-none focus:border-[#E2136E]"
          >
            <option value="ALL">All Branches</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name} ({b.code})
              </option>
            ))}
          </select>
        )}
        <select
          aria-label="Filter by Passport Status"
          value={custodyFilter}
          onChange={(e) => setCustodyFilter(e.target.value)}
          className="h-9 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 outline-none focus:border-[#E2136E]"
        >
          <option value="ALL">Passport Status</option>
          <option value="PASSPORT_IN_OFFICE">Passport In Office</option>
          <option value="DOCS_IN_OFFICE">Docs In Office</option>
          <option value="DELIVERED">Passport Delivered</option>
          <option value="NOT_IN_OFFICE">Not With Office</option>
        </select>
        {visibleCases.length > 0 && (
          <button
            type="button"
            onClick={() => setShowCharts((v) => !v)}
            className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition ${
              showCharts
                ? 'border-[#E2136E] bg-pink-50 text-[#E2136E]'
                : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900'
            }`}
          >
            <PieChart className="h-3.5 w-3.5" />
            {showCharts ? 'Hide Charts' : 'Charts'}
          </button>
        )}
      </div>

      {/* Optional Pipeline & Sales Donut Charts */}
      {showCharts && visibleCases.length > 0 && (
        <div className="mb-5 grid grid-cols-1 gap-4 lg:grid-cols-2 print:hidden">
          <InteractiveDonutCard
            title="Revenue by Service"
            totalLabel="Total Selling"
            size={180}
            strokeWidth={22}
            data={sectorSalesDonut}
          />
          <InteractiveDonutCard
            title="Files by Stage"
            totalLabel="Total Files"
            valuePrefix=""
            size={180}
            strokeWidth={22}
            data={stageDonut}
          />
        </div>
      )}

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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 backdrop-blur-xs sm:p-6 print:hidden">
          <form
            onSubmit={createApplication}
            className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <h2 className="text-base font-extrabold text-slate-900">
                  New Service File — {activeCategoryDef?.name ?? formatEnumLabel(category)}
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setShowCreate(false)}
                className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto p-6">
              <OldCustomerAutoFillCard
                customers={customers}
                selectedCustomerId={customerId}
                onSelectCustomerId={setCustomerId}
                onLoadedDetail={setAutoFilledDetail}
              />

              {branches.length > 0 && (
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                    Processing Branch *
                  </label>
                  <select
                    value={createBranchId}
                    onChange={(e) => setCreateBranchId(e.target.value)}
                    className="h-10 w-full rounded-xl border border-slate-200 bg-pink-50/40 px-3 py-0 text-xs font-bold leading-10 text-slate-900 focus:border-[#E2136E] focus:outline-none"
                  >
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} ({b.code}) — {b.city}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                    Service Category *
                  </label>
                  <select
                    value={category}
                    onChange={(e) => {
                      setCategory(e.target.value);
                      setCustomDetails({});
                    }}
                    className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-0 text-xs font-medium leading-10"
                  >
                    {categories.map((cat) => (
                      <option key={cat.id} value={cat.code}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                    Application Type *
                  </label>
                  <select
                    value={applicationType}
                    onChange={(e) => setApplicationType(e.target.value)}
                    className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-0 text-xs font-medium leading-10"
                  >
                    <option value="SINGLE">Single-Person</option>
                    <option value="MULTIPLE">
                      Multiple-Person
                      {autoFilledDetail?.applicants && autoFilledDetail.applicants.length > 1
                        ? ` (${autoFilledDetail.applicants.length} saved)`
                        : ''}
                    </option>
                    <option value="FAMILY">Family</option>
                    <option value="GROUP">Group</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                    Country / Destination
                  </label>
                  <SearchableCountrySelect
                    value={destination}
                    onChange={setDestination}
                    placeholder="Select Country"
                  />
                </div>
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
              <p className="rounded-lg border border-pink-200/70 bg-white/80 px-3 py-2 text-[11px] leading-relaxed text-slate-600">
                <strong className="text-[#E2136E]">Airline Disclaimer:</strong> Flight cancellations, delays, schedule changes, and airline operational decisions are subject to the operating airline&apos;s policies and terms of service.
              </p>
            </div>
          )}

          {/* Sector-Specific Dynamic Fields from Admin Config Center */}
          {(activeCategoryDef?.customFields ?? []).length > 0 && (
            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/80 p-4">
              <div className="text-xs font-bold text-slate-800">
                {activeCategoryDef?.name ?? formatEnumLabel(category)} Details
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {(activeCategoryDef?.customFields ?? []).map((cf) => (
                  <div key={cf.id}>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                      {cf.label} {cf.isRequired ? '*' : ''}
                    </label>
                    {cf.fieldType === 'DROPDOWN' && Array.isArray(cf.optionsJson) && cf.optionsJson.length > 0 ? (
                      <div className="space-y-1.5">
                        <select
                          required={cf.isRequired}
                          value={customDetails[cf.fieldKey] ?? ''}
                          onChange={(e) =>
                            setCustomDetails((prev) => ({ ...prev, [cf.fieldKey]: e.target.value }))
                          }
                          className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 py-0 text-xs leading-9"
                        >
                          <option value="">Select {cf.label}...</option>
                          {cf.optionsJson.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                          <option value="__CUSTOM__">+ Custom {cf.label}...</option>
                        </select>
                        {customDetails[cf.fieldKey] === '__CUSTOM__' && (
                          <input
                            required={cf.isRequired}
                            value={customDetails[`${cf.fieldKey}__custom`] ?? ''}
                            onChange={(e) =>
                              setCustomDetails((prev) => ({
                                ...prev,
                                [`${cf.fieldKey}__custom`]: e.target.value,
                              }))
                            }
                            placeholder={`Type custom ${cf.label.toLowerCase()}...`}
                            className="h-9 w-full rounded-xl border border-[#E2136E]/60 bg-white px-3 text-xs"
                          />
                        )}
                      </div>
                    ) : (
                      <input
                        type={cf.fieldType === 'DATE' ? 'date' : cf.fieldType === 'NUMBER' ? 'number' : 'text'}
                        required={cf.isRequired}
                        value={customDetails[cf.fieldKey] ?? ''}
                        onChange={(e) =>
                          setCustomDetails((prev) => ({ ...prev, [cf.fieldKey]: e.target.value }))
                        }
                        placeholder={cf.placeholder ?? `Enter ${cf.label}`}
                        className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs"
                      />
                    )}
                  </div>
                ))}
              </div>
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
                <option value="__CUSTOM__">+ Custom Digital Product...</option>
              </select>
              {digitalProductType === '__CUSTOM__' && (
                <input
                  required
                  value={customDigitalProduct}
                  onChange={(e) => setCustomDigitalProduct(e.target.value)}
                  placeholder="Type custom digital product name..."
                  className="h-9 rounded-xl border border-[#E2136E]/60 bg-white px-3 text-xs"
                />
              )}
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

          {/* Documents & Physical Custody Section */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-end gap-4 text-xs font-medium text-slate-700">
              <label className="inline-flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={initHoldsPassport}
                  onChange={(e) => setInitHoldsPassport(e.target.checked)}
                  className="h-4 w-4 accent-[#E2136E]"
                />
                Office Holds Passport
              </label>
              <label className="inline-flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={initHoldsDocs}
                  onChange={(e) => setInitHoldsDocs(e.target.checked)}
                  className="h-4 w-4 accent-[#E2136E]"
                />
                Office Holds Original Docs
              </label>
            </div>

            <DocumentChecklistGrid
              countryLabel={destination || 'Selected Country'}
              docsList={createDocsList}
              uploadedMap={draftDocs}
              onUploadDoc={(docName, item) =>
                setDraftDocs((prev) => ({ ...prev, [docName]: item }))
              }
              onRemoveDoc={(docName) =>
                setDraftDocs((prev) => {
                  const next = { ...prev };
                  delete next[docName];
                  return next;
                })
              }
              customDocs={customDraftDocs}
              onAddCustomDoc={(item) =>
                setCustomDraftDocs((prev) => [...prev, item])
              }
              onRemoveCustomDoc={(id) =>
                setCustomDraftDocs((prev) => prev.filter((x) => x.id !== id))
              }
              onError={(msg) => setError(msg)}
            />
          </div>

          <PricingAndCommissionSection
            value={{
              regularPrice,
              discount,
              sellingPrice,
              advancePayment,
              supplierCost,
              assignedEmployeeId,
              commissionType,
              commissionValue,
            }}
            onChange={(next) => {
              setRegularPrice(next.regularPrice);
              setDiscount(next.discount);
              setSellingPrice(next.sellingPrice);
              setAdvancePayment(next.advancePayment);
              setSupplierCost(next.supplierCost);
              setAssignedEmployeeId(next.assignedEmployeeId);
              setCommissionType(next.commissionType);
              setCommissionValue(next.commissionValue);
            }}
            employees={employees}
          />

            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/80 px-6 py-4 text-xs text-slate-600">
              <span>
                In Words:{' '}
                <strong>{amountToWords(Number(sellingPrice) || 0, 'BDT')}</strong>
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="inline-flex h-9 items-center justify-center rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex h-9 items-center justify-center rounded-xl bg-[#E2136E] px-5 text-xs font-semibold text-white hover:bg-[#c8105f] disabled:opacity-50"
                >
                  {submitting ? 'Saving File & Documents...' : 'Save Service File'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Mobile Cards View (Zero horizontal overflow) */}
      <div className="space-y-3 md:hidden print:hidden">
        {visibleCases.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-400">
            No files in this sector yet.
          </div>
        ) : (
          visibleCases.map((c) => {
            const invList = (c as unknown as {
              invoices?: Array<{
                id: string;
                invoiceType: string;
                totalAmount: string;
                paidAmount: string;
                status?: string;
              }>;
            }).invoices ?? [];
            const mainInv =
              invList.find((i) => i.invoiceType === 'MAIN') ?? invList[0];
            const isInvRefunded = mainInv?.status === 'REFUNDED';
            const selling = mainInv
              ? Number(mainInv.totalAmount) || 0
              : Number(c.sellingPrice) || 0;
            const adv = mainInv
              ? Number(mainInv.paidAmount) || 0
              : Number(c.advancePayment) || 0;
            const due = isInvRefunded ? 0 : Math.max(0, selling - adv);
            const margin = isInvRefunded ? 0 : selling - Number(c.supplierCost);
            return (
              <div
                key={`mob-${c.id}`}
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="tabular-nums text-xs font-bold text-[#E2136E]">
                      {c.caseCode}
                    </div>
                    <div className="tabular-nums text-[10px] text-slate-500">
                      {c.orderCode} • {formatEnumLabel(c.applicationType)}
                    </div>
                  </div>
                  <span className="rounded-full bg-pink-50 px-2.5 py-0.5 text-[10px] font-semibold text-[#E2136E]">
                    {formatEnumLabel(c.status)}
                  </span>
                </div>
                <Link
                  href={`/crm/${c.customer.id}`}
                  prefetch={false}
                  className="mt-2 block text-sm font-bold text-slate-900 hover:text-[#E2136E]"
                >
                  {c.customer?.fullName}
                </Link>
                <div className="mt-0.5 text-xs text-slate-500">
                  {formatEnumLabel(c.category)} •{' '}
                  {c.category === 'AIR_TICKET' &&
                  Array.isArray((c.details as { flightLegs?: Array<{ from: string; to: string }> } | undefined)?.flightLegs)
                    ? (c.details as { flightLegs: Array<{ from: string; to: string }> }).flightLegs
                        .map((l) => `${l.from} → ${l.to}`)
                        .join(' / ')
                    : c.destination ?? 'Global'}
                </div>
                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-xs">
                  <div>
                    <span className="font-bold text-slate-900">{selling.toLocaleString()}</span>
                    <span className="ml-1.5 text-[11px] font-semibold text-emerald-600">
                      (Margin {margin.toLocaleString()})
                    </span>
                  </div>
                  <span className="text-[11px] font-semibold text-rose-600">
                    {due === 0 ? 'Paid' : `Due ${due.toLocaleString()}`}
                  </span>
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => openEditPriceModal(c)}
                    className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700"
                  >
                    Price
                  </button>
                  <button
                    type="button"
                    onClick={() => openDocsDrawer(c)}
                    className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700"
                  >
                    Docs
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setStatusCase(c);
                      setNewStatus(c.status);
                    }}
                    className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700"
                  >
                    Timeline
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Service Files Table (Desktop) */}
      <div className="hidden overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm md:block print:hidden">
        <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
            <tr>
              <th className="px-2.5 py-2.5 font-semibold whitespace-nowrap">ID</th>
              <th className="px-2.5 py-2.5 font-semibold">Client</th>
              <th className="px-2.5 py-2.5 font-semibold">Service</th>
              <th className="px-2 py-2.5 font-semibold whitespace-nowrap">Age</th>
              <th className="px-2 py-2.5 font-semibold whitespace-nowrap">Amount</th>
              <th className="px-2 py-2.5 font-semibold">Stage</th>
              <th className="px-2.5 py-2.5 font-semibold text-right whitespace-nowrap">Actions</th>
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
              visibleCases.map((c, rowIdx) => {
                const invList = (c as unknown as {
                  invoices?: Array<{
                    id: string;
                    invoiceType: string;
                    totalAmount: string;
                    paidAmount: string;
                    status?: string;
                  }>;
                }).invoices ?? [];
                const mainInv =
                  invList.find((i) => i.invoiceType === 'MAIN') ?? invList[0];
                const isInvRefunded =
                  mainInv?.status === 'REFUNDED' ||
                  mainInv?.status === 'CANCELLED' ||
                  c.status === 'REFUNDED' ||
                  c.status === 'CANCELLED';
                const selling = mainInv
                  ? Number(mainInv.totalAmount) || 0
                  : Number(c.sellingPrice) || 0;
                const adv = mainInv
                  ? Number(mainInv.paidAmount) || 0
                  : Number(c.advancePayment) || 0;
                const due = isInvRefunded ? 0 : Math.max(0, selling - adv);
                const margin = isInvRefunded ? 0 : selling - Number(c.supplierCost);
                const openUpward = rowIdx >= visibleCases.length - 2 && visibleCases.length > 2;
                return (
                  <tr key={c.id} className="hover:bg-slate-50/70">
                    <td className="px-2.5 py-2.5 align-middle whitespace-nowrap">
                      <div className="font-mono text-[11px] font-bold tracking-tight text-[#E2136E] tabular-nums">
                        {c.caseCode}
                      </div>
                      <div className="mt-0.5 text-[10px] font-medium text-slate-400">
                        {formatEnumLabel(c.applicationType)}
                      </div>
                    </td>
                    <td className="max-w-[155px] px-2.5 py-2.5 align-middle">
                      <Link
                        href={`/crm/${c.customer.id}`}
                        prefetch={false}
                        className="block truncate font-semibold capitalize text-slate-900 transition hover:text-[#E2136E]"
                        title={c.customer?.fullName}
                      >
                        {c.customer?.fullName}
                      </Link>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[10px] text-slate-400 tabular-nums">
                        <span className="truncate">{c.customer?.phone || c.customer?.customerCode}</span>
                        {c.branchCode && (
                          <span className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[9px] font-semibold text-slate-600">
                            {c.branchCode}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="max-w-[135px] px-2.5 py-2.5 align-middle">
                      <div className="truncate font-semibold text-slate-800" title={formatEnumLabel(c.category)}>
                        {formatEnumLabel(c.category)}
                      </div>
                      <div className="mt-0.5 truncate text-[10.5px] text-slate-400">
                        {c.category === 'AIR_TICKET' &&
                        Array.isArray((c.details as { flightLegs?: Array<{ from: string; to: string }> } | undefined)?.flightLegs)
                          ? (c.details as { flightLegs: Array<{ from: string; to: string }> }).flightLegs
                              .map((l) => `${l.from} → ${l.to}`)
                              .join(' / ')
                          : c.destination ?? 'Global'}
                      </div>
                    </td>
                    <td className="px-2 py-2.5 align-middle whitespace-nowrap">
                      <span
                        title={`Created ${formatCreatedTooltip(c.createdAt)}`}
                        className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${getAgeTone(c.createdAt, c.status)}`}
                      >
                        <Clock className="h-3 w-3 opacity-80" />
                        {formatElapsed(c.createdAt)}
                      </span>
                    </td>
                    <td className="px-2 py-2.5 align-middle whitespace-nowrap">
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="font-bold tabular-nums text-slate-900">
                          {selling.toLocaleString()}
                        </span>
                        {selling > 0 && (
                          <span
                            className={`rounded-full px-1.5 py-0.5 text-[9.5px] font-bold tabular-nums ${
                              due === 0
                                ? 'bg-emerald-50 text-emerald-700'
                                : adv > 0
                                  ? 'bg-amber-50 text-amber-700'
                                  : 'bg-rose-50 text-rose-700'
                            }`}
                          >
                            {due === 0 ? 'Paid' : `Due ${due.toLocaleString()}`}
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-[10px] font-medium tabular-nums text-emerald-600/90">
                        Profit {margin.toLocaleString()}
                      </div>
                    </td>
                    <td className="px-2 py-2.5 align-middle">
                      <div className="flex flex-col items-start gap-1">
                        <span className="whitespace-nowrap rounded-full bg-pink-50 px-2 py-0.5 text-[10px] font-semibold text-[#E2136E]">
                          {formatEnumLabel(c.status)}
                        </span>
                        <CustodyStatusBadge
                          custody={c.passportCustody?.[0]}
                          compact
                          onClick={() => openCustodyModal(c)}
                        />
                      </div>
                    </td>
                    <td className="px-2.5 py-2.5 text-right align-middle whitespace-nowrap">
                      <div className="relative inline-flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => openDocsDrawer(c)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10.5px] font-semibold text-slate-700 hover:border-[#E2136E] hover:text-[#E2136E]"
                        >
                          <FileUp className="h-3 w-3" /> Docs
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setStatusCase(c);
                            setNewStatus(c.status);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10.5px] font-semibold text-slate-700 hover:border-[#E2136E] hover:text-[#E2136E]"
                        >
                          <ClipboardList className="h-3 w-3" /> Status
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditPriceModal(c)}
                          title="Edit Price & Commission"
                          className="hidden 2xl:inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10.5px] font-semibold text-slate-700 hover:border-[#E2136E] hover:text-[#E2136E]"
                        >
                          <Coins className="h-3 w-3" /> Price
                        </button>
                        <button
                          type="button"
                          aria-label={`More actions for ${c.caseCode}`}
                          onClick={() =>
                            setOpenRowMenuId((prev) => (prev === c.id ? null : c.id))
                          }
                          className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:border-[#E2136E] hover:text-[#E2136E]"
                        >
                          <MoreHorizontal className="h-3.5 w-3.5" />
                        </button>
                        {openRowMenuId === c.id && (
                          <div
                            className={`absolute right-0 z-40 w-48 rounded-xl border border-slate-200 bg-white p-1.5 text-left text-xs shadow-xl ${
                              openUpward ? 'bottom-8' : 'top-8'
                            }`}
                          >
                            <Link
                              href={`/crm/${c.customer.id}`}
                              onClick={() => setOpenRowMenuId(null)}
                              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 font-semibold text-[#E2136E] hover:bg-pink-50"
                            >
                              <Users className="h-3.5 w-3.5" /> Client Profile
                            </Link>
                            <button
                              type="button"
                              onClick={() => {
                                setOpenRowMenuId(null);
                                openEditPriceModal(c);
                              }}
                              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
                            >
                              <Coins className="h-3.5 w-3.5 text-slate-500" /> Price &amp; Commission
                            </button>
                            {canEditCase && (
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenRowMenuId(null);
                                  openCustodyModal(c);
                                }}
                                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
                              >
                                <PackageCheck className="h-3.5 w-3.5 text-slate-500" /> Passport
                              </button>
                            )}
                            {canDeleteCase && (
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenRowMenuId(null);
                                  handleDeleteCase(c);
                                }}
                                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 font-semibold text-rose-600 hover:bg-rose-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" /> Delete
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
        </div>
      </div>

      {/* Quick Price & Employee Commission Modal */}
      {editPriceCase && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 print:hidden">
          <form
            onSubmit={handleSaveEditedPricing}
            className="w-full max-w-2xl rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl"
          >
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  Update Price &amp; Employee Commission — {editPriceCase.caseCode}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {editPriceCase.customer?.fullName} • {formatEnumLabel(editPriceCase.category)}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setEditPriceCase(null)}
                className="rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <PricingAndCommissionSection
              value={editPricing}
              onChange={setEditPricing}
              employees={employees}
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditPriceCase(null)}
                className="h-9 rounded-xl border border-slate-200 px-4 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="h-9 rounded-xl bg-[#E2136E] px-5 text-xs font-semibold text-white hover:bg-[#c8105f]"
              >
                Save Pricing &amp; Commission
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Clean Apple-Model Documents Modal */}
      {docsCase && (() => {
        const currentFiles = caseDocs.filter((d) => d.isCurrentVersion !== false);
        return (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs print:hidden"
          onClick={closeDocsModal}
        >
          <div
            className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  Documents — {docsCase.caseCode}
                </h3>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  {docsCase.customer?.fullName} • {formatEnumLabel(docsCase.category)}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close"
                onClick={closeDocsModal}
                className="rounded-full p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Clean 2-Tab Switch */}
            <div className="flex items-center gap-1 border-b border-slate-100 bg-slate-50/70 px-6 py-2">
              <button
                type="button"
                onClick={() => setDocsTab('FILES')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
                  docsTab === 'FILES'
                    ? 'bg-white text-slate-900 shadow-sm ring-1 ring-slate-200/70'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <FileText className="h-3.5 w-3.5" />
                Files ({currentFiles.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  closeDocPreview();
                  setDocsTab('UPLOAD');
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
                  docsTab === 'UPLOAD'
                    ? 'bg-white text-slate-900 shadow-sm ring-1 ring-slate-200/70'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <FileUp className="h-3.5 w-3.5" />
                Upload
              </button>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto p-6 text-xs">
              {docsModalError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                  {docsModalError}
                </div>
              )}
              {docsModalNotice && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700">
                  {docsModalNotice}
                </div>
              )}

              {docsTab === 'FILES' && (
                <>
                  {loadingDocs ? (
                    <div className="py-12 text-center text-xs font-semibold text-slate-400">
                      Loading files...
                    </div>
                  ) : currentFiles.length === 0 ? (
                    <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-slate-200 bg-slate-50/50 py-10 text-center">
                      <FileText className="h-8 w-8 text-slate-300" />
                      <div>
                        <div className="font-bold text-slate-700">No files uploaded yet</div>
                        <p className="mt-0.5 text-[11px] text-slate-400">
                          Upload documents for this service file to view or download them here.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setDocsTab('UPLOAD')}
                        className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-[#E2136E] px-4 text-xs font-bold text-white hover:bg-[#c8105f]"
                      >
                        <FileUp className="h-3.5 w-3.5" />
                        Upload File
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {currentFiles.map((d) => (
                        <div
                          key={d.id}
                          className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 transition ${
                            previewDoc?.id === d.id
                              ? 'border-[#E2136E]/40 bg-pink-50/40'
                              : 'border-slate-200 bg-white hover:border-slate-300'
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
                              <FileText className="h-4 w-4" />
                            </div>
                            <div className="min-w-0">
                              <div className="truncate font-bold text-slate-900">
                                {d.documentType}
                              </div>
                              <div className="truncate text-[11px] text-slate-400">
                                {d.fileName} • {Math.max(1, Math.round(d.fileSizeBytes / 1024))} KB
                              </div>
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void openDocPreview(d)}
                              className="inline-flex h-8 items-center gap-1 rounded-lg border border-pink-200 bg-pink-50 px-2.5 text-[11px] font-bold text-[#E2136E] transition hover:bg-pink-100"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              View
                            </button>
                            <a
                              href={`${API_BASE}/documents/${d.id}/file?download=1`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-50"
                            >
                              <Download className="h-3.5 w-3.5" />
                            </a>
                            <button
                              type="button"
                              aria-label={`Remove ${d.fileName}`}
                              onClick={() => handleDeleteCaseDocument(d.id, d.fileName)}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                              title="Delete"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {previewDoc && (
                    <div className="mt-3 overflow-hidden rounded-2xl border border-slate-200 bg-slate-50">
                      <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-2.5">
                        <div className="min-w-0">
                          <div className="truncate font-bold text-slate-900">
                            {previewDoc.documentType}
                          </div>
                          <div className="truncate text-[10.5px] text-slate-400">
                            {previewDoc.fileName}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          {previewBlobUrl && (
                            <a
                              href={previewBlobUrl}
                              download={previewDoc.fileName}
                              className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-[11px] font-semibold text-slate-700 hover:border-[#E2136E] hover:text-[#E2136E]"
                            >
                              <Download className="h-3 w-3" />
                              Download
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={closeDocPreview}
                            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                      <div className="p-3">
                        {previewLoading ? (
                          <div className="py-12 text-center text-xs font-semibold text-slate-400">
                            Loading preview...
                          </div>
                        ) : previewBlobUrl ? (
                          previewDoc.fileName.toLowerCase().endsWith('.pdf') ? (
                            <iframe
                              title={previewDoc.fileName}
                              src={previewBlobUrl}
                              className="h-80 w-full rounded-xl border border-slate-200 bg-white"
                            />
                          ) : (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={previewBlobUrl}
                              alt={previewDoc.fileName}
                              className="mx-auto max-h-80 rounded-xl border border-slate-200 bg-white object-contain"
                            />
                          )
                        ) : null}
                      </div>
                    </div>
                  )}
                </>
              )}

              {docsTab === 'UPLOAD' && (
                <div className="space-y-4">
                  <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-3.5">
                    <div className="mb-2 text-[11px] font-bold text-slate-700">
                      Custom Document (Max {customDocMaxMb} MB)
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={customDocType}
                        onChange={(e) => setCustomDocType(e.target.value)}
                        placeholder="Document name (e.g. Invitation Letter)"
                        className="h-9 flex-1 min-w-[180px] rounded-xl border border-slate-200 bg-white px-3 text-xs outline-none focus:border-[#E2136E]"
                      />
                      <select
                        aria-label="Custom document max file size"
                        value={customDocMaxMb}
                        onChange={(e) => setCustomDocMaxMb(Number(e.target.value))}
                        className="h-9 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 outline-none focus:border-[#E2136E]"
                      >
                        {[1, 2, 5, 10, 15, 20, 50].map((mb) => (
                          <option key={mb} value={mb}>
                            {mb} MB
                          </option>
                        ))}
                      </select>
                      <label
                        className={`inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl px-4 text-xs font-semibold text-white transition ${
                          customDocType.trim()
                            ? 'bg-[#E2136E] hover:bg-[#c8105f]'
                            : 'cursor-not-allowed bg-slate-300'
                        }`}
                      >
                        <FileUp className="h-3.5 w-3.5" />
                        {uploadingDoc && uploadingDoc === customDocType.trim()
                          ? 'Uploading...'
                          : 'Choose File'}
                        <input
                          type="file"
                          accept=".pdf,.jpg,.jpeg,.png,.webp"
                          disabled={!customDocType.trim()}
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            e.target.value = '';
                            handleChecklistUpload(customDocType.trim(), file, customDocMaxMb);
                          }}
                        />
                      </label>
                    </div>
                  </div>

                  {Object.entries(groupedTemplates).map(([section, tpls]) => (
                    <div key={section} className="space-y-2">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                        {section}
                      </div>
                      {tpls.map((tpl) => {
                        const uploaded = currentFiles.filter((d) =>
                          matchesTemplateDoc(d.documentType, tpl.name),
                        );
                        return (
                          <div
                            key={tpl.id}
                            className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 ${
                              uploaded.length > 0
                                ? 'border-emerald-200 bg-emerald-50/40'
                                : 'border-slate-200 bg-white'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="font-bold text-slate-900">
                                {tpl.name}{' '}
                                {tpl.isRequired && (
                                  <span className="text-rose-500">*</span>
                                )}
                              </div>
                              <div className="text-[10.5px] text-slate-400">
                                Max {tpl.maxSizeMb} MB
                                {uploaded.length > 0 ? ` • ${uploaded.length} uploaded` : ''}
                              </div>
                            </div>
                            <label className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg bg-slate-900 px-3 text-[11px] font-semibold text-white transition hover:bg-slate-800">
                              <FileUp className="h-3 w-3" />
                              {uploadingDoc === tpl.name
                                ? 'Uploading...'
                                : uploaded.length > 0
                                  ? 'Replace'
                                  : 'Upload'}
                              <input
                                type="file"
                                accept=".pdf,.jpg,.jpeg,.png,.webp"
                                className="hidden"
                                onChange={(e) => {
                                  const file = e.target.files?.[0];
                                  e.target.value = '';
                                  handleChecklistUpload(tpl.name, file, tpl.maxSizeMb);
                                }}
                              />
                            </label>
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
        );
      })()}

      {/* 18-Stage Timeline Modal */}
      {statusCase && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 print:hidden">
          <form
            onSubmit={updateStatus}
            className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl"
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                Update Status — {statusCase.caseCode}
              </h3>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setStatusCase(null)}
                className="rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                  Stage
                </label>
                <select
                  value={newStatus}
                  onChange={(e) => setNewStatus(e.target.value)}
                  className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 font-semibold text-slate-800 outline-none focus:border-[#E2136E]"
                >
                  {newStatus !== '__CUSTOM__' &&
                    !APPLICATION_STAGES.includes(newStatus) && (
                      <option value={newStatus}>
                        {formatEnumLabel(newStatus)} (Current)
                      </option>
                    )}
                  {APPLICATION_STAGES.map((st) => (
                    <option key={st} value={st}>
                      {formatEnumLabel(st)}
                    </option>
                  ))}
                  <option value="__CUSTOM__">+ Custom Stage...</option>
                </select>
              </div>
              {newStatus === '__CUSTOM__' && (
                <input
                  required
                  value={customStatus}
                  onChange={(e) => setCustomStatus(e.target.value)}
                  placeholder="Type custom stage name..."
                  className="h-9 w-full rounded-xl border border-[#E2136E]/60 bg-white px-3 outline-none focus:border-[#E2136E]"
                />
              )}
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                  Internal Note (Staff only)
                </label>
                <input
                  value={statusNote}
                  onChange={(e) => setStatusNote(e.target.value)}
                  placeholder="Private office remark — client cannot see this"
                  className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 outline-none focus:border-slate-400"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-sky-700">
                  Client Note (Shown on Live Tracker)
                </label>
                <input
                  value={customerNote}
                  onChange={(e) => setCustomerNote(e.target.value)}
                  placeholder="Message the client will see when tracking"
                  className="h-9 w-full rounded-xl border border-sky-200 bg-sky-50/50 px-3 outline-none focus:border-sky-400"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                  Next Follow-Up (Optional)
                </label>
                <input
                  type="datetime-local"
                  value={nextFollowUpAt}
                  onChange={(e) => setNextFollowUpAt(e.target.value)}
                  className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 outline-none focus:border-[#E2136E]"
                />
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="submit"
                  className="h-9 flex-1 rounded-xl bg-[#E2136E] px-4 font-semibold text-white hover:bg-[#c8105f]"
                >
                  Save Update
                </button>
                {statusCase.customer?.phone && (
                  <a
                    href={buildWhatsAppUrl(
                      statusCase.customer.phone,
                      `Hello ${statusCase.customer.fullName}, your ${company.companyName || 'Fly Foreign'} file ${statusCase.caseCode} is now at stage: ${
                        newStatus === '__CUSTOM__'
                          ? customStatus.trim() || 'In Process'
                          : formatEnumLabel(newStatus)
                      }.`,
                    )}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 font-semibold text-emerald-700 hover:bg-emerald-100"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    WhatsApp
                  </a>
                )}
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Passport Custody, Barcode Sticker & Delivery Picture Modal */}
      {custodyCase && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 print:hidden">
          <form
            onSubmit={saveCustody}
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl"
          >
            <div className="mb-4 flex items-start justify-between gap-2">
              <div>
                {custodyMarkDelivered ? (
                  <>
                    <h3 className="text-sm font-bold text-slate-900">
                      Passport Delivery
                    </h3>
                    <p className="mt-0.5 text-[11.5px] font-semibold text-[#E2136E]">
                      Original Document Submitted Record
                    </p>
                  </>
                ) : (
                  <>
                    <h3 className="text-sm font-bold text-slate-900">
                      Passport and Other Documents Submitted Status
                    </h3>
                    <p className="mt-0.5 font-mono text-[11px] font-semibold text-[#E2136E]">
                      {custodyCase.caseCode}
                    </p>
                  </>
                )}
              </div>
              <button type="button" aria-label="Close" onClick={() => setCustodyCase(null)}>
                <X className="h-4 w-4 text-slate-400 hover:text-slate-700" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              {custodyModalError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 font-semibold text-rose-700">
                  {custodyModalError}
                </div>
              )}
              {custodyModalNotice && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 font-semibold text-emerald-700">
                  {custodyModalNotice}
                </div>
              )}
              {custodyCase.applicants && custodyCase.applicants.length > 1 && (
                <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-2.5">
                  <div className="mb-1.5 text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
                    Select Applicant ({custodyCase.applicants.length} in file)
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {custodyCase.applicants.map(({ applicant }) => {
                      const active = custodyApplicantId === applicant.id;
                      const pc = custodyCase.passportCustody?.find(
                        (x) => x.applicantId === applicant.id,
                      );
                      return (
                        <button
                          key={applicant.id}
                          type="button"
                          onClick={() =>
                            loadCustodyFormForApplicant(custodyCase, applicant.id)
                          }
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                            active
                              ? 'border-[#E2136E] bg-pink-50 text-[#E2136E]'
                              : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                          }`}
                        >
                          <span>{applicant.fullName}</span>
                          <span className="text-[10px] opacity-70">
                            ({applicant.relationship})
                          </span>
                          {pc?.barcodeCode && (
                            <span className="rounded bg-slate-100 px-1 font-mono text-[9.5px] text-slate-600">
                              {pc.deliveredDate ? 'Delivered' : 'Held'}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
              <input
                value={custodyName}
                onChange={(e) => setCustodyName(e.target.value)}
                placeholder="Enter Applicant Full Name *"
                className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3"
              />
              {!custodyMarkDelivered && (
                <input
                  value={custodyPassport}
                  onChange={(e) => setCustodyPassport(e.target.value)}
                  placeholder="Enter Passport Number (e.g. A01234567)"
                  className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3"
                />
              )}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                    {custodyMarkDelivered
                      ? 'Document Submitted By'
                      : 'Passport Submitted By'}
                  </label>
                  <input
                    value={custodySubmittedBy}
                    onChange={(e) => setCustodySubmittedBy(e.target.value)}
                    placeholder="e.g. Client / Family / Agent name"
                    className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 focus:border-[#E2136E] focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                    {custodyMarkDelivered
                      ? 'Document Received By'
                      : 'Received By'}
                  </label>
                  <input
                    list="custody-received-by-staff"
                    value={custodyReceivedBy}
                    onChange={(e) => setCustodyReceivedBy(e.target.value)}
                    placeholder="Staff name who received"
                    className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 focus:border-[#E2136E] focus:bg-white focus:outline-none"
                  />
                  <datalist id="custody-received-by-staff">
                    {employees.map((emp) => (
                      <option key={emp.id} value={emp.fullName} />
                    ))}
                  </datalist>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => {
                    setCustodyMarkDelivered(false);
                    const nextCats =
                      heldCategories.length > 0 ? heldCategories : ['Passport'];
                    setHeldCategories(nextCats);
                    syncHeldFlagsFromCategories(nextCats);
                  }}
                  className={`h-8 rounded-lg text-xs font-bold transition ${
                    !custodyMarkDelivered
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  In Office
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCustodyMarkDelivered(true);
                    setOfficeHoldsPassport(false);
                    setOfficeHoldsDocs(false);
                  }}
                  className={`h-8 rounded-lg text-xs font-bold transition ${
                    custodyMarkDelivered
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  Delivered
                </button>
              </div>
              {!custodyMarkDelivered && (
                <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11.5px] font-bold text-slate-800">
                        Held by Fly Foreign
                      </span>
                      <span className="rounded-full bg-pink-50 px-2 py-0.5 text-[10px] font-bold text-[#E2136E]">
                        {heldCategories.length} selected
                      </span>
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {HELD_BY_FLY_FOREIGN_PRESETS.map((label, idx) => {
                        const checked = heldCategories.some(
                          (x) => x.toLowerCase() === label.toLowerCase(),
                        );
                        return (
                          <label
                            key={label}
                            className={`flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-2 text-xs font-medium transition ${
                              checked
                                ? 'border-[#E2136E]/50 bg-pink-50/60 text-slate-900'
                                : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleHeldCategory(label)}
                              className="h-3.5 w-3.5 accent-[#E2136E]"
                            />
                            <span className="text-[10.5px] font-bold text-slate-400">
                              {idx + 1}.
                            </span>
                            <span>{label}</span>
                          </label>
                        );
                      })}
                      <label
                        className={`flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-2 text-xs font-medium transition sm:col-span-2 ${
                          customHeldEnabled
                            ? 'border-[#E2136E]/50 bg-pink-50/60 text-slate-900'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={customHeldEnabled}
                          onChange={(e) => {
                            const on = e.target.checked;
                            setCustomHeldEnabled(on);
                            if (!on) {
                              setCustomHeldDraft('');
                              const presetSet = new Set(
                                HELD_BY_FLY_FOREIGN_PRESETS.map((p) => p.toLowerCase()),
                              );
                              setHeldCategories((prev) => {
                                const next = prev.filter((x) =>
                                  presetSet.has(x.toLowerCase()),
                                );
                                syncHeldFlagsFromCategories(next);
                                return next;
                              });
                            }
                          }}
                          className="h-3.5 w-3.5 accent-[#E2136E]"
                        />
                        <span className="text-[10.5px] font-bold text-slate-400">
                          5.
                        </span>
                        <span>Custom Document (Specify)</span>
                      </label>
                    </div>

                    {customHeldEnabled && (
                      <div className="space-y-2 rounded-lg border border-[#E2136E]/25 bg-white p-2.5">
                        <div className="flex gap-1.5">
                          <input
                            value={customHeldDraft}
                            onChange={(e) => setCustomHeldDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                addCustomHeldCategory();
                              }
                            }}
                            placeholder="Type custom document (e.g. NID, Police Clearance)..."
                            className="h-8 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-[11px] focus:border-[#E2136E] focus:bg-white focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={addCustomHeldCategory}
                            className="h-8 rounded-lg bg-[#E2136E] px-3 text-[11px] font-semibold text-white hover:bg-[#c8105f]"
                          >
                            + Add
                          </button>
                        </div>
                        {(() => {
                          const presetSet = new Set(
                            HELD_BY_FLY_FOREIGN_PRESETS.map((p) => p.toLowerCase()),
                          );
                          const customItems = heldCategories.filter(
                            (x) => !presetSet.has(x.toLowerCase()),
                          );
                          if (customItems.length === 0) return null;
                          return (
                            <div className="flex flex-wrap gap-1.5">
                              {customItems.map((item) => (
                                <span
                                  key={item}
                                  className="inline-flex items-center gap-1 rounded-full border border-[#E2136E]/30 bg-pink-50 px-2.5 py-0.5 text-[10.5px] font-semibold text-[#E2136E]"
                                >
                                  {item}
                                  <button
                                    type="button"
                                    aria-label={`Remove ${item}`}
                                    onClick={() => toggleHeldCategory(item)}
                                    className="rounded-full p-0.5 hover:bg-pink-200/70"
                                  >
                                    <X className="h-2.5 w-2.5" />
                                  </button>
                                </span>
                              ))}
                            </div>
                          );
                        })()}
                      </div>
                    )}
                  </div>
                  <div className="space-y-2 border-t border-slate-200/80 pt-2.5">
                    <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600">
                      <span>
                        Received Passport Photo (
                        {custodyCase.branchRequireCustodyPhoto && officeHoldsPassport
                          ? 'Required by Branch Policy'
                          : 'Optional'}
                        , ≤5 MB)
                      </span>
                      {custodyCase.branchRequireCustodyPhoto && officeHoldsPassport && (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                          Policy Active
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => setCameraTarget('RECEIVED')}
                        className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-[#E2136E] px-3 text-[11px] font-semibold text-white hover:bg-[#c8105f]"
                      >
                        <Camera className="h-3.5 w-3.5" />
                        Take Photo
                      </button>
                      <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-[11px] font-semibold text-slate-700 hover:border-[#E2136E] hover:text-[#E2136E]">
                        <ImagePlus className="h-3.5 w-3.5" />
                        Upload File
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          className="sr-only"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.target.value = '';
                            if (!f) return;
                            if (f.size > 5 * 1024 * 1024) {
                              setCustodyModalError(`"${f.name}" exceeds 5 MB limit.`);
                              return;
                            }
                            const r = new FileReader();
                            r.onload = () => {
                              setReceivedPhotoDataUrl(String(r.result));
                              setClearReceivedPhoto(false);
                            };
                            r.readAsDataURL(f);
                          }}
                        />
                      </label>
                    </div>
                    <CustodyPhotoPreview
                      savedPhotoUrl={clearReceivedPhoto ? null : savedReceivedPhotoUrl}
                      pendingDataUrl={receivedPhotoDataUrl}
                      label="Received Passport Photo"
                      onRemove={() => {
                        setReceivedPhotoDataUrl(null);
                        setClearReceivedPhoto(true);
                      }}
                    />
                    {custodyCase.branchRequireCustodyPhoto &&
                      officeHoldsPassport &&
                      !receivedPhotoDataUrl &&
                      (clearReceivedPhoto || !savedReceivedPhotoUrl) && (
                        <input
                          value={custodyPhotoExceptionReason}
                          onChange={(e) => setCustodyPhotoExceptionReason(e.target.value)}
                          placeholder="No camera/photo? Enter exception reason for audit log..."
                          className="h-8 w-full rounded-lg border border-amber-300 bg-amber-50/70 px-2.5 text-[11px] text-amber-950 placeholder:text-amber-700/70"
                        />
                      )}
                  </div>
                </div>
              )}
              {custodyMarkDelivered && (
                <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/40 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-200/70 pb-2">
                    <div>
                      <div className="text-xs font-extrabold text-emerald-950">
                        Passport Delivery
                      </div>
                      <div className="text-[10.5px] font-semibold text-emerald-700">
                        Original Document Submitted Record
                      </div>
                    </div>
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                      Handover Form
                    </span>
                  </div>

                  {heldCategories.length > 0 && (
                    <div className="rounded-lg border border-emerald-200/70 bg-white/85 px-2.5 py-2">
                      <div className="mb-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        Held by Fly Foreign (Included in Delivery Record)
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {heldCategories.map((cat) => (
                          <span
                            key={cat}
                            className="rounded-full border border-pink-200 bg-pink-50 px-2 py-0.5 text-[10.5px] font-semibold text-[#E2136E]"
                          >
                            {cat}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  <select
                    value={deliveryMethod}
                    onChange={(e) => setDeliveryMethod(e.target.value)}
                    className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3"
                  >
                    <option value="OFFICE_PICKUP">Office Pickup</option>
                    <option value="COURIER">Courier Dispatch</option>
                    <option value="BY_HAND">By Hand Delivery</option>
                    <option value="__CUSTOM__">+ Custom Delivery Method...</option>
                  </select>
                  {deliveryMethod === '__CUSTOM__' && (
                    <input
                      required
                      value={customDeliveryMethod}
                      onChange={(e) => setCustomDeliveryMethod(e.target.value)}
                      placeholder="Type custom delivery method (e.g. DHL, Sundarban)..."
                      className="h-9 w-full rounded-xl border border-[#E2136E]/60 bg-white px-3"
                    />
                  )}
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <input
                      value={custodyReceiverName}
                      onChange={(e) => setCustodyReceiverName(e.target.value)}
                      placeholder="Enter Receiver Full Name"
                      className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                    />
                    <input
                      value={custodyReceiverPhone}
                      onChange={(e) => setCustodyReceiverPhone(e.target.value)}
                      placeholder="Enter Receiver Phone Number"
                      className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                    />
                  </div>
                  <input
                    value={custodyDeliveryAddress}
                    onChange={(e) => setCustodyDeliveryAddress(e.target.value)}
                    placeholder="Delivery / Courier Address (optional)"
                    className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                  />
                  <div className="space-y-2 border-t border-emerald-200/70 pt-2.5">
                    <div className="flex items-center justify-between text-[11px] font-semibold text-emerald-900">
                      <span>
                        Delivery Proof Photo (
                        {custodyCase.branchRequireCustodyPhoto
                          ? 'Required by Branch Policy'
                          : 'Optional'}
                        , ≤5 MB)
                      </span>
                      {custodyCase.branchRequireCustodyPhoto && (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                          Policy Active
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => setCameraTarget('DELIVERED')}
                        className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-[11px] font-semibold text-white hover:bg-emerald-700"
                      >
                        <Camera className="h-3.5 w-3.5" />
                        Take Photo
                      </button>
                      <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-emerald-200 bg-white px-3 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-50">
                        <ImagePlus className="h-3.5 w-3.5" />
                        Upload File
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          className="sr-only"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.target.value = '';
                            if (!f) return;
                            if (f.size > 5 * 1024 * 1024) {
                              setCustodyModalError(`"${f.name}" exceeds 5 MB limit.`);
                              return;
                            }
                            const r = new FileReader();
                            r.onload = () => {
                              setDeliveryPhotoDataUrl(String(r.result));
                              setClearDeliveryPhoto(false);
                            };
                            r.readAsDataURL(f);
                          }}
                        />
                      </label>
                    </div>
                    <CustodyPhotoPreview
                      savedPhotoUrl={clearDeliveryPhoto ? null : savedCustodyPhotoUrl}
                      pendingDataUrl={deliveryPhotoDataUrl}
                      label="Delivery Proof Photo"
                      onRemove={() => {
                        setDeliveryPhotoDataUrl(null);
                        setClearDeliveryPhoto(true);
                      }}
                    />
                    {custodyCase.branchRequireCustodyPhoto &&
                      !deliveryPhotoDataUrl &&
                      (clearDeliveryPhoto || !savedCustodyPhotoUrl) && (
                        <input
                          value={custodyPhotoExceptionReason}
                          onChange={(e) => setCustodyPhotoExceptionReason(e.target.value)}
                          placeholder="No camera/photo? Enter exception reason for audit log..."
                          className="h-8 w-full rounded-lg border border-amber-300 bg-amber-50/70 px-2.5 text-[11px] text-amber-950 placeholder:text-amber-700/70"
                        />
                      )}
                  </div>

                  {/* App / Order moved to bottom + 3 Signature preview per Step 6 */}
                  <div className="space-y-2 border-t border-emerald-200/70 pt-2.5">
                    <div className="flex items-center justify-between rounded-lg bg-white/90 px-2.5 py-1.5 text-[11px]">
                      <span className="font-semibold text-slate-500">App / Order</span>
                      <span className="font-mono font-bold text-slate-900">
                        {custodyCase.caseCode} / {custodyCase.orderCode ?? custodyCase.caseCode}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5 text-center text-[10px] font-semibold text-slate-600">
                      <div className="rounded-lg border border-dashed border-slate-300 bg-white/75 px-1.5 py-1.5">
                        1. Authorized By
                      </div>
                      <div className="rounded-lg border border-dashed border-slate-300 bg-white/75 px-1.5 py-1.5">
                        2. Delivered By
                      </div>
                      <div className="rounded-lg border border-dashed border-slate-300 bg-white/75 px-1.5 py-1.5">
                        3. Received By
                      </div>
                    </div>
                  </div>
                </div>
              )}
              <textarea
                rows={2}
                value={custodyRemarks}
                onChange={(e) => setCustodyRemarks(e.target.value)}
                placeholder="Internal remarks / handover notes (optional)"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs outline-none focus:border-[#E2136E] focus:bg-white"
              />
              <button
                type="submit"
                disabled={savingCustody}
                className="h-9 w-full rounded-xl bg-[#E2136E] font-semibold text-white hover:bg-[#c8105f] disabled:opacity-60"
              >
                {savingCustody ? 'Saving Custody...' : 'Save Custody & Barcode'}
              </button>

              {latestBarcode && (() => {
                const { rects, totalWidth } = buildCode39Bars(latestBarcode);
                const resolvedDelivery =
                  deliveryMethod === '__CUSTOM__'
                    ? customDeliveryMethod.trim() || 'CUSTOM_DELIVERY'
                    : deliveryMethod;
                const verifyUrl =
                  typeof window !== 'undefined'
                    ? `${window.location.origin}/track?code=${encodeURIComponent(latestBarcode)}`
                    : `https://flymiva.com/track?code=${encodeURIComponent(latestBarcode)}`;
                return (
                  <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-center">
                    <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#E2136E]">
                      Passport Delivery — Original Document Submitted Record
                    </p>
                    <div className="mx-auto mt-2 max-w-[260px] rounded-lg border border-slate-200 bg-white px-4 py-2.5">
                      <svg
                        viewBox={`0 0 ${totalWidth} 48`}
                        className="h-12 w-full"
                        preserveAspectRatio="none"
                        aria-label={`Barcode ${latestBarcode}`}
                      >
                        {rects.map((r, i) => (
                          <rect
                            key={i}
                            x={r.rx}
                            y={0}
                            width={r.rw}
                            height={48}
                            fill="#0f172a"
                          />
                        ))}
                      </svg>
                      <p className="mt-1 font-mono text-sm font-extrabold tracking-widest text-slate-900">
                        {latestBarcode}
                      </p>
                    </div>
                    <div className="mt-2 space-y-1 text-[11px] text-slate-600">
                      <div>
                        <strong>{custodyName}</strong>
                        {heldCategories.length > 0 && (
                          <span> • Held: {heldCategories.join(', ')}</span>
                        )}
                      </div>
                      {(custodySubmittedBy.trim() || custodyReceivedBy.trim()) && (
                        <div className="text-[10.5px] text-slate-500">
                          {custodySubmittedBy.trim() && (
                            <span>Submitted By: {custodySubmittedBy.trim()}</span>
                          )}
                          {custodySubmittedBy.trim() && custodyReceivedBy.trim() && ' • '}
                          {custodyReceivedBy.trim() && (
                            <span>Received By: {custodyReceivedBy.trim()}</span>
                          )}
                        </div>
                      )}
                      <div className="font-mono text-[10.5px] text-slate-500">
                        App / Order: {custodyCase.caseCode} / {custodyCase.orderCode ?? custodyCase.caseCode}
                      </div>
                    </div>
                    <div className="mt-2.5 flex flex-wrap items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          downloadCustodyBarcodeStickerPdf({
                            barcodeCode: latestBarcode,
                            caseCode: custodyCase.caseCode,
                            orderCode: custodyCase.orderCode ?? custodyCase.caseCode,
                            applicantName: custodyName.trim() || custodyCase.customer?.fullName || '',
                            customerPhone: custodyCase.customer?.phone ?? null,
                            categoryLabel: formatEnumLabel(custodyCase.category),
                            destination: custodyCase.destination ?? null,
                            officeHoldsPassport,
                            officeHoldsDocs,
                            heldCategories,
                            submittedByName: custodySubmittedBy.trim() || null,
                            receivedByName: custodyReceivedBy.trim() || null,
                            receiverName: custodyReceiverName.trim() || null,
                            receiverPhone: custodyReceiverPhone.trim() || null,
                            deliveryAddress: custodyDeliveryAddress.trim() || null,
                            internalRemarks: custodyRemarks.trim() || null,
                            deliveryMethod: resolvedDelivery,
                            isDelivered: custodyMarkDelivered,
                            branchName: custodyCase.branchName,
                            branchCode: custodyCase.branchCode,
                            branchAddress: custodyCase.branchAddress,
                            branchPhone: custodyCase.branchPhone,
                            branchEmail: custodyCase.branchEmail,
                            verifyUrl,
                          })
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-800"
                      >
                        <Printer className="h-3.5 w-3.5" /> Download 2-Copy Delivery Record PDF
                      </button>
                      <button
                        type="button"
                        onClick={() => downloadBarcodeOnlyPdf(latestBarcode)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-800 hover:border-[#E2136E] hover:text-[#E2136E]"
                      >
                        <Printer className="h-3.5 w-3.5" /> Download Barcode Only PDF
                      </button>
                    </div>
                  </div>
                );
              })()}
            </div>
          </form>
        </div>
      )}

      {cameraTarget && (
        <WebcamCaptureModal
          title={
            cameraTarget === 'RECEIVED'
              ? 'Take Received Passport Photo'
              : 'Take Delivery Proof Photo'
          }
          onCapture={(dataUrl) => {
            if (cameraTarget === 'RECEIVED') {
              setReceivedPhotoDataUrl(dataUrl);
              setClearReceivedPhoto(false);
            } else {
              setDeliveryPhotoDataUrl(dataUrl);
              setClearDeliveryPhoto(false);
            }
          }}
          onClose={() => setCameraTarget(null)}
        />
      )}

      {/* 2-Copy Corporate PDF Print Modal (#13) */}
      {printCase && (() => {
        const invList = (printCase as unknown as {
          invoices?: Array<{
            id: string;
            invoiceType?: string;
            totalAmount: string;
            paidAmount: string;
            status?: string;
          }>;
        }).invoices ?? [];
        const activeInvs = invList.filter(
          (i) => i.status !== 'CANCELLED' && i.status !== 'REFUNDED',
        );
        const mainInv =
          activeInvs.find((i) => i.invoiceType === 'MAIN') ??
          activeInvs[0] ??
          invList[0];
        const isInvRefunded = mainInv?.status === 'REFUNDED';
        const selling = mainInv
          ? Number(mainInv.totalAmount) || 0
          : Number(printCase.sellingPrice || 0);
        const confirmedPaid = mainInv
          ? Number(mainInv.paidAmount) || 0
          : Number(printCase.advancePayment || 0);
        const outstandingDue = isInvRefunded
          ? 0
          : Math.max(0, selling - confirmedPaid);
        const custody = printCase.passportCustody?.[0];
        const verifyUrl =
          typeof window !== 'undefined'
            ? `${window.location.origin}/track?code=${encodeURIComponent(printCase.caseCode)}`
            : `https://flymiva.com/track?code=${encodeURIComponent(printCase.caseCode)}`;
        const barcodeVal = custody?.barcodeCode || printCase.caseCode;
        const { rects, totalWidth } = buildCode39Bars(barcodeVal);

        const handleDownload2CopyPdf = async () => {
          setPrinting2Copy(true);
          try {
            await downloadServiceFile2CopyPdf({
              caseCode: printCase.caseCode,
              orderCode: printCase.orderCode ?? printCase.caseCode,
              applicationType: printCase.applicationType,
              customerName: printCase.customer?.fullName ?? 'Customer',
              customerCode: printCase.customer?.customerCode ?? '—',
              customerPhone: printCase.customer?.phone ?? '—',
              sector: formatEnumLabel(printCase.category),
              destination: printCase.destination ?? '—',
              stage: formatEnumLabel(printCase.status),
              branchName: printCase.branchName,
              branchCode: printCase.branchCode,
              branchAddress: printCase.branchAddress,
              branchPhone: printCase.branchPhone,
              branchEmail: (printCase as unknown as { branchEmail?: string | null }).branchEmail,
              regularPrice: Number(printCase.regularPrice || selling),
              discount: Number(printCase.discount || 0),
              sellingPrice: selling,
              confirmedPaid,
              outstandingDue,
              custodyBarcode: custody?.barcodeCode ?? null,
              passportNumber: custody?.passportNumber ?? null,
              verifyUrl,
            });
          } finally {
            setPrinting2Copy(false);
          }
        };

        return (
          <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 p-4 print:hidden">
            <div className="mx-auto max-w-3xl space-y-5 rounded-2xl bg-white p-6 shadow-2xl">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900">
                    2-Copy Corporate Application File — {printCase.caseCode}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Downloads Office Copy &amp; Client Copy PDF.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPrintCase(null)}
                    className="h-9 rounded-xl border border-slate-200 px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Close
                  </button>
                  <button
                    type="button"
                    disabled={printing2Copy}
                    onClick={handleDownload2CopyPdf}
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#E2136E] px-4 text-xs font-semibold text-white hover:bg-[#c8105f] disabled:opacity-60"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    {printing2Copy ? 'Generating PDF...' : 'Download 2-Copy Corporate PDF'}
                  </button>
                </div>
              </div>

              {['COPY 1 OF 2 — OFFICE COPY', 'COPY 2 OF 2 — CLIENT COPY'].map((copyLabel) => (
                <div
                  key={copyLabel}
                  className="rounded-xl border border-slate-200 bg-slate-50/50 p-5"
                >
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
                    <div>
                      <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#E2136E]">
                        {copyLabel}
                      </div>
                      <h4 className="text-base font-extrabold text-slate-900">
                        {company.companyName || 'Fly Foreign'} — Client Application File
                      </h4>
                      <div className="text-[11px] text-slate-500">
                        {printCase.branchName || 'Dhaka Head Office'}
                        {printCase.branchCode ? ` (${printCase.branchCode})` : ''}
                      </div>
                    </div>
                    <div className="text-right">
                      <svg
                        viewBox={`0 0 ${totalWidth} 30`}
                        className="ml-auto h-7 w-36"
                        preserveAspectRatio="none"
                      >
                        {rects.map((r, i) => (
                          <rect key={i} x={r.rx} y={0} width={r.rw} height={30} fill="#0f172a" />
                        ))}
                      </svg>
                      <div className="mt-0.5 font-mono text-[10px] font-bold text-slate-700">
                        {printCase.caseCode} • {printCase.orderCode}
                      </div>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
                    <div>
                      <span className="text-slate-500">Customer:</span>{' '}
                      <strong>{printCase.customer?.fullName}</strong> ({printCase.customer?.customerCode})
                    </div>
                    <div>
                      <span className="text-slate-500">Phone:</span>{' '}
                      <strong>{printCase.customer?.phone ?? '—'}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500">Sector:</span>{' '}
                      <strong>{formatEnumLabel(printCase.category)}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500">Destination:</span>{' '}
                      <strong>{printCase.destination ?? '—'}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500">Stage:</span>{' '}
                      <strong>{formatEnumLabel(printCase.status)}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500">Selling / Paid / Due:</span>{' '}
                      <strong>{selling.toLocaleString()}</strong> /{' '}
                      <span className="font-bold text-emerald-700">{confirmedPaid.toLocaleString()}</span> /{' '}
                      <span className="font-bold text-rose-600">{outstandingDue.toLocaleString()}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        );
      })()}
      {deleteTargetCase && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 print:hidden">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-start justify-between border-b border-slate-100 px-5 py-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
                  <Trash2 className="h-4.5 w-4.5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Delete Service File — {deleteTargetCase.caseCode}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {deleteTargetCase.customer?.fullName ?? 'Client'} •{' '}
                    {formatEnumLabel(deleteTargetCase.category)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeDeleteModal}
                disabled={deletingCase}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 disabled:opacity-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3.5 px-5 py-4 text-xs">
              {deletePreviewLoading ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-6 text-center text-slate-500">
                  Calculating exact financial, commission &amp; passport impact...
                </div>
              ) : deletePreview ? (
                <>
                  <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3.5">
                    <div className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-rose-700">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      Will be permanently removed from accounts
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-slate-700">
                      <div className="rounded-lg bg-white/90 px-2.5 py-2">
                        <div className="text-[10px] text-slate-500">Selling / Invoice Total</div>
                        <div className="font-bold tabular-nums text-slate-900">
                          {deletePreview.sellingPrice.toLocaleString()} {deletePreview.currency}
                        </div>
                      </div>
                      <div className="rounded-lg bg-white/90 px-2.5 py-2">
                        <div className="text-[10px] text-slate-500">
                          Collected Payments ({deletePreview.paymentCount})
                        </div>
                        <div className="font-bold tabular-nums text-emerald-700">
                          {deletePreview.paymentTotal.toLocaleString()} {deletePreview.currency}
                        </div>
                      </div>
                      <div className="rounded-lg bg-white/90 px-2.5 py-2">
                        <div className="text-[10px] text-slate-500">Supplier Cost / Profit</div>
                        <div className="font-bold tabular-nums text-slate-900">
                          {deletePreview.supplierCost.toLocaleString()} /{' '}
                          <span className="text-indigo-700">
                            {deletePreview.profitAmount.toLocaleString()}
                          </span>
                        </div>
                      </div>
                      <div className="rounded-lg bg-white/90 px-2.5 py-2">
                        <div className="text-[10px] text-slate-500">
                          Commission ({deletePreview.commissionCount})
                        </div>
                        <div className="font-bold tabular-nums text-rose-700">
                          {deletePreview.commissionTotal.toLocaleString()} {deletePreview.currency}
                        </div>
                      </div>
                    </div>
                    {deletePreview.settledCommissionCount > 0 && (
                      <p className="mt-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800">
                        <strong>Note:</strong> {deletePreview.settledCommissionCount} settled
                        commission payout ({deletePreview.settledCommissionTotal.toLocaleString()}{' '}
                        {deletePreview.currency}) will be auto-reversed in the General Ledger so
                        Cash &amp; Expenses stay 100% balanced.
                      </p>
                    )}
                    {deletePreview.creditNoteCount > 0 && (
                      <p className="mt-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800">
                        <strong>Note:</strong> {deletePreview.creditNoteCount} linked refund/credit
                        note ({deletePreview.refundTotal.toLocaleString()} {deletePreview.currency})
                        and its ledger entry will also be cleaned/reversed.
                      </p>
                    )}
                  </div>

                  {deletePreview.passportHeld && (
                    <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-[11px] text-amber-900">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                      <div>
                        <strong>Passport Held Warning:</strong> This service file currently has{' '}
                        <strong>Passport Held</strong> in office custody. Deleting it will also
                        remove its passport custody record.
                      </div>
                    </div>
                  )}

                  <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-[11px] text-emerald-900">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                    <div>
                      Client <strong>{deletePreview.customerName}</strong>
                      {deletePreview.customerCode ? ` (${deletePreview.customerCode})` : ''} and{' '}
                      <strong>
                        {deletePreview.remainingCustomerCaseCount} other service file(s)
                      </strong>{' '}
                      will remain completely untouched. CRM, P&amp;L, Commission, and Branch totals
                      will recalculate automatically.
                    </div>
                  </div>

                  {!deletePreview.canDelete && (
                    <div className="rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-[11px] font-semibold text-rose-700">
                      Only Super Admin can delete a service file that has linked invoices, payments,
                      or commissions.
                    </div>
                  )}
                </>
              ) : null}

              {deleteModalError && (
                <div className="rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-[11px] font-medium text-rose-700">
                  {deleteModalError}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-slate-100 px-5 py-3.5">
              <button
                type="button"
                onClick={closeDeleteModal}
                disabled={deletingCase}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDeleteCase}
                disabled={
                  deletingCase ||
                  deletePreviewLoading ||
                  !deletePreview ||
                  !deletePreview.canDelete
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {deletingCase ? 'Deleting...' : 'Confirm Permanent Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      <CustomerRegistrationModal
        open={showAddClient}
        onClose={() => setShowAddClient(false)}
        relationships={relationships}
        onSuccess={async (msg, newCustId) => {
          setNotice(msg);
          if (newCustId) setCustomerId(newCustId);
          await loadAll();
        }}
      />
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
