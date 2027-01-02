'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { PermissionAction } from '@fly-foreign/shared';
import { AppShell } from '@/components/AppShell';
import { BarcodeSvg } from '@/components/crm/BarcodeSvg';
import { QrCodeImage } from '@/components/ui/QrCodeImage';
import { downloadCustomerStatementPdf } from '@/lib/customer-statement-pdf';
import { downloadCorporateInvoicePdf } from '@/lib/invoice-pdf';
import { downloadPaymentLedgerPdf } from '@/lib/payment-ledger-pdf';
import {
  downloadBarcodeOnlyPdf,
  downloadClientIdCardPdf,
  downloadPassportDeliveryRecordPdf,
} from '@/lib/service-file-pdf';
import { buildWhatsAppUrl, formatDisplayPhone } from '@/lib/whatsapp';
import { CustomerPhotoCapture } from '@/components/crm/CustomerPhotoCapture';
import {
  AdditionalCurrencyDisplaySection,
  DEFAULT_ADDITIONAL_CURRENCY,
  toEditableAdditionalCurrency,
  validateAdditionalCurrencyClient,
  type AdditionalCurrencyValue,
} from '@/components/crm/AdditionalCurrencyDisplaySection';
import { ProfessionSelect } from '@/components/crm/ProfessionSelect';
import { SearchableNationalitySelect } from '@/components/ui/country-phone-input';
import {
  CustodyPhotoPreview,
  CustodyStatusBadge,
  type PassportCustodySummary,
} from '@/components/ui/custody-badge';
import type { RelationshipOptionItem } from '@/components/crm/CustomerRegistrationModal';
import { usePermissions } from '@/lib/permissions';
import { useCompanySettings } from '@/lib/company-settings';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  CreditCard,
  Download,
  Edit3,
  Eye,
  FileText,
  FolderLock,
  GitMerge,
  History,
  MessageSquare,
  Plane,
  Plus,
  Printer,
  QrCode,
  StickyNote,
  Trash2,
  UserCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

