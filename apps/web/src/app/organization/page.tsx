'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock,
  Edit3,
  FileText,
  Mail,
  MapPin,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { COUNTRIES, PermissionAction, findCountryByNameOrCode } from '@fly-foreign/shared';
import { AppShell } from '@/components/AppShell';
import { usePermissions } from '@/lib/permissions';
import { formatDisplayPhone } from '@/lib/whatsapp';
import { Button } from '@/components/ui/button';
import {
  CountryFlag,
  SearchableCountrySelect,
} from '@/components/ui/country-phone-input';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useI18n } from '@/lib/i18n';

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

const HOLIDAY_OPTIONS = [
  { value: 'FRIDAY', label: 'Friday' },
  { value: 'SATURDAY', label: 'Saturday' },
  { value: 'SUNDAY', label: 'Sunday' },
  { value: 'FRI & SAT', label: 'Fri & Sat' },
  { value: 'SAT & SUN', label: 'Sat & Sun' },
  { value: 'NONE', label: 'No Weekly Off' },
];

export interface BranchCustomization {
  branchType?: string;
  managerEmployeeId: string | null;
  managerName: string | null;
  contactPhone: string;
  whatsappNumber?: string;
  contactEmail?: string;
  officeStartTime: string;
  officeEndTime: string;
  breakMinutes: number;
  graceMinutes: number;
  weeklyHoliday: string;
  requirePassportCustodyPhoto?: boolean;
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
  customization?: Partial<BranchCustomization>;
}

interface CompanyRecord {
  id: string;
  brandName: string;
}

interface EmployeeOption {
  id: string;
  employeeCode: string;
  fullName: string;
}

const inputCls =
  'h-9 rounded-xl border-slate-200 bg-white text-xs text-slate-900 placeholder:text-slate-400 focus-visible:ring-[#E2136E]';
const selectCls =
  'block h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#E2136E]';

function resolveCountryCode(countryName?: string): string {
  if (!countryName) return 'BD';
  const clean = countryName.trim().toLowerCase();
  const hit = COUNTRIES.find(
    (c) => c.name.toLowerCase() === clean || c.code.toLowerCase() === clean,
  );
  return hit?.code ?? 'BD';
}

