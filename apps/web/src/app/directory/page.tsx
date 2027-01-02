'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { PermissionAction } from '@fly-foreign/shared';
import {
  BadgeCheck,
  Briefcase,
  Building2,
  Calendar,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  Download,
  Edit3,
  Eye,
  FileCheck2,
  FileText,
  Globe,
  GraduationCap,
  Landmark,
  LayoutGrid,
  List,
  Mail,
  MapPin,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Shield,
  ShieldAlert,
  Trash2,
  UserCheck,
  UserMinus,
  Users,
  UserX,
  X,
  XCircle,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import {
  AuthDocumentImage,
  DocumentLightboxModal,
  formatDocLabel,
  openAuthenticatedDocument,
} from '@/components/ui/auth-document-viewer';
import { EmployeeProfileCard } from '@/components/ui/employee-profile-card';
import { Input } from '@/components/ui/input';
import { usePermissions } from '@/lib/permissions';

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

interface BranchItem {
  id: string;
  code: string;
  name: string;
  address: string;
  city: string;
}

interface ContractTypeItem {
  id: string;
  code: string;
  name: string;
  defaultMonths: number;
  claimCycleDays: number;
}

interface RbacRoleOption {
  id: string;
  code: string;
  name: string;
  category: string;
  isActive?: boolean;
  isOwnership?: boolean;
  _count?: { userAssignments?: number };
}

interface EmployeeRoleAssignment {
  assignmentId: string;
  roleId: string;
  roleCode: string;
  roleName: string;
  roleCategory: string;
  isOwnership?: boolean;
  isSystem?: boolean;
  isActive: boolean;
  branchId?: string | null;
  companyId?: string | null;
  assignedById?: string | null;
  assignedByLabel?: string | null;
  expiresAt?: string | null;
  reason?: string | null;
  createdAt: string;
  permissions?: Array<{ resource: string; action: string; scope: string }>;
}

interface EmployeeRoleHistoryItem {
  id: string;
  action: string;
  roleCode: string;
  roleName: string;
  performedByLabel?: string | null;
  reason?: string | null;
  expiresAt?: string | null;
  createdAt: string;
}

interface EmployeeListItem {
  id: string;
  userId?: string;
  personalPhotoId?: string | null;
  employeeCode: string;
  fullName: string;
  email?: string;
  mobileNumber?: string;
  nationality?: string;
  educationLevel?: string;
  category: string;
  departmentName?: string | null;
  jobCategory?: string;
  position?: string;
  roles?: Array<{ id: string; code: string; name: string; category: string }>;
  branchId: string;
  branch?: BranchItem | null;
  reportingManagerId?: string | null;
  reportingManagerName?: string | null;
  employmentLevel: string;
  contractTypeId?: string | null;
  employmentType?: string;
  contractMonths: number;
  contractStartDate?: string;
  contractEndDate?: string;
  contractStatus: string;
  level3Completed: boolean;
  claimCycleDays: number;
  basicSalary: string;
  currency: string;
  salesCommissionRate: string;
  allowancesTotal: string;
  nomineeVerificationStatus: string;
  joiningDate: string;
  isActive: boolean;
  daysUntilExpiry?: number | null;
  isExpired?: boolean;
  expiringSoon?: boolean;
}

interface FullEmployeeProfile extends EmployeeListItem {
  presentAddress?: string;
  permanentAddress?: string;
  hasReference?: boolean;
  referenceName?: string;
  referenceContact?: string;
  referenceRelationship?: string;
  referenceNotes?: string;
  salesCommissionCategory?: string | null;
  nomineeName?: string;
  nomineeRelation?: string;
  nomineeContact?: string;
  nomineeAddress?: string;
  nomineeWhatsapp?: string;
  nomineeNid?: string;
  nomineeOtherInfo?: string;
  contractType?: ContractTypeItem | null;
  onboarding?: {
    dateOfBirth?: string;
    gender?: string;
    whatsappNumber?: string;
    nidOrPassport?: string;
    emergencyContacts?: Array<{
      name: string;
      relationship: string;
      phone: string;
      whatsapp?: string;
      address: string;
    }>;
    bankDetails?: {
      bankName?: string;
      bankBranch?: string;
      accountHolderName?: string;
      accountNumber?: string;
      routingNumber?: string;
      accountType?: string;
    };
  } | null;
  roles?: Array<{ id: string; code: string; name: string; category: string }>;
  roleAssignments?: EmployeeRoleAssignment[];
  roleHistory?: EmployeeRoleHistoryItem[];
  documents?: Array<{
    id: string;
    documentType: string;
    fileName: string;
    fileSizeBytes: number;
    createdAt: string;
  }>;
  contractHistory: Array<{
    id: string;
    level: string;
    employmentType?: string;
  contractMonths: number;
    claimCycleDays: number;
    startDate: string;
    endDate?: string;
    status: string;
    notes?: string;
  }>;
  allowances: Array<{
    id: string;
    kind: string;
    title: string;
    amount: string;
    currency: string;
    frequency: string;
  }>;
  benefitClaims: Array<{
    id: string;
    periodStart: string;
    periodEnd: string;
    amount: string;
    currency: string;
    status: string;
  }>;
}

interface OnboardingAppItem {
  id: string;
  generatedEmployeeId?: string;
  fullName: string;
  email: string;
  mobileNumber: string;
  employeeCategory: string;
  jobCategory?: string;
  position?: string;
  status: string;
  nomineeName: string;
  nomineeWhatsappNumber?: string;
  nomineeVerificationStatus: string;
  documentCount?: number;
  personalPhotoId?: string | null;
  branch?: { id: string; code: string; name: string; city?: string } | null;
  createdAt: string;
}

interface OnboardingDocumentItem {
  id: string;
  documentType: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  reviewStatus?: string;
  createdAt: string;
}

interface FullOnboardingApplication extends OnboardingAppItem {
  firstName: string;
  lastName: string;
  dateOfBirth: string;
  gender: string;
  mobileCountryCode?: string;
  whatsappSameAsMobile?: boolean;
  whatsappNumber?: string | null;
  presentAddress: string;
  permanentSameAsPresent?: boolean;
  permanentAddress: string;
  nationality: string;
  nidOrPassport: string;
  educationLevel: string;
  departmentName?: string | null;
  designationTitle?: string | null;
  reportingManager?: string | null;
  employmentLevel: string;
  employmentType: string;
  joiningDate: string;
  probationMonths: number;
  agentLocation?: string | null;
  commissionCategory?: string | null;
  basicSalary: string;
  currency: string;
  hasReference?: boolean;
  referenceName?: string | null;
  referenceContact?: string | null;
  referenceRelationship?: string | null;
  referenceNotes?: string | null;
  nomineeRelation?: string | null;
  nomineeNid: string;
  nomineeContact: string;
  nomineeAddress?: string | null;
  nomineeWhatsappCountryCode?: string | null;
  nomineeOtherInfo?: string | null;
  nomineeVerificationNotes?: string | null;
  emergencyContacts?: Array<{
    name?: string;
    relationship?: string;
    phone?: string;
    whatsapp?: string;
    address?: string;
  }>;
  bankDetails?: {
    bankName?: string;
    bankBranch?: string;
    accountHolderName?: string;
    accountNumber?: string;
    routingNumber?: string;
    accountType?: string;
  } | null;
  legalConsentAccepted?: boolean;
  legalConsentAt?: string | null;
  employeeSignedAt?: string | null;
  correctionNotes?: string | null;
  rejectionReason?: string | null;
  approvedAt?: string | null;
  contractType?: ContractTypeItem | null;
  documents: OnboardingDocumentItem[];
}

const inputCls =
  'h-9 border-slate-200 bg-white text-xs text-slate-900 placeholder:text-slate-400 focus-visible:ring-[#E2136E]';
const selectCls =
  'h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#E2136E]';
const secondaryBtnCls =
  'btn-zoom inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50 hover:text-slate-900 disabled:opacity-50';
const primaryBtnCls =
  'btn-zoom inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-[#E2136E] px-3.5 text-xs font-semibold text-white shadow-sm shadow-[#E2136E]/25 hover:bg-[#c81061] disabled:opacity-50';

function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');
}