function humanizeWsEnum(val: string | null | undefined): string {
  const s = String(val || '').trim();
  if (!s) return '—';
  return s
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

const DOC_STATUSES = [
  'UPLOADED',
  'UNDER_REVIEW',
  'VERIFIED',
  'REJECTED',
  'EXPIRED',
  'REUPLOAD_REQUIRED',
  'NOT_APPLICABLE',
];

const WORKSPACE_TABS = [
  { id: 'overview', label: 'Summary' },
  { id: 'personal', label: 'Personal Info' },
  { id: 'applicants', label: 'Family / Applicants' },
  { id: 'applications', label: 'Applications' },
  { id: 'documents', label: 'Documents' },
  { id: 'invoices', label: 'Invoices' },
  { id: 'payments', label: 'Payments' },
  { id: 'dues', label: 'Outstanding Dues' },
  { id: 'assignment', label: 'Branch & Staff' },
  { id: 'comms', label: 'Communications' },
  { id: 'notes', label: 'Notes' },
  { id: 'timeline', label: 'Timeline' },
  { id: 'print', label: 'Print & Downloads' },
] as const;

type WorkspaceTabId = (typeof WORKSPACE_TABS)[number]['id'];

const TAB_GROUPS: Array<{
  id: string;
  label: string;
  tabs: ReadonlyArray<WorkspaceTabId>;
}> = [
  { id: 'overview', label: 'Overview', tabs: ['overview', 'personal'] },
  { id: 'applications', label: 'Applications', tabs: ['applications', 'applicants'] },
  { id: 'documents', label: 'Documents', tabs: ['documents'] },
  { id: 'billing', label: 'Billing', tabs: ['invoices', 'payments', 'dues'] },
  { id: 'activity', label: 'Communications', tabs: ['comms'] },
  { id: 'settings', label: 'Settings', tabs: ['assignment', 'print'] },
];

interface WorkspaceApplicant {
  id: string;
  applicantCode: string;
  title?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  fullName: string;
  relationship: string;
  gender?: string | null;
  nationality?: string | null;
  passportNumber?: string | null;
  phone?: string | null;
  email?: string | null;
  _count?: { applications: number };
}

interface WorkspaceInvoice {
  id: string;
  invoiceNumber: string;
  invoiceType: string;
  totalAmount: string;
  paidAmount: string;
  status: string;
  qrVerifyToken: string;
  createdAt: string;
  payments?: Array<{
    id: string;
    method: string;
    amount: string;
    referenceNo?: string | null;
    receivedAt: string;
  }>;
}

interface WorkspaceCase {
  id: string;
  caseCode: string;
  orderCode?: string | null;
  category: string;
  applicationType: string;
  destination?: string | null;
  status: string;
  sellingPrice: string;
  advancePayment?: string;
  createdAt: string;
  branch?: {
    id?: string;
    name?: string | null;
    code?: string | null;
    address?: string | null;
    phone?: string | null;
    email?: string | null;
  } | null;
  invoices?: WorkspaceInvoice[];
  statusHistory?: Array<{
    id: string;
    newStatus: string;
    description?: string | null;
    createdAt: string;
  }>;
}

interface WorkspaceDoc {
  id: string;
  documentType: string;
  fileName: string;
  fileSizeBytes: number;
  version: number;
  reviewStatus?: string;
  isCurrentVersion?: boolean;
  changeReason?: string | null;
  createdAt: string;
}

interface CommLogItem {
  id: string;
  channel: string;
  summary: string;
  createdAt: string;
}

interface AuditLogItem {
  id: string;
  action: string;
  entityType: string;
  createdAt: string;
}

interface CustomerProfile {
  id: string;
  customerCode: string;
  barcodeCode?: string | null;
  customerType: string;
  status: string;
  title?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  fullName: string;
  gender?: string | null;
  dateOfBirth?: string | null;
  nationality?: string | null;
  profession?: string | null;
  country?: string | null;
  city?: string | null;
  districtState?: string | null;
  postalZipCode?: string | null;
  countryCode?: string | null;
  phone: string;
  whatsappSameAsMobile?: boolean;
  whatsappCountryCode?: string | null;
  whatsappNumber?: string | null;
  email?: string | null;
  passportNumber?: string | null;
  emergencyContactName?: string | null;
  emergencyContactPerson?: string | null;
  emergencyCountryCode?: string | null;
  emergencyContactPhone?: string | null;
  emergencyContactRelation?: string | null;
  presentAddress?: string | null;
  permanentAddress?: string | null;
  internalNotes?: string | null;
  photoUrl?: string | null;
  assignedBranchId?: string | null;
  assignedEmployeeId?: string | null;
  assignedEmployeeName?: string | null;
  branchName?: string | null;
  branchCode?: string | null;
  branchAddress?: string | null;
  branchCity?: string | null;
  branchCountry?: string | null;
  branchPhone?: string | null;
  branchEmail?: string | null;
  createdAt: string;
  applicants: WorkspaceApplicant[];
  serviceCases: WorkspaceCase[];
  documents?: WorkspaceDoc[];
  communications?: CommLogItem[];
  auditTimeline?: AuditLogItem[];
  financialSummary?: {
    totalInvoiced: number;
    totalPaid: number;
    totalRefunded?: number;
    outstandingDue: number;
  };
}

export default function CustomerProfilePage() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const customerId = params?.id;
  const { ctx, loading: permsLoading, can, canAny } = usePermissions();
  const { settings: company } = useCompanySettings();
  const isStaff = ctx?.category !== 'CUSTOMER';
  const canEdit = can('crm', PermissionAction.EDIT);
  const canDelete = can('crm', PermissionAction.DELETE);
  const canCreateInvoice = can('invoices', PermissionAction.CREATE);
  const canEditInvoice = can('invoices', PermissionAction.EDIT);
  const canDeletePayment =
    Boolean(ctx?.isOwnership) ||
    (can('invoices', PermissionAction.DELETE) &&
      ['SUPER_ADMIN', 'CEO', 'FINANCE_ADMIN'].includes(ctx?.category ?? ''));
  const canPrint = can('crm', PermissionAction.PRINT) || isStaff;

  const [activeTab, setActiveTab] = useState<WorkspaceTabId>('overview');
  const [profile, setProfile] = useState<CustomerProfile | null>(null);
  const [photoTick, setPhotoTick] = useState<number>(1);
  const [relationships, setRelationships] = useState<RelationshipOptionItem[]>([]);
  const [employees, setEmployees] = useState<Array<{ id: string; fullName: string }>>([]);
  const [branches, setBranches] = useState<Array<{ id: string; name: string }>>([]);
  const [otherCustomers, setOtherCustomers] = useState<
    Array<{ id: string; customerCode: string; fullName: string; phone: string }>
  >([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Personal Info edit state
  const [editTitle, setEditTitle] = useState('Mr.');
  const [editFirstName, setEditFirstName] = useState('');
  const [editLastName, setEditLastName] = useState('');
  const [editGender, setEditGender] = useState('');
  const [editDob, setEditDob] = useState('');
  const [editNationality, setEditNationality] = useState('');
  const [editProfession, setEditProfession] = useState('');
  const [editPassport, setEditPassport] = useState('');
  const [editCountry, setEditCountry] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editCountryCode, setEditCountryCode] = useState('+880');
  const [editWaSame, setEditWaSame] = useState(true);
  const [editWaCountryCode, setEditWaCountryCode] = useState('+880');
  const [editWaNumber, setEditWaNumber] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editCity, setEditCity] = useState('');
  const [editDistrictState, setEditDistrictState] = useState('');
  const [editPostalZipCode, setEditPostalZipCode] = useState('');
  const [editPresentAddr, setEditPresentAddr] = useState('');
  const [editPermAddr, setEditPermAddr] = useState('');
  const [editEmergencyName, setEditEmergencyName] = useState('');
  const [editEmergencyPerson, setEditEmergencyPerson] = useState('');
  const [editEmergencyCode, setEditEmergencyCode] = useState('+880');
  const [editEmergencyPhone, setEditEmergencyPhone] = useState('');
  const [editEmergencyRel, setEditEmergencyRel] = useState('Father');
  const [editEmergencyCustomRel, setEditEmergencyCustomRel] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editEmpId, setEditEmpId] = useState('');
  const [editBranchId, setEditBranchId] = useState('');

  // Tab rail ref + Document Preview & Version History modals
  const tabRailRef = React.useRef<HTMLDivElement | null>(null);
  const [previewWsDoc, setPreviewWsDoc] = useState<WorkspaceDoc | null>(null);
  const [previewProfilePhoto, setPreviewProfilePhoto] = useState(false);
  const [versionDoc, setVersionDoc] = useState<WorkspaceDoc | null>(null);
  const [versionList, setVersionList] = useState<WorkspaceDoc[]>([]);
  const [loadingVersions, setLoadingVersions] = useState(false);

  // Add/Edit Applicant State
  const [showAddApp, setShowAddApp] = useState(false);
  const [editingApp, setEditingApp] = useState<WorkspaceApplicant | null>(null);
  const [appTitle, setAppTitle] = useState('Mr.');
  const [appCustomTitle, setAppCustomTitle] = useState('');
  const [appFirst, setAppFirst] = useState('');
  const [appLast, setAppLast] = useState('');
  const [appRel, setAppRel] = useState('Father');
  const [appCustomRel, setAppCustomRel] = useState('');
  const [appPassport, setAppPassport] = useState('');
  const [appPhone, setAppPhone] = useState('');

  // Workspace Invoice & Payment Action Modals
  const [wsPayInv, setWsPayInv] = useState<(typeof allInvoices)[number] | null>(null);
  const [wsPayAmt, setWsPayAmt] = useState('0');
  const [wsPayMethod, setWsPayMethod] = useState('CASH');
  const [wsPayCustomMethod, setWsPayCustomMethod] = useState('');
  const [wsPayCategory, setWsPayCategory] = useState('');
  const [wsPayRef, setWsPayRef] = useState('');
  const [wsPaying, setWsPaying] = useState(false);

  const [wsEditInv, setWsEditInv] = useState<(typeof allInvoices)[number] | null>(null);
  const [wsEditTotal, setWsEditTotal] = useState('0');
  const [wsEditPaid, setWsEditPaid] = useState('0');
  const [wsEditCurrencyDisplay, setWsEditCurrencyDisplay] =
    useState<AdditionalCurrencyValue>(DEFAULT_ADDITIONAL_CURRENCY);
  const [wsSavingInv, setWsSavingInv] = useState(false);

  const [wsEditingPayId, setWsEditingPayId] = useState<string | null>(null);
  const [wsEditingPayAmt, setWsEditingPayAmt] = useState('');
  const [wsEditingPayMethod, setWsEditingPayMethod] = useState('CASH');
  const [wsEditingPayRef, setWsEditingPayRef] = useState('');

  const openWsPayModal = (inv: (typeof allInvoices)[number], prefillDue?: number) => {
    const due = prefillDue ?? Math.max(0, Number(inv.totalAmount) - Number(inv.paidAmount));
    setWsPayInv(inv);
    setWsPayAmt(String(due));
    setWsPayMethod('CASH');
    setWsPayCustomMethod('');
    setWsPayCategory(inv.paymentCategory ?? '');
    setWsPayRef('');
  };

  const submitWsPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wsPayInv) return;
    setWsPaying(true);
    setError(null);
    try {
      const resolvedMethod =
        wsPayMethod === '__CUSTOM__' ? wsPayCustomMethod.trim() || 'OTHER' : wsPayMethod;
      const res = await fetch(`${API_BASE}/finance/payments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          companyId: wsPayInv.companyId,
          invoiceId: wsPayInv.id,
          idempotencyKey: `WS-PAY-${wsPayInv.id}-${Date.now()}`,
          method: resolvedMethod,
          amount: wsPayAmt,
          paymentCategory: wsPayCategory.trim() || undefined,
          referenceNo: wsPayRef.trim() || undefined,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(body?.message || 'Failed to record payment.');
        return;
      }
      setNotice(`Payment of ${Number(wsPayAmt).toLocaleString()} recorded on ${wsPayInv.invoiceNumber}.`);
      setWsPayInv(null);
      await loadProfile();
    } finally {
      setWsPaying(false);
    }
  };

  const submitWsEditInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wsEditInv) return;
    const currencyErr = validateAdditionalCurrencyClient(wsEditCurrencyDisplay);
    if (currencyErr) {
      setError(currencyErr);
      return;
    }
    setWsSavingInv(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/finance/invoices/${wsEditInv.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          subtotal: wsEditTotal,
          discount: 0,
          totalAmount: wsEditTotal,
          paidAmount: wsEditPaid,
          showBdt: wsEditCurrencyDisplay.showBdt,
          showAdditionalCurrency: wsEditCurrencyDisplay.showAdditionalCurrency,
          additionalCurrencyCode: wsEditCurrencyDisplay.additionalCurrencyCode || null,
          additionalCurrencyAmount: wsEditCurrencyDisplay.additionalCurrencyAmount || null,
        }),
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => null);
        setError(errBody?.message || 'Failed to update invoice.');
        return;
      }
      setNotice(`Invoice ${wsEditInv.invoiceNumber} updated.`);
      setWsEditInv(null);
      await loadProfile();
    } finally {
      setWsSavingInv(false);
    }
  };

  const saveWsCorrectedPayment = async (paymentId: string) => {
    setError(null);
    const res = await fetch(`${API_BASE}/finance/payments/${paymentId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        amount: wsEditingPayAmt,
        method: wsEditingPayMethod,
        referenceNo: wsEditingPayRef.trim() || null,
      }),
    });
    if (!res.ok) {
      const errBody = await res.json().catch(() => null);
      setError(errBody?.message || 'Failed to update payment.');
      return;
    }
    setNotice('Payment updated & invoice balance recalculated.');
    setWsEditingPayId(null);
    await loadProfile();
  };

  const deleteWsPayment = async (paymentId: string) => {
    setError(null);
    const res = await fetch(`${API_BASE}/finance/payments/${paymentId}`, {
      method: 'DELETE',
      credentials: 'include',
    });
    if (!res.ok) {
      const errBody = await res.json().catch(() => null);
      setError(errBody?.message || 'Failed to delete payment.');
      return;
    }
    setNotice('Payment deleted & invoice balance recalculated.');
    await loadProfile();
  };
  const [editCase, setEditCase] = useState<CustomerProfile['serviceCases'][number] | null>(null);
  const [editCaseCat, setEditCaseCat] = useState('');
  const [editCaseDest, setEditCaseDest] = useState('');
  const [editCasePriority, setEditCasePriority] = useState('NORMAL');
  const [editCaseRegPrice, setEditCaseRegPrice] = useState('0');
  const [editCaseDisc, setEditCaseDisc] = useState('0');
  const [editCaseNotes, setEditCaseNotes] = useState('');
  const [editCaseCustomFields, setEditCaseCustomFields] = useState<Array<{ key: string; value: string }>>([]);
  const [savingCase, setSavingCase] = useState(false);

  const openEditCaseModal = (sc: CustomerProfile['serviceCases'][number]) => {
    setEditCase(sc);
    setEditCaseCat(sc.category);
    setEditCaseDest(sc.destination ?? '');
    setEditCasePriority((sc as unknown as { priority?: string }).priority ?? 'NORMAL');
    setEditCaseRegPrice(String(Number((sc as unknown as { regularPrice?: string }).regularPrice ?? sc.sellingPrice) || 0));
    setEditCaseDisc(String(Number((sc as unknown as { discount?: string }).discount ?? 0) || 0));
    setEditCaseNotes((sc as unknown as { internalNotes?: string }).internalNotes ?? '');
    const details = (sc as unknown as { details?: { customFields?: Record<string, string> } }).details;
    const cf = details?.customFields ?? {};
    setEditCaseCustomFields(
      Object.entries(cf).map(([key, value]) => ({ key, value: String(value ?? '') })),
    );
  };

  const submitEditCase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editCase) return;
    setSavingCase(true);
    setError(null);
    try {
      const customObj: Record<string, string> = {};
      for (const row of editCaseCustomFields) {
        if (row.key.trim()) customObj[row.key.trim()] = row.value.trim();
      }
      const res = await fetch(`${API_BASE}/operations/cases/${editCase.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          category: editCaseCat.trim(),
          destination: editCaseDest.trim() || null,
          priority: editCasePriority,
          regularPrice: editCaseRegPrice,
          discount: editCaseDisc,
          internalNotes: editCaseNotes.trim() || null,
          customFields: customObj,
        }),
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => null);
        setError(errBody?.message || 'Failed to update application case.');
        return;
      }
      setNotice(`Application ${editCase.caseCode} updated.`);
      setEditCase(null);
      await loadProfile();
    } finally {
      setSavingCase(false);
    }
  };

  // Communication Log form
  const [commChannel, setCommChannel] = useState('CALL');
  const [commCustomChannel, setCommCustomChannel] = useState('');
  const [commSummary, setCommSummary] = useState('');

  // Duplicate Merge form
  const [mergeSourceId, setMergeSourceId] = useState('');
  const [mergeReason, setMergeReason] = useState('');

  // Print modals
  const [photoPrintOpen, setPhotoPrintOpen] = useState(
    searchParams?.get('print') === 'photo',
  );
  const [twoCopyPrintOpen, setTwoCopyPrintOpen] = useState(false);
  const [printMenuOpen, setPrintMenuOpen] = useState(false);
  const printMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!printMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (printMenuRef.current && !printMenuRef.current.contains(e.target as Node)) {
        setPrintMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPrintMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [printMenuOpen]);

  const activeGroup = useMemo(
    () => TAB_GROUPS.find((g) => g.tabs.includes(activeTab)) ?? TAB_GROUPS[0],
    [activeTab],
  );

  const loadProfile = useCallback(async () => {
    if (!customerId) return;
    setLoading(true);
    try {
      const [wsRes, relRes, empRes, branchRes, custListRes] = await Promise.all([
        fetch(`${API_BASE}/operations/customers/${customerId}`, {
          credentials: 'include',
        }),
        fetch(`${API_BASE}/operations/relationships`, {
          credentials: 'include',
        }),
        fetch(`${API_BASE}/employees/assignable`, { credentials: 'include' }),
        fetch(`${API_BASE}/organization/branches`, { credentials: 'include' }),
        fetch(`${API_BASE}/operations/customers`, { credentials: 'include' }),
      ]);
      if (wsRes.ok) {
        const p: CustomerProfile = await wsRes.json();
        setProfile(p);
        setEditTitle(p.title ?? 'Mr.');
        setEditFirstName(p.firstName ?? '');
        setEditLastName(p.lastName ?? '');
        setEditGender(p.gender ?? '');
        setEditDob(p.dateOfBirth ? p.dateOfBirth.slice(0, 10) : '');
        setEditNationality(p.nationality ?? '');
        setEditProfession(p.profession ?? '');
        setEditPassport(p.passportNumber ?? '');
        setEditCountry(p.country ?? '');
        setEditPhone((p.phone ?? '').replace(/\D/g, ''));
        setEditCountryCode(p.countryCode ?? '+880');
        setEditWaSame(p.whatsappSameAsMobile ?? true);
        setEditWaCountryCode(p.whatsappCountryCode ?? p.countryCode ?? '+880');
        setEditWaNumber((p.whatsappNumber ?? '').replace(/\D/g, ''));
        setEditEmail(p.email ?? '');
        setEditCity(p.city ?? '');
        setEditDistrictState(p.districtState ?? '');
        setEditPostalZipCode(p.postalZipCode ?? '');
        setEditPresentAddr(p.presentAddress ?? '');
        setEditPermAddr(p.permanentAddress ?? '');
        setEditEmergencyName(p.emergencyContactName ?? '');
        setEditEmergencyPerson(p.emergencyContactPerson ?? '');
        setEditEmergencyCode(p.emergencyCountryCode ?? '+880');
        setEditEmergencyPhone(p.emergencyContactPhone ?? '');
        const standardRels = [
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
        const savedRel = (p.emergencyContactRelation ?? '').trim();
        if (!savedRel) {
          setEditEmergencyRel('Father');
          setEditEmergencyCustomRel('');
        } else if (standardRels.includes(savedRel) && savedRel !== 'Other') {
          setEditEmergencyRel(savedRel);
          setEditEmergencyCustomRel('');
        } else {
          setEditEmergencyRel('__CUSTOM__');
          setEditEmergencyCustomRel(savedRel === 'Other' ? '' : savedRel);
        }
        setEditNotes(p.internalNotes ?? '');
        setEditEmpId(p.assignedEmployeeId ?? '');
        setEditBranchId(p.assignedBranchId ?? '');
      }
      if (relRes.ok) setRelationships(await relRes.json());
      if (empRes.ok) setEmployees(await empRes.json());
      if (branchRes.ok) {
        const bd = await branchRes.json();
        const rows = Array.isArray(bd) ? bd : Array.isArray(bd?.items) ? bd.items : [];
        setBranches(
          rows.filter((b: { isActive?: boolean; deletedAt?: string | null }) => b.isActive !== false && !b.deletedAt),
        );
      }
      if (custListRes.ok) {
        const cl = await custListRes.json();
        if (Array.isArray(cl)) {
          setOtherCustomers(
            cl.filter(
              (x: { id: string; status: string }) =>
                x.id !== customerId && x.status !== 'MERGED_ARCHIVED',
            ),
          );
        }
      }
    } finally {
      setLoading(false);
    }
  }, [customerId]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  const allInvoices = useMemo(() => {
    if (!profile) return [];
    return profile.serviceCases.flatMap((sc) => {
      const scDetails = (sc as unknown as {
        subCategory?: string | null;
        details?: {
          paymentCategory?: string;
          paymentCategories?: Record<string, string>;
        } | null;
      });
      const casePayCategory =
        scDetails.details?.paymentCategory || scDetails.subCategory || '';
      const paymentCategoriesMap = scDetails.details?.paymentCategories ?? {};
      return (sc.invoices ?? []).map((inv) => ({
        ...inv,
        caseCode: sc.caseCode,
        orderCode: sc.orderCode ?? sc.caseCode,
        category: sc.category,
        paymentCategory: casePayCategory,
        paymentCategoriesMap,
        destination: sc.destination ?? 'Global',
        companyId: (inv as unknown as { companyId?: string }).companyId ?? (sc as unknown as { companyId?: string }).companyId ?? (profile as unknown as { companyId?: string }).companyId ?? '',
      }));
    });
  }, [profile]);

  const allPayments = useMemo(() => {
    return allInvoices.flatMap((inv) =>
      (inv.payments ?? []).map((pay) => ({
        ...pay,
        invoiceNumber: inv.invoiceNumber,
        caseCode: inv.caseCode,
      })),
    );
  }, [allInvoices]);

  const paymentLedgerRows = useMemo(() => {
    const rows: Array<{
      id: string;
      installmentNo: number;
      invoiceNumber: string;
      caseCode: string;
      method: string;
      amount: string;
      paymentCategory?: string;
      referenceNo?: string | null;
      receivedAt: string;
      previousDue: number;
      paidNum: number;
      balanceAfter: number;
    }> = [];

    for (const inv of allInvoices) {
      const isInactive =
        Boolean((inv as unknown as { isCancelled?: boolean }).isCancelled) ||
        inv.status === 'REFUNDED' ||
        inv.status === 'CANCELLED';
      if (isInactive) continue;
      const invTotal = Number(inv.totalAmount) || 0;
      const sorted = [...(inv.payments ?? [])].sort(
        (a, b) => new Date(a.receivedAt).getTime() - new Date(b.receivedAt).getTime(),
      );
      let runningDue = invTotal;
      sorted.forEach((pay, idx) => {
        const paidNum = Number(pay.amount) || 0;
        const prevDue = Math.max(0, runningDue);
        const balAfter = Math.max(0, prevDue - paidNum);
        runningDue = balAfter;
        rows.push({
          ...pay,
          installmentNo: idx + 1,
          invoiceNumber: inv.invoiceNumber,
          caseCode: inv.caseCode,
          paymentCategory:
            inv.paymentCategoriesMap?.[pay.id] || inv.paymentCategory || undefined,
          previousDue: prevDue,
          paidNum,
          balanceAfter: balAfter,
        });
      });
    }
    return rows.sort(
      (a, b) => new Date(b.receivedAt).getTime() - new Date(a.receivedAt).getTime(),
    );
  }, [allInvoices]);

  const handlePhotoUpload = async (dataUrl: string | null) => {
    if (!profile || !dataUrl) return;
    setError(null);
    const res = await fetch(
      `${API_BASE}/operations/customers/${profile.id}/photo`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ dataUrl }),
      },
    );
    if (res.ok) {
      setPhotoTick(Date.now());
      setNotice('Customer photo updated.');
      await loadProfile();
    } else {
      setError('Failed to upload customer photo.');
    }
  };

  const saveCustomerFields = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    const resolvedEmergRel =
      editEmergencyRel === 'Other' || editEmergencyRel === '__CUSTOM__'
        ? editEmergencyCustomRel.trim() || 'Other'
        : editEmergencyRel;
    const res = await fetch(`${API_BASE}/operations/customers/${profile.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        title: editTitle || undefined,
        firstName: editFirstName || undefined,
        lastName: editLastName || undefined,
        fullName: `${editFirstName} ${editLastName}`.trim() || undefined,
        gender: editGender || undefined,
        dateOfBirth: editDob || null,
        nationality: editNationality.trim() || undefined,
        profession: editProfession.trim() || undefined,
        passportNumber: editPassport || undefined,
        country: editCountry || undefined,
        countryCode: editCountryCode || '+880',
        phone: editPhone.replace(/\D/g, ''),
        whatsappSameAsMobile: editWaSame,
        whatsappCountryCode: editWaSame ? editCountryCode || '+880' : editWaCountryCode || '+880',
        whatsappNumber: editWaSame
          ? editPhone.replace(/\D/g, '')
          : editWaNumber.replace(/\D/g, '') || undefined,
        email: editEmail || undefined,
        city: editCity || undefined,
        districtState: editDistrictState.trim() || undefined,
        postalZipCode: editPostalZipCode.trim() || undefined,
        presentAddress: editPresentAddr || undefined,
        permanentAddress: editPermAddr || undefined,
        emergencyContactName: editEmergencyName || undefined,
        emergencyContactPerson: editEmergencyPerson || undefined,
        emergencyCountryCode: editEmergencyCode || undefined,
        emergencyContactPhone: editEmergencyPhone || undefined,
        emergencyContactRelation: resolvedEmergRel || undefined,
        internalNotes: editNotes,
        assignedEmployeeId: editEmpId || undefined,
        assignedBranchId: editBranchId || undefined,
      }),
    });
    if (res.ok) {
      setNotice('Client details saved.');
      await loadProfile();
    } else {
      const data = await res.json().catch(() => null);
      setError(data?.message ?? 'Could not save client details.');
    }
  };

  const handleSaveApplicant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setError(null);
    const fullName = `${appFirst.trim()} ${appLast.trim()}`.trim();
    if (!fullName) {
      setError('Applicant name is required.');
      return;
    }
    const resolvedRel =
      appRel === '__CUSTOM__' || appRel === 'Other'
        ? appCustomRel.trim() || 'Other'
        : appRel;
    const resolvedAppTitle =
      appTitle === '__CUSTOM__' ? appCustomTitle.trim() || 'Mr.' : appTitle;

    const url = editingApp
      ? `${API_BASE}/operations/customers/${profile.id}/applicants/${editingApp.id}`
      : `${API_BASE}/operations/customers/${profile.id}/applicants`;
    const method = editingApp ? 'PATCH' : 'POST';

    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        title: resolvedAppTitle,
        firstName: appFirst.trim(),
        lastName: appLast.trim(),
        fullName,
        relationship: resolvedRel,
        passportNumber: appPassport.trim() || undefined,
        phone: appPhone.trim() || undefined,
      }),
    });

    if (res.ok) {
      setShowAddApp(false);
      setEditingApp(null);
      setAppFirst('');
      setAppLast('');
      setAppCustomRel('');
      setAppPassport('');
      setAppPhone('');
      setNotice(editingApp ? 'Applicant updated.' : 'Applicant added.');
      await loadProfile();
    } else {
      const data = await res.json();
      setError(data?.message ?? 'Could not save applicant.');
    }
  };

  const handleDeleteApplicant = async (ap: WorkspaceApplicant) => {
    if (!profile) return;
    if (!window.confirm(`Remove applicant ${ap.fullName} (${ap.applicantCode})?`)) {
      return;
    }
    const res = await fetch(
      `${API_BASE}/operations/customers/${profile.id}/applicants/${ap.id}`,
      { method: 'DELETE', credentials: 'include' },
    );
    if (res.ok) {
      setNotice(`Removed applicant ${ap.fullName}.`);
      await loadProfile();
    } else {
      const data = await res.json();
      setError(data?.message ?? 'Cannot remove applicant.');
    }
  };

  const updateDocStatus = async (docId: string, reviewStatus: string) => {
    const res = await fetch(`${API_BASE}/documents/${docId}/review-status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ reviewStatus }),
    });
    if (res.ok) {
      setNotice(`Document marked as ${humanizeWsEnum(reviewStatus)}.`);
      await loadProfile();
    } else {
      const data = await res.json().catch(() => null);
      setError(data?.message ?? 'Could not update document status.');
    }
  };

  const openVersionModal = async (d: WorkspaceDoc) => {
    setVersionDoc(d);
    setLoadingVersions(true);
    try {
      const res = await fetch(`${API_BASE}/documents/${d.id}/versions`, {
        credentials: 'include',
      });
      if (res.ok) {
        setVersionList(await res.json());
      } else {
        setVersionList([d]);
      }
    } finally {
      setLoadingVersions(false);
    }
  };

  const restoreDocVersion = async (docId: string) => {
    const res = await fetch(`${API_BASE}/documents/${docId}/restore-version`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ reason: 'Restored from Customer Workspace' }),
    });
    if (res.ok) {
      setNotice('Restored selected document version.');
      setVersionDoc(null);
      await loadProfile();
    } else {
      const data = await res.json().catch(() => null);
      setError(data?.message ?? 'Could not restore document version.');
    }
  };

  const submitCommunication = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !commSummary.trim()) return;
    const resolvedChannel =
      commChannel === '__CUSTOM__'
        ? commCustomChannel.trim() || 'OTHER'
        : commChannel;
    const res = await fetch(
      `${API_BASE}/operations/customers/${profile.id}/communications`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ channel: resolvedChannel, summary: commSummary.trim() }),
      },
    );
    if (res.ok) {
      setCommSummary('');
      setCommCustomChannel('');
      setNotice('Communication log recorded.');
      await loadProfile();
    } else {
      const data = await res.json().catch(() => null);
      setError(data?.message ?? 'Could not record communication log.');
    }
  };

  const submitDuplicateMerge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !mergeSourceId) return;
    if (
      !window.confirm(
        'Merge this duplicate client into this profile? All orders and files will be moved here.',
      )
    ) {
      return;
    }
    const res = await fetch(`${API_BASE}/operations/customers/${profile.id}/merge`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        sourceDuplicateCustomerId: mergeSourceId,
        reason: mergeReason || 'Authorized duplicate customer merge',
      }),
    });
    if (res.ok) {
      setMergeSourceId('');
      setMergeReason('');
      setNotice('Duplicate customer merged and archived into audit log.');
      await loadProfile();
    } else {
      const err = await res.json().catch(() => ({}));
      setError(err?.message || 'Duplicate merge failed.');
    }
  };

  const triggerLoggedPrint = async (copyLabel: string) => {
    if (profile) {
      await fetch(`${API_BASE}/finance/print-log`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          entityType: 'Customer',
          entityId: profile.id,
          documentNumber: profile.customerCode,
          copyLabel,
        }),
      }).catch(() => {});
    }
    window.print();
  };

  if (loading) {
    return (
      <AppShell title="Customer Workspace">
        <div className="p-8 text-center text-sm text-slate-500">
          Loading customer workspace...
        </div>
      </AppShell>
    );
  }

  if (!profile) {
    return (
      <AppShell title="Customer Not Found">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
          <p className="text-sm font-semibold text-slate-700">
            Customer record not found.
          </p>
          <Link
            href="/crm"
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#E2136E] px-4 py-2 text-xs font-semibold text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Customers
          </Link>
        </div>
      </AppShell>
    );
  }

  const resolvedPhotoUrl =
    isStaff && profile.photoUrl
      ? `${API_BASE.replace('/api/v1', '')}${profile.photoUrl}?v=${photoTick}`
      : null;

  const relOptions =
    relationships.length > 0
      ? relationships.filter((r) => r.isActive).map((r) => r.name)
      : ['Self', 'Father', 'Mother', 'Husband', 'Wife', 'Son', 'Daughter', 'Brother', 'Sister', 'Other'];

  const fin = profile.financialSummary ?? {
    totalInvoiced: 0,
    totalPaid: 0,
    outstandingDue: 0,
  };

  return (
    <AppShell title="Customer">
      {/* Clean Header */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="flex items-center gap-3">
          <Link
            href="/crm"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> CRM
          </Link>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-extrabold text-slate-900">
                {profile.title ? `${profile.title} ` : ''}
                {profile.fullName}
              </h1>
              {profile.branchCode && (
                <span
                  title={profile.branchName ?? profile.branchCode}
                  className="inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-bold text-slate-700"
                >
                  {profile.branchCode}
                </span>
              )}
              <span
                className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  profile.status === 'ACTIVE'
                    ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                    : profile.status === 'ARCHIVED'
                      ? 'bg-slate-100 text-slate-600 ring-1 ring-slate-200'
                      : 'bg-amber-50 text-amber-700 ring-1 ring-amber-200'
                }`}
              >
                {humanizeWsEnum(profile.status)}
              </span>
            </div>
            <p className="mt-0.5 font-mono text-xs font-semibold text-[#E2136E]">
              {profile.customerCode}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/crm/new?mode=EXISTING`}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#E2136E] px-3.5 text-xs font-semibold text-white hover:bg-[#c8105f]"
          >
            <Plus className="h-3.5 w-3.5" /> New Order
          </Link>
        </div>
      </div>

      {notice && (
        <div className="mb-4 flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800 print:hidden">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)}>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
      {error && (
        <div className="mb-4 flex items-center justify-between rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-800 print:hidden">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)}>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* 6 Clean Workspace Tabs + Contextual Sub-pills */}
      <div className="mb-5 space-y-2.5 print:hidden">
        <div
          ref={tabRailRef}
          className="sidebar-scroll flex gap-1.5 overflow-x-auto rounded-2xl border border-slate-200/90 bg-white/90 p-1.5 shadow-sm"
        >
          {TAB_GROUPS.map((group) => {
            const isActive = activeGroup.id === group.id;
            return (
              <button
                key={group.id}
                type="button"
                onClick={() => setActiveTab(group.tabs[0])}
                className={`shrink-0 whitespace-nowrap rounded-xl px-4 py-2 text-xs font-semibold transition ${
                  isActive
                    ? 'bg-[#E2136E] text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900'
                }`}
              >
                {group.label}
              </button>
            );
          })}
        </div>

        {activeGroup.tabs.length > 1 && (
          <div className="flex flex-wrap gap-1.5 px-1">
            {activeGroup.tabs.map((tabId) => {
              const meta = WORKSPACE_TABS.find((t) => t.id === tabId)!;
              return (
                <button
                  key={tabId}
                  type="button"
                  aria-current={activeTab === tabId ? 'page' : undefined}
                  onClick={() => setActiveTab(tabId)}
                  className={`rounded-lg px-3 py-1 text-[11px] font-semibold transition ${
                    activeTab === tabId
                      ? 'bg-[#E2136E]/10 text-[#E2136E] ring-1 ring-[#E2136E]/25'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70 hover:text-slate-900'
                  }`}
                >
                  {meta.label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* TAB 1: OVERVIEW */}
      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3 print:hidden">
          <div className="space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="mb-3 text-xs font-extrabold uppercase tracking-wider text-slate-500">
                Client Photo
              </h2>
              {isStaff ? (
                <CustomerPhotoCapture
                  currentPhotoUrl={resolvedPhotoUrl}
                  onPhotoChange={handlePhotoUpload}
                  canEdit={canEdit}
                  size="lg"
                />
              ) : (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-500">
                  Restricted to authorized office staff.
                </div>
              )}
              <div className="mt-4 space-y-1.5 border-t border-slate-100 pt-3 text-xs">
                <div>
                  <span className="text-slate-500">Branch:</span>{' '}
                  <strong>{profile.branchName ?? 'Head Office'}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Assigned Staff:</span>{' '}
                  <strong>{profile.assignedEmployeeName ?? 'Unassigned'}</strong>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 text-center shadow-sm">
              <BarcodeSvg
                value={profile.barcodeCode ?? profile.customerCode}
                height={44}
              />
            </div>
          </div>

          <div className="space-y-4 lg:col-span-2">
            {/* Separate Section 1: Client Information */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm text-xs">
              <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-2">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                  Client Information
                </h3>
                <span className="font-mono text-[11px] font-semibold text-slate-400">
                  {profile.customerCode}
                </span>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <span className="text-slate-400 block text-[10.5px]">Full Name</span>
                  <strong className="text-slate-900">
                    {profile.title ? `${profile.title} ` : ''}{profile.fullName}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10.5px]">Phone</span>
                  <strong className="text-slate-900 tabular-nums">
                    {profile.countryCode} {profile.phone.replace(/\D/g, '')}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10.5px]">WhatsApp</span>
                  <strong className="text-slate-900 tabular-nums">
                    {profile.whatsappCountryCode ?? profile.countryCode}{' '}
                    {(profile.whatsappNumber ?? profile.phone).replace(/\D/g, '')}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10.5px]">Email</span>
                  <strong className="text-slate-900">{profile.email || '—'}</strong>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10.5px]">Profession</span>
                  <strong className="text-slate-900">{profile.profession || '—'}</strong>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10.5px]">Nationality</span>
                  <strong className="text-slate-900">{profile.nationality || '—'}</strong>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10.5px]">Passport Number</span>
                  <strong className="font-mono text-slate-900">{profile.passportNumber || '—'}</strong>
                </div>
                <div className="sm:col-span-2">
                  <span className="text-slate-400 block text-[10.5px]">Address</span>
                  <strong className="text-slate-900">
                    {[
                      profile.presentAddress,
                      profile.city,
                      profile.districtState,
                      profile.postalZipCode,
                      profile.country,
                    ]
                      .filter(Boolean)
                      .join(', ') || '—'}
                  </strong>
                </div>
              </div>
            </div>

            {/* Separate Section 2: Service Information (Service, Price, Payment, Due, Status) */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm text-xs space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                  Service Information
                </h3>
                <span className="rounded-full bg-pink-50 px-2.5 py-0.5 text-[10.5px] font-bold text-[#E2136E]">
                  {profile.serviceCases.length} Service{profile.serviceCases.length === 1 ? '' : 's'}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                  <div className="text-[10.5px] font-semibold text-slate-500">Service Price</div>
                  <div className="mt-0.5 text-lg font-extrabold tabular-nums text-slate-900">
                    {fin.totalInvoiced.toLocaleString()}
                  </div>
                </div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3">
                  <div className="text-[10.5px] font-semibold text-emerald-700">Payment</div>
                  <div className="mt-0.5 text-lg font-extrabold tabular-nums text-emerald-800">
                    {fin.totalPaid.toLocaleString()}
                  </div>
                  {(fin.totalRefunded ?? 0) > 0 && (
                    <div className="mt-0.5 text-[10px] font-semibold text-amber-700 tabular-nums">
                      Refunded: {(fin.totalRefunded ?? 0).toLocaleString()}
                    </div>
                  )}
                </div>
                <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-3">
                  <div className="text-[10.5px] font-semibold text-rose-700">Due</div>
                  <div className="mt-0.5 text-lg font-extrabold tabular-nums text-rose-800">
                    {fin.outstandingDue.toLocaleString()}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                  <div className="text-[10.5px] font-semibold text-slate-500">Latest Status</div>
                  <div className="mt-0.5 truncate text-xs font-extrabold text-[#E2136E]">
                    {profile.serviceCases[0]?.status
                      ? humanizeWsEnum(profile.serviceCases[0].status)
                      : 'No Service'}
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                {profile.serviceCases.slice(0, 5).map((sc) => {
                  const isCaseCancelled = String(sc.status || '').toUpperCase() === 'CANCELLED';
                  const scInvs = sc.invoices ?? [];
                  const activeScInvs = scInvs.filter(
                    (i) =>
                      !Boolean((i as unknown as { isCancelled?: boolean }).isCancelled) &&
                      i.status !== 'REFUNDED' &&
                      i.status !== 'CANCELLED',
                  );
                  const allRefundedOrCancelled =
                    isCaseCancelled || (scInvs.length > 0 && activeScInvs.length === 0);
                  const scPrice = isCaseCancelled
                    ? 0
                    : activeScInvs.length > 0
                      ? activeScInvs.reduce((s, i) => s + (Number(i.totalAmount) || 0), 0)
                      : Number(sc.sellingPrice || 0);
                  const scPaid = isCaseCancelled
                    ? 0
                    : activeScInvs.length > 0
                      ? activeScInvs.reduce((s, i) => s + (Number(i.paidAmount) || 0), 0)
                      : Number(sc.advancePayment || 0);
                  const scDue = allRefundedOrCancelled ? 0 : Math.max(0, scPrice - scPaid);
                  return (
                    <div
                      key={sc.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/60 px-3.5 py-2.5"
                    >
                      <div>
                        <span className="font-mono font-bold text-[#E2136E]">{sc.caseCode}</span>{' '}
                        • <strong>{humanizeWsEnum(sc.category)}</strong>{' '}
                        {sc.destination ? `(${sc.destination})` : ''}
                        <div className="mt-0.5 text-[11px] text-slate-500 tabular-nums">
                          Price: <strong className="text-slate-800">{scPrice.toLocaleString()}</strong> •
                          Paid: <strong className="text-emerald-700">{scPaid.toLocaleString()}</strong> •
                          Due: <strong className="text-rose-700">{scDue.toLocaleString()}</strong>
                          {allRefundedOrCancelled ? (
                            <span className="ml-1.5 font-semibold text-amber-700">• Refunded / Cancelled</span>
                          ) : null}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <CustodyStatusBadge
                          custody={
                            (
                              sc as unknown as {
                                passportCustody?: PassportCustodySummary[];
                              }
                            ).passportCustody?.[0]
                          }
                          compact
                        />
                        <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-slate-700 border border-slate-200">
                          {humanizeWsEnum(sc.status)}
                        </span>
                      </div>
                    </div>
                  );
                })}
                {profile.serviceCases.length === 0 && (
                  <p className="text-slate-400">No services added yet.</p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: PERSONAL INFORMATION */}
      {activeTab === 'personal' && (
        <form
          onSubmit={saveCustomerFields}
          className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm text-xs print:hidden"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="text-sm font-extrabold text-slate-900">
              Personal, Contact &amp; Emergency Details
            </h2>
            <span className="font-mono text-[11px] font-semibold text-slate-400">
              {profile.customerCode}
            </span>
          </div>

          {/* Identity */}
          <div className="space-y-3">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Identity
            </h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="mb-1 block font-semibold text-slate-500">Title</label>
                <select
                  disabled={!canEdit}
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3"
                >
                  <option value="Mr.">Mr.</option>
                  <option value="Ms.">Ms.</option>
                  <option value="Mrs.">Mrs.</option>
                  <option value="Miss.">Miss.</option>
                  <option value="Dr.">Dr.</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-500">First Name</label>
                <input
                  disabled={!canEdit}
                  value={editFirstName}
                  onChange={(e) => setEditFirstName(e.target.value)}
                  className="h-9 w-full rounded-xl border border-slate-200 px-3"
                  placeholder="First Name"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-500">Last Name</label>
                <input
                  disabled={!canEdit}
                  value={editLastName}
                  onChange={(e) => setEditLastName(e.target.value)}
                  className="h-9 w-full rounded-xl border border-slate-200 px-3"
                  placeholder="Last Name"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-500">Full Name</label>
                <input
                  disabled
                  value={`${editTitle ?? ''} ${`${editFirstName} ${editLastName}`.trim() || profile.fullName}`.trim()}
                  placeholder="Client Full Name"
                  className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 font-bold text-slate-700"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-500">Gender</label>
                <select
                  disabled={!canEdit}
                  value={editGender}
                  onChange={(e) => setEditGender(e.target.value)}
                  className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3"
                >
                  <option value="">Not specified</option>
                  <option value="MALE">Male</option>
                  <option value="FEMALE">Female</option>
                  <option value="OTHER">Other</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-500">Date of Birth</label>
                <input
                  type="date"
                  disabled={!canEdit}
                  value={editDob}
                  onChange={(e) => setEditDob(e.target.value)}
                  className="h-9 w-full rounded-xl border border-slate-200 px-3"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-500">Nationality</label>
                {canEdit ? (
                  <SearchableNationalitySelect
                    value={editNationality}
                    onChange={setEditNationality}
                  />
                ) : (
                  <input
                    disabled
                    value={editNationality || '—'}
                    placeholder="Nationality"
                    className="h-9 w-full rounded-xl border border-slate-200 px-3"
                  />
                )}
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-500">Profession / Occupation</label>
                <ProfessionSelect
                  disabled={!canEdit}
                  value={editProfession}
                  onChange={setEditProfession}
                  className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-500">Passport Number</label>
                <input
                  disabled={!canEdit}
                  value={editPassport}
                  onChange={(e) => setEditPassport(e.target.value)}
                  placeholder="Not provided"
                  className="h-9 w-full rounded-xl border border-slate-200 px-3 font-mono"
                />
              </div>
            </div>
          </div>

          {/* Contact & Address */}
          <div className="space-y-3 border-t border-slate-100 pt-4">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Contact &amp; Address
            </h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label className="mb-1 block font-semibold text-slate-500">Primary Phone</label>
                <div className="flex gap-1.5">
                  <input
                    disabled={!canEdit}
                    value={editCountryCode}
                    onChange={(e) => setEditCountryCode(e.target.value)}
                    className="h-9 w-20 rounded-xl border border-slate-200 px-2 text-center font-mono font-bold"
                    placeholder="+880"
                  />
                  <input
                    disabled={!canEdit}
                    type="tel"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    value={editPhone.replace(/\D/g, '')}
                    placeholder="Enter phone number"
                    onChange={(e) => setEditPhone(e.target.value.replace(/\D/g, ''))}
                    className="h-9 flex-1 rounded-xl border border-slate-200 px-3"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 flex items-center justify-between font-semibold text-slate-500">
                  <span>WhatsApp Number</span>
                  {canEdit && (
                    <label className="inline-flex cursor-pointer items-center gap-1 text-[10px] font-medium text-slate-500">
                      <input
                        type="checkbox"
                        checked={editWaSame}
                        onChange={(e) => setEditWaSame(e.target.checked)}
                        className="accent-[#E2136E]"
                      />
                      Same as phone
                    </label>
                  )}
                </label>
                <div className="flex gap-1.5">
                  <input
                    disabled={!canEdit || editWaSame}
                    value={editWaSame ? editCountryCode : editWaCountryCode}
                    onChange={(e) => setEditWaCountryCode(e.target.value)}
                    className="h-9 w-20 rounded-xl border border-slate-200 px-2 text-center font-mono font-bold disabled:bg-slate-50"
                    placeholder="+880"
                  />
                  <input
                    disabled={!canEdit || editWaSame}
                    type="tel"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    value={(editWaSame ? editPhone : editWaNumber).replace(/\D/g, '')}
                    onChange={(e) => setEditWaNumber(e.target.value.replace(/\D/g, ''))}
                    className="h-9 flex-1 rounded-xl border border-slate-200 px-3 disabled:bg-slate-50"
                    placeholder="WhatsApp number"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-500">Email</label>
                <input
                  disabled={!canEdit}
                  value={editEmail}
                  placeholder="Enter email address"
                  onChange={(e) => setEditEmail(e.target.value)}
                  className="h-9 w-full rounded-xl border border-slate-200 px-3"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-500">Country</label>
                <input
                  disabled={!canEdit}
                  value={editCountry}
                  onChange={(e) => setEditCountry(e.target.value)}
                  placeholder="e.g. Bangladesh"
                  className="h-9 w-full rounded-xl border border-slate-200 px-3"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-500">City</label>
                <input
                  disabled={!canEdit}
                  value={editCity}
                  placeholder="e.g. Dhaka, Jessore"
                  onChange={(e) => setEditCity(e.target.value)}
                  className="h-9 w-full rounded-xl border border-slate-200 px-3"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-500">District / State</label>
                <input
                  disabled={!canEdit}
                  value={editDistrictState}
                  placeholder="e.g. Dhaka Division"
                  onChange={(e) => setEditDistrictState(e.target.value)}
                  className="h-9 w-full rounded-xl border border-slate-200 px-3"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-500">Postal / ZIP Code</label>
                <input
                  disabled={!canEdit}
                  value={editPostalZipCode}
                  placeholder="e.g. 1207"
                  onChange={(e) => setEditPostalZipCode(e.target.value)}
                  className="h-9 w-full rounded-xl border border-slate-200 px-3"
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-semibold text-slate-500">Present Address</label>
                  <input
                    disabled={!canEdit}
                    value={editPresentAddr}
                    placeholder="Enter present residential address"
                    onChange={(e) => setEditPresentAddr(e.target.value)}
                    className="h-9 w-full rounded-xl border border-slate-200 px-3"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-500">Permanent Address</label>
                  <input
                    disabled={!canEdit}
                    value={editPermAddr}
                    placeholder="Enter permanent residential address"
                    onChange={(e) => setEditPermAddr(e.target.value)}
                    className="h-9 w-full rounded-xl border border-slate-200 px-3"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Emergency Contact */}
          <div className="space-y-3 border-t border-slate-100 pt-4">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Emergency Contact
            </h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block font-semibold text-slate-500">Contact Person</label>
                <input
                  disabled={!canEdit}
                  value={editEmergencyPerson || editEmergencyName}
                  onChange={(e) => {
                    setEditEmergencyPerson(e.target.value);
                    setEditEmergencyName(e.target.value);
                  }}
                  placeholder="Contact full name"
                  className="h-9 w-full rounded-xl border border-slate-200 px-3"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-500">Emergency Phone</label>
                <div className="flex gap-1.5">
                  <input
                    disabled={!canEdit}
                    value={editEmergencyCode}
                    onChange={(e) => setEditEmergencyCode(e.target.value)}
                    className="h-9 w-20 rounded-xl border border-slate-200 px-2 text-center font-mono"
                    placeholder="+880"
                  />
                  <input
                    disabled={!canEdit}
                    value={editEmergencyPhone}
                    onChange={(e) => setEditEmergencyPhone(e.target.value)}
                    placeholder="01XXXXXXXXX"
                    className="h-9 flex-1 rounded-xl border border-slate-200 px-3"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-500">Relationship</label>
                <select
                  disabled={!canEdit}
                  value={editEmergencyRel}
                  onChange={(e) => setEditEmergencyRel(e.target.value)}
                  className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 py-0 leading-9"
                >
                  {relOptions.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                  <option value="__CUSTOM__">+ Custom Relationship...</option>
                </select>
                {(editEmergencyRel === 'Other' || editEmergencyRel === '__CUSTOM__') && (
                  <input
                    disabled={!canEdit}
                    value={editEmergencyCustomRel}
                    onChange={(e) => setEditEmergencyCustomRel(e.target.value)}
                    placeholder="Type custom relationship (e.g. Uncle, Friend)..."
                    className="mt-1.5 h-9 w-full rounded-xl border border-[#E2136E]/60 bg-white px-3"
                  />
                )}
              </div>
            </div>
          </div>

          {canEdit && (
            <div className="flex justify-end border-t border-slate-100 pt-4">
              <button
                type="submit"
                className="h-9 rounded-xl bg-[#E2136E] px-5 font-semibold text-white hover:bg-[#c8105f]"
              >
                Save Personal Info
              </button>
            </div>
          )}
        </form>
      )}

      {/* TAB 3: FAMILY MEMBERS / APPLICANTS */}
      {activeTab === 'applicants' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm print:hidden">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-1.5 text-sm font-extrabold text-slate-900">
              <Users className="h-4 w-4 text-[#E2136E]" />
              Family Members &amp; Applicants ({profile.applicants.length})
            </h2>
            {canEdit && (
              <button
                type="button"
                onClick={() => {
                  setEditingApp(null);
                  setAppTitle('Mr.');
                  setAppCustomTitle('');
                  setAppFirst('');
                  setAppLast('');
                  setAppRel('Father');
                  setAppCustomRel('');
                  setAppPassport('');
                  setAppPhone('');
                  setShowAddApp(true);
                }}
                className="inline-flex h-8 items-center gap-1 rounded-xl bg-[#E2136E] px-3 text-xs font-semibold text-white"
              >
                <Plus className="h-3.5 w-3.5" /> Add Applicant
              </button>
            )}
          </div>

          {showAddApp && (
            <form
              onSubmit={handleSaveApplicant}
              className="mb-4 grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5 sm:grid-cols-4"
            >
              <select
                value={appTitle}
                onChange={(e) => setAppTitle(e.target.value)}
                className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 py-0 text-xs font-semibold leading-9"
              >
                <option value="Mr.">Mr.</option>
                <option value="Ms.">Ms.</option>
                <option value="Mrs.">Mrs.</option>
                <option value="Miss.">Miss.</option>
                <option value="Dr.">Dr.</option>
                <option value="__CUSTOM__">+ Custom Title...</option>
              </select>
              {appTitle === '__CUSTOM__' && (
                <input
                  required
                  value={appCustomTitle}
                  onChange={(e) => setAppCustomTitle(e.target.value)}
                  placeholder="Custom title (e.g. Prof.)..."
                  className="h-9 rounded-lg border border-[#E2136E] bg-white px-2.5 text-xs"
                />
              )}
              <input
                required
                value={appFirst}
                onChange={(e) => setAppFirst(e.target.value)}
                placeholder="First Name *"
                className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
              />
              <input
                value={appLast}
                onChange={(e) => setAppLast(e.target.value)}
                placeholder="Last Name"
                className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
              />
              <select
                value={appRel}
                onChange={(e) => setAppRel(e.target.value)}
                className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 py-0 text-xs font-semibold leading-9"
              >
                {relOptions.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
                <option value="__CUSTOM__">+ Custom Relationship...</option>
              </select>
              {(appRel === '__CUSTOM__' || appRel === 'Other') && (
                <input
                  required
                  value={appCustomRel}
                  onChange={(e) => setAppCustomRel(e.target.value)}
                  placeholder="Type custom relationship..."
                  className="h-9 rounded-lg border border-[#E2136E] bg-white px-2.5 text-xs"
                />
              )}
              <input
                value={appPassport}
                onChange={(e) => setAppPassport(e.target.value)}
                placeholder="Passport No."
                className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
              />
              <input
                value={appPhone}
                onChange={(e) => setAppPhone(e.target.value)}
                placeholder="Phone Number"
                className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
              />
              <div className="flex gap-2 sm:col-span-2 justify-end">
                <button
                  type="button"
                  onClick={() => setShowAddApp(false)}
                  className="h-9 rounded-lg border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="h-9 rounded-lg bg-[#E2136E] px-5 text-xs font-semibold text-white hover:bg-[#c8105f]"
                >
                  {editingApp ? 'Update Applicant' : 'Save Applicant'}
                </button>
              </div>
            </form>
          )}

          <div className="space-y-2">
            {profile.applicants.map((ap) => (
              <div
                key={ap.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2.5 text-xs"
              >
                <div>
                  <div className="font-bold text-slate-900">
                    {ap.fullName}{' '}
                    <span className="ml-1 rounded-full bg-[#E2136E]/10 px-2 py-0.5 text-[10px] font-bold text-[#E2136E]">
                      {ap.relationship}
                    </span>
                  </div>
                  <div className="font-mono text-[11px] text-slate-500">
                    {ap.applicantCode}
                    {ap.passportNumber ? ` • Passport: ${ap.passportNumber}` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingApp(ap);
                        const stdTitles = ['Mr.', 'Ms.', 'Mrs.', 'Miss.', 'Dr.'];
                        const savedTitle = ap.title ?? 'Mr.';
                        if (stdTitles.includes(savedTitle)) {
                          setAppTitle(savedTitle);
                          setAppCustomTitle('');
                        } else {
                          setAppTitle('__CUSTOM__');
                          setAppCustomTitle(savedTitle);
                        }
                        setAppFirst(ap.firstName ?? ap.fullName.split(' ')[0] ?? '');
                        setAppLast(
                          ap.lastName ?? ap.fullName.split(' ').slice(1).join(' ') ?? '',
                        );
                        if (relOptions.includes(ap.relationship) && ap.relationship !== 'Other') {
                          setAppRel(ap.relationship);
                          setAppCustomRel('');
                        } else {
                          setAppRel('__CUSTOM__');
                          setAppCustomRel(ap.relationship === 'Other' ? '' : ap.relationship);
                        }
                        setAppPassport(ap.passportNumber ?? '');
                        setAppPhone(ap.phone ?? '');
                        setShowAddApp(true);
                      }}
                      className="rounded-lg p-1.5 text-slate-600 hover:bg-white"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                  )}
                  {canDelete &&
                    ap.relationship.toLowerCase() !== 'self' &&
                    (ap._count?.applications ?? 0) === 0 && (
                      <button
                        type="button"
                        onClick={() => handleDeleteApplicant(ap)}
                        className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: APPLICATIONS */}
      {activeTab === 'applications' && (
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm text-xs print:hidden">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-extrabold text-slate-900">
              Service Applications &amp; Orders ({profile.serviceCases.length})
            </h2>
            <Link
              href="/travel-ops"
              className="rounded-xl border border-slate-200 px-3 py-1.5 font-semibold text-slate-700 hover:border-[#E2136E] hover:text-[#E2136E]"
            >
              Open Travel Ops →
            </Link>
          </div>
          {profile.serviceCases.map((sc) => (
            <div
              key={sc.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/70 p-3.5"
            >
              <div>
                <div className="font-mono font-bold text-slate-900">
                  {sc.caseCode} {sc.orderCode ? `• ${sc.orderCode}` : ''}{' '}
                  <span className="rounded bg-pink-100 px-1.5 py-0.5 font-sans text-[10px] font-bold text-[#E2136E]">
                    {humanizeWsEnum(sc.applicationType)}
                  </span>
                </div>
                <div className="mt-0.5 text-slate-600">
                  {humanizeWsEnum(sc.category)} {sc.destination ? `• ${sc.destination}` : ''} •
                  Selling: <strong>{Number(sc.sellingPrice || 0).toLocaleString()}</strong>
                </div>
                {(() => {
                  const at = (
                    sc as unknown as {
                      details?: {
                        airTicket?: {
                          fromCountry?: string;
                          toCountry?: string;
                          ticketType?: string;
                          departureDate?: string | null;
                          returnDate?: string | null;
                          flightInfo?: string | null;
                          snapshotPrice?: number;
                        };
                      };
                    }
                  ).details?.airTicket;
                  if (!at) return null;
                  return (
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      <span className="rounded-md border border-pink-200 bg-pink-50 px-2 py-0.5 text-[10px] font-bold text-[#E2136E]">
                        {at.fromCountry} → {at.toCountry}
                      </span>
                      <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                        {at.ticketType === 'RETURN' ? 'Return Ticket' : 'One-Way / Single Ticket'}
                      </span>
                      {at.departureDate && (
                        <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                          Dep: {at.departureDate}
                        </span>
                      )}
                      {at.ticketType === 'RETURN' && at.returnDate && (
                        <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                          Ret: {at.returnDate}
                        </span>
                      )}
                      {typeof at.snapshotPrice === 'number' && (
                        <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                          Ticket Price: {at.snapshotPrice.toLocaleString('en-US')}
                        </span>
                      )}
                      {at.flightInfo && (
                        <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                          Flight: {at.flightInfo}
                        </span>
                      )}
                    </div>
                  );
                })()}
                {(() => {
                  const cf = (sc as unknown as { details?: { customFields?: Record<string, string> } }).details?.customFields;
                  const entries = cf ? Object.entries(cf).filter(([, v]) => Boolean(v)) : [];
                  if (entries.length === 0) return null;
                  return (
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {entries.map(([k, v]) => (
                        <span
                          key={k}
                          className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700"
                        >
                          {k}: <strong className="text-[#E2136E]">{String(v)}</strong>
                        </span>
                      ))}
                    </div>
                  );
                })()}
                {(() => {
                  const custodyList =
                    (sc as unknown as { passportCustody?: PassportCustodySummary[] })
                      .passportCustody ?? [];
                  if (custodyList.length === 0) return null;
                  return (
                    <div className="mt-2.5 space-y-2">
                      {custodyList.map((pc, idx) => (
                        <div
                          key={pc.id ?? `${sc.id}-pc-${idx}`}
                          className="rounded-xl border border-slate-200/80 bg-white/80 p-2.5 text-[11px]"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-bold text-slate-800">
                                {pc.applicantName || profile.fullName}
                              </span>
                              {pc.passportNumber && (
                                <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700">
                                  Passport: {pc.passportNumber}
                                </span>
                              )}
                              {pc.barcodeCode && (
                                <span className="rounded bg-pink-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#E2136E]">
                                  {pc.barcodeCode}
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5">
                              <CustodyStatusBadge custody={pc} compact />
                              {pc.barcodeCode && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    downloadPassportDeliveryRecordPdf({
                                      barcodeCode: pc.barcodeCode!,
                                      caseCode: sc.caseCode,
                                      orderCode: sc.orderCode ?? sc.caseCode,
                                      applicantName: pc.applicantName || profile.fullName,
                                      customerPhone: profile.phone ?? null,
                                      categoryLabel: sc.category
                                        .replace(/_/g, ' ')
                                        .toLowerCase()
                                        .replace(/\b\w/g, (ch) => ch.toUpperCase()),
                                      destination: sc.destination ?? null,
                                      officeHoldsPassport: Boolean(pc.officeHoldsPassport),
                                      officeHoldsDocs: Boolean(pc.officeHoldsDocs),
                                      heldCategories: pc.heldCategories ?? null,
                                      submittedByName: pc.submittedByName ?? null,
                                      receivedByName: pc.receivedByName ?? null,
                                      receiverName: pc.receiverName ?? null,
                                      receiverPhone: pc.receiverPhone ?? null,
                                      deliveryAddress: pc.deliveryAddress ?? null,
                                      internalRemarks: pc.internalRemarks ?? null,
                                      deliveryMethod: pc.deliveryMethod || 'OFFICE_PICKUP',
                                      isDelivered: Boolean(pc.deliveredDate),
                                      deliveredDate: pc.deliveredDate ?? null,
                                      receivedDate: pc.receivedDate ?? null,
                                      branchName: sc.branch?.name ?? profile.branchName ?? null,
                                      branchCode: sc.branch?.code ?? profile.branchCode ?? null,
                                      branchAddress:
                                        sc.branch?.address ?? profile.branchAddress ?? null,
                                      branchPhone:
                                        sc.branch?.phone ?? profile.branchPhone ?? null,
                                      branchEmail:
                                        sc.branch?.email ?? profile.branchEmail ?? null,
                                      verifyUrl:
                                        typeof window !== 'undefined'
                                          ? `${window.location.origin}/track?code=${encodeURIComponent(pc.barcodeCode!)}`
                                          : `https://flymiva.com/track?code=${encodeURIComponent(pc.barcodeCode!)}`,
                                    })
                                  }
                                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:border-[#E2136E] hover:text-[#E2136E]"
                                >
                                  <Download className="h-2.5 w-2.5" />
                                  2-Copy Delivery PDF
                                </button>
                              )}
                              {pc.barcodeCode && (
                                <button
                                  type="button"
                                  onClick={() => downloadBarcodeOnlyPdf(pc.barcodeCode!)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:border-[#E2136E] hover:text-[#E2136E]"
                                >
                                  <Download className="h-2.5 w-2.5" />
                                  Barcode PDF
                                </button>
                              )}
                            </div>
                          </div>
                          {Array.isArray(pc.heldCategories) && pc.heldCategories.length > 0 && (
                            <div className="mt-1.5 flex flex-wrap items-center gap-1">
                              <span className="text-[10px] font-bold text-slate-500">
                                Held by Fly Foreign:
                              </span>
                              {pc.heldCategories.map((cat) => (
                                <span
                                  key={cat}
                                  className="rounded-full border border-pink-200 bg-pink-50 px-2 py-0.5 text-[10px] font-semibold text-[#E2136E]"
                                >
                                  {cat}
                                </span>
                              ))}
                            </div>
                          )}
                          {(pc.submittedByName ||
                            pc.receivedByName ||
                            pc.receiverName ||
                            pc.deliveryAddress ||
                            pc.internalRemarks) && (
                            <div className="mt-1.5 space-y-0.5 text-[10.5px] text-slate-600">
                              {(pc.submittedByName || pc.receivedByName) && (
                                <div className="flex flex-wrap gap-3">
                                  {pc.submittedByName && (
                                    <span>
                                      Submitted By: <strong>{pc.submittedByName}</strong>
                                    </span>
                                  )}
                                  {pc.receivedByName && (
                                    <span>
                                      Received By: <strong>{pc.receivedByName}</strong>
                                    </span>
                                  )}
                                </div>
                              )}
                              {pc.receiverName && (
                                <div>
                                  Receiver: <strong>{pc.receiverName}</strong>
                                  {pc.receiverPhone ? ` (${pc.receiverPhone})` : ''}
                                </div>
                              )}
                              {pc.deliveryAddress && (
                                <div>Delivery Address: {pc.deliveryAddress}</div>
                              )}
                              {pc.internalRemarks && (
                                <div className="whitespace-pre-line text-slate-500">
                                  Remarks: {pc.internalRemarks}
                                </div>
                              )}
                            </div>
                          )}
                          {(pc.receivedPhotoUrl || pc.deliveryPhotoUrl) && (
                            <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                              {pc.receivedPhotoUrl && (
                                <CustodyPhotoPreview
                                  savedPhotoUrl={pc.receivedPhotoUrl}
                                  label={`Received Passport Photo (${pc.barcodeCode || sc.caseCode})`}
                                />
                              )}
                              {pc.deliveryPhotoUrl && (
                                <CustodyPhotoPreview
                                  savedPhotoUrl={pc.deliveryPhotoUrl}
                                  label={`Delivery Proof Photo (${pc.barcodeCode || sc.caseCode})`}
                                />
                              )}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  );
                })()}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <CustodyStatusBadge
                  custody={
                    (
                      sc as unknown as {
                        passportCustody?: PassportCustodySummary[];
                      }
                    ).passportCustody?.[0]
                  }
                />
                <span className="rounded-full border border-slate-200 bg-white px-2.5 py-1 font-bold text-slate-800">
                  {sc.status}
                </span>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => openEditCaseModal(sc)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:border-[#E2136E] hover:text-[#E2136E]"
                  >
                    <Edit3 className="h-3 w-3" /> Edit
                  </button>
                )}
                <Link
                  href={`/track?code=${encodeURIComponent(sc.caseCode)}`}
                  className="rounded-lg bg-[#E2136E] px-2.5 py-1 font-semibold text-white"
                >
                  Live Track
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Edit Application Case & Custom Fields Modal (single instance) */}
      {editCase && (
        <div
          onKeyDown={(e) => {
            if (e.key === 'Escape') setEditCase(null);
          }}
          className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/50 p-4 print:hidden"
        >
          <form
            onSubmit={submitEditCase}
            className="my-6 w-full max-w-lg space-y-3 rounded-2xl bg-white p-6 text-xs shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  Edit Application — {editCase.caseCode}
                </h3>
                <p className="text-[11px] text-slate-500">
                  Update category, pricing, notes &amp; custom fields
                </p>
              </div>
              <button type="button" aria-label="Close" onClick={() => setEditCase(null)}>
                <X className="h-4 w-4 text-slate-500" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[10.5px] font-bold text-slate-600">Category</label>
                <input
                  required
                  value={editCaseCat}
                  placeholder="e.g. Tourist Visa, Air Ticket"
                  onChange={(e) => setEditCaseCat(e.target.value)}
                  className="h-9 w-full rounded-xl border border-slate-200 px-3"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10.5px] font-bold text-slate-600">Destination Country</label>
                <input
                  value={editCaseDest}
                  onChange={(e) => setEditCaseDest(e.target.value)}
                  placeholder="e.g. Malaysia, UAE"
                  className="h-9 w-full rounded-xl border border-slate-200 px-3"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10.5px] font-bold text-slate-600">Regular Price</label>
                <input
                  type="number"
                  min="0"
                  value={editCaseRegPrice}
                  placeholder="0.00"
                  onChange={(e) => setEditCaseRegPrice(e.target.value)}
                  className="h-9 w-full rounded-xl border border-slate-200 px-3"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10.5px] font-bold text-slate-600">Discount</label>
                <input
                  type="number"
                  min="0"
                  value={editCaseDisc}
                  placeholder="0.00"
                  onChange={(e) => setEditCaseDisc(e.target.value)}
                  className="h-9 w-full rounded-xl border border-slate-200 px-3"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10.5px] font-bold text-slate-600">Priority</label>
                <select
                  value={editCasePriority}
                  onChange={(e) => setEditCasePriority(e.target.value)}
                  className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3"
                >
                  <option value="LOW">Low</option>
                  <option value="NORMAL">Normal</option>
                  <option value="HIGH">High</option>
                  <option value="URGENT">Urgent</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[10.5px] font-bold text-slate-600">Internal Notes</label>
                <input
                  value={editCaseNotes}
                  onChange={(e) => setEditCaseNotes(e.target.value)}
                  placeholder="Optional notes..."
                  className="h-9 w-full rounded-xl border border-slate-200 px-3"
                />
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[10.5px] font-extrabold uppercase tracking-wider text-slate-600">
                  Custom Fields (Any Extra Data)
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setEditCaseCustomFields((prev) => [...prev, { key: '', value: '' }])
                  }
                  className="inline-flex items-center gap-1 rounded-lg bg-[#E2136E]/10 px-2.5 py-1 text-[10.5px] font-bold text-[#E2136E] hover:bg-[#E2136E]/20"
                >
                  <Plus className="h-3 w-3" /> Add Custom Field
                </button>
              </div>
              {editCaseCustomFields.length === 0 ? (
                <p className="text-[11px] text-slate-400">
                  No custom fields yet. Click &ldquo;Add Custom Field&rdquo; to store any extra detail.
                </p>
              ) : (
                <div className="space-y-2">
                  {editCaseCustomFields.map((cf, i) => (
                    <div key={i} className="flex items-center gap-2">
                      <input
                        value={cf.key}
                        onChange={(e) =>
                          setEditCaseCustomFields((prev) =>
                            prev.map((row, idx) =>
                              idx === i ? { ...row, key: e.target.value } : row,
                            ),
                          )
                        }
                        placeholder="Field Name (e.g. Flight Date)"
                        className="h-8 w-40 rounded-lg border border-slate-200 bg-white px-2.5"
                      />
                      <input
                        value={cf.value}
                        onChange={(e) =>
                          setEditCaseCustomFields((prev) =>
                            prev.map((row, idx) =>
                              idx === i ? { ...row, value: e.target.value } : row,
                            ),
                          )
                        }
                        placeholder="Value..."
                        className="h-8 flex-1 rounded-lg border border-slate-200 bg-white px-2.5"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setEditCaseCustomFields((prev) => prev.filter((_, idx) => idx !== i))
                        }
                        className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEditCase(null)}
                className="h-9 rounded-xl border border-slate-200 px-4 font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingCase}
                className="h-9 rounded-xl bg-[#E2136E] px-5 font-bold text-white hover:bg-[#c8105f] disabled:opacity-50"
              >
                {savingCase ? 'Saving...' : 'Save Application Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* TAB 5: DOCUMENTS (WITH VERSION BADGES & 8 REVIEW STATUSES) */}
      {activeTab === 'documents' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm text-xs print:hidden">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-1.5 text-sm font-extrabold text-slate-900">
              <FolderLock className="h-4 w-4 text-[#E2136E]" />
              Documents &amp; Version History (
              {(profile.documents ?? []).length + (isStaff && resolvedPhotoUrl ? 1 : 0)})
            </h2>
            <Link href="/documents" className="font-bold text-[#E2136E] hover:underline">
              All Documents →
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-3 py-2.5 font-semibold">Document Type</th>
                  <th className="px-3 py-2.5 font-semibold">File</th>
                  <th className="px-3 py-2.5 font-semibold">Version</th>
                  <th className="px-3 py-2.5 font-semibold">Verification Status</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Download</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {isStaff && resolvedPhotoUrl && (
                  <tr className="bg-pink-50/25">
                    <td className="px-3 py-2.5 font-bold text-slate-900">
                      <div className="flex items-center gap-2.5">
                        <img
                          src={resolvedPhotoUrl}
                          alt={profile.fullName}
                          crossOrigin="use-credentials"
                          className="h-9 w-9 shrink-0 rounded-lg border border-slate-200 object-cover"
                        />
                        <span>Client Profile Picture</span>
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-slate-600">
                      {profile.customerCode}-profile-photo.jpg
                    </td>
                    <td className="px-3 py-2.5">
                      <span className="rounded-md bg-pink-100 px-2 py-0.5 font-mono font-bold text-[#E2136E]">
                        Profile
                      </span>
                    </td>
                    <td className="px-3 py-2.5">
                      <span className="inline-flex items-center rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700 ring-1 ring-emerald-200/70">
                        Active Profile Photo
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setPreviewProfilePhoto(true)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:border-[#E2136E] hover:text-[#E2136E]"
                        >
                          <Eye className="h-3 w-3" /> Preview
                        </button>
                        <a
                          href={resolvedPhotoUrl}
                          download={`${profile.customerCode}-profile-photo.jpg`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:border-[#E2136E] hover:text-[#E2136E]"
                        >
                          <Download className="h-3 w-3" /> Download
                        </a>
                      </div>
                    </td>
                  </tr>
                )}
                {(profile.documents ?? []).map((d) => (
                  <tr key={d.id}>
                    <td className="px-3 py-2.5 font-bold text-slate-900">{d.documentType}</td>
                    <td className="px-3 py-2.5 text-slate-600">
                      {d.fileName} ({(d.fileSizeBytes / 1024).toFixed(0)} KB)
                    </td>
                    <td className="px-3 py-2.5">
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono font-bold text-slate-700">
                        v{d.version}
                      </span>{' '}
                      {d.isCurrentVersion === false && (
                        <span className="text-[10px] text-amber-600">(Old version)</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      <select
                        value={d.reviewStatus ?? 'UPLOADED'}
                        onChange={(e) => updateDocStatus(d.id, e.target.value)}
                        className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 py-0 text-[11px] font-bold leading-8"
                      >
                        {DOC_STATUSES.map((st) => (
                          <option key={st} value={st}>
                            {humanizeWsEnum(st)}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setPreviewWsDoc(d)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 font-semibold text-slate-700 hover:border-[#E2136E] hover:text-[#E2136E]"
                        >
                          <Eye className="h-3 w-3" /> Preview
                        </button>
                        <button
                          type="button"
                          onClick={() => openVersionModal(d)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 font-semibold text-slate-700 hover:border-[#E2136E] hover:text-[#E2136E]"
                        >
                          <History className="h-3 w-3" /> Versions
                        </button>
                        <a
                          href={`${API_BASE}/documents/${d.id}/file?download=1`}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 font-semibold text-slate-700 hover:border-[#E2136E] hover:text-[#E2136E]"
                        >
                          <Download className="h-3 w-3" /> Download
                        </a>
                      </div>
                    </td>
                  </tr>
                ))}
                {(profile.documents ?? []).length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-3 py-6 text-center text-slate-400">
                      No uploaded documents yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 6: INVOICES */}
      {activeTab === 'invoices' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm text-xs print:hidden">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-extrabold text-slate-900">
              Official Invoices ({allInvoices.length})
            </h2>
            <div className="flex items-center gap-2">
              {canCreateInvoice && profile.serviceCases.length > 0 && (
                <button
                  type="button"
                  onClick={async () => {
                    // Prefer the first case that does not already have an active MAIN invoice
                    const sc =
                      profile.serviceCases.find(
                        (c) =>
                          !(c.invoices ?? []).some(
                            (i) =>
                              i.invoiceType === 'MAIN' &&
                              !Boolean((i as unknown as { isCancelled?: boolean }).isCancelled) &&
                              i.status !== 'REFUNDED' &&
                              i.status !== 'CANCELLED',
                          ),
                      ) ?? profile.serviceCases[0];
                    const hasActiveMain = (sc.invoices ?? []).some(
                      (i) =>
                        i.invoiceType === 'MAIN' &&
                        !Boolean((i as unknown as { isCancelled?: boolean }).isCancelled) &&
                        i.status !== 'REFUNDED' &&
                        i.status !== 'CANCELLED',
                    );
                    const res = await fetch(`${API_BASE}/finance/invoices`, {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      credentials: 'include',
                      body: JSON.stringify({
                        serviceCaseId: sc.id,
                        invoiceType: hasActiveMain ? 'ADDITIONAL' : 'MAIN',
                        subtotal: String(Number(sc.sellingPrice || 0)),
                        discount: '0',
                        paidAmount: '0',
                      }),
                    });
                    if (res.ok) {
                      setNotice('New invoice issued for ' + sc.caseCode);
                      await loadProfile();
                    } else {
                      const errData = await res.json().catch(() => null);
                      setError(errData?.message ?? 'Failed to issue invoice.');
                    }
                  }}
                  className="inline-flex h-8 items-center gap-1 rounded-xl bg-[#E2136E] px-3 font-semibold text-white hover:bg-[#c8105f]"
                >
                  <Plus className="h-3.5 w-3.5" /> Issue Invoice
                </button>
              )}
              <Link
                href="/finance"
                className="inline-flex h-8 items-center gap-1 rounded-xl border border-slate-200 px-3 font-semibold text-slate-700 hover:border-[#E2136E] hover:text-[#E2136E]"
              >
                Open Full Finance →
              </Link>
            </div>
          </div>
          <div className="space-y-2.5">
            {allInvoices.map((inv) => {
              const isInactive =
                Boolean((inv as unknown as { isCancelled?: boolean }).isCancelled) ||
                inv.status === 'REFUNDED' ||
                inv.status === 'CANCELLED';
              const totalAmt = Number(inv.totalAmount);
              const paidAmt = Number(inv.paidAmount);
              const due = isInactive ? 0 : Math.max(0, totalAmt - paidAmt);
              return (
                <div
                  key={inv.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/70 p-3.5"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono font-bold text-slate-900">
                        {inv.invoiceNumber}
                      </span>
                      <span className="text-slate-500">({inv.caseCode})</span>
                      {inv.paymentCategory?.trim() ? (
                        <span className="rounded-md bg-pink-50 px-2 py-0.5 text-[10.5px] font-bold text-[#E2136E] ring-1 ring-pink-200/70">
                          {inv.paymentCategory.trim()}
                        </span>
                      ) : null}
                      <span className="rounded-md bg-white px-2 py-0.5 text-[10.5px] font-semibold text-slate-700 ring-1 ring-slate-200/80">
                        {humanizeWsEnum(inv.category)}
                      </span>
                      {inv.destination && inv.destination !== 'Global' && (
                        <span className="text-[11px] font-medium text-slate-600">
                          • {inv.destination}
                        </span>
                      )}
                      <span className="text-[10.5px] text-slate-400">
                        •{' '}
                        {new Date(inv.createdAt).toLocaleDateString('en-GB', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </span>
                    </div>
                    <div className="mt-1 tabular-nums text-slate-600">
                      Total: <strong>{totalAmt.toLocaleString()}</strong> • Paid:{' '}
                      <strong className="text-emerald-700">{paidAmt.toLocaleString()}</strong> • Due:{' '}
                      <strong className="text-rose-600">{due.toLocaleString()}</strong>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-full border border-slate-200 bg-white px-2.5 py-0.5 font-bold">
                      {humanizeWsEnum(inv.status)}
                    </span>
                    {canCreateInvoice && !isInactive && due > 0 && (
                      <button
                        type="button"
                        onClick={() => openWsPayModal(inv, due)}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#E2136E] px-2.5 py-1 font-semibold text-white hover:bg-[#c8105f]"
                      >
                        <CreditCard className="h-3 w-3" /> Pay Now
                      </button>
                    )}
                    {canEditInvoice && !isInactive && (
                      <button
                        type="button"
                        onClick={() => {
                          setWsEditInv(inv);
                          setWsEditTotal(String(totalAmt));
                          setWsEditPaid(String(paidAmt));
                          setWsEditCurrencyDisplay(
                            toEditableAdditionalCurrency(
                              inv as unknown as {
                                showBdt?: boolean | null;
                                showAdditionalCurrency?: boolean | null;
                                additionalCurrencyCode?: string | null;
                                additionalCurrencyAmount?: string | number | null;
                              },
                            ),
                          );
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:border-[#E2136E] hover:text-[#E2136E]"
                      >
                        <Edit3 className="h-3 w-3" /> Edit / Adjust
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={async () => {
                        const invBranch = (inv as unknown as {
                          branch?: {
                            name?: string | null;
                            code?: string | null;
                            address?: string | null;
                            phone?: string | null;
                            email?: string | null;
                          } | null;
                        }).branch;
                        await downloadCorporateInvoicePdf({
                          invoiceNumber: inv.invoiceNumber,
                          issuedAt: new Date(inv.createdAt).toLocaleDateString('en-GB', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                          }),
                          qrVerifyToken: inv.qrVerifyToken,
                          verifyUrl:
                            typeof window !== 'undefined'
                              ? `${window.location.origin}/verify/${inv.qrVerifyToken}`
                              : `/verify/${inv.qrVerifyToken}`,
                          subtotal: Number((inv as unknown as { subtotal?: string }).subtotal ?? totalAmt),
                          discount: Number((inv as unknown as { discount?: string }).discount ?? 0),
                          totalAmount: totalAmt,
                          paidAmount: paidAmt,
                          dueAmount: due,
                          customerCode: profile.customerCode,
                          barcodeCode: profile.barcodeCode ?? inv.invoiceNumber,
                          customerName: `${profile.title ? `${profile.title} ` : ''}${profile.fullName}`,
                          customerPhone: formatDisplayPhone(profile.phone, profile.countryCode),
                          customerWhatsapp: formatDisplayPhone(
                            profile.whatsappNumber ?? profile.phone,
                            profile.whatsappCountryCode ?? profile.countryCode,
                          ),
                          customerAddress:
                            [profile.presentAddress, profile.city, profile.districtState, profile.postalZipCode, profile.country]
                              .filter(Boolean)
                              .join(', ') || '—',
                          orderCode: inv.orderCode,
                          categoryLabel: humanizeWsEnum(inv.category),
                          paymentCategory: inv.paymentCategory || null,
                          destination: inv.destination,
                          branchName: invBranch?.name || profile.branchName || 'Head Office',
                          branchCode: invBranch?.code || profile.branchCode || 'HQ',
                          branchAddress:
                            invBranch?.address || profile.branchAddress || company.address || '',
                          branchPhone: invBranch?.phone || profile.branchPhone || company.phone || '',
                          branchEmail: invBranch?.email || profile.branchEmail || company.email || '',
                          showBdt:
                            (inv as unknown as { showBdt?: boolean | null }).showBdt !== undefined &&
                            (inv as unknown as { showBdt?: boolean | null }).showBdt !== null
                              ? Boolean((inv as unknown as { showBdt?: boolean | null }).showBdt)
                              : true,
                          showAdditionalCurrency: Boolean(
                            (inv as unknown as { showAdditionalCurrency?: boolean | null }).showAdditionalCurrency,
                          ),
                          additionalCurrencyCode:
                            (inv as unknown as { additionalCurrencyCode?: string | null }).additionalCurrencyCode ?? null,
                          additionalCurrencyAmount:
                            (inv as unknown as { additionalCurrencyAmount?: string | number | null }).additionalCurrencyAmount !== undefined &&
                            (inv as unknown as { additionalCurrencyAmount?: string | number | null }).additionalCurrencyAmount !== null
                              ? Number((inv as unknown as { additionalCurrencyAmount?: string | number | null }).additionalCurrencyAmount)
                              : null,
                        });
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-semibold text-slate-800 hover:border-[#E2136E] hover:text-[#E2136E]"
                    >
                      <Download className="h-3 w-3" /> PDF
                    </button>
                    <Link
                      href={`/verify/${inv.qrVerifyToken}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-semibold hover:border-[#E2136E]"
                    >
                      <QrCode className="h-3 w-3" /> Verify
                    </Link>
                  </div>
                </div>
              );
            })}
            {allInvoices.length === 0 && (
              <p className="text-slate-400">No invoices generated yet.</p>
            )}
          </div>
        </div>
      )}

      {/* TAB 7: PAYMENTS (APPLE RUNNING LEDGER) */}
      {activeTab === 'payments' && (
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm text-xs print:hidden">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-extrabold text-slate-900">
                Payment History ({paymentLedgerRows.length})
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  const firstCaseCode = profile.serviceCases[0]?.caseCode ?? profile.customerCode;
                  await downloadPaymentLedgerPdf({
                    customerCode: profile.customerCode,
                    barcodeCode: profile.barcodeCode ?? profile.customerCode,
                    customerName: `${profile.title ? `${profile.title} ` : ''}${profile.fullName}`,
                    customerPhone: formatDisplayPhone(profile.phone, profile.countryCode),
                    customerAddress:
                      [profile.presentAddress, profile.city, profile.districtState, profile.postalZipCode, profile.country]
                        .filter(Boolean)
                        .join(', ') || '—',
                    branchName: profile.branchName || 'Head Office',
                    branchCode: profile.branchCode || 'HQ',
                    branchAddress: profile.branchAddress || company.address || '',
                    branchPhone: profile.branchPhone || company.phone || '',
                    branchEmail: profile.branchEmail || company.email || '',
                    totalBilled: fin.totalInvoiced,
                    totalPaid: fin.totalPaid,
                    outstandingDue: fin.outstandingDue,
                    verifyUrl:
                      typeof window !== 'undefined'
                        ? `${window.location.origin}/track?code=${encodeURIComponent(firstCaseCode)}`
                        : `/track?code=${encodeURIComponent(firstCaseCode)}`,
                    rows: [...paymentLedgerRows]
                      .reverse()
                      .map((r, i) => ({
                        installmentNo: i + 1,
                        dateStr: new Date(r.receivedAt).toLocaleDateString('en-GB', {
                          day: '2-digit',
                          month: 'short',
                        }),
                        invoiceNumber: r.invoiceNumber,
                        method: r.method,
                        paymentCategory: r.paymentCategory ?? null,
                        referenceNo: r.referenceNo,
                        previousDue: r.previousDue,
                        paidAmount: r.paidNum,
                        balanceAfter: r.balanceAfter,
                      })),
                  });
                }}
                className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 font-semibold text-slate-800 hover:border-[#E2136E] hover:text-[#E2136E]"
              >
                <Download className="h-3.5 w-3.5" /> Ledger PDF
              </button>
              {canCreateInvoice &&
                allInvoices.some(
                  (i) =>
                    !Boolean((i as unknown as { isCancelled?: boolean }).isCancelled) &&
                    i.status !== 'REFUNDED' &&
                    i.status !== 'CANCELLED',
                ) && (
                <button
                  type="button"
                  onClick={() => {
                    const active = allInvoices.filter(
                      (i) =>
                        !Boolean((i as unknown as { isCancelled?: boolean }).isCancelled) &&
                        i.status !== 'REFUNDED' &&
                        i.status !== 'CANCELLED',
                    );
                    const unpaid = active.find(
                      (i) => Number(i.totalAmount) - Number(i.paidAmount) > 0,
                    );
                    openWsPayModal(unpaid ?? active[0]);
                  }}
                  className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-[#E2136E] px-3.5 font-semibold text-white hover:bg-[#c8105f]"
                >
                  <Plus className="h-3.5 w-3.5" /> Record Payment
                </button>
              )}
            </div>
          </div>

          {/* 4 Apple-Grade KPI Summary Cards + Collection Progress */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Total Billed
              </div>
              <div className="mt-1 text-base font-extrabold tabular-nums text-slate-900">
                {fin.totalInvoiced.toLocaleString()}
              </div>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3">
              <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                Total Paid
              </div>
              <div className="mt-1 text-base font-extrabold tabular-nums text-emerald-700">
                {fin.totalPaid.toLocaleString()}
              </div>
            </div>
            <div className="rounded-xl border border-rose-200 bg-rose-50/60 p-3">
              <div className="text-[10px] font-bold uppercase tracking-wider text-rose-700">
                Current Due
              </div>
              <div className="mt-1 text-base font-extrabold tabular-nums text-rose-600">
                {fin.outstandingDue.toLocaleString()}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-500">
                <span>Collected</span>
                <span className="text-[#E2136E]">
                  {fin.totalInvoiced > 0
                    ? Math.min(100, Math.round((fin.totalPaid / fin.totalInvoiced) * 100))
                    : 0}
                  %
                </span>
              </div>
              <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#E2136E] to-emerald-500 transition-all"
                  style={{
                    width: `${
                      fin.totalInvoiced > 0
                        ? Math.min(100, Math.round((fin.totalPaid / fin.totalInvoiced) * 100))
                        : 0
                    }%`,
                  }}
                />
              </div>
            </div>
          </div>

          {/* Running Balance Ledger Table */}
          {paymentLedgerRows.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-slate-400">
              No payment installments recorded yet. Click &ldquo;Record Payment&rdquo; to log the first payment.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-3 py-2.5">#</th>
                    <th className="px-3 py-2.5">Date &amp; Method</th>
                    <th className="px-3 py-2.5 text-right">Previous Due</th>
                    <th className="px-3 py-2.5 text-right">Paid Now</th>
                    <th className="px-3 py-2.5 text-right">Balance After</th>
                    {canEditInvoice && <th className="px-3 py-2.5 text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {paymentLedgerRows.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/70">
                      <td className="px-3 py-2.5 font-mono font-bold text-slate-500">
                        #{p.installmentNo}
                      </td>
                      <td className="px-3 py-2.5">
                        {wsEditingPayId === p.id ? (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <input
                              type="number"
                              value={wsEditingPayAmt}
                              placeholder="Amount"
                              onChange={(e) => setWsEditingPayAmt(e.target.value)}
                              className="h-8 w-24 rounded-lg border border-slate-300 px-2"
                            />
                            <input
                              value={wsEditingPayMethod}
                              onChange={(e) => setWsEditingPayMethod(e.target.value)}
                              placeholder="Method"
                              className="h-8 w-24 rounded-lg border border-slate-300 px-2"
                            />
                            <input
                              value={wsEditingPayRef}
                              onChange={(e) => setWsEditingPayRef(e.target.value)}
                              placeholder="Ref"
                              className="h-8 w-28 rounded-lg border border-slate-300 px-2"
                            />
                            <button
                              type="button"
                              onClick={() => saveWsCorrectedPayment(p.id)}
                              className="h-8 rounded-lg bg-emerald-600 px-2.5 font-bold text-white"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setWsEditingPayId(null)}
                              className="h-8 rounded-lg border border-slate-200 px-2 text-slate-600"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <>
                            <div className="font-semibold text-slate-900">
                              {p.method}{' '}
                              <span className="font-mono text-[10.5px] text-slate-500">
                                • {p.invoiceNumber}
                              </span>
                            </div>
                            {p.paymentCategory && (
                              <div className="text-[11px] font-semibold text-[#E2136E]">
                                {p.paymentCategory}
                              </div>
                            )}
                            <div className="text-[10.5px] text-slate-400">
                              {new Date(p.receivedAt).toLocaleString('en-GB')}
                              {p.referenceNo ? ` • Ref: ${p.referenceNo}` : ''}
                            </div>
                          </>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right font-medium tabular-nums text-slate-500">
                        {p.previousDue.toLocaleString()}
                      </td>
                      <td className="px-3 py-2.5 text-right font-extrabold tabular-nums text-emerald-700">
                        +{p.paidNum.toLocaleString()}
                      </td>
                      <td className="px-3 py-2.5 text-right font-extrabold tabular-nums">
                        {p.balanceAfter <= 0 ? (
                          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10.5px] text-emerald-700">
                            0 (PAID)
                          </span>
                        ) : (
                          <span className="text-rose-600">
                            {p.balanceAfter.toLocaleString()}
                          </span>
                        )}
                      </td>
                      {canEditInvoice && (
                        <td className="px-3 py-2.5 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setWsEditingPayId(p.id);
                                setWsEditingPayAmt(String(p.paidNum));
                                setWsEditingPayMethod(p.method);
                                setWsEditingPayRef(p.referenceNo ?? '');
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10.5px] font-semibold text-slate-700 hover:border-[#E2136E]"
                            >
                              <Edit3 className="h-3 w-3" /> Edit
                            </button>
                            {canDeletePayment && (
                              <button
                                type="button"
                                onClick={() => deleteWsPayment(p.id)}
                                className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[10.5px] font-semibold text-rose-700 hover:bg-rose-100"
                              >
                                <Trash2 className="h-3 w-3" /> Remove
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 8: OUTSTANDING DUES */}
      {activeTab === 'dues' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm text-xs print:hidden">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-extrabold text-slate-900">
                Unpaid Invoices
              </h2>
              <p className="text-slate-500">
                Total Unpaid Balance:{' '}
                <strong className="text-rose-600">
                  {fin.outstandingDue.toLocaleString()}
                </strong>
              </p>
            </div>
            <Link
              href="/finance"
              className="rounded-xl border border-slate-200 px-3.5 py-2 font-semibold text-slate-700 hover:border-[#E2136E]"
            >
              Open Full Finance →
            </Link>
          </div>
          {allInvoices
            .filter(
              (i) =>
                !Boolean((i as unknown as { isCancelled?: boolean }).isCancelled) &&
                i.status !== 'REFUNDED' &&
                i.status !== 'CANCELLED' &&
                Number(i.totalAmount) - Number(i.paidAmount) > 0,
            )
            .map((inv) => {
              const due = Math.max(0, Number(inv.totalAmount) - Number(inv.paidAmount));
              return (
                <div
                  key={inv.id}
                  className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-100 bg-rose-50/50 px-4 py-3"
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono font-bold text-slate-900">
                      {inv.invoiceNumber}
                    </span>
                    <span className="text-slate-500">({inv.caseCode})</span>
                    {inv.paymentCategory?.trim() ? (
                      <span className="rounded-md bg-pink-50 px-2 py-0.5 text-[10.5px] font-bold text-[#E2136E] ring-1 ring-pink-200/70">
                        {inv.paymentCategory.trim()}
                      </span>
                    ) : null}
                    <span className="rounded-md bg-white px-2 py-0.5 text-[10.5px] font-semibold text-slate-700 ring-1 ring-rose-200/80">
                      {humanizeWsEnum(inv.category)}
                    </span>
                    {inv.destination && inv.destination !== 'Global' && (
                      <span className="text-[11px] font-medium text-slate-600">
                        • {inv.destination}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-extrabold tabular-nums text-rose-700">
                      Due {due.toLocaleString()}
                    </span>
                    {canCreateInvoice && (
                      <button
                        type="button"
                        onClick={() => openWsPayModal(inv, due)}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#E2136E] px-3 py-1.5 font-semibold text-white hover:bg-[#c8105f]"
                      >
                        <CreditCard className="h-3 w-3" /> Pay Due Now
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          {allInvoices.filter(
            (i) =>
              !Boolean((i as unknown as { isCancelled?: boolean }).isCancelled) &&
              i.status !== 'REFUNDED' &&
              i.status !== 'CANCELLED' &&
              Number(i.totalAmount) - Number(i.paidAmount) > 0,
          ).length === 0 && (
            <p className="text-emerald-700 font-semibold">All invoices are fully paid! Zero outstanding due.</p>
          )}
        </div>
      )}

      {/* Workspace Record Payment Modal */}
      {wsPayInv && (
        <div
          onKeyDown={(e) => {
            if (e.key === 'Escape') setWsPayInv(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 print:hidden"
        >
          <form
            onSubmit={submitWsPayment}
            className="w-full max-w-md space-y-3 rounded-2xl bg-white p-6 text-xs shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-extrabold text-slate-900">
                Record Payment — {wsPayInv.invoiceNumber}
              </h3>
              <button type="button" aria-label="Close" onClick={() => setWsPayInv(null)}>
                <X className="h-4 w-4 text-slate-500" />
              </button>
            </div>
            <div>
              <label className="mb-1 block text-[10.5px] font-bold text-slate-600">Select Invoice</label>
              <select
                value={wsPayInv.id}
                onChange={(e) => {
                  const found = allInvoices.find((x) => x.id === e.target.value);
                  if (found) openWsPayModal(found);
                }}
                className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3"
              >
                {allInvoices
                  .filter(
                    (inv) =>
                      !Boolean((inv as unknown as { isCancelled?: boolean }).isCancelled) &&
                      inv.status !== 'REFUNDED' &&
                      inv.status !== 'CANCELLED',
                  )
                  .map((inv) => (
                  <option key={inv.id} value={inv.id}>
                    {inv.invoiceNumber} (Due {Math.max(0, Number(inv.totalAmount) - Number(inv.paidAmount)).toLocaleString()})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[10.5px] font-bold text-slate-600">Amount</label>
              <input
                type="number"
                required
                min="1"
                step="0.01"
                value={wsPayAmt}
                placeholder="0.00"
                onChange={(e) => setWsPayAmt(e.target.value)}
                className="h-9 w-full rounded-xl border border-slate-200 px-3"
              />
            </div>
            <div>
              <label className="mb-1 block text-[10.5px] font-bold text-slate-600">Payment Method</label>
              <select
                value={wsPayMethod}
                onChange={(e) => setWsPayMethod(e.target.value)}
                className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3"
              >
                <option value="CASH">Cash</option>
                <option value="BANK">Bank Transfer</option>
                <option value="CARD">Card</option>
                <option value="MOBILE_BANKING">Mobile Banking (bKash / Nagad)</option>
                <option value="__CUSTOM__">+ Custom Method...</option>
              </select>
              {wsPayMethod === '__CUSTOM__' && (
                <input
                  required
                  value={wsPayCustomMethod}
                  onChange={(e) => setWsPayCustomMethod(e.target.value)}
                  placeholder="Type custom method..."
                  className="mt-1.5 h-9 w-full rounded-xl border border-[#E2136E] px-3"
                />
              )}
            </div>
            <div>
              <label className="mb-1 block text-[10.5px] font-bold text-slate-600">Payment Category</label>
              <input
                value={wsPayCategory}
                onChange={(e) => setWsPayCategory(e.target.value)}
                maxLength={200}
                placeholder="e.g. Air Ticket, Student Visa, Tour & Tourist, International Student, Other Service"
                className="h-9 w-full rounded-xl border border-slate-200 px-3"
              />
            </div>
            <div>
              <label className="mb-1 block text-[10.5px] font-bold text-slate-600">Transaction / Reference No</label>
              <input
                value={wsPayRef}
                onChange={(e) => setWsPayRef(e.target.value)}
                placeholder="Optional receipt/txn ref..."
                className="h-9 w-full rounded-xl border border-slate-200 px-3"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setWsPayInv(null)}
                className="h-9 rounded-xl border border-slate-200 px-4 font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={wsPaying}
                className="h-9 rounded-xl bg-[#E2136E] px-5 font-bold text-white hover:bg-[#c8105f] disabled:opacity-50"
              >
                {wsPaying ? 'Saving...' : 'Confirm Payment'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Workspace Edit Invoice / Adjust Due Modal */}
      {wsEditInv && (
        <div
          onKeyDown={(e) => {
            if (e.key === 'Escape') setWsEditInv(null);
          }}
          className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/50 p-4 print:hidden"
        >
          <form
            onSubmit={submitWsEditInvoice}
            className="my-6 w-full max-w-xl space-y-3 rounded-2xl bg-white p-6 text-xs shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-extrabold text-slate-900">
                Edit Invoice &amp; Due — {wsEditInv.invoiceNumber}
              </h3>
              <button type="button" aria-label="Close" onClick={() => setWsEditInv(null)}>
                <X className="h-4 w-4 text-slate-500" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-[10.5px] font-bold text-slate-600">Total Payable</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={wsEditTotal}
                  placeholder="0.00"
                  onChange={(e) => setWsEditTotal(e.target.value)}
                  className="h-9 w-full rounded-xl border border-slate-200 px-3"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10.5px] font-bold text-slate-600">Paid Amount</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={wsEditPaid}
                  placeholder="0.00"
                  onChange={(e) => setWsEditPaid(e.target.value)}
                  className="h-9 w-full rounded-xl border border-slate-200 px-3"
                />
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 px-3 py-2 text-right font-bold text-rose-600">
              Remaining Due: {Math.max(0, Number(wsEditTotal || 0) - Number(wsEditPaid || 0)).toLocaleString()}
            </div>
            <AdditionalCurrencyDisplaySection
              compact
              value={wsEditCurrencyDisplay}
              onChange={setWsEditCurrencyDisplay}
              bdtPreviewAmount={Math.max(0, Number(wsEditTotal || 0))}
            />
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setWsEditInv(null)}
                className="h-9 rounded-xl border border-slate-200 px-4 font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={wsSavingInv}
                className="h-9 rounded-xl bg-[#E2136E] px-5 font-bold text-white hover:bg-[#c8105f] disabled:opacity-50"
              >
                {wsSavingInv ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Application Case modal is rendered once at lines 2196+ */}

      {/* TAB 9: BRANCH & EMPLOYEE ASSIGNMENT */}
      {activeTab === 'assignment' && (
        <div className="max-w-lg text-xs print:hidden">
          <form
            onSubmit={saveCustomerFields}
            className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
          >
            <h2 className="flex items-center gap-1.5 text-sm font-extrabold text-slate-900">
              <UserCheck className="h-4 w-4 text-[#E2136E]" />
              Branch &amp; Employee Assignment
            </h2>
            <div>
              <label className="mb-1 block font-semibold text-slate-500">
                Assigned Branch
              </label>
              <select
                value={editBranchId}
                onChange={(e) => setEditBranchId(e.target.value)}
                className="h-9 w-full rounded-xl border border-slate-200 px-3"
              >
                <option value="">Default Head Office</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold text-slate-500">
                Assigned Consultant / Staff
              </label>
              <select
                value={editEmpId}
                onChange={(e) => setEditEmpId(e.target.value)}
                className="h-9 w-full rounded-xl border border-slate-200 px-3"
              >
                <option value="">Select Employee...</option>
                {employees.map((em) => (
                  <option key={em.id} value={em.id}>
                    {em.fullName}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="submit"
              className="h-9 rounded-xl bg-[#E2136E] px-4 font-semibold text-white"
            >
              Update Assignment
            </button>
          </form>
        </div>
      )}

      {/* TAB 10: COMMUNICATION HISTORY */}
      {activeTab === 'comms' && (() => {
        const waFormatted = formatDisplayPhone(
          profile.whatsappNumber ?? profile.phone,
          profile.whatsappCountryCode ?? profile.countryCode,
        );
        const waHref = buildWhatsAppUrl(waFormatted);
        return (
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm text-xs print:hidden">
          <h2 className="flex items-center gap-1.5 text-sm font-extrabold text-slate-900">
            <MessageSquare className="h-4 w-4 text-[#E2136E]" />
            Customer Communication History
          </h2>

          {/* Direct Client Contact — Auto WhatsApp (with Country Code) */}
          <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200/80 bg-emerald-50/50 px-4 py-3">
            <div className="min-w-0">
              <div className="text-[10.5px] font-bold uppercase tracking-wider text-emerald-700">
                WhatsApp Direct
              </div>
              <div className="mt-0.5 truncate text-sm font-extrabold tabular-nums text-slate-900">
                {waFormatted}
              </div>
            </div>
            {waHref !== '#' ? (
              <a
                href={waHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-[11px] font-bold text-white shadow-xs transition hover:bg-emerald-700"
              >
                <MessageSquare className="h-3.5 w-3.5" />
                Open WhatsApp
              </a>
            ) : (
              <span className="text-[11px] text-slate-400">No number</span>
            )}
          </div>
          {canEdit && (
            <form onSubmit={submitCommunication} className="flex flex-wrap gap-2">
              <select
                value={commChannel}
                onChange={(e) => setCommChannel(e.target.value)}
                className="h-9 rounded-xl border border-slate-200 px-3 font-semibold"
              >
                <option value="CALL">Phone Call</option>
                <option value="WHATSAPP">WhatsApp</option>
                <option value="OFFICE_VISIT">Office Visit</option>
                <option value="EMAIL">Email</option>
                <option value="__CUSTOM__">+ Custom Channel...</option>
              </select>
              {commChannel === '__CUSTOM__' && (
                <input
                  required
                  value={commCustomChannel}
                  onChange={(e) => setCommCustomChannel(e.target.value)}
                  placeholder="Custom channel (e.g. Zoom, SMS)..."
                  className="h-9 w-48 rounded-xl border border-[#E2136E]/60 px-3"
                />
              )}
              <input
                required
                value={commSummary}
                onChange={(e) => setCommSummary(e.target.value)}
                placeholder="Log discussion summary, follow-up outcome, or client instruction..."
                className="h-9 flex-1 rounded-xl border border-slate-200 px-3"
              />
              <button
                type="submit"
                className="h-9 rounded-xl bg-[#E2136E] px-4 font-semibold text-white"
              >
                Add Entry
              </button>
            </form>
          )}
          <div className="space-y-2">
            {(profile.communications ?? []).map((c) => (
              <div
                key={c.id}
                className="flex items-start justify-between rounded-xl border border-slate-100 bg-slate-50 p-3"
              >
                <div>
                  <span className="rounded bg-pink-100 px-2 py-0.5 text-[10px] font-bold text-[#E2136E]">
                    {humanizeWsEnum(c.channel)}
                  </span>
                  <p className="mt-1 font-medium text-slate-800">{c.summary}</p>
                </div>
                <span className="text-[11px] text-slate-400">
                  {new Date(c.createdAt).toLocaleString('en-GB')}
                </span>
              </div>
            ))}
            {(profile.communications ?? []).length === 0 && (
              <p className="text-slate-400">No communication entries logged yet.</p>
            )}
          </div>
        </div>
        );
      })()}

      {/* Profile Picture Lightbox Preview */}
      {previewProfilePhoto && resolvedPhotoUrl && (
        <div
          onClick={() => setPreviewProfilePhoto(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs print:hidden"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
              <div className="text-xs font-extrabold text-slate-900">
                Client Profile Picture — {profile.fullName}
              </div>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setPreviewProfilePhoto(false)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex items-center justify-center bg-slate-50 p-4">
              <img
                src={resolvedPhotoUrl}
                alt={profile.fullName}
                crossOrigin="use-credentials"
                className="max-h-[65vh] w-auto rounded-xl object-contain shadow-sm"
              />
            </div>
            <div className="flex items-center justify-end gap-2 border-t border-slate-100 px-4 py-3">
              <a
                href={resolvedPhotoUrl}
                download={`${profile.customerCode}-profile-photo.jpg`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#E2136E] px-3 text-xs font-bold text-white hover:bg-[#c8105f]"
              >
                <Download className="h-3.5 w-3.5" /> Download Photo
              </a>
            </div>
          </div>
        </div>
      )}

      {/* TAB 11: INTERNAL NOTES */}
      {activeTab === 'notes' && (
        <form
          onSubmit={saveCustomerFields}
          className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm text-xs print:hidden"
        >
          <h2 className="flex items-center gap-1.5 text-sm font-extrabold text-slate-900">
            <StickyNote className="h-4 w-4 text-[#E2136E]" />
            Staff-Only Internal Notes
          </h2>
          <textarea
            rows={5}
            disabled={!canEdit}
            value={editNotes}
            onChange={(e) => setEditNotes(e.target.value)}
            placeholder="Confidential staff remarks (never printed on customer-facing invoices)..."
            className="w-full rounded-xl border border-slate-200 p-3"
          />
          {canEdit && (
            <button
              type="submit"
              className="h-9 rounded-xl bg-[#E2136E] px-5 font-semibold text-white"
            >
              Save Notes
            </button>
          )}
        </form>
      )}

      {/* TAB 12: ACTIVITY TIMELINE */}
      {activeTab === 'timeline' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm text-xs print:hidden">
          <h2 className="mb-3 flex items-center gap-1.5 text-sm font-extrabold text-slate-900">
            <Clock className="h-4 w-4 text-[#E2136E]" />
            Activity History
          </h2>
          <div className="space-y-2">
            {(profile.auditTimeline ?? []).map((a) => (
              <div
                key={a.id}
                className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2.5"
              >
                <div>
                  <span className="font-bold text-slate-900">{humanizeWsEnum(a.action)}</span>{' '}
                  <span className="text-slate-500">({humanizeWsEnum(a.entityType)})</span>
                </div>
                <span className="text-[11px] text-slate-400">
                  {new Date(a.createdAt).toLocaleString('en-GB')}
                </span>
              </div>
            ))}
            {(profile.auditTimeline ?? []).length === 0 && (
              <p className="text-slate-400">No audit events recorded yet.</p>
            )}
          </div>
        </div>
      )}

      {previewWsDoc && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-4 backdrop-blur-sm print:hidden"
          role="dialog"
          aria-modal="true"
        >
          <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <div className="truncate text-sm font-bold text-slate-900">
                {previewWsDoc.documentType} — {previewWsDoc.fileName}
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={`${API_BASE}/documents/${previewWsDoc.id}/file?download=1`}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#E2136E] px-3 py-1.5 text-xs font-semibold text-white"
                >
                  <Download className="h-3.5 w-3.5" /> Download
                </a>
                <button
                  type="button"
                  onClick={() => setPreviewWsDoc(null)}
                  className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-auto bg-slate-100 p-4">
              {previewWsDoc.fileName.match(/\.(jpg|jpeg|png|gif|webp)$/i) ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={`${API_BASE}/documents/${previewWsDoc.id}/file`}
                  alt={previewWsDoc.fileName}
                  className="mx-auto max-h-[72vh] rounded-xl object-contain shadow"
                />
              ) : (
                <iframe
                  src={`${API_BASE}/documents/${previewWsDoc.id}/file`}
                  title={previewWsDoc.fileName}
                  className="h-[72vh] w-full rounded-xl border border-slate-200 bg-white"
                />
              )}
            </div>
          </div>
        </div>
      )}

      {versionDoc && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm print:hidden"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl text-xs">
            <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Document Version History
                </h3>
                <p className="text-[11px] text-slate-500">{versionDoc.documentType}</p>
              </div>
              <button
                type="button"
                onClick={() => setVersionDoc(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {loadingVersions ? (
              <p className="py-6 text-center text-slate-400">Loading versions...</p>
            ) : (
              <div className="max-h-72 space-y-2 overflow-y-auto">
                {versionList.map((v) => (
                  <div
                    key={v.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 font-bold text-slate-900">
                        <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] border border-slate-200">
                          v{v.version}
                        </span>
                        <span className="truncate">{v.fileName}</span>
                        {v.isCurrentVersion !== false && (
                          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] text-emerald-800">
                            Current
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-[10.5px] text-slate-500">
                        {new Date(v.createdAt).toLocaleString('en-GB')}
                        {v.changeReason ? ` • ${v.changeReason}` : ''}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <a
                        href={`${API_BASE}/documents/${v.id}/file?download=1`}
                        className="rounded-lg border border-slate-200 bg-white px-2 py-1 font-semibold text-slate-700"
                      >
                        Download
                      </a>
                      {v.isCurrentVersion === false && (
                        <button
                          type="button"
                          onClick={() => restoreDocVersion(v.id)}
                          className="rounded-lg bg-[#E2136E] px-2.5 py-1 font-semibold text-white"
                        >
                          Restore
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 13: PRINT & DOWNLOADS */}
      {activeTab === 'print' && (
        <div className="grid gap-4 sm:grid-cols-2 text-xs print:hidden">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h3 className="text-sm font-extrabold text-slate-900">
              2-Copy Client Statement
            </h3>
            <p className="mt-1 text-slate-500">
              Office &amp; client copies with barcode.
            </p>
            <button
              type="button"
              onClick={() => setTwoCopyPrintOpen(true)}
              className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#E2136E] px-4 font-semibold text-white"
            >
              <Printer className="h-3.5 w-3.5" /> Open 2-Copy Statement
            </button>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h3 className="text-sm font-extrabold text-slate-900">
              Client ID Card (With Photo)
            </h3>
            <p className="mt-1 text-slate-500">
              Downloadable PDF ID card with client photo, barcode, phone, and passport number.
            </p>
            <button
              type="button"
              onClick={() => setPhotoPrintOpen(true)}
              className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-xl bg-slate-900 px-4 font-semibold text-white"
            >
              <Download className="h-3.5 w-3.5" /> Open Client ID Card
            </button>
          </div>
        </div>
      )}

      {/* 2-Copy Photo-Free Customer Statement Modal (Apple Corporate Design) */}
      {twoCopyPrintOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 p-4 print:static print:bg-white print:p-0">
          <div className="mx-auto max-w-3xl space-y-6 rounded-2xl bg-white p-6 shadow-2xl print:space-y-0 print:p-0 print:shadow-none">
            <div className="flex flex-wrap justify-end gap-2 print:hidden">
              <button
                type="button"
                onClick={() => setTwoCopyPrintOpen(false)}
                className="h-9 rounded-xl border border-slate-200 px-4 text-xs font-semibold"
              >
                Close
              </button>
              <button
                type="button"
                onClick={async () => {
                  const firstCaseCode = profile.serviceCases[0]?.caseCode ?? profile.customerCode;
                  await downloadCustomerStatementPdf({
                    customerCode: profile.customerCode,
                    barcodeCode: profile.barcodeCode ?? profile.customerCode,
                    customerName: `${profile.title ? `${profile.title} ` : ''}${profile.fullName}`,
                    customerPhone: formatDisplayPhone(profile.phone, profile.countryCode),
                    customerWhatsapp: formatDisplayPhone(
                      profile.whatsappNumber ?? profile.phone,
                      profile.whatsappCountryCode ?? profile.countryCode,
                    ),
                    customerEmail: profile.email,
                    customerAddress: [profile.presentAddress, profile.city, profile.districtState, profile.postalZipCode, profile.country].filter(Boolean).join(', ') || '—',
                    branchName: profile.branchName || 'Head Office',
                    branchCode: profile.branchCode || 'HQ',
                    branchAddress: profile.branchAddress || company.address || '',
                    branchPhone: profile.branchPhone || company.phone || '',
                    branchEmail: profile.branchEmail || company.email || '',
                    assignedStaff: profile.assignedEmployeeName ?? null,
                    status: profile.status || 'ACTIVE',
                    totalBilled: fin.totalInvoiced,
                    confirmedPaid: fin.totalPaid,
                    outstandingDue: fin.outstandingDue,
                    applicationsCount: profile.serviceCases.length,
                    verifyUrl:
                      typeof window !== 'undefined'
                        ? `${window.location.origin}/track?code=${encodeURIComponent(firstCaseCode)}`
                        : `/track?code=${encodeURIComponent(firstCaseCode)}`,
                  });
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#E2136E] px-4 text-xs font-semibold text-white hover:bg-[#c8105f]"
              >
                <Download className="h-3.5 w-3.5" /> Download Corporate PDF
              </button>
              <button
                type="button"
                onClick={() => triggerLoggedPrint('ORIGINAL_AND_DUPLICATE_2_COPY')}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Printer className="h-3.5 w-3.5" /> Print 2 Copies
              </button>
            </div>
            {[0, 1].map((idx) => {
              const firstCaseCode = profile.serviceCases[0]?.caseCode ?? profile.customerCode;
              const verifyUrl =
                typeof window !== 'undefined'
                  ? `${window.location.origin}/track?code=${encodeURIComponent(firstCaseCode)}`
                  : `/track?code=${encodeURIComponent(firstCaseCode)}`;
              return (
                <div
                  key={idx}
                  className={`relative overflow-hidden rounded-xl border border-slate-300 bg-white p-6 text-xs ${
                    idx === 1 ? 'print:break-before-page' : ''
                  }`}
                >
                  <div className="mb-4 -mx-6 -mt-6 h-1.5 bg-gradient-to-r from-[#E2136E] via-[#c8105f] to-[#0f172a]" />

                  <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center">
                    <img
                      src={company.logoUrl || '/fly-foreign-logo.png'}
                      alt={`${company.companyName} Watermark`}
                      className="w-[340px] max-w-[78%] select-none opacity-[0.11] sm:w-[400px]"
                    />
                  </div>

                  <div className="relative mb-5 flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
                    <div>
                      <img
                        src={company.logoUrl || '/fly-foreign-logo.png'}
                        alt={company.companyName}
                        className="mb-2 h-14 w-auto object-contain"
                      />
                      <div className="text-[11px] font-bold text-slate-800">
                        {profile.branchName || company.companyName || 'Head Office'}
                        {profile.branchCode ? ` (${profile.branchCode})` : ''}
                      </div>
                      <div className="text-[10.5px] text-slate-500">
                        {profile.branchAddress || company.address || ''}
                        {profile.branchPhone || company.phone
                          ? ` • Tel: ${profile.branchPhone || company.phone}`
                          : ''}
                        {profile.branchEmail || company.email
                          ? ` • ${profile.branchEmail || company.email}`
                          : ''}
                      </div>
                    </div>
                    <div className="flex flex-col items-end text-right">
                      <BarcodeSvg
                        value={profile.barcodeCode ?? profile.customerCode}
                        height={36}
                      />
                    </div>
                  </div>

                  <div className="relative mb-5 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-lg font-extrabold tracking-tight text-slate-900">
                        Customer Profile &amp; Statement — {profile.customerCode}
                      </h2>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        Official Statement • Issued{' '}
                        {new Date().toLocaleDateString('en-GB', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </div>
                    </div>
                    <span className="rounded-full bg-emerald-50 px-3.5 py-1 text-[10.5px] font-extrabold uppercase tracking-wider text-emerald-700 ring-1 ring-emerald-200">
                      {profile.status || 'ACTIVE'}
                    </span>
                  </div>

                  <div className="relative mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="rounded-2xl border border-slate-200/80 bg-slate-50/80 p-4">
                      <div className="mb-2 text-[9.5px] font-extrabold uppercase tracking-wider text-slate-400">
                        Customer Details
                      </div>
                      <div className="text-sm font-extrabold text-slate-900">
                        {profile.title} {profile.fullName}
                      </div>
                      <div className="mt-1.5 space-y-0.5 text-[11px] text-slate-600">
                        <div>Phone: <span className="font-semibold text-slate-800">{formatDisplayPhone(profile.phone, profile.countryCode)}</span></div>
                        <div>WhatsApp: <span className="font-semibold text-slate-800">{formatDisplayPhone(profile.whatsappNumber ?? profile.phone, profile.whatsappCountryCode ?? profile.countryCode)}</span></div>
                        <div>Address: {[profile.presentAddress, profile.city, profile.districtState, profile.postalZipCode, profile.country].filter(Boolean).join(', ') || '—'}</div>
                      </div>
                    </div>
                    <div className="rounded-2xl border border-slate-200/80 bg-slate-50/80 p-4">
                      <div className="mb-2 text-[9.5px] font-extrabold uppercase tracking-wider text-slate-400">
                        Financial Summary
                      </div>
                      <div className="space-y-1 text-[11px]">
                        <div className="flex justify-between">
                          <span className="text-slate-600">Total Billed</span>
                          <span className="font-extrabold text-slate-900">{fin.totalInvoiced.toLocaleString()}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-600">Confirmed Paid</span>
                          <span className="font-extrabold text-emerald-700">{fin.totalPaid.toLocaleString()}</span>
                        </div>
                        <div className="flex justify-between border-t border-slate-200 pt-1">
                          <span className="font-bold text-rose-600">Outstanding Due</span>
                          <span className="font-extrabold text-rose-600">{fin.outstandingDue.toLocaleString()}</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="relative flex flex-wrap items-end justify-between gap-4 pt-2">
                    <div className="inline-flex flex-col items-center rounded-2xl border border-slate-200 bg-slate-50/80 p-2.5">
                      <QrCodeImage value={verifyUrl} size={64} alt="Statement Verify QR" />
                      <span className="mt-1 text-[8.5px] font-extrabold uppercase tracking-widest text-slate-700">
                        Scan to Verify
                      </span>
                    </div>
                    <div className="w-48 border-t border-slate-400 pt-2 text-center text-[10px] font-bold tracking-wide text-slate-800">
                      Authorized Corporate Signatory
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Photo-Enabled Print Sheet */}
      {photoPrintOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 print:static print:bg-white print:p-0">
          <div className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-8 shadow-2xl print:border-0 print:shadow-none">
            <div className="mb-6 flex items-center justify-between border-b border-slate-200 pb-4">
              <div className="flex items-center gap-4">
                {isStaff && resolvedPhotoUrl ? (
                  <img
                    src={resolvedPhotoUrl}
                    alt={profile.fullName}
                    crossOrigin="use-credentials"
                    className="h-20 w-20 rounded-full border-2 border-[#E2136E] object-cover"
                  />
                ) : (
                  <div className="flex h-20 w-20 items-center justify-center rounded-full border-2 border-slate-200 bg-slate-100 text-lg font-extrabold text-slate-600">
                    {profile.fullName.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#E2136E]">
                    {company.companyName} — Customer Identification Card
                  </div>
                  <h2 className="text-xl font-extrabold text-slate-900">
                    {profile.title} {profile.fullName}
                  </h2>
                  <div className="font-mono text-xs text-slate-600">
                    Customer ID: {profile.customerCode}
                  </div>
                </div>
              </div>
              <BarcodeSvg
                value={profile.barcodeCode ?? profile.customerCode}
                height={44}
              />
            </div>

            <div className="grid grid-cols-2 gap-4 text-xs">
              <div>
                <span className="text-slate-500">Phone:</span>{' '}
                <strong>
                  {formatDisplayPhone(profile.phone, profile.countryCode)}
                </strong>
              </div>
              <div>
                <span className="text-slate-500">Passport:</span>{' '}
                <strong>{profile.passportNumber ?? 'Not Provided'}</strong>
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-2 print:hidden">
              <button
                type="button"
                onClick={() => setPhotoPrintOpen(false)}
                className="h-9 rounded-xl border border-slate-200 px-4 text-xs font-semibold"
              >
                Close
              </button>
              <button
                type="button"
                onClick={async () => {
                  await downloadClientIdCardPdf({
                    customerName: `${profile.title ? `${profile.title} ` : ''}${profile.fullName}`,
                    customerCode: profile.customerCode,
                    barcodeCode: profile.barcodeCode ?? profile.customerCode,
                    phone: formatDisplayPhone(profile.phone, profile.countryCode),
                    passportNumber: profile.passportNumber,
                    photoUrl: isStaff ? resolvedPhotoUrl : null,
                  });
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#E2136E] px-4 text-xs font-semibold text-white hover:bg-[#c8105f]"
              >
                <Download className="h-3.5 w-3.5" /> Download Client ID PDF
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
