'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award,
  Briefcase,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Edit3,
  Globe,
  LayoutGrid,
  List,
  Mail,
  MapPin,
  Palette,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  ShieldCheck,
  Sliders,
  Target,
  Trash2,
  TrendingUp,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { COUNTRIES, type CountryMeta } from '@fly-foreign/shared';
import { AppShell } from '@/components/AppShell';
import { Button } from '@/components/ui/button';
import {
  CountryFlag,
  CountryPhoneInput,
  SearchableCountrySelect,
} from '@/components/ui/country-phone-input';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useI18n } from '@/lib/i18n';

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

const SERVICE_SECTORS = [
  { code: 'TOURIST_VISA', label: 'Tourist Visa' },
  { code: 'TOUR_PACKAGE', label: 'Tour Package' },
  { code: 'INTERNATIONAL_STUDY', label: 'International Study' },
  { code: 'DIGITAL_PRODUCTS', label: 'Digital Products' },
  { code: 'FAMILY_VISA', label: 'Family Visa' },
  { code: 'AIRPORT_PICKUPS', label: 'Airport Pickups' },
  { code: 'ATTRACTION_TOUR', label: 'Attraction & Tour' },
  { code: 'FOREIGN_MEDICAL', label: 'Foreign Medical' },
  { code: 'PARTNERSHIP', label: 'Partnership' },
  { code: 'HOTEL_RESERVATION', label: 'Hotel Reservation' },
  { code: 'AIR_TICKET', label: 'Air Ticket' },
];

const BRANCH_TYPE_PRESETS = [
  'Head Office',
  'Regional Branch',
  'Sales & Visa Hub',
  'Student Consultancy Desk',
  'Franchise Office',
];

const TIMEZONE_PRESETS = [
  'Asia/Dhaka',
  'Asia/Kuala_Lumpur',
  'Asia/Dubai',
  'Asia/Riyadh',
  'Asia/Singapore',
  'Asia/Bangkok',
  'Europe/London',
  'America/New_York',
];

const HOLIDAY_PRESETS = ['FRIDAY', 'SATURDAY', 'SUNDAY', 'FRI & SAT'];

const CURRENCY_PRESETS = ['BDT', 'USD', 'MYR', 'AED', 'SAR', 'GBP', 'EUR', 'SGD'];

const DEPT_PRESETS = [
  'Visa & Immigration Operations',
  'International Student Consultancy',
  'Air Ticketing & Reservations',
  'Tour & Hospitality Desk',
  'Customer Relations & Sales',
  'Finance & Accounts',
  'Human Resources & Admin',
];

const DESIG_PRESETS = [
  'Branch Manager',
  'Senior Visa Consultant',
  'Student Admission Counselor',
  'Ticketing & Reservation Executive',
  'Customer Relationship Officer',
  'Accounts & Billing Executive',
  'Operations Coordinator',
];

export interface BranchCustomization {
  branchType: string;
  managerEmployeeId: string | null;
  managerName: string | null;
  contactPhone: string;
  whatsappNumber: string;
  contactEmail: string;
  customInvoicePrefix: string;
  receiptFooterNote: string;
  monthlyRevenueTarget: number;
  officeStartTime: string;
  officeEndTime: string;
  breakMinutes: number;
  graceMinutes: number;
  weeklyHoliday: string;
  enabledCategories: string[];
  allowWalkInQueue: boolean;
  autoAssignRoundRobin: boolean;
  allowBranchDiscountOverride: boolean;
  requirePassportCustodyPhoto: boolean;
}

interface BranchRecord {
  id: string;
  companyId: string;
  code: string;
  name: string;
  country: string;
  city: string;
  address: string;
  timezone: string;
  isActive: boolean;
  staffCount?: number;
  caseCount?: number;
  revenue?: number;
  profit?: number;
  customization?: BranchCustomization;
}

interface CompanyRecord {
  id: string;
  code: string;
  legalName: string;
  brandName: string;
  baseCurrency: string;
  taxRegistrationNo?: string | null;
  invoicePrefix: string;
  primaryColor: string;
  _count?: { departments: number; designations: number };
}

interface DepartmentRecord {
  id: string;
  companyId: string;
  code: string;
  name: string;
  isActive: boolean;
}

interface DesignationRecord {
  id: string;
  companyId: string;
  code: string;
  title: string;
  level: number;
  isActive: boolean;
}

interface EmployeeOption {
  id: string;
  employeeCode: string;
  fullName: string;
  position?: string | null;
  branchId: string;
}

const DEFAULT_CUSTOMIZATION: BranchCustomization = {
  branchType: 'Regional Branch',
  managerEmployeeId: null,
  managerName: null,
  contactPhone: '',
  whatsappNumber: '',
  contactEmail: '',
  customInvoicePrefix: 'FF-BR',
  receiptFooterNote: 'Thank you for choosing Fly Foreign.',
  monthlyRevenueTarget: 500000,
  officeStartTime: '10:00',
  officeEndTime: '20:00',
  breakMinutes: 60,
  graceMinutes: 15,
  weeklyHoliday: 'FRIDAY',
  enabledCategories: ['ALL'],
  allowWalkInQueue: true,
  autoAssignRoundRobin: false,
  allowBranchDiscountOverride: true,
  requirePassportCustodyPhoto: true,
};

const inputCls =
  'h-10 rounded-xl border-slate-200 bg-white text-slate-900 placeholder:text-slate-400 focus-visible:ring-[#E2136E]';
const selectCls =
  'block h-10 w-full truncate rounded-xl border border-slate-200 bg-white px-3 py-0 leading-10 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#E2136E]';

function resolveCountryCode(countryName?: string): string {
  if (!countryName) return 'BD';
  const clean = countryName.trim().toLowerCase();
  const hit = COUNTRIES.find(
    (c) => c.name.toLowerCase() === clean || c.code.toLowerCase() === clean,
  );
  return hit?.code ?? 'BD';
}