function formatTime12h(hhmm?: string): string {
  if (!hhmm || !hhmm.includes(':')) return hhmm || '';
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  if (Number.isNaN(h)) return hhmm;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${mStr.slice(0, 2)} ${suffix}`;
}

export default function BranchesPage() {
  const { locale } = useI18n();
  const { ctx, canAny } = usePermissions();
  const canCreateBranch = Boolean(ctx?.isOwnership) || canAny(['organization', 'branches'], PermissionAction.CREATE);
  const canEditBranch = Boolean(ctx?.isOwnership) || canAny(['organization', 'branches'], PermissionAction.EDIT);
  const canDeleteBranch = Boolean(ctx?.isOwnership) || canAny(['organization', 'branches'], PermissionAction.DELETE);
  const isBn = locale === 'bn';

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [companyId, setCompanyId] = useState<string>('');
  const [branches, setBranches] = useState<BranchRecord[]>([]);
  const [employees, setEmployees] = useState<EmployeeOption[]>([]);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [togglingBranchId, setTogglingBranchId] = useState<string | null>(null);

  // Unified Add / Edit Branch Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [editingBranch, setEditingBranch] = useState<BranchRecord | null>(null);
  const [bName, setBName] = useState('');
  const [bCode, setBCode] = useState('');
  const [bCountry, setBCountry] = useState('Bangladesh');
  const [bCity, setBCity] = useState('');
  const [bAddress, setBAddress] = useState('');
  const [bPhone, setBPhone] = useState('');
  const [bEmail, setBEmail] = useState('');
  const [bManagerId, setBManagerId] = useState('');
  const [bStartTime, setBStartTime] = useState('10:00');
  const [bEndTime, setBEndTime] = useState('20:00');
  const [bGraceMinutes, setBGraceMinutes] = useState(15);
  const [bHoliday, setBHoliday] = useState('FRIDAY');
  const [bRequireCustodyPhoto, setBRequireCustodyPhoto] = useState(false);
  const [bIsActive, setBIsActive] = useState(true);
  const [modalError, setModalError] = useState<string | null>(null);

  // Delete Confirmation Modal
  const [archivingBranch, setArchivingBranch] = useState<BranchRecord | null>(null);
  const [reassignBranchId, setReassignBranchId] = useState<string>('');
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const notify = useCallback((type: 'ok' | 'err', text: string) => {
    setToast({ type, text });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [compRes, brRes, empRes] = await Promise.all([
        fetch(`${API_BASE}/organization/companies`, { credentials: 'include' }),
        fetch(`${API_BASE}/organization/branches`, { credentials: 'include' }),
        fetch(`${API_BASE}/employees`, { credentials: 'include' }).catch(() => null),
      ]);

      if (compRes.ok) {
        const compList: CompanyRecord[] = await compRes.json();
        if (compList[0]) setCompanyId(compList[0].id);
      }

      if (brRes.ok) {
        setBranches(await brRes.json());
      } else {
        const d = await brRes.json().catch(() => ({}));
        notify('err', d?.message || `Failed to load branches (HTTP ${brRes.status}).`);
      }

      if (empRes && empRes.ok) {
        const empData = await empRes.json();
        if (Array.isArray(empData)) {
          setEmployees(
            empData.map((e: EmployeeOption) => ({
              id: e.id,
              employeeCode: e.employeeCode,
              fullName: e.fullName,
            })),
          );
        }
      }
    } catch {
      notify('err', 'Network error while loading branches.');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const activeCount = useMemo(() => branches.filter((b) => b.isActive).length, [branches]);

  const filteredBranches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return branches.filter((b) => {
      if (statusFilter === 'ACTIVE' && !b.isActive) return false;
      if (statusFilter === 'INACTIVE' && b.isActive) return false;
      if (!q) return true;
      return (
        b.name.toLowerCase().includes(q) ||
        b.code.toLowerCase().includes(q) ||
        (b.country ?? '').toLowerCase().includes(q) ||
        b.city.toLowerCase().includes(q) ||
        b.address.toLowerCase().includes(q) ||
        (b.customization?.contactPhone ?? '').toLowerCase().includes(q) ||
        (b.customization?.contactEmail ?? '').toLowerCase().includes(q) ||
        (b.customization?.managerName ?? '').toLowerCase().includes(q)
      );
    });
  }, [branches, searchQuery, statusFilter]);

  const openCreateModal = () => {
    setEditingBranch(null);
    setBName('');
    setBCode('');
    setBCountry('Bangladesh');
    setBCity('');
    setBAddress('');
    setBPhone('');
    setBEmail('');
    setBManagerId('');
    setBStartTime('10:00');
    setBEndTime('20:00');
    setBGraceMinutes(15);
    setBHoliday('FRIDAY');
    setBRequireCustodyPhoto(false);
    setBIsActive(true);
    setModalError(null);
    setModalOpen(true);
  };

  const openEditModal = (b: BranchRecord) => {
    const c = b.customization ?? {};
    setEditingBranch(b);
    setBName(b.name);
    setBCode(b.code);
    setBCountry(b.country || 'Bangladesh');
    setBCity(b.city || '');
    setBAddress(b.address || '');
    setBPhone(c.contactPhone ?? '');
    setBEmail(c.contactEmail ?? '');
    setBManagerId(c.managerEmployeeId ?? '');
    setBStartTime(c.officeStartTime || '10:00');
    setBEndTime(c.officeEndTime || '20:00');
    setBGraceMinutes(c.graceMinutes ?? 15);
    setBHoliday(c.weeklyHoliday || 'FRIDAY');
    setBRequireCustodyPhoto(Boolean(c.requirePassportCustodyPhoto));
    setBIsActive(b.isActive);
    setModalError(null);
    setModalOpen(true);
  };

  const handleSaveBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);

    if (!companyId && !editingBranch) {
      setModalError('Organization not loaded yet. Please refresh.');
      return;
    }

    const cleanName = bName.trim();
    const resolvedCode = (
      bCode.trim() ||
      cleanName
        .replace(/[^A-Za-z0-9]/g, '')
        .slice(0, 6)
    ).toUpperCase();
    const cleanCity = bCity.trim();
    const cleanAddress = bAddress.trim();

    if (cleanName.length < 2 || resolvedCode.length < 2) {
      setModalError('Enter a valid Branch Name (and Code).');
      return;
    }
    if (cleanCity.length < 2 || cleanAddress.length < 4) {
      setModalError('Enter City and Address (at least 4 characters).');
      return;
    }

    const cleanEmail = bEmail.trim();
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
      setModalError('Enter a valid branch email address.');
      return;
    }

    const branchCountryMeta = findCountryByNameOrCode(bCountry);
    const rawPhone = bPhone.trim();
    const normalizedPhone = rawPhone
      ? formatDisplayPhone(rawPhone, branchCountryMeta?.dialCode)
      : '';

    const selectedManager = bManagerId
      ? employees.find((emp) => emp.id === bManagerId) ?? null
      : null;

    const customizationPayload = {
      ...(editingBranch?.customization ?? {}),
      managerEmployeeId: selectedManager ? selectedManager.id : null,
      managerName: selectedManager ? selectedManager.fullName : null,
      contactPhone: normalizedPhone,
      contactEmail: cleanEmail,
      officeStartTime: bStartTime || '10:00',
      officeEndTime: bEndTime || '20:00',
      breakMinutes: editingBranch?.customization?.breakMinutes ?? 60,
      graceMinutes: Math.max(0, Number(bGraceMinutes) || 0),
      weeklyHoliday: bHoliday || 'FRIDAY',
      requirePassportCustodyPhoto: bRequireCustodyPhoto,
    };

    setSaving(true);
    try {
      if (editingBranch) {
        const res = await fetch(`${API_BASE}/organization/branches/${editingBranch.id}`, {
          method: 'PATCH',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            code: resolvedCode,
            name: cleanName,
            country: bCountry.trim() || 'Bangladesh',
            city: cleanCity,
            address: cleanAddress,
            timezone: editingBranch.timezone || 'Asia/Dhaka',
            isActive: bIsActive,
          }),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) {
          setModalError(body?.message || 'Failed to update branch.');
          return;
        }

        const custRes = await fetch(`${API_BASE}/organization/branches/${editingBranch.id}/customization`, {
          method: 'PUT',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(customizationPayload),
        });
        if (!custRes.ok) {
          const custErr = await custRes.json().catch(() => ({}));
          setModalError(custErr?.message || 'Failed to save branch contact details.');
          return;
        }

        notify('ok', `"${cleanName}" updated.`);
      } else {
        const res = await fetch(`${API_BASE}/organization/branches`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            companyId,
            code: resolvedCode,
            name: cleanName,
            country: bCountry.trim() || 'Bangladesh',
            city: cleanCity,
            address: cleanAddress,
            timezone: 'Asia/Dhaka',
            customization: customizationPayload,
          }),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) {
          setModalError(body?.message || 'Failed to create branch.');
          return;
        }
        if (body?.id) {
          await fetch(`${API_BASE}/organization/branches/${body.id}/customization`, {
            method: 'PUT',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(customizationPayload),
          });
          if (!bIsActive) {
            await fetch(`${API_BASE}/organization/branches/${body.id}/status`, {
              method: 'PATCH',
              credentials: 'include',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ isActive: false }),
            });
          }
        }
        notify('ok', `"${cleanName}" created.`);
      }

      setModalOpen(false);
      await loadAll();
    } finally {
      setSaving(false);
    }
  };

  const handleToggleBranchActive = async (b: BranchRecord) => {
    const nextState = !b.isActive;
    setTogglingBranchId(b.id);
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
        setBranches((prev) =>
          prev.map((item) => (item.id === b.id ? { ...item, isActive: b.isActive } : item)),
        );
        notify('err', body?.message || 'Could not update status.');
        return;
      }
      notify('ok', `"${b.name}" turned ${nextState ? 'ON' : 'OFF'}.`);
      await loadAll();
    } catch {
      setBranches((prev) =>
        prev.map((item) => (item.id === b.id ? { ...item, isActive: b.isActive } : item)),
      );
      notify('err', 'Network error.');
    } finally {
      setTogglingBranchId(null);
    }
  };

  const openDeleteModal = (b: BranchRecord) => {
    setDeleteError(null);
    const others = branches.filter((item) => item.id !== b.id);
    const preferred = others.find((item) => item.isActive) ?? others[0];
    setReassignBranchId(preferred?.id ?? '');
    setArchivingBranch(b);
  };

  const handleDeleteBranch = async () => {
    if (!archivingBranch) return;
    setDeleteError(null);
    const others = branches.filter((item) => item.id !== archivingBranch.id);
    if (others.length === 0) {
      setDeleteError('At least one branch must remain.');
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
        return;
      }
      notify('ok', `"${archivingBranch.name}" deleted.`);
      setArchivingBranch(null);
      await loadAll();
    } catch {
      setDeleteError('Network error.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppShell title={isBn ? 'শাখা সমূহ' : 'Branches'}>
      <div className="space-y-5 pb-10">
        {/* Clean Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#E2136E]/10 text-[#E2136E]">
              <Building2 className="h-5 w-5" />
            </div>
            <h1 className="text-xl font-extrabold tracking-tight text-slate-900">
              {isBn ? 'শাখা সমূহ' : 'Branches'}
            </h1>
          </div>

          <div className="flex items-center gap-2">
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
            {canCreateBranch && (
              <Button
                type="button"
                size="sm"
                onClick={openCreateModal}
                className="h-9 rounded-xl bg-[#E2136E] px-4 text-xs font-bold text-white shadow-sm hover:bg-[#c81061]"
              >
                <Plus className="mr-1.5 h-3.5 w-3.5" />
                {isBn ? 'নতুন শাখা' : 'Add Branch'}
              </Button>
            )}
          </div>
        </div>

        {toast && (
          <div
            className={`flex items-center justify-between rounded-xl border px-4 py-2.5 text-xs font-semibold ${
              toast.type === 'ok'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-rose-200 bg-rose-50 text-rose-800'
            }`}
          >
            <span className="flex items-center gap-2">
              {toast.type === 'ok' ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              ) : (
                <AlertTriangle className="h-4 w-4 shrink-0" />
              )}
              {toast.text}
            </span>
            <button type="button" onClick={() => setToast(null)} className="opacity-70 hover:opacity-100">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Search & Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
          <div className="flex min-w-[220px] flex-1 items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2">
            <Search className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={isBn ? 'শাখা খুঁজুন...' : 'Search branch, city, or manager...'}
              className="w-full bg-transparent text-xs text-slate-900 outline-none placeholder:text-slate-400"
            />
          </div>

          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-0.5">
            {(
              [
                { id: 'ALL', label: `All (${branches.length})` },
                { id: 'ACTIVE', label: `Active (${activeCount})` },
                { id: 'INACTIVE', label: `Off (${branches.length - activeCount})` },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  statusFilter === f.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* Branch Cards Grid */}
        {loading ? (
          <div className="rounded-2xl border border-slate-200 bg-white py-14 text-center text-xs text-slate-400">
            Loading branches...
          </div>
        ) : filteredBranches.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white py-14 text-center text-xs text-slate-400">
            No branches found.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {filteredBranches.map((b) => {
              const cfg = b.customization ?? {};
              const startLabel = formatTime12h(cfg.officeStartTime || '10:00');
              const endLabel = formatTime12h(cfg.officeEndTime || '20:00');
              const holiday = cfg.weeklyHoliday || 'FRIDAY';
              const isToggling = togglingBranchId === b.id;

              return (
                <div
                  key={b.id}
                  className={`flex flex-col justify-between rounded-2xl border bg-white p-5 shadow-sm transition ${
                    b.isActive
                      ? 'border-slate-200 hover:border-slate-300'
                      : 'border-slate-200/70 bg-slate-50/60 opacity-80'
                  }`}
                >
                  <div className="space-y-3.5">
                    {/* Card Header */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <CountryFlag code={resolveCountryCode(b.country)} className="h-5 w-7 shrink-0 rounded shadow-2xs" />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <h2 className="truncate text-sm font-extrabold text-slate-900">
                              {b.name}
                            </h2>
                            <span className="shrink-0 rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-600">
                              {b.code}
                            </span>
                          </div>
                          <p className="truncate text-xs text-slate-500">
                            {b.city}, {b.country}
                          </p>
                        </div>
                      </div>

                      {/* 1-Click Active/Off Toggle */}
                      <button
                        type="button"
                        disabled={isToggling || !canEditBranch}
                        onClick={() => canEditBranch && handleToggleBranchActive(b)}
                        className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[10.5px] font-bold transition disabled:cursor-default ${
                          b.isActive
                            ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                            : 'bg-slate-200/80 text-slate-600 hover:bg-slate-200'
                        }`}
                        title={canEditBranch ? 'Click to turn branch ON or OFF' : undefined}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            b.isActive ? 'bg-emerald-500' : 'bg-slate-400'
                          }`}
                        />
                        {b.isActive ? 'Active' : 'Off'}
                      </button>
                    </div>

                    {/* Details */}
                    <div className="space-y-2 rounded-xl border border-slate-100 bg-slate-50/70 p-3 text-xs text-slate-600">
                      <div className="flex items-start gap-2">
                        <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                        <span className="line-clamp-2">{b.address}</span>
                      </div>

                      <div className="flex items-center gap-2">
                        <UserCheck className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                        <span>
                          Manager:{' '}
                          <strong className="text-slate-800">
                            {cfg.managerName || 'Unassigned'}
                          </strong>
                        </span>
                      </div>

                      {cfg.contactPhone && (
                        <div className="flex items-center gap-2">
                          <Phone className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                          <span className="font-medium text-slate-700">{cfg.contactPhone}</span>
                        </div>
                      )}

                      {cfg.contactEmail && (
                        <div className="flex items-center gap-2">
                          <Mail className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                          <span className="truncate font-medium text-slate-700">{cfg.contactEmail}</span>
                        </div>
                      )}

                      <div className="flex items-center gap-2">
                        <Clock className="h-3.5 w-3.5 shrink-0 text-[#E2136E]" />
                        <span className="font-medium text-slate-700">
                          {startLabel} – {endLabel}
                          {holiday !== 'NONE' ? ` • ${holiday.charAt(0) + holiday.slice(1).toLowerCase()} Off` : ''}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Card Footer */}
                  <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                    <div className="flex items-center gap-3 text-xs font-semibold text-slate-600">
                      <span className="inline-flex items-center gap-1">
                        <Users className="h-3.5 w-3.5 text-slate-400" />
                        {b.staffCount ?? 0} Staff
                      </span>
                      {(b.caseCount ?? 0) > 0 && (
                        <span className="inline-flex items-center gap-1">
                          <FileText className="h-3.5 w-3.5 text-slate-400" />
                          {b.caseCount} Files
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      {canEditBranch && (
                        <button
                          type="button"
                          onClick={() => openEditModal(b)}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 transition hover:border-[#E2136E] hover:text-[#E2136E]"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Edit
                        </button>
                      )}
                      {canDeleteBranch && branches.length > 1 && (
                        <button
                          type="button"
                          onClick={() => openDeleteModal(b)}
                          className="inline-flex h-8 items-center rounded-lg border border-rose-200 bg-white px-2.5 text-xs font-semibold text-rose-600 transition hover:bg-rose-50"
                          title="Delete branch"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* SINGLE UNIFIED ADD / EDIT BRANCH MODAL */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl sm:p-6">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-extrabold text-slate-900">
                {editingBranch ? `Edit ${editingBranch.name}` : 'Add Branch'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveBranch} className="space-y-4">
              {modalError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
                  {modalError}
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="space-y-1 sm:col-span-2">
                  <Label className="text-xs font-semibold text-slate-700">Branch Name *</Label>
                  <Input
                    value={bName}
                    onChange={(e) => setBName(e.target.value)}
                    placeholder="e.g. Dhaka Head Office"
                    className={inputCls}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold text-slate-700">Short Code</Label>
                  <Input
                    value={bCode}
                    onChange={(e) => setBCode(e.target.value.toUpperCase())}
                    placeholder="e.g. DHK"
                    className={`${inputCls} font-mono`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label className="text-xs font-semibold text-slate-700">Country *</Label>
                  <SearchableCountrySelect
                    value={bCountry}
                    onChange={(countryName) => setBCountry(countryName)}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold text-slate-700">City *</Label>
                  <Input
                    value={bCity}
                    onChange={(e) => setBCity(e.target.value)}
                    placeholder="e.g. Dhaka"
                    className={inputCls}
                  />
                </div>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Address *</Label>
                <Input
                  value={bAddress}
                  onChange={(e) => setBAddress(e.target.value)}
                  placeholder="Street / building address"
                  className={inputCls}
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label className="text-xs font-semibold text-slate-700">
                    Phone{' '}
                    {findCountryByNameOrCode(bCountry)?.dialCode && (
                      <span className="font-mono text-[10.5px] font-bold text-[#E2136E]">
                        ({findCountryByNameOrCode(bCountry)?.dialCode})
                      </span>
                    )}
                  </Label>
                  <div className="flex items-center gap-1.5">
                    {findCountryByNameOrCode(bCountry) && (
                      <span className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs font-bold text-slate-700">
                        <CountryFlag
                          code={findCountryByNameOrCode(bCountry)!.code}
                          className="h-3.5 w-5"
                        />
                        {findCountryByNameOrCode(bCountry)!.dialCode}
                      </span>
                    )}
                    <Input
                      value={bPhone}
                      onChange={(e) => setBPhone(e.target.value)}
                      placeholder={
                        findCountryByNameOrCode(bCountry)
                          ? `${findCountryByNameOrCode(bCountry)!.dialCode} ${findCountryByNameOrCode(bCountry)!.placeholder}`
                          : '+880 17...'
                      }
                      className={inputCls}
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold text-slate-700">Branch Email</Label>
                  <Input
                    type="email"
                    value={bEmail}
                    onChange={(e) => setBEmail(e.target.value)}
                    placeholder="e.g. branch@company.com"
                    className={inputCls}
                  />
                </div>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Branch Manager</Label>
                <select
                  value={bManagerId}
                  onChange={(e) => setBManagerId(e.target.value)}
                  className={selectCls}
                >
                  <option value="">Unassigned</option>
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.fullName} ({emp.employeeCode})
                    </option>
                  ))}
                </select>
              </div>

              {/* Clean Office Hours & Weekly Off Section */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                  <Clock className="h-3.5 w-3.5 text-[#E2136E]" />
                  Office Hours &amp; Weekly Holiday
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold text-slate-600">Start</Label>
                    <Input
                      type="time"
                      value={bStartTime}
                      onChange={(e) => setBStartTime(e.target.value)}
                      className={inputCls}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold text-slate-600">End</Label>
                    <Input
                      type="time"
                      value={bEndTime}
                      onChange={(e) => setBEndTime(e.target.value)}
                      className={inputCls}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold text-slate-600">Grace (min)</Label>
                    <Input
                      type="number"
                      min={0}
                      max={120}
                      value={bGraceMinutes}
                      placeholder="e.g. 15"
                      onChange={(e) => setBGraceMinutes(Number(e.target.value) || 0)}
                      className={inputCls}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold text-slate-600">Weekly Off</Label>
                    <select
                      value={bHoliday}
                      onChange={(e) => setBHoliday(e.target.value)}
                      className={selectCls}
                    >
                      {HOLIDAY_OPTIONS.map((h) => (
                        <option key={h.value} value={h.value}>
                          {h.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex flex-wrap items-center gap-4">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700">
                    <input
                      type="checkbox"
                      checked={bIsActive}
                      onChange={(e) => setBIsActive(e.target.checked)}
                      className="h-4 w-4 accent-[#E2136E]"
                    />
                    Active Branch
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700">
                    <input
                      type="checkbox"
                      checked={bRequireCustodyPhoto}
                      onChange={(e) => setBRequireCustodyPhoto(e.target.checked)}
                      className="h-4 w-4 accent-[#E2136E]"
                    />
                    Require Passport Custody Photo
                  </label>
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setModalOpen(false)}
                    className="h-9 rounded-xl border-slate-200 text-xs font-semibold"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    disabled={saving}
                    className="h-9 rounded-xl bg-[#E2136E] px-5 text-xs font-bold text-white hover:bg-[#c81061]"
                  >
                    {saving ? 'Saving...' : 'Save Branch'}
                  </Button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* SAFE DELETE MODAL */}
      {archivingBranch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-slate-900">
                Delete {archivingBranch.name}?
              </h3>
              <button
                type="button"
                onClick={() => setArchivingBranch(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {deleteError && (
              <div className="mb-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                {deleteError}
              </div>
            )}

            {(archivingBranch.staffCount ?? 0) > 0 && (
              <div className="mb-4 space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">
                  Move {archivingBranch.staffCount} staff to:
                </Label>
                <select
                  value={reassignBranchId}
                  onChange={(e) => setReassignBranchId(e.target.value)}
                  className={selectCls}
                >
                  {branches
                    .filter((b) => b.id !== archivingBranch.id)
                    .map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                </select>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                onClick={() => setArchivingBranch(null)}
                className="h-9 rounded-xl border-slate-200 text-xs font-semibold"
              >
                Cancel
              </Button>
              <Button
                type="button"
                disabled={saving}
                onClick={() => void handleDeleteBranch()}
                className="h-9 rounded-xl bg-rose-600 px-4 text-xs font-bold text-white hover:bg-rose-700"
              >
                {saving ? 'Deleting...' : 'Delete'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