export default function EmployeeDirectoryPage() {
  const { ctx, loading: permsLoading, can, canAny } = usePermissions();
  const canViewDirectory =
    !permsLoading &&
    Boolean(ctx) &&
    (ctx!.isOwnership || canAny(['employees', 'hr'], PermissionAction.VIEW));
  const canManageEmployees =
    Boolean(ctx?.isOwnership) || canAny(['employees', 'onboarding', 'hr'], PermissionAction.MANAGE);
  const canDeleteEmployees =
    Boolean(ctx?.isOwnership) || canAny(['employees', 'onboarding', 'hr'], PermissionAction.DELETE);
  const canAssignUserRoles =
    Boolean(ctx?.isOwnership) || can('roles_permissions', PermissionAction.ASSIGN);
  const [employees, setEmployees] = useState<EmployeeListItem[]>([]);
  const [onboardingApps, setOnboardingApps] = useState<OnboardingAppItem[]>([]);
  const [mainTab, setMainTab] = useState<'directory' | 'approvals'>('directory');
  const [approvalFilter, setApprovalFilter] = useState<'pending' | 'all'>('pending');
  const [branches, setBranches] = useState<BranchItem[]>([]);
  const [contractTypes, setContractTypes] = useState<ContractTypeItem[]>([]);
  const [availableRoles, setAvailableRoles] = useState<RbacRoleOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Filters, Sort, View Mode & Bulk Selection
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');
  const [search, setSearch] = useState('');
  const [branchFilter, setBranchFilter] = useState('');
  const [levelFilter, setLevelFilter] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE' | 'EXPIRING' | 'EXPIRED' | 'NOMINEE_PENDING'>('ALL');
  const [reactivateMonths, setReactivateMonths] = useState<string>('3');
  const [sortBy, setSortBy] = useState<'newest' | 'name' | 'salary'>('newest');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkBranchId, setBulkBranchId] = useState('');

  // Role assignment UI inside Manager View Profile
  const [assignRoleId, setAssignRoleId] = useState('');
  const [assignRoleReason, setAssignRoleReason] = useState('');
  const [expandedRoleId, setExpandedRoleId] = useState<string | null>(null);

  // Profile Modal State
  const [selectedProfile, setSelectedProfile] = useState<FullEmployeeProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileTab, setProfileTab] = useState<
    'overview' | 'contract' | 'compensation' | 'nominee' | 'documents' | 'roles' | 'manage'
  >('overview');
  const [lightboxDoc, setLightboxDoc] = useState<{
    id: string;
    documentType: string;
    fileName: string;
    fileSizeBytes: number;
  } | null>(null);

  // Pending Onboarding Application Review Modal State
  const [selectedOnboarding, setSelectedOnboarding] = useState<FullOnboardingApplication | null>(null);
  const [onboardingLoading, setOnboardingLoading] = useState(false);
  const [onboardingTab, setOnboardingTab] = useState<
    'personal' | 'employment' | 'nominee' | 'documents'
  >('personal');
  const [onboardingError, setOnboardingError] = useState<string | null>(null);

  // Edit Profile State
  const [editMode, setEditMode] = useState(false);
  const [editForm, setEditForm] = useState({
    fullName: '',
    email: '',
    mobileNumber: '',
    nationality: '',
    educationLevel: '',
    jobCategory: '',
    position: '',
    presentAddress: '',
    permanentAddress: '',
  });

  // Admin Control States inside Profile
  const [salaryAmt, setSalaryAmt] = useState('');
  const [salaryEff, setSalaryEff] = useState(new Date().toISOString().slice(0, 10));
  const [commRate, setCommRate] = useState('');
  const [commCat, setCommCat] = useState('Air Ticket & Visa Commission');
  const [allowKind, setAllowKind] = useState<'ALLOWANCE' | 'OTHER_BENEFIT'>('ALLOWANCE');
  const [allowTitle, setAllowTitle] = useState('');
  const [allowAmount, setAllowAmount] = useState('');
  const [contractLevel, setContractLevel] = useState('LEVEL_1');
  const [contractTypeId, setContractTypeId] = useState('');
  const [contractMonths, setContractMonths] = useState('3');
  const [contractStart, setContractStart] = useState(new Date().toISOString().slice(0, 10));
  const [claimCycleDays, setClaimCycleDays] = useState('30');
  const [claimStart, setClaimStart] = useState(new Date().toISOString().slice(0, 10));
  const [claimEnd, setClaimEnd] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 14);
    return d.toISOString().slice(0, 10);
  });
  const [claimAmt, setClaimAmt] = useState('');
  const [deleteConfirm, setDeleteConfirm] = useState(false);

  const loadDirectory = useCallback(async () => {
    setLoading(true);
    setAuthError(null);
    try {
      const [empRes, brRes, ctRes, obRes, rolesRes] = await Promise.all([
        fetch(`${API_BASE}/employees`, { credentials: 'include' }),
        fetch(`${API_BASE}/organization/branches/public`),
        fetch(`${API_BASE}/employees/contract-types`, { credentials: 'include' }),
        fetch(`${API_BASE}/onboarding`, { credentials: 'include' }).catch(() => null),
        fetch(`${API_BASE}/rbac/roles`, { credentials: 'include' }).catch(() => null),
      ]);
      if (empRes.status === 401 || empRes.status === 403) {
        setAuthError('Please sign in to view the Employee Directory.');
        setLoading(false);
        return;
      }
      if (empRes.ok) setEmployees(await empRes.json());
      if (brRes.ok) setBranches(await brRes.json());
      if (ctRes.ok) setContractTypes(await ctRes.json());
      if (obRes && obRes.ok) {
        const obData = await obRes.json();
        setOnboardingApps(Array.isArray(obData) ? obData : []);
      }
      if (rolesRes && rolesRes.ok) {
        const rData = await rolesRes.json();
        setAvailableRoles(Array.isArray(rData) ? rData : []);
      }
    } catch {
      setBanner({ type: 'err', text: 'Unable to reach API server.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (permsLoading || !canViewDirectory) {
      if (!permsLoading && !canViewDirectory) setLoading(false);
      return;
    }
    loadDirectory();
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const empId = params.get('employeeId');
      if (empId) {
        openProfile(empId);
      }
      if (params.get('tab') === 'approvals') {
        setMainTab('approvals');
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadDirectory, permsLoading, canViewDirectory]);

  const pendingOnboardingApps = useMemo(
    () =>
      onboardingApps.filter(
        (a) => a.status === 'SUBMITTED' || a.status === 'UNDER_REVIEW',
      ),
    [onboardingApps],
  );

  const openProfile = async (id: string) => {
    setProfileLoading(true);
    setProfileTab('overview');
    setEditMode(false);
    setDeleteConfirm(false);
    try {
      const res = await fetch(`${API_BASE}/employees/${id}`, { credentials: 'include' });
      if (res.ok) {
        const p: FullEmployeeProfile = await res.json();
        setSelectedProfile(p);
        setEditForm({
          fullName: p.fullName ?? '',
          email: p.email ?? '',
          mobileNumber: p.mobileNumber ?? '',
          nationality: p.nationality ?? '',
          educationLevel: p.educationLevel ?? '',
          jobCategory: p.jobCategory ?? '',
          position: p.position ?? '',
          presentAddress: p.presentAddress ?? '',
          permanentAddress: p.permanentAddress ?? '',
        });
        setSalaryAmt(p.basicSalary ?? '0');
        setCommRate(p.salesCommissionRate ?? '0');
        setCommCat(p.salesCommissionCategory ?? 'Air Ticket & Visa Commission');
        setContractLevel(p.employmentLevel);
        setContractTypeId(p.contractTypeId ?? '');
        setContractMonths(String(p.contractMonths ?? 3));
        setClaimCycleDays(String(p.claimCycleDays ?? 30));
      } else {
        const err = await res.json().catch(() => null);
        setBanner({
          type: 'err',
          text: err?.message ?? `Could not load employee profile (HTTP ${res.status}).`,
        });
      }
    } catch {
      setBanner({ type: 'err', text: 'Network error while loading employee profile.' });
    } finally {
      setProfileLoading(false);
    }
  };

  const openOnboardingReview = async (id: string, preserveTab = false) => {
    setOnboardingLoading(true);
    setOnboardingError(null);
    if (!preserveTab) {
      setOnboardingTab('personal');
    }
    try {
      const res = await fetch(`${API_BASE}/onboarding/${id}`, { credentials: 'include' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setOnboardingError(
          typeof json.message === 'string'
            ? json.message
            : 'Unable to load application details. You may not have permission.',
        );
        return;
      }
      setSelectedOnboarding(json as FullOnboardingApplication);
    } catch {
      setOnboardingError('Unable to reach API server.');
    } finally {
      setOnboardingLoading(false);
    }
  };

  const apiAction = async (
    url: string,
    method: 'POST' | 'PATCH' | 'DELETE',
    body?: unknown,
    okText?: string,
    closeModal = false,
  ) => {
    setBanner(null);
    const res = await fetch(`${API_BASE}${url}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setBanner({
        type: 'err',
        text: typeof json.message === 'string' ? json.message : JSON.stringify(json.message ?? 'Action failed'),
      });
      return false;
    }
    if (okText) setBanner({ type: 'ok', text: okText });
    await loadDirectory();
    if (closeModal) {
      setSelectedProfile(null);
      setSelectedOnboarding(null);
    } else if (selectedProfile) {
      await openProfile(selectedProfile.id);
    } else if (selectedOnboarding) {
      await openOnboardingReview(selectedOnboarding.id, true);
    }
    return true;
  };

  const roleCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const emp of employees) {
      const seen = new Set<string>();
      for (const r of emp.roles ?? []) {
        if (!seen.has(r.code)) {
          seen.add(r.code);
          counts.set(r.code, (counts.get(r.code) ?? 0) + 1);
        }
      }
    }
    return counts;
  }, [employees]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = employees.filter((e) => {
      if (branchFilter && e.branchId !== branchFilter) return false;
      if (levelFilter && e.employmentLevel !== levelFilter) return false;
      if (roleFilter && !(e.roles ?? []).some((r) => r.code === roleFilter)) return false;
      if (statusFilter === 'ACTIVE' && !e.isActive) return false;
      if (statusFilter === 'INACTIVE' && e.isActive) return false;
      if (statusFilter === 'EXPIRING' && !e.expiringSoon) return false;
      if (statusFilter === 'EXPIRED' && !(e.isExpired || e.contractStatus === 'EXPIRED')) return false;
      if (statusFilter === 'NOMINEE_PENDING' && e.nomineeVerificationStatus !== 'PENDING') return false;
      if (q) {
        const roleText = (e.roles ?? []).map((r) => `${r.name} ${r.code}`).join(' ');
        const hay = `${e.fullName} ${e.employeeCode} ${e.email ?? ''} ${e.mobileNumber ?? ''} ${e.jobCategory ?? ''} ${e.position ?? ''} ${e.departmentName ?? ''} ${roleText}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (sortBy === 'name') {
      return [...list].sort((a, b) => a.fullName.localeCompare(b.fullName));
    }
    if (sortBy === 'salary') {
      return [...list].sort((a, b) => Number(b.basicSalary) - Number(a.basicSalary));
    }
    return list;
  }, [employees, search, branchFilter, levelFilter, roleFilter, statusFilter, sortBy]);

  const baseFilteredForStats = useMemo(() => {
    const q = search.trim().toLowerCase();
    return employees.filter((e) => {
      if (branchFilter && e.branchId !== branchFilter) return false;
      if (levelFilter && e.employmentLevel !== levelFilter) return false;
      if (roleFilter && !(e.roles ?? []).some((r) => r.code === roleFilter)) return false;
      if (q) {
        const roleText = (e.roles ?? []).map((r) => `${r.name} ${r.code}`).join(' ');
        const hay = `${e.fullName} ${e.employeeCode} ${e.email ?? ''} ${e.mobileNumber ?? ''} ${e.jobCategory ?? ''} ${e.position ?? ''} ${e.departmentName ?? ''} ${roleText}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [employees, search, branchFilter, levelFilter, roleFilter]);

  const stats = useMemo(() => {
    const total = baseFilteredForStats.length;
    const nomineePending = baseFilteredForStats.filter(
      (e) => e.nomineeVerificationStatus === 'PENDING',
    ).length;
    const expiringSoon = baseFilteredForStats.filter((e) => e.expiringSoon).length;
    const expired = baseFilteredForStats.filter(
      (e) => e.isExpired || e.contractStatus === 'EXPIRED',
    ).length;
    const active = baseFilteredForStats.filter((e) => e.isActive).length;
    return { total, nomineePending, expiringSoon, expired, active };
  }, [baseFilteredForStats]);

  const exportCsv = (rows: EmployeeListItem[]) => {
    const headers = [
      'Employee Code',
      'Full Name',
      'Email',
      'Mobile',
      'Job Category',
      'Position',
      'Branch',
      'Level',
      'Months',
      'Basic Salary',
      'Currency',
      'Commission %',
      'Nominee Status',
      'Active',
    ];
    const csvRows = [
      headers.join(','),
      ...rows.map((r) =>
        [
          r.employeeCode,
          `"${r.fullName.replace(/"/g, '""')}"`,
          r.email ?? '',
          r.mobileNumber ?? '',
          `"${r.jobCategory ?? ''}"`,
          `"${r.position ?? ''}"`,
          `"${r.branch?.name ?? ''}"`,
          r.employmentLevel,
          r.contractMonths,
          r.basicSalary,
          r.currency,
          r.salesCommissionRate,
          r.nomineeVerificationStatus,
          r.isActive ? 'Active' : 'Inactive',
        ].join(','),
      ),
    ];
    const blob = new Blob([csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `fly-foreign-employees-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const runBulkBranch = async () => {
    if (!bulkBranchId || selectedIds.length === 0) return;
    let okCount = 0;
    let failCount = 0;
    let lastErr = '';
    for (const id of selectedIds) {
      try {
        const res = await fetch(`${API_BASE}/employees/${id}/branch`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ branchId: bulkBranchId }),
        });
        if (res.ok) {
          okCount += 1;
        } else {
          failCount += 1;
          const d = await res.json().catch(() => null);
          lastErr = d?.message ?? `HTTP ${res.status}`;
        }
      } catch {
        failCount += 1;
        lastErr = 'Network error';
      }
    }
    if (failCount === 0) {
      setBanner({ type: 'ok', text: `Updated branch for ${okCount} employee(s).` });
    } else if (okCount > 0) {
      setBanner({
        type: 'err',
        text: `Updated ${okCount} employee(s), but ${failCount} failed (${lastErr}).`,
      });
    } else {
      setBanner({
        type: 'err',
        text: `Failed to update branch: ${lastErr || 'Permission denied or server error.'}`,
      });
    }
    setSelectedIds([]);
    await loadDirectory();
  };

  const runBulkStatus = async (action: 'ACTIVATE' | 'DEACTIVATE') => {
    if (selectedIds.length === 0) return;
    let okCount = 0;
    let failCount = 0;
    let lastErr = '';
    for (const id of selectedIds) {
      try {
        const res = await fetch(`${API_BASE}/employees/${id}/status`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ action }),
        });
        if (res.ok) {
          okCount += 1;
        } else {
          failCount += 1;
          const d = await res.json().catch(() => null);
          lastErr = d?.message ?? `HTTP ${res.status}`;
        }
      } catch {
        failCount += 1;
        lastErr = 'Network error';
      }
    }
    if (failCount === 0) {
      setBanner({ type: 'ok', text: `Updated status for ${okCount} employee(s).` });
    } else if (okCount > 0) {
      setBanner({
        type: 'err',
        text: `Updated ${okCount} employee(s), but ${failCount} failed (${lastErr}).`,
      });
    } else {
      setBanner({
        type: 'err',
        text: `Failed to update employee status: ${lastErr || 'Permission denied or server error.'}`,
      });
    }
    setSelectedIds([]);
    await loadDirectory();
  };

  if (authError) {
    return (
      <AppShell title="Employee Directory">
        <div className="mx-auto mt-10 max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <ShieldAlert className="mx-auto h-10 w-10 text-[#E2136E]" />
          <h2 className="mt-3 text-base font-bold text-slate-900">Sign In Required</h2>
          <p className="mt-1 text-xs text-slate-500">{authError}</p>
          <Link href="/login" className={`${primaryBtnCls} mt-5 inline-flex`}>
            Go to Login
          </Link>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell title="Employee Directory">
      <div className="space-y-4 sm:space-y-5">
        {/* Responsive Header */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#E2136E]/10 text-[#E2136E]">
              <Users className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-slate-900 sm:text-xl">
                People Directory
              </h1>
              <p className="text-xs text-slate-500">
                {stats.total} employees{pendingOnboardingApps.length > 0 ? ` • ${pendingOnboardingApps.length} pending approval` : ''}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {mainTab === 'directory' && (
              <>
                <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-0.5">
                  <button
                    type="button"
                    onClick={() => setViewMode('grid')}
                    className={`inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold ${
                      viewMode === 'grid' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    <LayoutGrid className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Cards</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('table')}
                    className={`inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold ${
                      viewMode === 'table' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    <List className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Table</span>
                  </button>
                </div>
                <button type="button" onClick={() => exportCsv(filtered)} className={secondaryBtnCls}>
                  <Download className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Export CSV</span>
                </button>
              </>
            )}
            <Link href="/onboarding" className={primaryBtnCls}>
              <Plus className="h-3.5 w-3.5" />
              <span>Register</span>
            </Link>
            <button
              type="button"
              onClick={loadDirectory}
              disabled={loading}
              aria-label="Refresh directory"
              title="Refresh directory"
              className={secondaryBtnCls}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {banner && (
          <div
            className={`flex items-center justify-between rounded-xl border px-4 py-2.5 text-xs font-medium ${
              banner.type === 'ok'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-rose-200 bg-rose-50 text-rose-800'
            }`}
          >
            <span className="flex items-center gap-2">
              {banner.type === 'ok' ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}
              {banner.text}
            </span>
            <button type="button" onClick={() => setBanner(null)}>
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Clean 2-Tab Switcher: Directory & Approvals */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setMainTab('directory')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition ${
                mainTab === 'directory'
                  ? 'bg-[#E2136E] text-white shadow-sm'
                  : 'border border-slate-200 bg-white text-slate-600 hover:border-[#E2136E]/40'
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              Staff ({stats.total})
            </button>
            <button
              type="button"
              onClick={() => setMainTab('approvals')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition ${
                mainTab === 'approvals'
                  ? 'bg-[#E2136E] text-white shadow-sm'
                  : 'border border-slate-200 bg-white text-slate-600 hover:border-[#E2136E]/40'
              }`}
            >
              <UserCheck className="h-3.5 w-3.5" />
              Approvals
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                  mainTab === 'approvals'
                    ? 'bg-white/20 text-white'
                    : pendingOnboardingApps.length > 0
                      ? 'bg-rose-100 text-[#E2136E]'
                      : 'bg-slate-100 text-slate-600'
                }`}
              >
                {pendingOnboardingApps.length}
              </span>
            </button>
          </div>

          {mainTab === 'approvals' && (
            <div className="inline-flex rounded-xl border border-slate-200 bg-white p-0.5">
              <button
                type="button"
                onClick={() => setApprovalFilter('pending')}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  approvalFilter === 'pending'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Pending ({pendingOnboardingApps.length})
              </button>
              <button
                type="button"
                onClick={() => setApprovalFilter('all')}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  approvalFilter === 'all'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                All ({onboardingApps.length})
              </button>
            </div>
          )}
        </div>

        {/* Sleek Pending Alert Banner when on Directory tab */}
        {mainTab === 'directory' && pendingOnboardingApps.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E2136E]/25 bg-[#E2136E]/[0.04] px-4 py-3">
            <div className="flex items-center gap-2.5 text-xs font-semibold text-slate-800">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#E2136E] text-[11px] font-bold text-white">
                {pendingOnboardingApps.length}
              </span>
              <span>New staff registration waiting for approval</span>
            </div>
            <button
              type="button"
              onClick={() => setMainTab('approvals')}
              className="rounded-xl bg-[#E2136E] px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-[#c8105f]"
            >
              Review Now
            </button>
          </div>
        )}

        {mainTab === 'approvals' && (
          <div className="space-y-3">
            {(() => {
              const list =
                approvalFilter === 'pending' ? pendingOnboardingApps : onboardingApps;
              if (list.length === 0) {
                return (
                  <div className="rounded-2xl border border-slate-200 bg-white py-14 text-center shadow-sm">
                    <UserCheck className="mx-auto h-8 w-8 text-slate-300" />
                    <p className="mt-2 text-xs font-semibold text-slate-500">
                      {approvalFilter === 'pending'
                        ? 'No pending staff approvals.'
                        : 'No registration applications yet.'}
                    </p>
                  </div>
                );
              }
              return list.map((app) => {
                const isPending =
                  app.status === 'SUBMITTED' || app.status === 'UNDER_REVIEW';
                const statusBadge =
                  app.status === 'APPROVED'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : app.status === 'REJECTED'
                      ? 'bg-rose-50 text-rose-700 border-rose-200'
                      : 'bg-amber-50 text-amber-800 border-amber-200';
                const nomineeVerified = app.nomineeVerificationStatus === 'VERIFIED';

                return (
                  <div
                    key={app.id}
                    className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-[#E2136E]/40 sm:flex-row sm:items-center sm:px-5"
                  >
                    <button
                      type="button"
                      onClick={() => openOnboardingReview(app.id)}
                      className="flex min-w-0 flex-1 items-start gap-3.5 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#E2136E] rounded-xl"
                      title="Click to inspect full application & documents"
                    >
                      <div className="h-11 w-11 shrink-0 overflow-hidden rounded-2xl bg-[#E2136E]/10">
                        <AuthDocumentImage
                          docId={app.personalPhotoId}
                          alt={app.fullName}
                          className="h-full w-full object-cover"
                          fallback={
                            <div className="flex h-full w-full items-center justify-center text-xs font-extrabold text-[#E2136E]">
                              {getInitials(app.fullName)}
                            </div>
                          }
                        />
                      </div>
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="truncate text-sm font-bold text-slate-900 underline-offset-2 hover:text-[#E2136E] hover:underline">
                            {app.fullName}
                          </h3>
                          {app.generatedEmployeeId && (
                            <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[10.5px] font-semibold text-slate-600">
                              {app.generatedEmployeeId}
                            </span>
                          )}
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${statusBadge}`}
                          >
                            {app.status.replace(/_/g, ' ')}
                          </span>
                          {typeof app.documentCount === 'number' && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-700">
                              <FileText className="h-3 w-3" />
                              {app.documentCount} {app.documentCount === 1 ? 'doc' : 'docs'}
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                          <span className="inline-flex items-center gap-1 font-medium text-slate-700">
                            <Briefcase className="h-3.5 w-3.5 text-slate-400" />
                            {app.position || app.jobCategory || app.employeeCategory.replace(/_/g, ' ')}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Mail className="h-3.5 w-3.5 text-slate-400" />
                            {app.email}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Phone className="h-3.5 w-3.5 text-slate-400" />
                            {app.mobileNumber}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px] text-slate-500">
                          <span>
                            Nominee: <strong className="text-slate-700">{app.nomineeName}</strong>
                            {app.nomineeWhatsappNumber ? ` (${app.nomineeWhatsappNumber})` : ''}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                              nomineeVerified
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {nomineeVerified ? 'Nominee Verified' : 'Nominee Pending'}
                          </span>
                        </div>
                      </div>
                    </button>

                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openOnboardingReview(app.id)}
                        className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:border-[#E2136E]/40 hover:bg-[#E2136E]/5 hover:text-[#E2136E]"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        View Details
                      </button>
                      {!nomineeVerified && (
                        <button
                          type="button"
                          onClick={() =>
                            apiAction(
                              `/onboarding/${app.id}/nominee-verification`,
                              'PATCH',
                              { status: 'VERIFIED' },
                              'Nominee verified.',
                            )
                          }
                          className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700"
                        >
                          <BadgeCheck className="h-3.5 w-3.5" />
                          Verify Nominee
                        </button>
                      )}

                      {isPending && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              apiAction(
                                `/onboarding/${app.id}/status`,
                                'PATCH',
                                { status: 'APPROVED' },
                                `${app.fullName} approved & added to Directory.`,
                              )
                            }
                            className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-700"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (!window.confirm(`Reject ${app.fullName}'s application?`)) return;
                              apiAction(
                                `/onboarding/${app.id}/status`,
                                'PATCH',
                                { status: 'REJECTED', notes: 'Rejected by Admin' },
                                `${app.fullName}'s application rejected.`,
                              );
                            }}
                            className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-rose-200 bg-white px-3.5 text-xs font-semibold text-rose-600 transition hover:bg-rose-50"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            Reject
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              });
            })()}
          </div>
        )}

        {mainTab === 'directory' && (
          <>
        {/* Clickable KPI Summary Strip */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          {[
            { id: 'ALL', label: 'Total Employees', value: stats.total, accent: 'text-slate-900' },
            { id: 'ACTIVE', label: 'Active Staff', value: stats.active, accent: 'text-emerald-600' },
            { id: 'NOMINEE_PENDING', label: 'Nominee Pending', value: stats.nomineePending, accent: 'text-[#E2136E]' },
            { id: 'EXPIRING', label: 'Expiring Soon', value: stats.expiringSoon, accent: 'text-amber-600' },
            { id: 'EXPIRED', label: 'Contract Expired', value: stats.expired, accent: 'text-rose-600' },
          ].map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setStatusFilter(m.id as typeof statusFilter)}
              className={`rounded-2xl border bg-white px-4 py-3 text-left shadow-sm transition ${
                statusFilter === m.id ? 'border-[#E2136E] ring-1 ring-[#E2136E]/20' : 'border-slate-200/90 hover:border-slate-300'
              }`}
            >
              <p className="text-[11px] font-medium text-slate-500">{m.label}</p>
              <p className={`mt-1 text-xl font-extrabold tracking-tight sm:text-2xl ${m.accent}`}>{m.value}</p>
            </button>
          ))}
        </div>

        {/* Mobile-Responsive Search, Filter & Sort Bar */}
        <div className="grid gap-2.5 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:grid-cols-2 lg:grid-cols-12">
          <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 sm:col-span-2 lg:col-span-3">
            <Search className="h-4 w-4 shrink-0 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, ID, position, dept, role..."
              className="w-full bg-transparent text-xs text-slate-900 outline-none placeholder:text-slate-400"
            />
          </div>
          <div className="lg:col-span-2">
            <select value={branchFilter} onChange={(e) => setBranchFilter(e.target.value)} className={selectCls}>
              <option value="">All Branches</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
          <div className="lg:col-span-3">
            <select
              aria-label="Filter by RBAC Role"
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className={selectCls}
            >
              <option value="">All Roles ({employees.length})</option>
              {availableRoles
                .filter((r) => r.isActive !== false)
                .map((r) => (
                  <option key={r.id} value={r.code}>
                    {r.name} ({roleCounts.get(r.code) ?? 0})
                  </option>
                ))}
            </select>
          </div>
          <div className="lg:col-span-2">
            <select value={levelFilter} onChange={(e) => setLevelFilter(e.target.value)} className={selectCls}>
              <option value="">All Levels</option>
              <option value="LEVEL_1">Level 1 (3m)</option>
              <option value="LEVEL_2">Level 2 (6m)</option>
              <option value="LEVEL_3">Level 3 (12m)</option>
              <option value="CUSTOM">Custom</option>
            </select>
          </div>
          <div className="lg:col-span-2">
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              className={selectCls}
            >
              <option value="newest">Sort: Newest</option>
              <option value="name">Sort: Name (A–Z)</option>
              <option value="salary">Sort: Salary</option>
            </select>
          </div>
        </div>

        {/* Bulk Action Bar */}
        {selectedIds.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E2136E]/30 bg-[#E2136E]/5 px-4 py-3 text-xs">
            <div className="flex items-center gap-3 font-semibold text-slate-900">
              <span>{selectedIds.length} selected</span>
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="text-[#E2136E] hover:underline"
              >
                Clear
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={bulkBranchId}
                onChange={(e) => setBulkBranchId(e.target.value)}
                className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs"
              >
                <option value="">Assign Branch...</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
              <button type="button" onClick={runBulkBranch} className={secondaryBtnCls}>
                Apply Branch
              </button>
              <button type="button" onClick={() => runBulkStatus('ACTIVATE')} className={secondaryBtnCls}>
                Activate
              </button>
              <button type="button" onClick={() => runBulkStatus('DEACTIVATE')} className={secondaryBtnCls}>
                Deactivate
              </button>
              <button
                type="button"
                onClick={() => exportCsv(employees.filter((e) => selectedIds.includes(e.id)))}
                className={primaryBtnCls}
              >
                Export Selected
              </button>
            </div>
          </div>
        )}

        {/* Directory View: Grid or Responsive Table */}
        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-12 text-center text-xs text-slate-500">
            {loading ? 'Loading employee directory...' : 'No employees match your current filter.'}
          </div>
        ) : viewMode === 'grid' ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {filtered.map((emp) => (
              <EmployeeProfileCard
                key={emp.id}
                employeeName={emp.fullName}
                employeeCode={emp.employeeCode}
                dateOfBirth={emp.joiningDate.slice(0, 10)}
                branchCity={emp.branch?.name ?? 'Head Office'}
                nidOrPassport={emp.nomineeVerificationStatus === 'VERIFIED' ? 'ID Verified' : 'ID Pending'}
                jobCategory={emp.jobCategory ?? emp.category}
                position={emp.position ?? 'Staff'}
                reportingManager={emp.reportingManagerName ?? 'Management'}
                contractLevel={emp.employmentLevel}
                contractExpireDate={
                  emp.contractMonths === 0 || emp.employmentType === 'PERMANENT'
                    ? 'Permanent'
                    : emp.isExpired || emp.contractStatus === 'EXPIRED'
                      ? `Expired (${emp.contractEndDate?.slice(0, 10) ?? 'Ended'})`
                      : emp.contractEndDate?.slice(0, 10) ?? 'Active'
                }
                contractDuration={
                  emp.contractMonths === 0 || emp.employmentType === 'PERMANENT'
                    ? 'Permanent'
                    : `${emp.contractMonths}m`
                }
                photoDocId={emp.personalPhotoId}
                selectable
                selected={selectedIds.includes(emp.id)}
                onSelectChange={() => toggleSelect(emp.id)}
                actionLabel="Manage & View Full Profile"
                onAction={() => openProfile(emp.id)}
              />
            ))}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full min-w-[820px] text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="p-3">
                    <input
                      type="checkbox"
                      checked={selectedIds.length === filtered.length && filtered.length > 0}
                      onChange={(e) =>
                        setSelectedIds(e.target.checked ? filtered.map((x) => x.id) : [])
                      }
                      className="h-3.5 w-3.5 accent-[#E2136E]"
                    />
                  </th>
                  <th className="p-3">Employee</th>
                  <th className="p-3">Role &amp; Branch</th>
                  <th className="p-3">Contract</th>
                  <th className="p-3">Salary</th>
                  <th className="p-3">Status</th>
                  <th className="p-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((emp) => (
                  <tr key={emp.id} className="hover:bg-slate-50/70">
                    <td className="p-3">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(emp.id)}
                        onChange={() => toggleSelect(emp.id)}
                        className="h-3.5 w-3.5 accent-[#E2136E]"
                      />
                    </td>
                    <td className="p-3">
                      <div className="flex items-center gap-2.5">
                        <AuthDocumentImage
                          docId={emp.personalPhotoId}
                          alt={emp.fullName}
                          className="h-9 w-9 rounded-full object-cover"
                          fallback={
                            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#E2136E]/10 font-bold text-[#E2136E]">
                              {getInitials(emp.fullName)}
                            </div>
                          }
                        />
                        <div>
                          <p className="font-bold text-slate-900">{emp.fullName}</p>
                          <p className="font-mono text-[10px] text-slate-500">{emp.employeeCode}</p>
                        </div>
                      </div>
                    </td>
                    <td className="p-3">
                      <p className="font-medium text-slate-800">{emp.position ?? 'Staff'}</p>
                      <p className="text-[11px] text-slate-500">{emp.branch?.name ?? 'Unassigned'}</p>
                    </td>
                    <td className="p-3">
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">
                        {emp.contractMonths === 0 || emp.employmentType === 'PERMANENT'
                          ? 'Permanent'
                          : `${emp.employmentLevel.replace(/_/g, ' ')} (${emp.contractMonths}m)`}
                      </span>
                      {emp.contractEndDate && emp.contractMonths > 0 && (
                        <p className="mt-0.5 font-mono text-[10px] text-slate-400">
                          Ends {emp.contractEndDate.slice(0, 10)}
                        </p>
                      )}
                    </td>
                    <td className="p-3 font-semibold tabular-nums text-slate-900">
                      {emp.currency === 'BDT' ? '' : `${emp.currency} `}{Number(emp.basicSalary).toLocaleString()}
                    </td>
                    <td className="p-3">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          emp.isActive
                            ? 'bg-emerald-50 text-emerald-700'
                            : emp.isExpired || emp.contractStatus === 'EXPIRED'
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {emp.isActive
                          ? 'Active'
                          : emp.isExpired || emp.contractStatus === 'EXPIRED'
                            ? 'Contract Expired'
                            : 'Inactive'}
                      </span>
                    </td>
                    <td className="p-3 text-right">
                      <button
                        type="button"
                        onClick={() => openProfile(emp.id)}
                        className="rounded-lg bg-[#E2136E] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#c81061]"
                      >
                        Manage
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
          </>
        )}

        {/* MOBILE-RESPONSIVE FULL PROFILE & MANAGEMENT MODAL */}
        {(selectedProfile || profileLoading) && (
          <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 backdrop-blur-sm sm:items-center sm:p-6">
            <div className="relative flex h-[94vh] w-full max-w-5xl flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white shadow-2xl sm:h-auto sm:max-h-[90vh] sm:rounded-3xl">
              {profileLoading && !selectedProfile ? (
                <div className="p-12 text-center text-xs text-slate-500">Loading profile...</div>
              ) : (
                selectedProfile && (
                  <>
                    {/* Header */}
                    <div className="flex items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/70 px-4 py-4 sm:px-6">
                      <div className="flex min-w-0 items-center gap-3">
                        <AuthDocumentImage
                          docId={
                            selectedProfile.documents?.find((d) => d.documentType === 'PERSONAL_PHOTO')
                              ?.id
                          }
                          alt={selectedProfile.fullName}
                          className="h-12 w-12 shrink-0 rounded-2xl object-cover ring-2 ring-white sm:h-14 sm:w-14"
                          fallback={
                            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#E2136E] text-sm font-bold text-white sm:h-14 sm:w-14">
                              {getInitials(selectedProfile.fullName)}
                            </div>
                          }
                        />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="truncate text-base font-extrabold text-slate-900 sm:text-lg">
                              {selectedProfile.fullName}
                            </h2>
                            <span className="rounded-full bg-slate-200/80 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-700">
                              {selectedProfile.employeeCode}
                            </span>
                          </div>
                          <p className="truncate text-xs text-slate-500">
                            {selectedProfile.position ?? selectedProfile.category} •{' '}
                            {selectedProfile.branch?.name ?? 'No Branch'}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedProfile(null)}
                        className="rounded-full border border-slate-200 bg-white p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>

                    {/* Horizontally Scrollable Tabs for Mobile */}
                    <div className="overflow-x-auto border-b border-slate-100 bg-white px-4 py-2.5 sm:px-6">
                      <div className="inline-flex gap-1 rounded-xl bg-slate-100 p-1">
                        {[
                          { id: 'overview', label: 'Profile & Edit', show: true },
                          { id: 'contract', label: 'Branch & Contract', show: true },
                          { id: 'compensation', label: 'Salary & Claims', show: canManageEmployees },
                          { id: 'nominee', label: 'Nominee & Bank', show: true },
                          { id: 'documents', label: `Documents (${selectedProfile.documents?.length ?? 0})`, show: true },
                          { id: 'roles', label: `Roles & Access (${selectedProfile.roleAssignments?.length ?? selectedProfile.roles?.length ?? 0})`, show: canAssignUserRoles },
                          { id: 'manage', label: 'Status & Delete', show: canManageEmployees || canDeleteEmployees },
                        ]
                          .filter((t) => t.show)
                          .map((t) => (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => setProfileTab(t.id as typeof profileTab)}
                            className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                              profileTab === t.id
                                ? 'bg-white text-slate-900 shadow-sm'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            {t.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Body */}
                    <div className="flex-1 overflow-y-auto p-4 sm:p-6">
                      {profileTab === 'overview' && (
                        <div className="grid gap-5 lg:grid-cols-12">
                          <div className="lg:col-span-5">
                            <EmployeeProfileCard
                              employeeName={selectedProfile.fullName}
                              employeeCode={selectedProfile.employeeCode}
                              dateOfBirth={selectedProfile.joiningDate?.slice(0, 10) ?? 'N/A'}
                              branchCity={selectedProfile.branch?.name ?? 'Head Office'}
                              nidOrPassport={
                                selectedProfile.nomineeVerificationStatus === 'VERIFIED'
                                  ? 'ID Verified'
                                  : 'ID Pending'
                              }
                              jobCategory={selectedProfile.jobCategory ?? selectedProfile.category}
                              position={selectedProfile.position ?? 'Staff'}
                              reportingManager={selectedProfile.reportingManagerName ?? 'Management'}
                              contractLevel={selectedProfile.employmentLevel}
                              contractExpireDate={selectedProfile.contractEndDate?.slice(0, 10) ?? 'Active'}
                              contractDuration={`${selectedProfile.contractMonths}m`}
                              photoDocId={
                                selectedProfile.documents?.find((d) => d.documentType === 'PERSONAL_PHOTO')
                                  ?.id
                              }
                              actionLabel={editMode ? 'Cancel Editing' : 'Edit Profile Details'}
                              onAction={() => setEditMode((v) => !v)}
                            />
                          </div>

                          <div className="lg:col-span-7">
                            {editMode ? (
                              <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                                <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                                  <Edit3 className="h-4 w-4 text-[#E2136E]" />
                                  Edit Employee Information
                                </h3>
                                <div className="grid gap-3 sm:grid-cols-2">
                                  <div>
                                    <label className="text-[11px] font-semibold text-slate-600">Full Name</label>
                                    <Input
                                      value={editForm.fullName}
                                      placeholder="Enter full name"
                                      onChange={(e) => setEditForm({ ...editForm, fullName: e.target.value })}
                                      className={inputCls}
                                    />
                                  </div>
                                  <div>
                                    <label className="text-[11px] font-semibold text-slate-600">Email</label>
                                    <Input
                                      value={editForm.email}
                                      placeholder="Enter email address"
                                      onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                                      className={inputCls}
                                    />
                                  </div>
                                  <div>
                                    <label className="text-[11px] font-semibold text-slate-600">Mobile</label>
                                    <Input
                                      value={editForm.mobileNumber}
                                      placeholder="Enter mobile number"
                                      onChange={(e) => setEditForm({ ...editForm, mobileNumber: e.target.value })}
                                      className={inputCls}
                                    />
                                  </div>
                                  <div>
                                    <label className="text-[11px] font-semibold text-slate-600">Nationality</label>
                                    <Input
                                      value={editForm.nationality}
                                      placeholder="e.g. Bangladeshi"
                                      onChange={(e) => setEditForm({ ...editForm, nationality: e.target.value })}
                                      className={inputCls}
                                    />
                                  </div>
                                  <div>
                                    <label className="text-[11px] font-semibold text-slate-600">Education</label>
                                    <Input
                                      value={editForm.educationLevel}
                                      placeholder="e.g. Bachelor's / Master's"
                                      onChange={(e) => setEditForm({ ...editForm, educationLevel: e.target.value })}
                                      className={inputCls}
                                    />
                                  </div>
                                  <div>
                                    <label className="text-[11px] font-semibold text-slate-600">Job Category</label>
                                    <Input
                                      value={editForm.jobCategory}
                                      placeholder="e.g. Operations & Visa"
                                      onChange={(e) => setEditForm({ ...editForm, jobCategory: e.target.value })}
                                      className={inputCls}
                                    />
                                  </div>
                                  <div>
                                    <label className="text-[11px] font-semibold text-slate-600">Position</label>
                                    <Input
                                      value={editForm.position}
                                      placeholder="e.g. Visa Counselor"
                                      onChange={(e) => setEditForm({ ...editForm, position: e.target.value })}
                                      className={inputCls}
                                    />
                                  </div>
                                  <div className="sm:col-span-2">
                                    <label className="text-[11px] font-semibold text-slate-600">Present Address</label>
                                    <Input
                                      value={editForm.presentAddress}
                                      placeholder="Enter current residential address"
                                      onChange={(e) => setEditForm({ ...editForm, presentAddress: e.target.value })}
                                      className={inputCls}
                                    />
                                  </div>
                                  <div className="sm:col-span-2">
                                    <label className="text-[11px] font-semibold text-slate-600">Permanent Address</label>
                                    <Input
                                      value={editForm.permanentAddress}
                                      placeholder="Enter permanent residential address"
                                      onChange={(e) => setEditForm({ ...editForm, permanentAddress: e.target.value })}
                                      className={inputCls}
                                    />
                                  </div>
                                </div>
                                <div className="flex justify-end gap-2 pt-2">
                                  <button type="button" onClick={() => setEditMode(false)} className={secondaryBtnCls}>
                                    Cancel
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      apiAction(
                                        `/employees/${selectedProfile.id}`,
                                        'PATCH',
                                        editForm,
                                        'Employee profile updated.',
                                      ).then((ok) => ok && setEditMode(false))
                                    }
                                    className={primaryBtnCls}
                                  >
                                    Save Changes
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <div className="grid gap-3 sm:grid-cols-2">
                                <InfoRow icon={Mail} label="Email" value={selectedProfile.email} full />
                                <InfoRow icon={Phone} label="Mobile Number" value={selectedProfile.mobileNumber} />
                                <InfoRow icon={Phone} label="WhatsApp" value={selectedProfile.onboarding?.whatsappNumber ?? selectedProfile.mobileNumber} />
                                <InfoRow icon={Globe} label="Nationality" value={selectedProfile.nationality} />
                                <InfoRow icon={GraduationCap} label="Education Level" value={selectedProfile.educationLevel} />
                                <InfoRow icon={MapPin} label="Present Address" value={selectedProfile.presentAddress} full />
                                <InfoRow icon={MapPin} label="Permanent Address" value={selectedProfile.permanentAddress} full />
                                {selectedProfile.hasReference && (
                                  <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:col-span-2">
                                    <p className="text-xs font-bold text-slate-800">Reference Information</p>
                                    <p className="mt-1 text-xs text-slate-600">
                                      {selectedProfile.referenceName} ({selectedProfile.referenceRelationship}) •{' '}
                                      {selectedProfile.referenceContact}
                                    </p>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      )}

                      {profileTab === 'contract' && (
                        <div className="space-y-4">
                          <div className="grid gap-3 sm:grid-cols-2">
                            <div className="space-y-1.5 rounded-2xl border border-slate-200 p-4">
                              <label className="text-xs font-bold text-slate-800">Assign Branch</label>
                              <select
                                value={selectedProfile.branchId}
                                onChange={(e) =>
                                  apiAction(
                                    `/employees/${selectedProfile.id}/branch`,
                                    'PATCH',
                                    { branchId: e.target.value },
                                    'Branch updated.',
                                  )
                                }
                                className={selectCls}
                              >
                                {branches.map((b) => (
                                  <option key={b.id} value={b.id}>
                                    {b.name} ({b.address})
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div className="space-y-1.5 rounded-2xl border border-slate-200 p-4">
                              <label className="text-xs font-bold text-slate-800">Reporting Manager</label>
                              <select
                                value={selectedProfile.reportingManagerId ?? ''}
                                onChange={(e) =>
                                  apiAction(
                                    `/employees/${selectedProfile.id}/manager`,
                                    'PATCH',
                                    { managerId: e.target.value || null },
                                    'Reporting manager updated.',
                                  )
                                }
                                className={selectCls}
                              >
                                <option value="">Unassigned</option>
                                {employees
                                  .filter((m) => m.id !== selectedProfile.id)
                                  .map((m) => (
                                    <option key={m.id} value={m.id}>
                                      {m.fullName} ({m.employeeCode})
                                    </option>
                                  ))}
                              </select>
                            </div>
                          </div>

                          <div className="space-y-3 rounded-2xl border border-slate-200 p-4">
                            <h4 className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                              <CalendarClock className="h-4 w-4 text-[#E2136E]" />
                              Update Contract &amp; Level
                            </h4>
                            <div className="grid gap-2 sm:grid-cols-4">
                              <select
                                value={contractLevel}
                                onChange={(e) => {
                                  const l = e.target.value;
                                  setContractLevel(l);
                                  if (l === 'LEVEL_1') {
                                    setContractMonths('3');
                                    setClaimCycleDays('30');
                                  } else if (l === 'LEVEL_2') {
                                    setContractMonths('6');
                                    setClaimCycleDays('15');
                                  } else if (l === 'LEVEL_3') {
                                    setContractMonths('12');
                                    setClaimCycleDays('30');
                                  }
                                }}
                                className={selectCls}
                              >
                                <option value="LEVEL_1">Level 1 (3m)</option>
                                <option value="LEVEL_2">Level 2 (6m • 15d Claim)</option>
                                <option value="LEVEL_3">Level 3 (12m)</option>
                                <option
                                  value="CUSTOM"
                                  disabled={!selectedProfile.level3Completed && selectedProfile.employmentLevel !== 'LEVEL_3'}
                                >
                                  Custom (Post-Level 3)
                                </option>
                              </select>
                              <select
                                value={contractTypeId}
                                onChange={(e) => setContractTypeId(e.target.value)}
                                className={selectCls}
                              >
                                <option value="">Contract Type</option>
                                {contractTypes.map((ct) => (
                                  <option key={ct.id} value={ct.id}>
                                    {ct.name}
                                  </option>
                                ))}
                              </select>
                              <Input
                                type="date"
                                value={contractStart}
                                onChange={(e) => setContractStart(e.target.value)}
                                className={inputCls}
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  apiAction(
                                    `/employees/${selectedProfile.id}/contracts`,
                                    'POST',
                                    {
                                      employmentLevel: contractLevel,
                                      contractTypeId: contractTypeId || undefined,
                                      contractMonths: Number(contractMonths),
                                      startDate: contractStart,
                                      claimCycleDays: Number(claimCycleDays),
                                    },
                                    'Contract updated.',
                                  )
                                }
                                className={primaryBtnCls}
                              >
                                Save Contract
                              </button>
                            </div>
                          </div>
                        </div>
                      )}

                      {profileTab === 'compensation' && (
                        <div className="space-y-4">
                          <div className="grid gap-4 sm:grid-cols-2">
                            <div className="space-y-2 rounded-2xl border border-slate-200 p-4">
                              <h4 className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                                <CreditCard className="h-4 w-4 text-[#E2136E]" />
                                Basic Salary ({selectedProfile.currency})
                              </h4>
                              <Input value={salaryAmt} placeholder="Enter basic salary amount" onChange={(e) => setSalaryAmt(e.target.value)} className={inputCls} />
                              <Input type="date" value={salaryEff} onChange={(e) => setSalaryEff(e.target.value)} className={inputCls} />
                              <button
                                type="button"
                                onClick={() =>
                                  apiAction(
                                    `/employees/${selectedProfile.id}/salary`,
                                    'PATCH',
                                    { basicSalary: salaryAmt, currency: selectedProfile.currency, effectiveFrom: salaryEff },
                                    'Basic salary updated.',
                                  )
                                }
                                className={`${primaryBtnCls} w-full`}
                              >
                                Update Salary
                              </button>
                            </div>

                            <div className="space-y-2 rounded-2xl border border-slate-200 p-4">
                              <h4 className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                                <BadgeCheck className="h-4 w-4 text-[#E2136E]" />
                                Sales Commission (%)
                              </h4>
                              <Input value={commRate} placeholder="e.g. 5" onChange={(e) => setCommRate(e.target.value)} className={inputCls} />
                              <Input value={commCat} placeholder="Commission category" onChange={(e) => setCommCat(e.target.value)} className={inputCls} />
                              <button
                                type="button"
                                onClick={() =>
                                  apiAction(
                                    `/employees/${selectedProfile.id}/commission`,
                                    'PATCH',
                                    { ratePercent: commRate, category: commCat, effectiveFrom: salaryEff },
                                    'Sales commission updated.',
                                  )
                                }
                                className={`${secondaryBtnCls} w-full`}
                              >
                                Update Commission
                              </button>
                            </div>
                          </div>

                          {/* Allowances */}
                          <div className="space-y-2 rounded-2xl border border-slate-200 p-4">
                            <h4 className="text-xs font-bold text-slate-900">
                              Allowances &amp; Benefits (Total: {selectedProfile.currency}{' '}
                              {Number(selectedProfile.allowancesTotal).toLocaleString()})
                            </h4>
                            <div className="grid gap-2 sm:grid-cols-3">
                              <Input placeholder="Allowance Title" value={allowTitle} onChange={(e) => setAllowTitle(e.target.value)} className={inputCls} />
                              <Input placeholder="Amount" value={allowAmount} onChange={(e) => setAllowAmount(e.target.value)} className={inputCls} />
                              <button
                                type="button"
                                onClick={() =>
                                  apiAction(
                                    `/employees/${selectedProfile.id}/allowances`,
                                    'POST',
                                    { kind: 'ALLOWANCE', title: allowTitle, amount: allowAmount, currency: selectedProfile.currency, frequency: 'MONTHLY' },
                                    'Allowance added.',
                                  )
                                }
                                className={primaryBtnCls}
                              >
                                Add Allowance
                              </button>
                            </div>
                            {selectedProfile.allowances.map((a) => (
                              <div key={a.id} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs">
                                <span>
                                  <strong>{a.title}</strong> ({a.kind === 'OTHER_BENEFIT' ? 'Other Benefit' : 'Allowance'}) — {a.currency} {Number(a.amount).toLocaleString()}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    apiAction(`/employees/${selectedProfile.id}/allowances/${a.id}`, 'DELETE', undefined, 'Removed.')
                                  }
                                  className="text-rose-600"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {profileTab === 'nominee' && (
                        <div className="space-y-4">
                          <div className="rounded-2xl border border-slate-200 p-4">
                            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                              <p className="text-xs font-bold text-slate-900">
                                Nominee Verification: <span className="text-[#E2136E]">{selectedProfile.nomineeVerificationStatus}</span>
                              </p>
                              <div className="flex gap-1.5">
                                {(['PENDING', 'VERIFIED', 'REJECTED'] as const).map((st) => (
                                  <button
                                    key={st}
                                    type="button"
                                    onClick={() =>
                                      apiAction(
                                        `/employees/${selectedProfile.id}/nominee-verification`,
                                        'PATCH',
                                        { status: st },
                                        `Nominee marked ${st}.`,
                                      )
                                    }
                                    className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                                      selectedProfile.nomineeVerificationStatus === st
                                        ? 'bg-[#E2136E] text-white'
                                        : 'border border-slate-200 bg-white text-slate-700'
                                    }`}
                                  >
                                    {st.charAt(0) + st.slice(1).toLowerCase()}
                                  </button>
                                ))}
                              </div>
                            </div>
                            <div className="grid gap-2 text-xs text-slate-700 sm:grid-cols-2">
                              <p>Full Name: <strong>{selectedProfile.nomineeName ?? 'N/A'}</strong></p>
                              <p>Relationship: <strong>{selectedProfile.nomineeRelation ?? 'N/A'}</strong></p>
                              <p>Contact: <strong>{selectedProfile.nomineeContact ?? 'N/A'}</strong></p>
                              <p>WhatsApp: <strong>{selectedProfile.nomineeWhatsapp ?? 'N/A'}</strong></p>
                              <p>NID: <strong>{selectedProfile.nomineeNid ?? 'N/A'}</strong></p>
                              <p>Address: <strong>{selectedProfile.nomineeAddress ?? 'N/A'}</strong></p>
                            </div>
                          </div>

                          {selectedProfile.onboarding?.bankDetails && (
                            <div className="rounded-2xl border border-slate-200 p-4">
                              <p className="mb-2 flex items-center gap-1.5 text-xs font-bold text-slate-900">
                                <Landmark className="h-4 w-4 text-[#E2136E]" />
                                Bank Details
                              </p>
                              <div className="grid gap-2 text-xs text-slate-700 sm:grid-cols-2">
                                <p>Bank: <strong>{selectedProfile.onboarding.bankDetails.bankName}</strong></p>
                                <p>Branch: <strong>{selectedProfile.onboarding.bankDetails.bankBranch}</strong></p>
                                <p>Holder: <strong>{selectedProfile.onboarding.bankDetails.accountHolderName}</strong></p>
                                <p>Account: <strong>{selectedProfile.onboarding.bankDetails.accountNumber}</strong></p>
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {profileTab === 'documents' && (
                        <div>
                          {!selectedProfile.documents || selectedProfile.documents.length === 0 ? (
                            <div className="rounded-2xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500">
                              No stored documents found.
                            </div>
                          ) : (
                            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                              {selectedProfile.documents.map((doc) => (
                                <div
                                  key={doc.id}
                                  className="group overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
                                >
                                  <button
                                    type="button"
                                    onClick={() => setLightboxDoc(doc)}
                                    className="block aspect-[16/10] w-full overflow-hidden bg-slate-50"
                                  >
                                    <AuthDocumentImage
                                      docId={doc.id}
                                      alt={doc.fileName}
                                      className="h-full w-full object-cover transition group-hover:scale-[1.02]"
                                      fallback={
                                        <div className="flex h-full w-full items-center justify-center text-slate-300">
                                          <FileText className="h-8 w-8" />
                                        </div>
                                      }
                                    />
                                  </button>
                                  <div className="flex items-center justify-between gap-2 border-t border-slate-100 p-3">
                                    <div className="min-w-0">
                                      <p className="truncate text-xs font-bold text-slate-900">
                                        {formatDocLabel(doc.documentType)}
                                      </p>
                                      <p className="text-[10px] text-slate-500">
                                        {Math.max(1, Math.round(doc.fileSizeBytes / 1024))} KB
                                      </p>
                                    </div>
                                    <div className="flex shrink-0 gap-1">
                                      <button
                                        type="button"
                                        onClick={() => setLightboxDoc(doc)}
                                        className="inline-flex h-7 items-center gap-1 rounded-lg bg-[#E2136E] px-2.5 text-[11px] font-semibold text-white"
                                      >
                                        <Eye className="h-3 w-3" />
                                        View
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => openAuthenticatedDocument(doc.id, doc.fileName, true)}
                                        className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600"
                                        title="Download"
                                      >
                                        <Download className="h-3 w-3" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          apiAction(`/documents/${doc.id}`, 'DELETE', undefined, 'Moved document to Trash.')
                                        }
                                        className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-rose-200 bg-white text-rose-600 hover:bg-rose-50"
                                        title="Move to Trash"
                                      >
                                        <Trash2 className="h-3 w-3" />
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      {profileTab === 'roles' && (
                        <div className="space-y-5">
                          {/* Job Position vs System Access Role Clarity Banner */}
                          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs">
                            <div className="space-y-0.5">
                              <p className="font-bold text-slate-900">
                                Position: <span className="text-[#E2136E]">{selectedProfile.position || 'Not set'}</span>
                                {selectedProfile.departmentName ? (
                                  <span className="ml-2 font-medium text-slate-600">
                                    • Dept: {selectedProfile.departmentName}
                                  </span>
                                ) : null}
                              </p>
                              <p className="text-[11px] text-slate-500">
                                Job Position defines title; RBAC Roles below control backend-enforced system permissions.
                              </p>
                            </div>
                            <Link
                              href="/roles-permissions"
                              className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-[11px] font-semibold text-slate-700 hover:border-[#E2136E]/40 hover:text-[#E2136E]"
                            >
                              <Shield className="h-3.5 w-3.5" />
                              Manage Global Roles
                            </Link>
                          </div>

                          {/* Assign Existing Role */}
                          {availableRoles.length > 0 && selectedProfile.userId && (
                            <div className="rounded-2xl border border-slate-200 bg-white p-4">
                              <h4 className="mb-3 flex items-center gap-1.5 text-xs font-bold text-slate-900">
                                <Plus className="h-4 w-4 text-[#E2136E]" />
                                Assign RBAC Role
                              </h4>
                              <div className="grid gap-2.5 sm:grid-cols-12">
                                <div className="sm:col-span-5">
                                  <select
                                    aria-label="Select Role to Assign"
                                    value={assignRoleId}
                                    onChange={(e) => setAssignRoleId(e.target.value)}
                                    className={selectCls}
                                  >
                                    <option value="">Select active role...</option>
                                    {availableRoles
                                      .filter(
                                        (r) =>
                                          r.isActive !== false &&
                                          !(selectedProfile.roleAssignments ?? []).some(
                                            (a) => a.roleId === r.id && a.isActive,
                                          ),
                                      )
                                      .map((r) => (
                                        <option key={r.id} value={r.id}>
                                          {r.name} ({r.code})
                                        </option>
                                      ))}
                                  </select>
                                </div>
                                <div className="sm:col-span-4">
                                  <Input
                                    value={assignRoleReason}
                                    onChange={(e) => setAssignRoleReason(e.target.value)}
                                    placeholder="Reason (optional)"
                                    className={inputCls}
                                  />
                                </div>
                                <div className="sm:col-span-3">
                                  <button
                                    type="button"
                                    disabled={!assignRoleId}
                                    onClick={async () => {
                                      if (!assignRoleId || !selectedProfile.userId) return;
                                      const ok = await apiAction(
                                        '/rbac/assignments',
                                        'POST',
                                        {
                                          userId: selectedProfile.userId,
                                          roleId: assignRoleId,
                                          branchId: selectedProfile.branchId,
                                          reason: assignRoleReason.trim() || 'Assigned via Manager View Profile',
                                        },
                                        'Role assigned successfully.',
                                      );
                                      if (ok) {
                                        setAssignRoleId('');
                                        setAssignRoleReason('');
                                      }
                                    }}
                                    className={`${primaryBtnCls} w-full`}
                                  >
                                    <Shield className="h-3.5 w-3.5" />
                                    Assign Role
                                  </button>
                                </div>
                              </div>
                            </div>
                          )}

                          {/* Currently Assigned Roles & Permissions */}
                          <div className="space-y-3">
                            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                              Assigned Roles ({selectedProfile.roleAssignments?.length ?? 0})
                            </h4>
                            {!selectedProfile.roleAssignments || selectedProfile.roleAssignments.length === 0 ? (
                              <div className="rounded-2xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">
                                No active RBAC roles assigned.
                              </div>
                            ) : (
                              selectedProfile.roleAssignments.map((ra) => {
                                const isExpanded = expandedRoleId === ra.assignmentId;
                                return (
                                  <div
                                    key={ra.assignmentId}
                                    className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
                                  >
                                    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                                      <div className="min-w-0 space-y-0.5">
                                        <div className="flex flex-wrap items-center gap-2">
                                          <span className="text-xs font-bold text-slate-900">
                                            {ra.roleName}
                                          </span>
                                          <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-600">
                                            {ra.roleCode}
                                          </span>
                                          {ra.isOwnership && (
                                            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                                              Ownership
                                            </span>
                                          )}
                                          <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-700">
                                            {ra.permissions?.length ?? 0} perms
                                          </span>
                                        </div>
                                        <p className="text-[11px] text-slate-500">
                                          Assigned {new Date(ra.createdAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}
                                          {ra.assignedByLabel ? ` by ${ra.assignedByLabel}` : ''}
                                          {ra.reason ? ` • "${ra.reason}"` : ''}
                                        </p>
                                      </div>
                                      <div className="flex items-center gap-2">
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setExpandedRoleId(isExpanded ? null : ra.assignmentId)
                                          }
                                          className="inline-flex h-8 items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                                        >
                                          <Eye className="h-3.5 w-3.5" />
                                          {isExpanded ? 'Hide Perms' : 'View Perms'}
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            if (
                                              !window.confirm(
                                                `Remove role "${ra.roleName}" from ${selectedProfile.fullName}? (This will not delete the employee or global role.)`,
                                              )
                                            ) {
                                              return;
                                            }
                                            apiAction(
                                              `/rbac/assignments/${ra.assignmentId}?reason=${encodeURIComponent('Removed via Manager View Profile')}`,
                                              'DELETE',
                                              undefined,
                                              `Role "${ra.roleName}" removed.`,
                                            );
                                          }}
                                          className="inline-flex h-8 items-center gap-1 rounded-xl border border-rose-200 bg-white px-2.5 text-[11px] font-semibold text-rose-600 hover:bg-rose-50"
                                        >
                                          <Trash2 className="h-3.5 w-3.5" />
                                          Remove
                                        </button>
                                      </div>
                                    </div>
                                    {isExpanded && (
                                      <div className="border-t border-slate-100 bg-slate-50/70 px-4 py-3">
                                        {ra.permissions && ra.permissions.length > 0 ? (
                                          <div className="flex flex-wrap gap-1.5">
                                            {ra.permissions.map((perm, idx) => (
                                              <span
                                                key={`${perm.resource}-${perm.action}-${idx}`}
                                                className="rounded-lg border border-slate-200 bg-white px-2 py-1 font-mono text-[10px] font-medium text-slate-700"
                                              >
                                                {perm.resource}:{perm.action} ({perm.scope})
                                              </span>
                                            ))}
                                          </div>
                                        ) : (
                                          <p className="text-[11px] text-slate-500">
                                            No enabled permissions configured for this role.
                                          </p>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                );
                              })
                            )}
                          </div>

                          {/* Role Assignment History */}
                          {selectedProfile.roleHistory && selectedProfile.roleHistory.length > 0 && (
                            <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4">
                              <h4 className="mb-2.5 text-xs font-bold uppercase tracking-wider text-slate-600">
                                Role Assignment History
                              </h4>
                              <div className="space-y-1.5">
                                {selectedProfile.roleHistory.map((h) => (
                                  <div
                                    key={h.id}
                                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white px-3 py-2 text-[11px] text-slate-700"
                                  >
                                    <span>
                                      <strong
                                        className={
                                          h.action === 'REVOKED'
                                            ? 'text-rose-600'
                                            : 'text-emerald-700'
                                        }
                                      >
                                        {h.action}
                                      </strong>{' '}
                                      <strong>{h.roleName}</strong>{' '}
                                      <span className="font-mono text-[10px] text-slate-400">
                                        ({h.roleCode})
                                      </span>
                                      {h.performedByLabel ? ` by ${h.performedByLabel}` : ''}
                                      {h.reason ? ` — ${h.reason}` : ''}
                                    </span>
                                    <span className="text-[10px] text-slate-400">
                                      {new Date(h.createdAt).toLocaleString('en-GB')}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {profileTab === 'manage' && (
                        <div className="space-y-4">
                          <div className="rounded-2xl border border-slate-200 p-4">
                            <h4 className="text-xs font-bold text-slate-900">Employment Status &amp; Re-Activation</h4>
                            <p className="mt-1 text-xs text-slate-500">
                              Current Status:{' '}
                              <strong
                                className={
                                  selectedProfile.isActive
                                    ? 'text-emerald-700'
                                    : selectedProfile.isExpired || selectedProfile.contractStatus === 'EXPIRED'
                                      ? 'text-rose-700'
                                      : 'text-slate-700'
                                }
                              >
                                {selectedProfile.isActive
                                  ? 'Active'
                                  : selectedProfile.isExpired || selectedProfile.contractStatus === 'EXPIRED'
                                    ? `Contract Expired (${selectedProfile.contractEndDate?.slice(0, 10) ?? 'Ended'}) — Account Inactive`
                                    : 'Inactive / Suspended'}
                              </strong>
                            </p>

                            {(!selectedProfile.isActive ||
                              selectedProfile.isExpired ||
                              selectedProfile.contractStatus === 'EXPIRED') && (
                              <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
                                <p className="text-[11.5px] font-bold text-emerald-900">
                                  Renew Contract &amp; Reactivate Employee (Re-Hire)
                                </p>
                                <p className="mt-0.5 text-[11px] text-emerald-800">
                                  All previously assigned Leads, Clients, Service Files, and Commission history remain 100% preserved when reactivated.
                                </p>
                                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                                  <select
                                    aria-label="Renewal Contract Duration"
                                    value={reactivateMonths}
                                    onChange={(e) => setReactivateMonths(e.target.value)}
                                    className="h-9 rounded-xl border border-emerald-300 bg-white px-3 text-xs font-semibold text-slate-800"
                                  >
                                    <option value="3">Renew for 3 Months</option>
                                    <option value="6">Renew for 6 Months</option>
                                    <option value="12">Renew for 12 Months</option>
                                    <option value="0">Convert to Permanent (No Expiry)</option>
                                  </select>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      apiAction(
                                        `/employees/${selectedProfile.id}/status`,
                                        'PATCH',
                                        {
                                          action: 'ACTIVATE',
                                          renewMonths: Number(reactivateMonths),
                                        },
                                        Number(reactivateMonths) === 0
                                          ? 'Employee reactivated as Permanent. All CRM/HRM records preserved.'
                                          : `Contract renewed for ${reactivateMonths} months & employee reactivated.`,
                                      )
                                    }
                                    className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-bold text-white hover:bg-emerald-700"
                                  >
                                    <UserCheck className="h-3.5 w-3.5" />
                                    Renew &amp; Activate
                                  </button>
                                </div>
                              </div>
                            )}

                            <div className="mt-3 flex flex-wrap gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  apiAction(`/employees/${selectedProfile.id}/status`, 'PATCH', { action: 'ACTIVATE' }, 'Employee activated.')
                                }
                                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 text-xs font-semibold text-white hover:bg-emerald-700"
                              >
                                <UserCheck className="h-3.5 w-3.5" />
                                Quick Activate
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  apiAction(`/employees/${selectedProfile.id}/status`, 'PATCH', { action: 'DEACTIVATE' }, 'Employee deactivated.')
                                }
                                className={secondaryBtnCls}
                              >
                                <UserMinus className="h-3.5 w-3.5" />
                                Deactivate
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  apiAction(`/employees/${selectedProfile.id}/status`, 'PATCH', { action: 'RESIGN' }, 'Marked as Resigned.')
                                }
                                className={secondaryBtnCls}
                              >
                                Mark Resigned
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  apiAction(`/employees/${selectedProfile.id}/status`, 'PATCH', { action: 'TERMINATE' }, 'Marked as Terminated.')
                                }
                                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-rose-200 bg-white px-3.5 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                              >
                                <UserX className="h-3.5 w-3.5" />
                                Terminate
                              </button>
                            </div>
                          </div>

                          {canDeleteEmployees && (
                          <div className="rounded-2xl border border-rose-200 bg-rose-50/70 p-4">
                            <h4 className="text-xs font-bold text-rose-900">Danger Zone — Delete Employee</h4>
                            <p className="mt-1 text-xs text-rose-700">
                              Permanently deletes this staff profile and disables their login.
                            </p>
                            {!deleteConfirm ? (
                              <button
                                type="button"
                                onClick={() => setDeleteConfirm(true)}
                                className="mt-3 inline-flex h-9 items-center gap-1.5 rounded-xl bg-rose-600 px-4 text-xs font-semibold text-white hover:bg-rose-700"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                Delete Employee
                              </button>
                            ) : (
                              <div className="mt-3 flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    apiAction(`/employees/${selectedProfile.id}`, 'DELETE', undefined, 'Employee deleted.', true)
                                  }
                                  className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-rose-700 px-4 text-xs font-semibold text-white"
                                >
                                  Confirm Permanent Delete
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleteConfirm(false)}
                                  className={secondaryBtnCls}
                                >
                                  Cancel
                                </button>
                              </div>
                            )}
                          </div>
                          )}
                        </div>
                      )}
                    </div>
                  </>
                )
              )}
            </div>
          </div>
        )}

        {/* Pending Employee / Onboarding Application Review Modal */}
        {(selectedOnboarding || onboardingLoading || onboardingError) && (
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3 backdrop-blur-sm sm:p-6"
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                setSelectedOnboarding(null);
                setOnboardingError(null);
              }
            }}
          >
            <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl">
              {onboardingLoading && !selectedOnboarding ? (
                <div className="flex flex-col items-center justify-center gap-3 py-20 text-xs font-semibold text-slate-500">
                  <RefreshCw className="h-6 w-6 animate-spin text-[#E2136E]" />
                  Loading full application & documents...
                </div>
              ) : onboardingError && !selectedOnboarding ? (
                <div className="p-8 text-center">
                  <ShieldAlert className="mx-auto h-10 w-10 text-rose-500" />
                  <h3 className="mt-3 text-sm font-bold text-slate-900">Access Error</h3>
                  <p className="mt-1 text-xs text-slate-500">{onboardingError}</p>
                  <button
                    type="button"
                    onClick={() => setOnboardingError(null)}
                    className={`${secondaryBtnCls} mt-5`}
                  >
                    Close
                  </button>
                </div>
              ) : (
                selectedOnboarding && (
                  <>
                    {/* Header */}
                    <div className="flex items-start justify-between gap-4 border-b border-slate-200 bg-gradient-to-r from-slate-50 to-white px-5 py-4 sm:px-6">
                      <div className="flex min-w-0 items-center gap-3.5">
                        <div className="h-14 w-14 shrink-0 overflow-hidden rounded-2xl border border-slate-200 bg-[#E2136E]/10 shadow-sm">
                          <AuthDocumentImage
                            docId={selectedOnboarding.personalPhotoId}
                            alt={selectedOnboarding.fullName}
                            className="h-full w-full object-cover"
                            fallback={
                              <div className="flex h-full w-full items-center justify-center text-base font-extrabold text-[#E2136E]">
                                {getInitials(selectedOnboarding.fullName)}
                              </div>
                            }
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="truncate text-base font-bold text-slate-900 sm:text-lg">
                              {selectedOnboarding.fullName}
                            </h2>
                            {selectedOnboarding.generatedEmployeeId && (
                              <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                                {selectedOnboarding.generatedEmployeeId}
                              </span>
                            )}
                            <span
                              className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${
                                selectedOnboarding.status === 'APPROVED'
                                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                  : selectedOnboarding.status === 'REJECTED'
                                    ? 'border-rose-200 bg-rose-50 text-rose-700'
                                    : 'border-amber-200 bg-amber-50 text-amber-800'
                              }`}
                            >
                              {selectedOnboarding.status.replace(/_/g, ' ')}
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs text-slate-500">
                            {selectedOnboarding.position ||
                              selectedOnboarding.jobCategory ||
                              selectedOnboarding.employeeCategory.replace(/_/g, ' ')}{' '}
                            • Submitted{' '}
                            {new Date(selectedOnboarding.createdAt).toLocaleDateString('en-GB', {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric',
                            })}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedOnboarding(null)}
                        aria-label="Close review modal"
                        className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                      >
                        <X className="h-5 w-5" />
                      </button>
                    </div>

                    {/* Tabs */}
                    <div className="flex shrink-0 gap-1 overflow-x-auto border-b border-slate-200 bg-slate-50/70 px-5 py-2.5 sm:px-6">
                      {[
                        { id: 'personal', label: 'Personal & Contact' },
                        { id: 'employment', label: 'Job, Bank & Emergency' },
                        { id: 'nominee', label: 'Nominee' },
                        {
                          id: 'documents',
                          label: `Documents (${selectedOnboarding.documents?.length ?? 0})`,
                        },
                      ].map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() =>
                            setOnboardingTab(
                              t.id as 'personal' | 'employment' | 'nominee' | 'documents',
                            )
                          }
                          className={`shrink-0 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                            onboardingTab === t.id
                              ? 'bg-[#E2136E] text-white shadow-sm'
                              : 'text-slate-600 hover:bg-white hover:text-slate-900'
                          }`}
                        >
                          {t.label}
                        </button>
                      ))}
                    </div>

                    {/* Body */}
                    <div className="flex-1 overflow-y-auto p-5 sm:p-6">
                      {onboardingTab === 'personal' && (
                        <div className="space-y-5">
                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <InfoRow icon={Users} label="Full Name" value={selectedOnboarding.fullName} />
                            <InfoRow
                              icon={Calendar}
                              label="Date of Birth"
                              value={
                                selectedOnboarding.dateOfBirth
                                  ? new Date(selectedOnboarding.dateOfBirth).toLocaleDateString('en-GB', {
                                      day: '2-digit',
                                      month: 'short',
                                      year: 'numeric',
                                    })
                                  : null
                              }
                            />
                            <InfoRow icon={Users} label="Gender" value={selectedOnboarding.gender} />
                            <InfoRow icon={Globe} label="Nationality" value={selectedOnboarding.nationality} />
                            <InfoRow icon={CreditCard} label="NID / Passport Number" value={selectedOnboarding.nidOrPassport} />
                            <InfoRow icon={GraduationCap} label="Education Level" value={selectedOnboarding.educationLevel} />
                            <InfoRow icon={Mail} label="Email Address" value={selectedOnboarding.email} />
                            <InfoRow icon={Phone} label="Mobile Number" value={selectedOnboarding.mobileNumber} />
                            <InfoRow
                              icon={Phone}
                              label="WhatsApp Number"
                              value={
                                selectedOnboarding.whatsappNumber ||
                                (selectedOnboarding.whatsappSameAsMobile ? selectedOnboarding.mobileNumber : null)
                              }
                            />
                            <InfoRow
                              icon={FileCheck2}
                              label="Legal & NDA Consent"
                              value={
                                selectedOnboarding.legalConsentAccepted
                                  ? `Accepted${
                                      selectedOnboarding.legalConsentAt
                                        ? ` on ${new Date(selectedOnboarding.legalConsentAt).toLocaleString('en-GB')}`
                                        : ''
                                    }`
                                  : 'Not accepted'
                              }
                            />
                            <InfoRow icon={MapPin} label="Present Address" value={selectedOnboarding.presentAddress} full />
                            <InfoRow icon={MapPin} label="Permanent Address" value={selectedOnboarding.permanentAddress} full />
                          </div>

                          {selectedOnboarding.hasReference && (
                            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                              <h4 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-600">
                                Reference Information
                              </h4>
                              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                <InfoRow icon={Users} label="Reference Name" value={selectedOnboarding.referenceName} />
                                <InfoRow icon={Phone} label="Reference Contact" value={selectedOnboarding.referenceContact} />
                                <InfoRow icon={BadgeCheck} label="Relationship" value={selectedOnboarding.referenceRelationship} />
                                <InfoRow icon={FileText} label="Notes" value={selectedOnboarding.referenceNotes} />
                              </div>
                            </div>
                          )}

                          {(selectedOnboarding.rejectionReason || selectedOnboarding.correctionNotes) && (
                            <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800">
                              <p className="font-bold">Review Notes</p>
                              <p className="mt-1">
                                {selectedOnboarding.rejectionReason || selectedOnboarding.correctionNotes}
                              </p>
                            </div>
                          )}
                        </div>
                      )}

                      {onboardingTab === 'employment' && (
                        <div className="space-y-5">
                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <InfoRow
                              icon={Briefcase}
                              label="Category"
                              value={selectedOnboarding.employeeCategory.replace(/_/g, ' ')}
                            />
                            <InfoRow
                              icon={Building2}
                              label="Branch"
                              value={
                                selectedOnboarding.branch
                                  ? `${selectedOnboarding.branch.name} (${selectedOnboarding.branch.code})`
                                  : null
                              }
                            />
                            <InfoRow icon={Briefcase} label="Department" value={selectedOnboarding.departmentName} />
                            <InfoRow
                              icon={Briefcase}
                              label="Position / Job Category"
                              value={
                                [selectedOnboarding.position, selectedOnboarding.jobCategory]
                                  .filter(Boolean)
                                  .join(' • ') || null
                              }
                            />
                            <InfoRow icon={Users} label="Reporting Manager" value={selectedOnboarding.reportingManager} />
                            <InfoRow
                              icon={CalendarClock}
                              label="Level & Type"
                              value={`${selectedOnboarding.employmentLevel.replace(/_/g, ' ')} • ${selectedOnboarding.employmentType.replace(/_/g, ' ')}`}
                            />
                            <InfoRow
                              icon={Calendar}
                              label="Joining Date"
                              value={
                                selectedOnboarding.joiningDate
                                  ? new Date(selectedOnboarding.joiningDate).toLocaleDateString('en-GB', {
                                      day: '2-digit',
                                      month: 'short',
                                      year: 'numeric',
                                    })
                                  : null
                              }
                            />
                            <InfoRow
                              icon={CalendarClock}
                              label="Contract / Probation"
                              value={
                                selectedOnboarding.contractType
                                  ? `${selectedOnboarding.contractType.name} (${selectedOnboarding.probationMonths} months)`
                                  : `${selectedOnboarding.probationMonths} months`
                              }
                            />
                            <InfoRow
                              icon={CreditCard}
                              label="Basic Salary"
                              value={`${Number(selectedOnboarding.basicSalary || 0).toLocaleString()} ${selectedOnboarding.currency}`}
                            />
                            {(selectedOnboarding.agentLocation || selectedOnboarding.commissionCategory) && (
                              <InfoRow
                                icon={MapPin}
                                label="Agent Location / Commission"
                                value={
                                  [selectedOnboarding.agentLocation, selectedOnboarding.commissionCategory]
                                    .filter(Boolean)
                                    .join(' • ') || null
                                }
                              />
                            )}
                          </div>

                          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                            <h4 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-600">
                              Bank Information
                            </h4>
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                              <InfoRow icon={Landmark} label="Bank Name" value={selectedOnboarding.bankDetails?.bankName} />
                              <InfoRow icon={Building2} label="Branch Name" value={selectedOnboarding.bankDetails?.bankBranch} />
                              <InfoRow icon={Users} label="Account Holder" value={selectedOnboarding.bankDetails?.accountHolderName} />
                              <InfoRow icon={CreditCard} label="Account Number" value={selectedOnboarding.bankDetails?.accountNumber} />
                              <InfoRow icon={CreditCard} label="Routing Number" value={selectedOnboarding.bankDetails?.routingNumber} />
                              <InfoRow icon={Briefcase} label="Account Type" value={selectedOnboarding.bankDetails?.accountType} />
                            </div>
                          </div>

                          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                            <h4 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-600">
                              Emergency Contacts ({selectedOnboarding.emergencyContacts?.length ?? 0})
                            </h4>
                            {Array.isArray(selectedOnboarding.emergencyContacts) &&
                            selectedOnboarding.emergencyContacts.length > 0 ? (
                              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                {selectedOnboarding.emergencyContacts.map((ec, i) => (
                                  <div
                                    key={i}
                                    className="rounded-2xl border border-slate-200 bg-white p-3.5 text-xs"
                                  >
                                    <p className="font-bold text-slate-900">
                                      {ec.name || 'Unnamed Contact'}
                                      {ec.relationship ? (
                                        <span className="ml-2 rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                                          {ec.relationship}
                                        </span>
                                      ) : null}
                                    </p>
                                    <p className="mt-1 text-slate-600">Phone: {ec.phone || 'Not provided'}</p>
                                    {ec.whatsapp && <p className="text-slate-600">WhatsApp: {ec.whatsapp}</p>}
                                    {ec.address && <p className="mt-0.5 text-slate-500">{ec.address}</p>}
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <p className="text-xs text-slate-500">No emergency contacts provided.</p>
                            )}
                          </div>
                        </div>
                      )}

                      {onboardingTab === 'nominee' && (
                        <div className="space-y-4">
                          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
                            <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                              <Shield className="h-4 w-4 text-[#E2136E]" />
                              Nominee Verification Status:
                              <span
                                className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                                  selectedOnboarding.nomineeVerificationStatus === 'VERIFIED'
                                    ? 'bg-emerald-100 text-emerald-700'
                                    : 'bg-amber-100 text-amber-800'
                                }`}
                              >
                                {selectedOnboarding.nomineeVerificationStatus}
                              </span>
                            </div>
                            {selectedOnboarding.nomineeVerificationStatus !== 'VERIFIED' && (
                              <button
                                type="button"
                                onClick={() =>
                                  apiAction(
                                    `/onboarding/${selectedOnboarding.id}/nominee-verification`,
                                    'PATCH',
                                    { status: 'VERIFIED' },
                                    'Nominee verified.',
                                  )
                                }
                                className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700"
                              >
                                <BadgeCheck className="h-3.5 w-3.5" />
                                Verify Nominee
                              </button>
                            )}
                          </div>

                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <InfoRow icon={Users} label="Nominee Name" value={selectedOnboarding.nomineeName} />
                            <InfoRow icon={BadgeCheck} label="Relation" value={selectedOnboarding.nomineeRelation} />
                            <InfoRow icon={CreditCard} label="Nominee NID / Passport" value={selectedOnboarding.nomineeNid} />
                            <InfoRow icon={Phone} label="Nominee Contact" value={selectedOnboarding.nomineeContact} />
                            <InfoRow icon={Phone} label="Nominee WhatsApp" value={selectedOnboarding.nomineeWhatsappNumber} />
                            <InfoRow icon={FileText} label="Verification Notes" value={selectedOnboarding.nomineeVerificationNotes} />
                            <InfoRow icon={MapPin} label="Nominee Address" value={selectedOnboarding.nomineeAddress} full />
                            <InfoRow icon={FileText} label="Other Information" value={selectedOnboarding.nomineeOtherInfo} full />
                          </div>
                        </div>
                      )}

                      {onboardingTab === 'documents' && (
                        <div>
                          {!selectedOnboarding.documents || selectedOnboarding.documents.length === 0 ? (
                            <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 py-14 text-center">
                              <FileText className="mx-auto h-8 w-8 text-slate-300" />
                              <p className="mt-2 text-xs font-semibold text-slate-500">
                                No documents uploaded for this application.
                              </p>
                            </div>
                          ) : (
                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                              {selectedOnboarding.documents.map((doc) => {
                                const isImage =
                                  doc.mimeType?.startsWith('image/') ||
                                  /\.(png|jpe?g|webp|gif)$/i.test(doc.fileName);
                                const sizeKb = (doc.fileSizeBytes / 1024).toFixed(1);
                                return (
                                  <div
                                    key={doc.id}
                                    className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
                                  >
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setLightboxDoc({
                                          id: doc.id,
                                          documentType: doc.documentType,
                                          fileName: doc.fileName,
                                          fileSizeBytes: doc.fileSizeBytes,
                                        })
                                      }
                                      className="relative flex h-36 w-full items-center justify-center overflow-hidden bg-slate-100 transition hover:opacity-90"
                                      title="Click to preview"
                                    >
                                      {isImage ? (
                                        <AuthDocumentImage
                                          docId={doc.id}
                                          alt={doc.fileName}
                                          className="h-full w-full object-cover"
                                          fallback={<FileText className="h-8 w-8 text-slate-400" />}
                                        />
                                      ) : (
                                        <div className="flex flex-col items-center gap-1.5 text-slate-500">
                                          <FileText className="h-9 w-9 text-[#E2136E]" />
                                          <span className="text-[10px] font-bold uppercase tracking-wider">
                                            PDF Document
                                          </span>
                                        </div>
                                      )}
                                    </button>
                                    <div className="flex flex-1 flex-col justify-between gap-2 p-3">
                                      <div className="min-w-0">
                                        <p className="truncate text-xs font-bold text-slate-900">
                                          {formatDocLabel(doc.documentType)}
                                        </p>
                                        <p className="truncate text-[10.5px] text-slate-500">
                                          {doc.fileName} • {sizeKb} KB
                                        </p>
                                      </div>
                                      <div className="flex items-center gap-2 pt-1">
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setLightboxDoc({
                                              id: doc.id,
                                              documentType: doc.documentType,
                                              fileName: doc.fileName,
                                              fileSizeBytes: doc.fileSizeBytes,
                                            })
                                          }
                                          className="inline-flex h-8 flex-1 items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-700 hover:border-[#E2136E]/40 hover:text-[#E2136E]"
                                        >
                                          <Eye className="h-3.5 w-3.5" />
                                          View
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => openAuthenticatedDocument(doc.id, doc.fileName, true)}
                                          className="inline-flex h-8 items-center justify-center gap-1 rounded-xl bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800"
                                          title="Download"
                                        >
                                          <Download className="h-3.5 w-3.5" />
                                        </button>
                                      </div>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Footer Actions */}
                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-5 py-3.5 sm:px-6">
                      <button
                        type="button"
                        onClick={() => setSelectedOnboarding(null)}
                        className={secondaryBtnCls}
                      >
                        Close
                      </button>
                      <div className="flex flex-wrap items-center gap-2">
                        {selectedOnboarding.nomineeVerificationStatus !== 'VERIFIED' && (
                          <button
                            type="button"
                            onClick={() =>
                              apiAction(
                                `/onboarding/${selectedOnboarding.id}/nominee-verification`,
                                'PATCH',
                                { status: 'VERIFIED' },
                                'Nominee verified.',
                              )
                            }
                            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700"
                          >
                            <BadgeCheck className="h-3.5 w-3.5" />
                            Verify Nominee
                          </button>
                        )}
                        {(selectedOnboarding.status === 'SUBMITTED' ||
                          selectedOnboarding.status === 'UNDER_REVIEW') && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                if (!window.confirm(`Reject ${selectedOnboarding.fullName}'s application?`))
                                  return;
                                apiAction(
                                  `/onboarding/${selectedOnboarding.id}/status`,
                                  'PATCH',
                                  { status: 'REJECTED', notes: 'Rejected by Admin' },
                                  `${selectedOnboarding.fullName}'s application rejected.`,
                                  true,
                                );
                              }}
                              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-rose-200 bg-white px-4 text-xs font-semibold text-rose-600 hover:bg-rose-50"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              Reject
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                apiAction(
                                  `/onboarding/${selectedOnboarding.id}/status`,
                                  'PATCH',
                                  { status: 'APPROVED' },
                                  `${selectedOnboarding.fullName} approved & added to Directory.`,
                                  true,
                                )
                              }
                              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-semibold text-white shadow-sm hover:bg-emerald-700"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Approve
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </>
                )
              )}
            </div>
          </div>
        )}

        <DocumentLightboxModal doc={lightboxDoc} onClose={() => setLightboxDoc(null)} />
      </div>
    </AppShell>
  );
}

function InfoRow({
  icon: Icon,
  label,
  value,
  full,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value?: string | null;
  full?: boolean;
}) {
  return (
    <div
      className={`flex items-start gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5 ${
        full ? 'sm:col-span-2' : ''
      }`}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-[#E2136E]" />
      <div className="min-w-0">
        <p className="text-[11px] font-medium text-slate-500">{label}</p>
        <p className="mt-0.5 break-words text-xs font-semibold text-slate-900">
          {value || 'Not provided'}
        </p>
      </div>
    </div>
  );
}