function fmtBdt(amount?: number): string {
  const n = Number(amount ?? 0);
  return `৳${n.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
}

export default function OrganizationAndBranchPage() {
  const { locale } = useI18n();
  const isBn = locale === 'bn';

  const [activeTab, setActiveTab] = useState<'branches' | 'company' | 'structure'>('branches');
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [companies, setCompanies] = useState<CompanyRecord[]>([]);
  const [branches, setBranches] = useState<BranchRecord[]>([]);
  const [departments, setDepartments] = useState<DepartmentRecord[]>([]);
  const [designations, setDesignations] = useState<DesignationRecord[]>([]);
  const [employees, setEmployees] = useState<EmployeeOption[]>([]);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [typeFilter, setTypeFilter] = useState<string>('ALL');

  // Create / Edit Branch Modal
  const [branchModalOpen, setBranchModalOpen] = useState(false);
  const [editingBranch, setEditingBranch] = useState<BranchRecord | null>(null);
  const [bCode, setBCode] = useState('');
  const [bName, setBName] = useState('');
  const [bCountry, setBCountry] = useState('Bangladesh');
  const [bCity, setBCity] = useState('');
  const [bAddress, setBAddress] = useState('');
  const [bTimezoneMode, setBTimezoneMode] = useState('Asia/Dhaka');
  const [bCustomTimezone, setBCustomTimezone] = useState('');
  const [bInitTypeMode, setBInitTypeMode] = useState('Regional Branch');
  const [bInitCustomType, setBInitCustomType] = useState('');
  const [bIsActive, setBIsActive] = useState(true);

  // Branch Feature Customization Modal
  const [customizingBranch, setCustomizingBranch] = useState<BranchRecord | null>(null);
  const [customStep, setCustomStep] = useState<'identity' | 'shift' | 'features'>('identity');
  const [cfgForm, setCfgForm] = useState<BranchCustomization>(DEFAULT_CUSTOMIZATION);
  const [cfgTypeMode, setCfgTypeMode] = useState('Regional Branch');
  const [cfgCustomType, setCfgCustomType] = useState('');
  const [cfgManagerMode, setCfgManagerMode] = useState('');
  const [cfgCustomManager, setCfgCustomManager] = useState('');
  const [cfgHolidayMode, setCfgHolidayMode] = useState('FRIDAY');
  const [cfgCustomHoliday, setCfgCustomHoliday] = useState('');
  const [phoneIso, setPhoneIso] = useState('BD');
  const [waIso, setWaIso] = useState('BD');

  // Delete Confirmation Modal
  const [archivingBranch, setArchivingBranch] = useState<BranchRecord | null>(null);
  const [reassignBranchId, setReassignBranchId] = useState<string>('');
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [togglingBranchId, setTogglingBranchId] = useState<string | null>(null);

  // Company Form
  const [compBrandName, setCompBrandName] = useState('');
  const [compLegalName, setCompLegalName] = useState('');
  const [compCurrencyMode, setCompCurrencyMode] = useState('BDT');
  const [compCustomCurrency, setCompCustomCurrency] = useState('');
  const [compTaxNo, setCompTaxNo] = useState('');
  const [compInvPrefix, setCompInvPrefix] = useState('INV');
  const [compColor, setCompColor] = useState('#E2136E');

  // Departments & Designations Form
  const [deptNameMode, setDeptNameMode] = useState(DEPT_PRESETS[0]);
  const [deptCustomName, setDeptCustomName] = useState('');
  const [deptCode, setDeptCode] = useState('');
  const [editingDept, setEditingDept] = useState<DepartmentRecord | null>(null);

  const [desigTitleMode, setDesigTitleMode] = useState(DESIG_PRESETS[0]);
  const [desigCustomTitle, setDesigCustomTitle] = useState('');
  const [desigCode, setDesigCode] = useState('');
  const [desigLevel, setDesigLevel] = useState(2);
  const [editingDesig, setEditingDesig] = useState<DesignationRecord | null>(null);

  const notify = useCallback((type: 'ok' | 'err', text: string) => {
    setToast({ type, text });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3800);
    return () => clearTimeout(t);
  }, [toast]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [compRes, brRes, empRes] = await Promise.all([
        fetch(`${API_BASE}/organization/companies`, { credentials: 'include' }),
        fetch(`${API_BASE}/organization/branches`, { credentials: 'include' }),
        fetch(`${API_BASE}/employees`, { credentials: 'include' }),
      ]);

      let primaryCompanyId = '';
      if (compRes.ok) {
        const compList: CompanyRecord[] = await compRes.json();
        setCompanies(compList);
        if (compList[0]) {
          const c = compList[0];
          primaryCompanyId = c.id;
          setCompBrandName(c.brandName ?? '');
          setCompLegalName(c.legalName ?? '');
          if (CURRENCY_PRESETS.includes(c.baseCurrency)) {
            setCompCurrencyMode(c.baseCurrency);
            setCompCustomCurrency('');
          } else {
            setCompCurrencyMode('__CUSTOM__');
            setCompCustomCurrency(c.baseCurrency || 'BDT');
          }
          setCompTaxNo(c.taxRegistrationNo ?? '');
          setCompInvPrefix(c.invoicePrefix ?? 'INV');
          setCompColor(c.primaryColor || '#E2136E');
        }
      }

      if (brRes.ok) {
        setBranches(await brRes.json());
      }

      if (empRes.ok) {
        const empData = await empRes.json();
        if (Array.isArray(empData)) {
          setEmployees(
            empData.map((e: EmployeeOption) => ({
              id: e.id,
              employeeCode: e.employeeCode,
              fullName: e.fullName,
              position: e.position,
              branchId: e.branchId,
            })),
          );
        }
      }

      if (primaryCompanyId) {
        const [deptRes, desigRes] = await Promise.all([
          fetch(`${API_BASE}/organization/companies/${primaryCompanyId}/departments`, {
            credentials: 'include',
          }),
          fetch(`${API_BASE}/organization/companies/${primaryCompanyId}/designations`, {
            credentials: 'include',
          }),
        ]);
        if (deptRes.ok) setDepartments(await deptRes.json());
        if (desigRes.ok) setDesignations(await desigRes.json());
      }
    } catch {
      notify('err', 'Could not load organization & branch data.');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const activeCompany = companies[0] ?? null;

  // Derived KPIs & Filters
  const kpis = useMemo(() => {
    const activeBranches = branches.filter((b) => b.isActive).length;
    const totalStaff = branches.reduce((acc, b) => acc + (b.staffCount ?? 0), 0);
    const managedCount = branches.filter(
      (b) => b.customization?.managerName || b.customization?.managerEmployeeId,
    ).length;
    const totalRevenue = branches.reduce((acc, b) => acc + (b.revenue ?? 0), 0);
    const totalCases = branches.reduce((acc, b) => acc + (b.caseCount ?? 0), 0);
    const totalTarget = branches.reduce(
      (acc, b) => acc + (b.customization?.monthlyRevenueTarget ?? 500000),
      0,
    );
    const targetPct = totalTarget > 0 ? Math.min(999, Math.round((totalRevenue / totalTarget) * 100)) : 0;
    return {
      totalBranches: branches.length,
      activeBranches,
      totalStaff,
      managedCount,
      totalRevenue,
      totalCases,
      totalTarget,
      targetPct,
    };
  }, [branches]);

  const availableBranchTypes = useMemo(() => {
    const set = new Set<string>(BRANCH_TYPE_PRESETS);
    branches.forEach((b) => {
      if (b.customization?.branchType) set.add(b.customization.branchType);
    });
    return Array.from(set);
  }, [branches]);

  const filteredBranches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return branches.filter((b) => {
      if (statusFilter === 'ACTIVE' && !b.isActive) return false;
      if (statusFilter === 'INACTIVE' && b.isActive) return false;
      const bType = b.customization?.branchType ?? 'Regional Branch';
      if (typeFilter !== 'ALL' && bType !== typeFilter) return false;
      if (!q) return true;
      return (
        b.name.toLowerCase().includes(q) ||
        b.code.toLowerCase().includes(q) ||
        b.city.toLowerCase().includes(q) ||
        b.country.toLowerCase().includes(q) ||
        b.address.toLowerCase().includes(q) ||
        (b.customization?.managerName ?? '').toLowerCase().includes(q)
      );
    });
  }, [branches, searchQuery, statusFilter, typeFilter]);

  // Open Create / Edit Branch Modal
  const openCreateBranch = () => {
    setEditingBranch(null);
    setBCode('');
    setBName('');
    setBCountry('Bangladesh');
    setBCity('Dhaka');
    setBAddress('');
    setBTimezoneMode('Asia/Dhaka');
    setBCustomTimezone('');
    setBInitTypeMode('Regional Branch');
    setBInitCustomType('');
    setBIsActive(true);
    setBranchModalOpen(true);
  };

  const openEditBranch = (b: BranchRecord) => {
    setEditingBranch(b);
    setBCode(b.code);
    setBName(b.name);
    setBCountry(b.country || 'Bangladesh');
    setBCity(b.city || '');
    setBAddress(b.address || '');
    if (TIMEZONE_PRESETS.includes(b.timezone)) {
      setBTimezoneMode(b.timezone);
      setBCustomTimezone('');
    } else {
      setBTimezoneMode('__CUSTOM__');
      setBCustomTimezone(b.timezone || 'Asia/Dhaka');
    }
    const curType = b.customization?.branchType || 'Regional Branch';
    if (BRANCH_TYPE_PRESETS.includes(curType)) {
      setBInitTypeMode(curType);
      setBInitCustomType('');
    } else {
      setBInitTypeMode('__CUSTOM__');
      setBInitCustomType(curType);
    }
    setBIsActive(b.isActive);
    setBranchModalOpen(true);
  };

  const handleSaveBranchInfo = async () => {
    if (!activeCompany) {
      notify('err', 'No company record found.');
      return;
    }
    const finalTimezone =
      bTimezoneMode === '__CUSTOM__' ? bCustomTimezone.trim() || 'Asia/Dhaka' : bTimezoneMode;
    const finalBranchType =
      bInitTypeMode === '__CUSTOM__' ? bInitCustomType.trim() || 'Regional Branch' : bInitTypeMode;

    if (bCode.trim().length < 2 || bName.trim().length < 2 || bCity.trim().length < 2 || bAddress.trim().length < 4) {
      notify('err', 'Please fill Branch Code, Name, City, and full Address (min 4 characters).');
      return;
    }

    setSaving(true);
    try {
      if (editingBranch) {
        const res = await fetch(`${API_BASE}/organization/branches/${editingBranch.id}`, {
          method: 'PATCH',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            code: bCode.trim().toUpperCase(),
            name: bName.trim(),
            country: bCountry.trim(),
            city: bCity.trim(),
            address: bAddress.trim(),
            timezone: finalTimezone,
            isActive: bIsActive,
          }),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) {
          notify('err', body?.message || 'Failed to update branch.');
          return;
        }
        if (finalBranchType !== editingBranch.customization?.branchType) {
          await fetch(`${API_BASE}/organization/branches/${editingBranch.id}/customization`, {
            method: 'PUT',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ branchType: finalBranchType }),
          });
        }
        notify('ok', `Branch "${bName.trim()}" updated successfully.`);
      } else {
        const res = await fetch(`${API_BASE}/organization/branches`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            companyId: activeCompany.id,
            code: bCode.trim().toUpperCase(),
            name: bName.trim(),
            country: bCountry.trim(),
            city: bCity.trim(),
            address: bAddress.trim(),
            timezone: finalTimezone,
            customization: {
              branchType: finalBranchType,
              customInvoicePrefix: `FF-${bCode.trim().replace(/[^A-Z0-9]/gi, '').slice(0, 5).toUpperCase()}`,
            },
          }),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) {
          notify('err', body?.message || 'Failed to create branch.');
          return;
        }
        if (!bIsActive && body?.id) {
          await fetch(`${API_BASE}/organization/branches/${body.id}/status`, {
            method: 'PATCH',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ isActive: false }),
          });
        }
        notify('ok', `New branch "${bName.trim()}" created.`);
      }
      setBranchModalOpen(false);
      await loadAll();
    } finally {
      setSaving(false);
    }
  };

  const handleToggleBranchActive = async (b: BranchRecord) => {
    const nextState = !b.isActive;
    setTogglingBranchId(b.id);
    // Optimistic UI update for instant Apple-level switch response
    setBranches((prev) =>
      prev.map((item) => (item.id === b.id ? { ...item, isActive: nextState } : item)),
    );
    try {
      const res = await fetch(`${API_BASE}/organization/branches/${b.id}/status`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: nextState }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        // Rollback optimistic update on failure
        setBranches((prev) =>
          prev.map((item) => (item.id === b.id ? { ...item, isActive: b.isActive } : item)),
        );
        notify('err', body?.message || 'Could not update branch Active/Off status.');
        return;
      }
      notify(
        'ok',
        nextState
          ? `Branch "${b.name}" is now ACTIVE (ON).`
          : `Branch "${b.name}" is now TURNED OFF (hidden from active dropdowns).`,
      );
      await loadAll();
    } catch {
      setBranches((prev) =>
        prev.map((item) => (item.id === b.id ? { ...item, isActive: b.isActive } : item)),
      );
      notify('err', 'Network error while updating branch status.');
    } finally {
      setTogglingBranchId(null);
    }
  };

  const openDeleteBranchModal = (b: BranchRecord) => {
    setDeleteError(null);
    const others = branches.filter((item) => item.id !== b.id);
    const preferred = others.find((item) => item.isActive) ?? others[0];
    setReassignBranchId(preferred?.id ?? '');
    setArchivingBranch(b);
  };

  const handleArchiveBranch = async () => {
    if (!archivingBranch) return;
    setDeleteError(null);
    const others = branches.filter((item) => item.id !== archivingBranch.id);
    if (others.length === 0) {
      setDeleteError(
        'At least one branch must remain in the organization. Create another branch first before deleting this one.',
      );
      return;
    }

    setSaving(true);
    try {
      const qs = reassignBranchId
        ? `?reassignToBranchId=${encodeURIComponent(reassignBranchId)}`
        : '';
      const res = await fetch(`${API_BASE}/organization/branches/${archivingBranch.id}${qs}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg =
          typeof body?.message === 'string'
            ? body.message
            : Array.isArray(body?.message)
              ? body.message.join(', ')
              : 'Unable to delete branch.';
        setDeleteError(msg);
        notify('err', msg);
        return;
      }
      const movedCount = Number(body?.reassignedStaffCount ?? 0);
      const targetName = body?.targetBranchName ?? 'another branch';
      notify(
        'ok',
        movedCount > 0
          ? `Branch "${archivingBranch.name}" deleted (${movedCount} staff transferred to ${targetName}).`
          : `Branch "${archivingBranch.name}" deleted successfully.`,
      );
      setArchivingBranch(null);
      await loadAll();
    } catch {
      setDeleteError('Network error while deleting branch.');
    } finally {
      setSaving(false);
    }
  };

  // Open Branch Feature Customizer
  const openCustomizeModal = (b: BranchRecord) => {
    const c: BranchCustomization = {
      ...DEFAULT_CUSTOMIZATION,
      ...(b.customization ?? {}),
    };
    setCustomizingBranch(b);
    setCustomStep('identity');
    setCfgForm(c);

    if (BRANCH_TYPE_PRESETS.includes(c.branchType)) {
      setCfgTypeMode(c.branchType);
      setCfgCustomType('');
    } else {
      setCfgTypeMode('__CUSTOM__');
      setCfgCustomType(c.branchType);
    }

    if (c.managerEmployeeId) {
      setCfgManagerMode(c.managerEmployeeId);
      setCfgCustomManager('');
    } else if (c.managerName) {
      setCfgManagerMode('__CUSTOM__');
      setCfgCustomManager(c.managerName);
    } else {
      setCfgManagerMode('');
      setCfgCustomManager('');
    }

    if (HOLIDAY_PRESETS.includes(c.weeklyHoliday)) {
      setCfgHolidayMode(c.weeklyHoliday);
      setCfgCustomHoliday('');
    } else {
      setCfgHolidayMode('__CUSTOM__');
      setCfgCustomHoliday(c.weeklyHoliday);
    }

    setPhoneIso(resolveCountryCode(b.country));
    setWaIso(resolveCountryCode(b.country));
  };

  const toggleServiceSector = (code: string) => {
    setCfgForm((prev) => {
      const current = prev.enabledCategories.includes('ALL')
        ? SERVICE_SECTORS.map((s) => s.code)
        : prev.enabledCategories;
      const exists = current.includes(code);
      const next = exists ? current.filter((x) => x !== code) : [...current, code];
      if (next.length === 0) return { ...prev, enabledCategories: ['TOURIST_VISA'] };
      if (next.length === SERVICE_SECTORS.length) return { ...prev, enabledCategories: ['ALL'] };
      return { ...prev, enabledCategories: next };
    });
  };

  const handleSaveCustomization = async () => {
    if (!customizingBranch) return;
    const finalBranchType =
      cfgTypeMode === '__CUSTOM__' ? cfgCustomType.trim() || 'Regional Branch' : cfgTypeMode;
    const finalHoliday =
      cfgHolidayMode === '__CUSTOM__' ? cfgCustomHoliday.trim().toUpperCase() || 'FRIDAY' : cfgHolidayMode;

    let managerEmployeeId: string | null = null;
    let managerName: string | null = null;
    if (cfgManagerMode === '__CUSTOM__') {
      managerEmployeeId = null;
      managerName = cfgCustomManager.trim() || null;
    } else if (cfgManagerMode) {
      managerEmployeeId = cfgManagerMode;
      managerName = employees.find((e) => e.id === cfgManagerMode)?.fullName ?? null;
    }

    const payload: BranchCustomization = {
      ...cfgForm,
      branchType: finalBranchType,
      managerEmployeeId,
      managerName,
      weeklyHoliday: finalHoliday,
    };

    setSaving(true);
    try {
      const res = await fetch(
        `${API_BASE}/organization/branches/${customizingBranch.id}/customization`,
        {
          method: 'PUT',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        },
      );
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        notify('err', body?.message || 'Failed to save branch customization.');
        return;
      }
      notify('ok', `Feature customization saved for "${customizingBranch.name}".`);
      setCustomizingBranch(null);
      await loadAll();
    } finally {
      setSaving(false);
    }
  };

  // Company Profile Save
  const handleSaveCompany = async () => {
    if (!activeCompany) return;
    const finalCurrency =
      compCurrencyMode === '__CUSTOM__' ? compCustomCurrency.trim().toUpperCase() || 'BDT' : compCurrencyMode;
    if (compBrandName.trim().length < 2 || compLegalName.trim().length < 2) {
      notify('err', 'Brand Name and Legal Name are required.');
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`${API_BASE}/organization/companies/${activeCompany.id}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          brandName: compBrandName.trim(),
          legalName: compLegalName.trim(),
          baseCurrency: finalCurrency,
          taxRegistrationNo: compTaxNo.trim() || null,
          invoicePrefix: compInvPrefix.trim().toUpperCase() || 'INV',
          primaryColor: compColor.trim() || '#E2136E',
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        notify('err', body?.message || 'Failed to update company profile.');
        return;
      }
      notify('ok', 'Organization & Brand Profile updated.');
      await loadAll();
    } finally {
      setSaving(false);
    }
  };

  // Department CRUD
  const handleSaveDepartment = async () => {
    if (!activeCompany) return;
    const finalName = deptNameMode === '__CUSTOM__' ? deptCustomName.trim() : deptNameMode;
    const autoCode =
      deptCode.trim().toUpperCase() ||
      finalName
        .replace(/[^A-Za-z0-9 ]/g, '')
        .split(/\s+/)
        .map((w) => w.slice(0, 3))
        .join('-')
        .toUpperCase()
        .slice(0, 12);

    if (finalName.length < 2 || autoCode.length < 2) {
      notify('err', 'Please provide a valid Department Name and Code.');
      return;
    }

    setSaving(true);
    try {
      const url = editingDept
        ? `${API_BASE}/organization/departments/${editingDept.id}`
        : `${API_BASE}/organization/departments`;
      const res = await fetch(url, {
        method: editingDept ? 'PATCH' : 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          editingDept
            ? { name: finalName, code: autoCode }
            : { companyId: activeCompany.id, name: finalName, code: autoCode },
        ),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        notify('err', body?.message || 'Could not save department.');
        return;
      }
      notify('ok', editingDept ? 'Department updated.' : `Department "${finalName}" added.`);
      setEditingDept(null);
      setDeptCode('');
      setDeptCustomName('');
      await loadAll();
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteDepartment = async (d: DepartmentRecord) => {
    setSaving(true);
    try {
      const res = await fetch(`${API_BASE}/organization/departments/${d.id}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      if (!res.ok) {
        notify('err', 'Failed to archive department.');
        return;
      }
      notify('ok', `Department "${d.name}" archived.`);
      await loadAll();
    } finally {
      setSaving(false);
    }
  };

  // Designation CRUD
  const handleSaveDesignation = async () => {
    if (!activeCompany) return;
    const finalTitle = desigTitleMode === '__CUSTOM__' ? desigCustomTitle.trim() : desigTitleMode;
    const autoCode =
      desigCode.trim().toUpperCase() ||
      finalTitle
        .replace(/[^A-Za-z0-9 ]/g, '')
        .split(/\s+/)
        .map((w) => w.slice(0, 3))
        .join('-')
        .toUpperCase()
        .slice(0, 12);

    if (finalTitle.length < 2 || autoCode.length < 2) {
      notify('err', 'Please provide a valid Designation Title and Code.');
      return;
    }

    setSaving(true);
    try {
      const url = editingDesig
        ? `${API_BASE}/organization/designations/${editingDesig.id}`
        : `${API_BASE}/organization/designations`;
      const res = await fetch(url, {
        method: editingDesig ? 'PATCH' : 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          editingDesig
            ? { title: finalTitle, code: autoCode, level: desigLevel }
            : { companyId: activeCompany.id, title: finalTitle, code: autoCode, level: desigLevel },
        ),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        notify('err', body?.message || 'Could not save designation.');
        return;
      }
      notify('ok', editingDesig ? 'Designation updated.' : `Designation "${finalTitle}" added.`);
      setEditingDesig(null);
      setDesigCode('');
      setDesigCustomTitle('');
      await loadAll();
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteDesignation = async (d: DesignationRecord) => {
    setSaving(true);
    try {
      const res = await fetch(`${API_BASE}/organization/designations/${d.id}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      if (!res.ok) {
        notify('err', 'Failed to archive designation.');
        return;
      }
      notify('ok', `Designation "${d.title}" archived.`);
      await loadAll();
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppShell title="Branch & Organization Management">
      <div className="space-y-6 pb-10">
        {/* Top Executive Action Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white px-5 py-4 shadow-sm">
          <div>
            <h1 className="text-lg font-extrabold tracking-tight text-slate-900">
              {isBn ? 'শাখা ও প্রতিষ্ঠান ব্যবস্থাপনা' : 'Branch & Organization Management'}
            </h1>
            <p className="text-xs text-slate-500">
              {isBn
                ? 'সকল শাখা, ম্যানেজার, শিফট পলিসি, সার্ভিস সেক্টর ও অটোমেশন ফিচার কাস্টমাইজ করুন।'
                : 'Centralized multi-branch operations, shift policies, service sector controls & corporate branding.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void loadAll()}
              className="h-9 rounded-xl border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              {isBn ? 'রিফ্রেশ' : 'Refresh'}
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={openCreateBranch}
              className="h-9 rounded-xl bg-[#E2136E] px-4 text-xs font-bold text-white shadow-sm hover:bg-[#c81061]"
            >
              <Plus className="mr-1.5 h-3.5 w-3.5" />
              {isBn ? 'নতুন শাখা যুক্ত করুন' : 'Add New Branch'}
            </Button>
          </div>
        </div>
        {/* Toast Banner */}
        {toast && (
          <div
            className={`flex items-center justify-between rounded-2xl border px-4 py-3 text-xs font-semibold shadow-sm transition ${
              toast.type === 'ok'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-rose-200 bg-rose-50 text-rose-800'
            }`}
          >
            <span className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              {toast.text}
            </span>
            <button type="button" onClick={() => setToast(null)} className="opacity-70 hover:opacity-100">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Executive KPI Cards */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500">
                {isBn ? 'মোট ও সক্রিয় শাখা' : 'Total & Active Branches'}
              </span>
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#E2136E]/10 text-[#E2136E]">
                <Building2 className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-3 flex flex-wrap items-baseline gap-2">
              <p className="text-2xl font-extrabold tracking-tight text-slate-900">{kpis.totalBranches}</p>
              <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                {kpis.activeBranches} {isBn ? 'সক্রিয় (ON)' : 'Active'}
              </span>
              {kpis.totalBranches - kpis.activeBranches > 0 && (
                <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-700">
                  {kpis.totalBranches - kpis.activeBranches} {isBn ? 'বন্ধ (OFF)' : 'Off'}
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {activeCompany?.brandName || 'Fly Foreign'} Network
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500">
                {isBn ? 'শাখাভিত্তিক কর্মী ও ম্যানেজার' : 'Branch Staff & Managers'}
              </span>
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                <Users className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-3 flex items-baseline gap-2.5">
              <p className="text-2xl font-extrabold tracking-tight text-slate-900">{kpis.totalStaff}</p>
              <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold text-blue-700">
                {kpis.managedCount}/{kpis.totalBranches} {isBn ? 'ম্যানেজার নিযুক্ত' : 'Managed'}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {isBn ? 'সক্রিয় কর্মী প্রোফাইল সংযুক্ত' : 'Assigned active team members'}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500">
                {isBn ? 'শাখার মোট আয় ও লক্ষ্যমাত্রা' : 'Branch Revenue vs Target'}
              </span>
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                <TrendingUp className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-3 flex items-baseline gap-2">
              <p className="text-2xl font-extrabold tracking-tight text-slate-900">
                {fmtBdt(kpis.totalRevenue)}
              </p>
              <span className="rounded-full bg-[#E2136E]/10 px-2 py-0.5 text-[11px] font-bold text-[#E2136E]">
                {kpis.targetPct}%
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {kpis.totalCases} {isBn ? 'টি সার্ভিস ফাইল' : 'Service Files'} • Target {fmtBdt(kpis.totalTarget)}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500">
                {isBn ? 'ডিপার্টমেন্ট ও পদবি কাঠামো' : 'Departments & Designations'}
              </span>
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-50 text-violet-600">
                <Briefcase className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-3 flex items-baseline gap-2.5">
              <p className="text-2xl font-extrabold tracking-tight text-slate-900">
                {departments.length} / {designations.length}
              </p>
              <span className="rounded-full bg-violet-50 px-2.5 py-0.5 text-[11px] font-bold text-violet-700">
                {activeCompany?.baseCurrency || 'BDT'}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {departments.length} {isBn ? 'ডিপার্টমেন্ট' : 'Depts'} • {designations.length}{' '}
              {isBn ? 'পদবি' : 'Roles'}
            </p>
          </div>
        </div>

        {/* Apple-Level Segmented Navigation */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-2 shadow-sm">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              {
                id: 'branches' as const,
                icon: Building2,
                label: isBn ? 'শাখা ও ফিচার কাস্টমাইজেশন' : 'Branches & Feature Customization',
                badge: branches.length,
              },
              {
                id: 'company' as const,
                icon: Palette,
                label: isBn ? 'প্রতিষ্ঠান ও ব্র্যান্ড প্রোফাইল' : 'Organization & Brand Profile',
              },
              {
                id: 'structure' as const,
                icon: Award,
                label: isBn ? 'ডিপার্টমেন্ট ও পদবি' : 'Departments & Designations',
                badge: departments.length + designations.length,
              },
            ].map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
                    active
                      ? 'bg-[#E2136E] text-white shadow-sm'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{item.label}</span>
                  {item.badge !== undefined && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${
                        active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {activeTab === 'branches' && (
            <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                  viewMode === 'grid' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                {isBn ? 'কার্ড' : 'Cards'}
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                  viewMode === 'table' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
                }`}
              >
                <List className="h-3.5 w-3.5" />
                {isBn ? 'টেবিল' : 'Table'}
              </button>
            </div>
          )}
        </div>

        {/* ===================================================================== */}
        {/* TAB 1: BRANCHES & FEATURE CUSTOMIZATION */}
        {/* ===================================================================== */}
        {activeTab === 'branches' && (
          <div className="space-y-4">
            {/* Search & Filters Bar */}
            <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm md:grid-cols-12">
              <div className="relative md:col-span-6">
                <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={
                    isBn
                      ? 'শাখার নাম, কোড, শহর, ঠিকানা বা ম্যানেজার খুঁজুন...'
                      : 'Search branch name, code, city, address, or manager...'
                  }
                  className={`${inputCls} pl-10`}
                />
              </div>
              <div className="md:col-span-3">
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'ACTIVE' | 'INACTIVE')}
                  className={selectCls}
                >
                  <option value="ALL">
                    {isBn ? `সকল শাখা (${branches.length})` : `All Branches (${branches.length})`}
                  </option>
                  <option value="ACTIVE">
                    {isBn ? `সক্রিয় • ON (${kpis.activeBranches})` : `Active • ON (${kpis.activeBranches})`}
                  </option>
                  <option value="INACTIVE">
                    {isBn
                      ? `বন্ধ • OFF (${kpis.totalBranches - kpis.activeBranches})`
                      : `Turned Off • OFF (${kpis.totalBranches - kpis.activeBranches})`}
                  </option>
                </select>
              </div>
              <div className="md:col-span-3">
                <select
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value)}
                  className={selectCls}
                >
                  <option value="ALL">{isBn ? 'সকল শাখার ধরন' : 'All Branch Types'}</option>
                  {availableBranchTypes.map((bt) => (
                    <option key={bt} value={bt}>
                      {bt}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Cards Grid View */}
            {viewMode === 'grid' ? (
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                {filteredBranches.map((b) => {
                  const cfg = { ...DEFAULT_CUSTOMIZATION, ...(b.customization ?? {}) };
                  const target = Math.max(1, cfg.monthlyRevenueTarget || 500000);
                  const rev = b.revenue ?? 0;
                  const pct = Math.min(100, Math.round((rev / target) * 100));
                  const sectorCount = cfg.enabledCategories.includes('ALL')
                    ? SERVICE_SECTORS.length
                    : cfg.enabledCategories.length;

                  return (
                    <div
                      key={b.id}
                      className={`group flex flex-col justify-between rounded-2xl border p-5 shadow-sm transition ${
                        b.isActive
                          ? 'border-slate-200/90 bg-white hover:border-[#E2136E]/40 hover:shadow-md'
                          : 'border-amber-200/80 bg-slate-50/75 opacity-95'
                      }`}
                    >
                      <div className="space-y-4">
                        {/* Card Top Header */}
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="flex items-start gap-3">
                            <div
                              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${
                                b.isActive
                                  ? 'bg-[#E2136E]/10 text-[#E2136E]'
                                  : 'bg-slate-200 text-slate-500'
                              }`}
                            >
                              <Building2 className="h-5 w-5" />
                            </div>
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <h3
                                  className={`text-base font-extrabold ${
                                    b.isActive ? 'text-slate-900' : 'text-slate-600'
                                  }`}
                                >
                                  {b.name}
                                </h3>
                                <span className="rounded-lg bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-bold text-slate-700">
                                  {b.code}
                                </span>
                              </div>
                              <div className="mt-1 flex flex-wrap items-center gap-2">
                                <span className="inline-flex items-center gap-1 rounded-full bg-[#E2136E]/10 px-2.5 py-0.5 text-[11px] font-bold text-[#E2136E]">
                                  {cfg.branchType}
                                </span>
                                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600">
                                  <CountryFlag code={resolveCountryCode(b.country)} />
                                  {b.city}, {b.country}
                                </span>
                              </div>
                            </div>
                          </div>

                          {/* Apple-Style Active / Off Power Switch */}
                          <button
                            type="button"
                            role="switch"
                            aria-checked={b.isActive}
                            disabled={togglingBranchId === b.id}
                            onClick={() => void handleToggleBranchActive(b)}
                            title={b.isActive ? 'Click to Turn Branch OFF' : 'Click to Turn Branch ACTIVE'}
                            className={`inline-flex items-center gap-2.5 rounded-full border px-3 py-1.5 text-xs font-extrabold transition ${
                              b.isActive
                                ? 'border-emerald-200 bg-emerald-50/90 text-emerald-800 hover:bg-emerald-100'
                                : 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                            }`}
                          >
                            <span>
                              {b.isActive
                                ? isBn
                                  ? 'সক্রিয় • ON'
                                  : 'Active • ON'
                                : isBn
                                  ? 'বন্ধ • OFF'
                                  : 'Branch OFF'}
                            </span>
                            <span
                              className={`inline-flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                                b.isActive ? 'bg-emerald-500' : 'bg-slate-400'
                              }`}
                            >
                              <span
                                className={`h-4 w-4 rounded-full bg-white shadow transition-transform ${
                                  b.isActive ? 'translate-x-4' : 'translate-x-0'
                                }`}
                              />
                            </span>
                          </button>
                        </div>

                        {!b.isActive && (
                          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/90 px-3.5 py-2 text-[11px] font-semibold text-amber-900">
                            <span>
                              {isBn
                                ? 'এই শাখাটি বর্তমানে OFF আছে — নতুন রেজিস্ট্রেশন ও অনবোর্ডিং ড্রপডাউনে লুকানো থাকবে।'
                                : 'Branch is Turned OFF — hidden from new customer, onboarding & active branch dropdowns.'}
                            </span>
                            <button
                              type="button"
                              onClick={() => void handleToggleBranchActive(b)}
                              className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[10px] font-extrabold text-white hover:bg-emerald-700"
                            >
                              {isBn ? 'চালু করুন (ON)' : 'Turn ON'}
                            </button>
                          </div>
                        )}

                        {/* Address & Contact Line */}
                        <div className="rounded-xl border border-slate-100 bg-slate-50/70 px-3.5 py-2.5 text-xs text-slate-600">
                          <div className="flex items-start gap-2">
                            <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                            <span className="font-medium text-slate-700">{b.address}</span>
                          </div>
                          {(cfg.contactPhone || cfg.contactEmail) && (
                            <div className="mt-1.5 flex flex-wrap items-center gap-4 pl-5 text-[11px] text-slate-500">
                              {cfg.contactPhone && (
                                <span className="inline-flex items-center gap-1">
                                  <Phone className="h-3 w-3 text-[#E2136E]" />
                                  {cfg.contactPhone}
                                </span>
                              )}
                              {cfg.contactEmail && (
                                <span className="inline-flex items-center gap-1">
                                  <Mail className="h-3 w-3 text-[#E2136E]" />
                                  {cfg.contactEmail}
                                </span>
                              )}
                            </div>
                          )}
                        </div>

                        {/* Operational Metrics Strip */}
                        <div className="grid grid-cols-3 gap-2.5">
                          <div className="rounded-xl border border-slate-100 bg-white p-2.5 text-center">
                            <p className="text-[11px] font-medium text-slate-500">
                              {isBn ? 'কর্মী সংখ্যা' : 'Assigned Staff'}
                            </p>
                            <p className="mt-0.5 text-sm font-extrabold text-slate-900">
                              {b.staffCount ?? 0}
                            </p>
                          </div>
                          <div className="rounded-xl border border-slate-100 bg-white p-2.5 text-center">
                            <p className="text-[11px] font-medium text-slate-500">
                              {isBn ? 'সার্ভিস ফাইল' : 'Service Files'}
                            </p>
                            <p className="mt-0.5 text-sm font-extrabold text-slate-900">
                              {b.caseCount ?? 0}
                            </p>
                          </div>
                          <div className="rounded-xl border border-slate-100 bg-white p-2.5 text-center">
                            <p className="text-[11px] font-medium text-slate-500">
                              {isBn ? 'মোট বিক্রয়' : 'Total Revenue'}
                            </p>
                            <p className="mt-0.5 text-sm font-extrabold text-emerald-700">
                              {fmtBdt(rev)}
                            </p>
                          </div>
                        </div>

                        {/* Monthly Revenue Target Progress Bar */}
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="flex items-center gap-1 font-semibold text-slate-600">
                              <Target className="h-3.5 w-3.5 text-[#E2136E]" />
                              {isBn ? 'মাসিক লক্ষ্যমাত্রা' : 'Monthly Target'}: {fmtBdt(target)}
                            </span>
                            <span className="font-bold text-slate-800">{pct}%</span>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-[#E2136E] to-pink-500 transition-all"
                              style={{ width: `${Math.max(4, pct)}%` }}
                            />
                          </div>
                        </div>

                        {/* Customized Feature Pills */}
                        <div className="flex flex-wrap gap-1.5">
                          <span className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700">
                            <UserCheck className="h-3 w-3 text-[#E2136E]" />
                            {cfg.managerName || (isBn ? 'ম্যানেজার নির্ধারিত নয়' : 'No Manager Set')}
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700">
                            <Clock className="h-3 w-3 text-blue-600" />
                            {cfg.officeStartTime}–{cfg.officeEndTime} • Off: {cfg.weeklyHoliday}
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700">
                            <Globe className="h-3 w-3 text-emerald-600" />
                            {sectorCount === SERVICE_SECTORS.length
                              ? isBn
                                ? 'সকল ১১টি সার্ভিস চালু'
                                : 'All 11 Sectors Enabled'
                              : `${sectorCount} Sectors Enabled`}
                          </span>
                          {cfg.customInvoicePrefix && (
                            <span className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-[11px] font-bold text-slate-700">
                              INV: {cfg.customInvoicePrefix}
                            </span>
                          )}
                          {cfg.allowWalkInQueue && (
                            <span className="rounded-lg bg-emerald-50 px-2 py-1 text-[10px] font-bold text-emerald-700">
                              Walk-In Queue
                            </span>
                          )}
                          {cfg.autoAssignRoundRobin && (
                            <span className="rounded-lg bg-violet-50 px-2 py-1 text-[10px] font-bold text-violet-700">
                              Auto Round-Robin
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Card Actions Footer */}
                      <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4">
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => openCustomizeModal(b)}
                          className="h-9 flex-1 rounded-xl bg-[#E2136E] px-3.5 text-xs font-bold text-white shadow-sm hover:bg-[#c81061]"
                        >
                          <Sliders className="mr-1.5 h-3.5 w-3.5" />
                          {isBn ? 'ফিচার কাস্টমাইজ করুন' : 'Customize Features'}
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => openEditBranch(b)}
                          className="h-9 rounded-xl border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          <Edit3 className="mr-1.5 h-3.5 w-3.5" />
                          {isBn ? 'এডিট' : 'Edit'}
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => openDeleteBranchModal(b)}
                          className="h-9 rounded-xl border-rose-200 bg-rose-50/50 px-3 text-xs font-bold text-rose-600 hover:border-rose-300 hover:bg-rose-100"
                          title="Delete Branch"
                        >
                          <Trash2 className="mr-1 h-3.5 w-3.5" />
                          {isBn ? 'ডিলিট' : 'Delete'}
                        </Button>
                      </div>
                    </div>
                  );
                })}

                {!loading && filteredBranches.length === 0 && (
                  <div className="col-span-full rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
                    <Building2 className="mx-auto h-8 w-8 text-slate-400" />
                    <p className="mt-2 text-sm font-bold text-slate-800">
                      {isBn ? 'কোনো শাখা পাওয়া যায়নি' : 'No matching branches found'}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      {isBn
                        ? 'ফিল্টার পরিবর্তন করুন অথবা নতুন শাখা তৈরি করুন।'
                        : 'Try clearing your search filters or add a new branch.'}
                    </p>
                  </div>
                )}
              </div>
            ) : (
              /* Table View */
              <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
                <table className="w-full min-w-[820px] text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Branch & Code</th>
                      <th className="px-4 py-3">Type & Location</th>
                      <th className="px-4 py-3">Manager & Shift</th>
                      <th className="px-4 py-3 text-right">Staff / Files</th>
                      <th className="px-4 py-3 text-right">Revenue / Target</th>
                      <th className="px-4 py-3 text-center">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredBranches.map((b) => {
                      const cfg = { ...DEFAULT_CUSTOMIZATION, ...(b.customization ?? {}) };
                      return (
                        <tr key={b.id} className="hover:bg-slate-50/60">
                          <td className="px-4 py-3.5">
                            <p className="font-bold text-slate-900">{b.name}</p>
                            <p className="font-mono text-[11px] text-slate-500">
                              {b.code} • INV: {cfg.customInvoicePrefix || 'INV'}
                            </p>
                          </td>
                          <td className="px-4 py-3.5">
                            <span className="inline-block rounded-full bg-[#E2136E]/10 px-2 py-0.5 text-[10px] font-bold text-[#E2136E]">
                              {cfg.branchType}
                            </span>
                            <p className="mt-1 text-slate-600">
                              {b.city}, {b.country}
                            </p>
                          </td>
                          <td className="px-4 py-3.5">
                            <p className="font-semibold text-slate-800">
                              {cfg.managerName || 'Unassigned'}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {cfg.officeStartTime}–{cfg.officeEndTime} ({cfg.weeklyHoliday})
                            </p>
                          </td>
                          <td className="px-4 py-3.5 text-right font-semibold text-slate-800">
                            {b.staffCount ?? 0} staff • {b.caseCount ?? 0} files
                          </td>
                          <td className="px-4 py-3.5 text-right">
                            <p className="font-bold text-emerald-700">{fmtBdt(b.revenue)}</p>
                            <p className="text-[11px] text-slate-400">
                              of {fmtBdt(cfg.monthlyRevenueTarget)}
                            </p>
                          </td>
                          <td className="px-4 py-3.5 text-center">
                            <button
                              type="button"
                              role="switch"
                              aria-checked={b.isActive}
                              disabled={togglingBranchId === b.id}
                              onClick={() => void handleToggleBranchActive(b)}
                              className={`inline-flex items-center gap-2 rounded-full border px-2.5 py-1 text-[11px] font-extrabold transition ${
                                b.isActive
                                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                  : 'border-amber-300 bg-amber-50 text-amber-800'
                              }`}
                            >
                              <span>{b.isActive ? 'ON' : 'OFF'}</span>
                              <span
                                className={`inline-flex h-4 w-7 items-center rounded-full p-0.5 ${
                                  b.isActive ? 'bg-emerald-500' : 'bg-slate-400'
                                }`}
                              >
                                <span
                                  className={`h-3 w-3 rounded-full bg-white transition-transform ${
                                    b.isActive ? 'translate-x-3' : 'translate-x-0'
                                  }`}
                                />
                              </span>
                            </button>
                          </td>
                          <td className="px-4 py-3.5 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <Button
                                type="button"
                                size="sm"
                                onClick={() => openCustomizeModal(b)}
                                className="h-8 rounded-lg bg-[#E2136E] px-2.5 text-[11px] font-bold text-white hover:bg-[#c81061]"
                              >
                                Customize
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => openEditBranch(b)}
                                className="h-8 rounded-lg border-slate-200 px-2.5 text-[11px]"
                              >
                                Edit
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => openDeleteBranchModal(b)}
                                className="h-8 rounded-lg border-rose-200 bg-rose-50/50 px-2.5 text-[11px] font-bold text-rose-600 hover:bg-rose-100"
                              >
                                Delete
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* ===================================================================== */}
        {/* TAB 2: ORGANIZATION & BRAND PROFILE */}
        {/* ===================================================================== */}
        {activeTab === 'company' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-8">
              <div>
                <h2 className="text-base font-extrabold text-slate-900">
                  {isBn ? 'প্রতিষ্ঠান ও ব্র্যান্ড কনফিগারেশন' : 'Organization & Brand Identity'}
                </h2>
                <p className="text-xs text-slate-500">
                  {isBn
                    ? 'কোম্পানির আইনি নাম, ডিফল্ট কারেন্সি, ট্যাক্স নম্বর এবং ইনভয়েস প্রিফিক্স কাস্টমাইজ করুন।'
                    : 'Customize corporate legal name, default base currency, tax registration, and global invoice branding.'}
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-slate-700">Brand Name</Label>
                  <Input
                    value={compBrandName}
                    onChange={(e) => setCompBrandName(e.target.value)}
                    placeholder="Fly Foreign"
                    className={inputCls}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-slate-700">Legal Registered Name</Label>
                  <Input
                    value={compLegalName}
                    onChange={(e) => setCompLegalName(e.target.value)}
                    placeholder="Fly Foreign Travel & Consultancy Ltd."
                    className={inputCls}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-slate-700">Base Accounting Currency</Label>
                  <select
                    value={compCurrencyMode}
                    onChange={(e) => setCompCurrencyMode(e.target.value)}
                    className={selectCls}
                  >
                    {CURRENCY_PRESETS.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                    <option value="__CUSTOM__">+ Custom Currency Code...</option>
                  </select>
                  {compCurrencyMode === '__CUSTOM__' && (
                    <Input
                      value={compCustomCurrency}
                      onChange={(e) => setCompCustomCurrency(e.target.value)}
                      placeholder="Enter custom 3-letter currency (e.g. CAD, AUD)"
                      className="mt-1.5 h-10 rounded-xl border-[#E2136E]/40 bg-pink-50/30 text-sm focus-visible:ring-[#E2136E]"
                    />
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-slate-700">
                    Trade License / Tax Registration No.
                  </Label>
                  <Input
                    value={compTaxNo}
                    onChange={(e) => setCompTaxNo(e.target.value)}
                    placeholder="TRAD/DNCC/..."
                    className={inputCls}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-slate-700">Global Default Invoice Prefix</Label>
                  <Input
                    value={compInvPrefix}
                    onChange={(e) => setCompInvPrefix(e.target.value.toUpperCase())}
                    placeholder="FF-INV"
                    className={inputCls}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-slate-700">Brand Accent Color</Label>
                  <div className="flex items-center gap-2">
                    {['#E2136E', '#0F172A', '#2563EB', '#059669', '#7C3AED'].map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => setCompColor(hex)}
                        className={`h-8 w-8 rounded-full border-2 transition ${
                          compColor.toUpperCase() === hex
                            ? 'scale-110 border-slate-900 ring-2 ring-slate-300'
                            : 'border-white shadow'
                        }`}
                        style={{ backgroundColor: hex }}
                        title={hex}
                      />
                    ))}
                    <Input
                      value={compColor}
                      onChange={(e) => setCompColor(e.target.value)}
                      placeholder="#E2136E"
                      className={`${inputCls} ml-1 w-28 font-mono text-xs`}
                    />
                  </div>
                </div>
              </div>

              <div className="flex justify-end pt-3">
                <Button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveCompany()}
                  className="rounded-xl bg-[#E2136E] px-6 text-xs font-bold text-white shadow-sm hover:bg-[#c81061]"
                >
                  <ShieldCheck className="mr-1.5 h-4 w-4" />
                  {saving ? 'Saving...' : isBn ? 'প্রোফাইল সংরক্ষণ করুন' : 'Save Organization Profile'}
                </Button>
              </div>
            </div>

            {/* Live Brand Card Preview */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-4">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Live Corporate Preview
              </p>
              <div
                className="mt-3 rounded-2xl p-5 text-white shadow-md"
                style={{
                  background: `linear-gradient(135deg, ${compColor || '#E2136E'} 0%, #0f172a 100%)`,
                }}
              >
                <span className="inline-block rounded-full bg-white/20 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider">
                  {activeCompany?.code || 'FF-HQ'}
                </span>
                <h3 className="mt-3 text-xl font-extrabold">{compBrandName || 'Fly Foreign'}</h3>
                <p className="mt-0.5 text-xs text-white/80">
                  {compLegalName || 'Fly Foreign Enterprise'}
                </p>
                <div className="mt-5 grid grid-cols-2 gap-2 border-t border-white/15 pt-3 text-xs">
                  <div>
                    <p className="text-[10px] text-white/60">Base Currency</p>
                    <p className="font-bold">
                      {compCurrencyMode === '__CUSTOM__'
                        ? compCustomCurrency || 'BDT'
                        : compCurrencyMode}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-white/60">Invoice Sample</p>
                    <p className="font-mono font-bold">{compInvPrefix || 'INV'}-2026-001</p>
                  </div>
                </div>
              </div>
              <div className="mt-4 space-y-2 text-xs text-slate-600">
                <p className="flex items-center justify-between">
                  <span>Active Branches:</span>
                  <span className="font-bold text-slate-900">{kpis.activeBranches}</span>
                </p>
                <p className="flex items-center justify-between">
                  <span>Departments:</span>
                  <span className="font-bold text-slate-900">{departments.length}</span>
                </p>
                <p className="flex items-center justify-between">
                  <span>Designations:</span>
                  <span className="font-bold text-slate-900">{designations.length}</span>
                </p>
              </div>
            </div>
          </div>
        )}

        {/* ===================================================================== */}
        {/* TAB 3: DEPARTMENTS & DESIGNATIONS */}
        {/* ===================================================================== */}
        {activeTab === 'structure' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Departments Column */}
            <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900">
                    {isBn ? 'ডিপার্টমেন্টসমূহ' : 'Departments'} ({departments.length})
                  </h3>
                  <p className="text-xs text-slate-500">
                    Create preset or custom business departments for branches & HR.
                  </p>
                </div>
              </div>

              <div className="space-y-2.5 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5">
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
                  <div className="sm:col-span-7">
                    <Label className="text-[11px] font-bold text-slate-600">Department Name</Label>
                    <select
                      value={deptNameMode}
                      onChange={(e) => setDeptNameMode(e.target.value)}
                      className={`${selectCls} mt-1`}
                    >
                      {DEPT_PRESETS.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                      <option value="__CUSTOM__">+ Custom Department Name...</option>
                    </select>
                  </div>
                  <div className="sm:col-span-5">
                    <Label className="text-[11px] font-bold text-slate-600">Short Code</Label>
                    <Input
                      value={deptCode}
                      onChange={(e) => setDeptCode(e.target.value.toUpperCase())}
                      placeholder="Auto / VISA-OPS"
                      className={`${inputCls} mt-1 font-mono text-xs`}
                    />
                  </div>
                </div>
                {deptNameMode === '__CUSTOM__' && (
                  <Input
                    value={deptCustomName}
                    onChange={(e) => setDeptCustomName(e.target.value)}
                    placeholder="Type custom department name..."
                    className="h-10 rounded-xl border-[#E2136E]/40 bg-white text-sm focus-visible:ring-[#E2136E]"
                  />
                )}
                <div className="flex items-center justify-end gap-2">
                  {editingDept && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setEditingDept(null);
                        setDeptCode('');
                        setDeptCustomName('');
                      }}
                      className="h-8 rounded-lg text-xs"
                    >
                      Cancel
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    disabled={saving}
                    onClick={() => void handleSaveDepartment()}
                    className="h-8 rounded-lg bg-[#E2136E] px-3.5 text-xs font-bold text-white hover:bg-[#c81061]"
                  >
                    <Plus className="mr-1 h-3.5 w-3.5" />
                    {editingDept ? 'Update Department' : 'Add Department'}
                  </Button>
                </div>
              </div>

              <div className="max-h-96 space-y-2 overflow-y-auto pr-1">
                {departments.map((d) => (
                  <div
                    key={d.id}
                    className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-white px-3.5 py-2.5"
                  >
                    <div>
                      <p className="text-xs font-bold text-slate-900">{d.name}</p>
                      <p className="font-mono text-[11px] text-slate-400">{d.code}</p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingDept(d);
                          setDeptCode(d.code);
                          if (DEPT_PRESETS.includes(d.name)) {
                            setDeptNameMode(d.name);
                            setDeptCustomName('');
                          } else {
                            setDeptNameMode('__CUSTOM__');
                            setDeptCustomName(d.name);
                          }
                        }}
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                        title="Edit Department"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteDepartment(d)}
                        className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50"
                        title="Archive Department"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
                {departments.length === 0 && (
                  <p className="py-6 text-center text-xs text-slate-400">
                    No departments added yet.
                  </p>
                )}
              </div>
            </div>

            {/* Designations Column */}
            <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  {isBn ? 'পদবি ও লেভেলসমূহ' : 'Designations & Role Hierarchy'} ({designations.length})
                </h3>
                <p className="text-xs text-slate-500">
                  Define job titles and hierarchy levels (Level 1–6) with custom title support.
                </p>
              </div>

              <div className="space-y-2.5 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5">
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
                  <div className="sm:col-span-6">
                    <Label className="text-[11px] font-bold text-slate-600">Designation Title</Label>
                    <select
                      value={desigTitleMode}
                      onChange={(e) => setDesigTitleMode(e.target.value)}
                      className={`${selectCls} mt-1`}
                    >
                      {DESIG_PRESETS.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                      <option value="__CUSTOM__">+ Custom Designation Title...</option>
                    </select>
                  </div>
                  <div className="sm:col-span-3">
                    <Label className="text-[11px] font-bold text-slate-600">Code</Label>
                    <Input
                      value={desigCode}
                      onChange={(e) => setDesigCode(e.target.value.toUpperCase())}
                      placeholder="Auto"
                      className={`${inputCls} mt-1 font-mono text-xs`}
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <Label className="text-[11px] font-bold text-slate-600">Level</Label>
                    <select
                      value={desigLevel}
                      onChange={(e) => setDesigLevel(Number(e.target.value))}
                      className={`${selectCls} mt-1`}
                    >
                      {[1, 2, 3, 4, 5, 6].map((lv) => (
                        <option key={lv} value={lv}>
                          Level {lv}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                {desigTitleMode === '__CUSTOM__' && (
                  <Input
                    value={desigCustomTitle}
                    onChange={(e) => setDesigCustomTitle(e.target.value)}
                    placeholder="Type custom designation / job title..."
                    className="h-10 rounded-xl border-[#E2136E]/40 bg-white text-sm focus-visible:ring-[#E2136E]"
                  />
                )}
                <div className="flex items-center justify-end gap-2">
                  {editingDesig && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setEditingDesig(null);
                        setDesigCode('');
                        setDesigCustomTitle('');
                      }}
                      className="h-8 rounded-lg text-xs"
                    >
                      Cancel
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    disabled={saving}
                    onClick={() => void handleSaveDesignation()}
                    className="h-8 rounded-lg bg-[#E2136E] px-3.5 text-xs font-bold text-white hover:bg-[#c81061]"
                  >
                    <Plus className="mr-1 h-3.5 w-3.5" />
                    {editingDesig ? 'Update Designation' : 'Add Designation'}
                  </Button>
                </div>
              </div>

              <div className="max-h-96 space-y-2 overflow-y-auto pr-1">
                {designations.map((d) => (
                  <div
                    key={d.id}
                    className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-white px-3.5 py-2.5"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="rounded-lg bg-[#E2136E]/10 px-2 py-0.5 text-[10px] font-extrabold text-[#E2136E]">
                        L{d.level}
                      </span>
                      <div>
                        <p className="text-xs font-bold text-slate-900">{d.title}</p>
                        <p className="font-mono text-[11px] text-slate-400">{d.code}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingDesig(d);
                          setDesigCode(d.code);
                          setDesigLevel(d.level);
                          if (DESIG_PRESETS.includes(d.title)) {
                            setDesigTitleMode(d.title);
                            setDesigCustomTitle('');
                          } else {
                            setDesigTitleMode('__CUSTOM__');
                            setDesigCustomTitle(d.title);
                          }
                        }}
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                        title="Edit Designation"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteDesignation(d)}
                        className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50"
                        title="Archive Designation"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
                {designations.length === 0 && (
                  <p className="py-6 text-center text-xs text-slate-400">
                    No designations added yet.
                  </p>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ===================================================================== */}
      {/* MODAL 1: CREATE / EDIT BRANCH */}
      {/* ===================================================================== */}
      {branchModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#E2136E]/10 text-[#E2136E]">
                  <Building2 className="h-4 w-4" />
                </span>
                <div>
                  <h3 className="text-base font-extrabold text-slate-900">
                    {editingBranch ? 'Edit Branch Information' : 'Create New Branch'}
                  </h3>
                  <p className="text-xs text-slate-500">
                    Configure official branch code, country, city, address, and timezone.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setBranchModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-slate-700">Branch Code *</Label>
                  <Input
                    value={bCode}
                    onChange={(e) => setBCode(e.target.value.toUpperCase())}
                    placeholder="e.g. DHK-MAIN or JSR-L5"
                    className={`${inputCls} font-mono`}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-slate-700">Branch Type</Label>
                  <select
                    value={bInitTypeMode}
                    onChange={(e) => setBInitTypeMode(e.target.value)}
                    className={selectCls}
                  >
                    {BRANCH_TYPE_PRESETS.map((bt) => (
                      <option key={bt} value={bt}>
                        {bt}
                      </option>
                    ))}
                    <option value="__CUSTOM__">+ Custom Branch Type...</option>
                  </select>
                </div>
              </div>

              {bInitTypeMode === '__CUSTOM__' && (
                <Input
                  value={bInitCustomType}
                  onChange={(e) => setBInitCustomType(e.target.value)}
                  placeholder="Enter custom branch type (e.g. Airport Lounge Desk, Overseas Liaison Office)"
                  className="h-10 rounded-xl border-[#E2136E]/40 bg-pink-50/30 text-sm focus-visible:ring-[#E2136E]"
                />
              )}

              <div className="space-y-1.5">
                <Label className="text-xs font-bold text-slate-700">Branch Full Name *</Label>
                <Input
                  value={bName}
                  onChange={(e) => setBName(e.target.value)}
                  placeholder="e.g. Chittagong Agrabad Regional Office"
                  className={inputCls}
                />
              </div>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-slate-700">Country *</Label>
                  <SearchableCountrySelect
                    value={bCountry}
                    onChange={(countryName: string, _meta: CountryMeta) => setBCountry(countryName)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-slate-700">City *</Label>
                  <Input
                    value={bCity}
                    onChange={(e) => setBCity(e.target.value)}
                    placeholder="e.g. Dhaka / Jessore / Kuala Lumpur"
                    className={inputCls}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-bold text-slate-700">Full Street / Floor Address *</Label>
                <Input
                  value={bAddress}
                  onChange={(e) => setBAddress(e.target.value)}
                  placeholder="Building, Level, Room No., Area"
                  className={inputCls}
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-bold text-slate-700">Branch Timezone</Label>
                <select
                  value={bTimezoneMode}
                  onChange={(e) => setBTimezoneMode(e.target.value)}
                  className={selectCls}
                >
                  {TIMEZONE_PRESETS.map((tz) => (
                    <option key={tz} value={tz}>
                      {tz}
                    </option>
                  ))}
                  <option value="__CUSTOM__">+ Custom IANA Timezone...</option>
                </select>
                {bTimezoneMode === '__CUSTOM__' && (
                  <Input
                    value={bCustomTimezone}
                    onChange={(e) => setBCustomTimezone(e.target.value)}
                    placeholder="e.g. Asia/Kolkata or Australia/Sydney"
                    className="mt-1.5 h-10 rounded-xl border-[#E2136E]/40 bg-pink-50/30 text-sm focus-visible:ring-[#E2136E]"
                  />
                )}
              </div>

              <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/80 px-4 py-3">
                <div>
                  <p className="text-xs font-bold text-slate-900">Branch Operational Status</p>
                  <p className="text-[11px] text-slate-500">
                    {bIsActive
                      ? 'Branch is ACTIVE (ON) and visible across registration & assignment dropdowns.'
                      : 'Branch is OFF and hidden from new customer & onboarding dropdowns.'}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={bIsActive}
                  onClick={() => setBIsActive((v) => !v)}
                  className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-extrabold transition ${
                    bIsActive
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                      : 'border-amber-300 bg-amber-50 text-amber-900'
                  }`}
                >
                  <span>{bIsActive ? 'Active • ON' : 'Branch OFF'}</span>
                  <span
                    className={`inline-flex h-5 w-9 items-center rounded-full p-0.5 ${
                      bIsActive ? 'bg-emerald-500' : 'bg-slate-400'
                    }`}
                  >
                    <span
                      className={`h-4 w-4 rounded-full bg-white shadow transition-transform ${
                        bIsActive ? 'translate-x-4' : 'translate-x-0'
                      }`}
                    />
                  </span>
                </button>
              </div>
            </div>

            <div className="mt-6 flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
              <Button
                type="button"
                variant="outline"
                onClick={() => setBranchModalOpen(false)}
                className="rounded-xl border-slate-200 text-xs font-semibold"
              >
                Cancel
              </Button>
              <Button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveBranchInfo()}
                className="rounded-xl bg-[#E2136E] px-5 text-xs font-bold text-white hover:bg-[#c81061]"
              >
                {saving ? 'Saving...' : editingBranch ? 'Save Branch Changes' : 'Create Branch'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 2: BRANCH FEATURE CUSTOMIZATION STUDIO */}
      {/* ===================================================================== */}
      {customizingBranch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-xs">
          <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#E2136E]/10 text-[#E2136E]">
                  <Settings2 className="h-5 w-5" />
                </span>
                <div>
                  <h3 className="text-base font-extrabold text-slate-900">
                    Branch Feature Customization — {customizingBranch.name}
                  </h3>
                  <p className="text-xs text-slate-500">
                    Code: <span className="font-mono font-bold">{customizingBranch.code}</span> •
                    Tailor manager, billing prefix, shift policy, service sectors & automation rules.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCustomizingBranch(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Sub-Navigation Pills */}
            <div className="flex flex-wrap gap-1.5 border-b border-slate-100 bg-slate-50/70 px-6 py-2.5">
              {[
                { id: 'identity' as const, label: '1. Manager, Target & Billing' },
                { id: 'shift' as const, label: '2. Shift & Holiday Policy' },
                { id: 'features' as const, label: '3. Service Sectors & Smart Toggles' },
              ].map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setCustomStep(s.id)}
                  className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
                    customStep === s.id
                      ? 'bg-[#E2136E] text-white shadow-xs'
                      : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:text-slate-900'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>

            {/* Modal Scrollable Body */}
            <div className="flex-1 overflow-y-auto px-6 py-5">
              {customStep === 'identity' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold text-slate-700">Branch Classification</Label>
                      <select
                        value={cfgTypeMode}
                        onChange={(e) => setCfgTypeMode(e.target.value)}
                        className={selectCls}
                      >
                        {BRANCH_TYPE_PRESETS.map((bt) => (
                          <option key={bt} value={bt}>
                            {bt}
                          </option>
                        ))}
                        <option value="__CUSTOM__">+ Custom Branch Type...</option>
                      </select>
                      {cfgTypeMode === '__CUSTOM__' && (
                        <Input
                          value={cfgCustomType}
                          onChange={(e) => setCfgCustomType(e.target.value)}
                          placeholder="Type custom branch classification..."
                          className="mt-1.5 h-10 rounded-xl border-[#E2136E]/40 bg-pink-50/30 text-sm focus-visible:ring-[#E2136E]"
                        />
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold text-slate-700">Branch Manager / In-Charge</Label>
                      <select
                        value={cfgManagerMode}
                        onChange={(e) => setCfgManagerMode(e.target.value)}
                        className={selectCls}
                      >
                        <option value="">— Unassigned —</option>
                        {employees.map((emp) => (
                          <option key={emp.id} value={emp.id}>
                            {emp.fullName} ({emp.employeeCode})
                          </option>
                        ))}
                        <option value="__CUSTOM__">+ Custom Manager Name...</option>
                      </select>
                      {cfgManagerMode === '__CUSTOM__' && (
                        <Input
                          value={cfgCustomManager}
                          onChange={(e) => setCfgCustomManager(e.target.value)}
                          placeholder="Enter manager / branch head name..."
                          className="mt-1.5 h-10 rounded-xl border-[#E2136E]/40 bg-pink-50/30 text-sm focus-visible:ring-[#E2136E]"
                        />
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold text-slate-700">Branch Official Phone</Label>
                      <CountryPhoneInput
                        countryCode={phoneIso}
                        onCountryChange={(c) => setPhoneIso(c.code)}
                        value={cfgForm.contactPhone}
                        onChange={(val) => setCfgForm((p) => ({ ...p, contactPhone: val }))}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold text-slate-700">Branch WhatsApp Desk</Label>
                      <CountryPhoneInput
                        countryCode={waIso}
                        onCountryChange={(c) => setWaIso(c.code)}
                        value={cfgForm.whatsappNumber}
                        onChange={(val) => setCfgForm((p) => ({ ...p, whatsappNumber: val }))}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold text-slate-700">Branch Official Email</Label>
                      <Input
                        type="email"
                        value={cfgForm.contactEmail}
                        onChange={(e) => setCfgForm((p) => ({ ...p, contactEmail: e.target.value }))}
                        placeholder="branch@flyforeign.info"
                        className={inputCls}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold text-slate-700">Custom Invoice Prefix</Label>
                      <Input
                        value={cfgForm.customInvoicePrefix}
                        onChange={(e) =>
                          setCfgForm((p) => ({
                            ...p,
                            customInvoicePrefix: e.target.value.toUpperCase(),
                          }))
                        }
                        placeholder="FF-DHK"
                        className={`${inputCls} font-mono`}
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Label className="text-xs font-bold text-slate-700">
                        Monthly Branch Revenue Target (৳)
                      </Label>
                      <div className="flex flex-wrap gap-1.5">
                        {[250000, 500000, 1000000, 2500000].map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() =>
                              setCfgForm((p) => ({ ...p, monthlyRevenueTarget: preset }))
                            }
                            className={`rounded-lg px-2 py-0.5 text-[11px] font-bold transition ${
                              cfgForm.monthlyRevenueTarget === preset
                                ? 'bg-[#E2136E] text-white'
                                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                            }`}
                          >
                            {fmtBdt(preset)}
                          </button>
                        ))}
                      </div>
                    </div>
                    <Input
                      type="number"
                      min={0}
                      value={cfgForm.monthlyRevenueTarget}
                      onChange={(e) =>
                        setCfgForm((p) => ({
                          ...p,
                          monthlyRevenueTarget: Number(e.target.value) || 0,
                        }))
                      }
                      className={inputCls}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold text-slate-700">
                      Custom Receipt / Passport Sticker Footer Note
                    </Label>
                    <Input
                      value={cfgForm.receiptFooterNote}
                      onChange={(e) =>
                        setCfgForm((p) => ({ ...p, receiptFooterNote: e.target.value }))
                      }
                      placeholder="Thank you for choosing Fly Foreign."
                      className={inputCls}
                    />
                  </div>
                </div>
              )}

              {customStep === 'shift' && (
                <div className="space-y-4">
                  <div className="rounded-xl border border-blue-100 bg-blue-50/60 p-3.5 text-xs text-blue-900">
                    Saving these hours automatically synchronizes the active{' '}
                    <span className="font-bold">Attendance & Shift Policy</span> for employees assigned
                    to <span className="font-bold">{customizingBranch.name}</span>.
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold text-slate-700">Office Start Time</Label>
                      <Input
                        type="time"
                        value={cfgForm.officeStartTime}
                        onChange={(e) =>
                          setCfgForm((p) => ({ ...p, officeStartTime: e.target.value }))
                        }
                        className={inputCls}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold text-slate-700">Office End Time</Label>
                      <Input
                        type="time"
                        value={cfgForm.officeEndTime}
                        onChange={(e) =>
                          setCfgForm((p) => ({ ...p, officeEndTime: e.target.value }))
                        }
                        className={inputCls}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold text-slate-700">
                        Lunch / Prayer Break (Minutes)
                      </Label>
                      <Input
                        type="number"
                        min={0}
                        max={240}
                        value={cfgForm.breakMinutes}
                        onChange={(e) =>
                          setCfgForm((p) => ({ ...p, breakMinutes: Number(e.target.value) || 0 }))
                        }
                        className={inputCls}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold text-slate-700">
                        Late Check-In Grace Window (Minutes)
                      </Label>
                      <Input
                        type="number"
                        min={0}
                        max={120}
                        value={cfgForm.graceMinutes}
                        onChange={(e) =>
                          setCfgForm((p) => ({ ...p, graceMinutes: Number(e.target.value) || 0 }))
                        }
                        className={inputCls}
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold text-slate-700">Weekly Branch Holiday</Label>
                    <select
                      value={cfgHolidayMode}
                      onChange={(e) => setCfgHolidayMode(e.target.value)}
                      className={selectCls}
                    >
                      {HOLIDAY_PRESETS.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                      <option value="__CUSTOM__">+ Custom Weekly Holiday...</option>
                    </select>
                    {cfgHolidayMode === '__CUSTOM__' && (
                      <Input
                        value={cfgCustomHoliday}
                        onChange={(e) => setCfgCustomHoliday(e.target.value)}
                        placeholder="e.g. THURSDAY or SAT & SUN"
                        className="mt-1.5 h-10 rounded-xl border-[#E2136E]/40 bg-pink-50/30 text-sm focus-visible:ring-[#E2136E]"
                      />
                    )}
                  </div>
                </div>
              )}

              {customStep === 'features' && (
                <div className="space-y-5">
                  {/* 4 Operational Feature Toggles */}
                  <div className="space-y-2.5">
                    <Label className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                      Branch Operational Automation Toggles
                    </Label>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {[
                        {
                          key: 'allowWalkInQueue' as const,
                          title: 'Walk-In Client Token & Queue',
                          desc: 'Enable front-desk walk-in customer queue & instant token assignment.',
                        },
                        {
                          key: 'autoAssignRoundRobin' as const,
                          title: 'Auto Round-Robin Lead Routing',
                          desc: 'Distribute incoming leads automatically across active branch consultants.',
                        },
                        {
                          key: 'allowBranchDiscountOverride' as const,
                          title: 'Branch Discount Override',
                          desc: 'Allow branch staff/manager to apply custom discounts on service files.',
                        },
                        {
                          key: 'requirePassportCustodyPhoto' as const,
                          title: 'Passport Custody Photo Proof',
                          desc: 'Require photograph confirmation during physical passport intake & delivery.',
                        },
                      ].map((item) => {
                        const enabled = Boolean(cfgForm[item.key]);
                        return (
                          <button
                            key={item.key}
                            type="button"
                            onClick={() =>
                              setCfgForm((p) => ({ ...p, [item.key]: !p[item.key] }))
                            }
                            className={`flex items-start justify-between gap-3 rounded-xl border p-3.5 text-left transition ${
                              enabled
                                ? 'border-[#E2136E]/40 bg-[#E2136E]/[0.04]'
                                : 'border-slate-200 bg-white hover:bg-slate-50'
                            }`}
                          >
                            <div>
                              <p className="text-xs font-bold text-slate-900">{item.title}</p>
                              <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
                                {item.desc}
                              </p>
                            </div>
                            <span
                              className={`mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition ${
                                enabled ? 'bg-[#E2136E]' : 'bg-slate-300'
                              }`}
                            >
                              <span
                                className={`h-4 w-4 rounded-full bg-white shadow transition-transform ${
                                  enabled ? 'translate-x-4' : 'translate-x-0'
                                }`}
                              />
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Enabled Service Categories Matrix */}
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Label className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                        Enabled Fly Foreign Service Sectors at This Branch
                      </Label>
                      <button
                        type="button"
                        onClick={() =>
                          setCfgForm((p) => ({
                            ...p,
                            enabledCategories: p.enabledCategories.includes('ALL')
                              ? ['TOURIST_VISA', 'AIR_TICKET']
                              : ['ALL'],
                          }))
                        }
                        className="rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-200"
                      >
                        {cfgForm.enabledCategories.includes('ALL')
                          ? 'Customize Subset'
                          : 'Enable All 11 Sectors'}
                      </button>
                    </div>

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                      {SERVICE_SECTORS.map((sec) => {
                        const checked =
                          cfgForm.enabledCategories.includes('ALL') ||
                          cfgForm.enabledCategories.includes(sec.code);
                        return (
                          <button
                            key={sec.code}
                            type="button"
                            onClick={() => toggleServiceSector(sec.code)}
                            className={`flex items-center justify-between rounded-xl border px-3 py-2 text-left text-xs font-semibold transition ${
                              checked
                                ? 'border-[#E2136E]/40 bg-[#E2136E]/[0.06] text-slate-900'
                                : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50'
                            }`}
                          >
                            <span>{sec.label}</span>
                            <span
                              className={`flex h-4 w-4 items-center justify-center rounded ${
                                checked ? 'bg-[#E2136E] text-white' : 'border border-slate-300'
                              }`}
                            >
                              {checked && <Check className="h-3 w-3" />}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50/50 px-6 py-4">
              <p className="text-[11px] text-slate-500">
                Changes are audit-logged and take effect immediately across CRM & HR.
              </p>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setCustomizingBranch(null)}
                  className="rounded-xl border-slate-200 text-xs font-semibold"
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveCustomization()}
                  className="rounded-xl bg-[#E2136E] px-5 text-xs font-bold text-white shadow-sm hover:bg-[#c81061]"
                >
                  {saving ? 'Saving...' : 'Save Branch Customization'}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 3: DELETE BRANCH CONFIRMATION (WITH AUTO STAFF REASSIGNMENT) */}
      {/* ===================================================================== */}
      {archivingBranch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  {isBn
                    ? `শাখা ডিলিট করবেন "${archivingBranch.name}"?`
                    : `Delete Branch "${archivingBranch.name}"?`}
                </h3>
                <p className="mt-1 font-mono text-[11px] font-bold text-slate-400">
                  Code: {archivingBranch.code}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setArchivingBranch(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-2.5 text-xs leading-relaxed text-slate-600">
              {isBn
                ? 'শাখাটি ডিলিট করলে এটি সকল অ্যাক্টিভ তালিকা থেকে মুছে যাবে, তবে পুরনো ইনভয়েস ও কাস্টমার ফাইলের ইতিহাস অক্ষত থাকবে। শুধু সাময়িকভাবে বন্ধ রাখতে চাইলে কার্ডের উপরে Active / OFF সুইচ ব্যবহার করুন।'
                : 'Deleting removes this branch from the organization while safely preserving historical invoices and past service records. If you only want to pause operations temporarily, use the Active / OFF switch instead.'}
            </p>

            {branches.filter((item) => item.id !== archivingBranch.id).length > 0 &&
              (archivingBranch.staffCount ?? 0) > 0 && (
                <div className="mt-4 space-y-1.5 rounded-xl border border-amber-200 bg-amber-50/70 p-3.5">
                  <Label className="text-xs font-bold text-amber-950">
                    Transfer {archivingBranch.staffCount} Assigned Staff &amp; Active Profiles To:
                  </Label>
                  <select
                    value={reassignBranchId}
                    onChange={(e) => setReassignBranchId(e.target.value)}
                    className={selectCls}
                  >
                    {branches
                      .filter((item) => item.id !== archivingBranch.id)
                      .map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name} ({item.code}){item.isActive ? '' : ' [OFF]'}
                        </option>
                      ))}
                  </select>
                </div>
              )}

            {branches.filter((item) => item.id !== archivingBranch.id).length === 0 && (
              <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
                This is the only remaining branch in your organization. Create another branch first
                before deleting this one.
              </div>
            )}

            {deleteError && (
              <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
                {deleteError}
              </div>
            )}

            <div className="mt-5 flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setArchivingBranch(null)}
                className="rounded-xl text-xs font-semibold"
              >
                {isBn ? 'বাতিল করুন' : 'Cancel'}
              </Button>
              <Button
                type="button"
                disabled={
                  saving || branches.filter((item) => item.id !== archivingBranch.id).length === 0
                }
                onClick={() => void handleArchiveBranch()}
                className="rounded-xl bg-rose-600 px-4 text-xs font-bold text-white hover:bg-rose-700"
              >
                <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                {saving
                  ? isBn
                    ? 'ডিলিট হচ্ছে...'
                    : 'Deleting...'
                  : isBn
                    ? 'শাখা ডিলিট নিশ্চিত করুন'
                    : 'Delete Branch'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
