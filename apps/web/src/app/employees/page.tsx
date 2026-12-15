'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  BadgeCheck,
  Building2,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  FileCheck2,
  Plus,
  RefreshCw,
  ShieldAlert,
  Trash2,
  UserCheck,
  Users,
  XCircle,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { DocumentLightboxModal, formatDocLabel } from '@/components/ui/auth-document-viewer';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { InteractiveDonutCard } from '@/components/ui/interactive-donut-card';
import { Label } from '@/components/ui/label';

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

interface Branch {
  id: string;
  companyId: string;
  code: string;
  name: string;
  country: string;
  city: string;
  address: string;
  isActive: boolean;
}

interface ContractType {
  id: string;
  code: string;
  name: string;
  description?: string;
  defaultMonths: number;
  claimCycleDays: number;
  isActive: boolean;
}

interface EmployeeSummary {
  id: string;
  userId?: string;
  employeeCode: string;
  fullName: string;
  email?: string;
  mobileNumber?: string;
  nationality?: string;
  educationLevel?: string;
  category: string;
  jobCategory?: string;
  position?: string;
  branchId: string;
  branch?: Branch | null;
  reportingManagerId?: string | null;
  reportingManagerName?: string | null;
  employmentLevel: string;
  contractTypeId?: string | null;
  contractType?: ContractType | null;
  contractMonths: number;
  contractStartDate?: string;
  contractEndDate?: string;
  contractStatus: string;
  level3Completed: boolean;
  claimCycleDays: number;
  basicSalary: string;
  currency: string;
  salesCommissionRate: string;
  salesCommissionCategory?: string | null;
  allowancesTotal: string;
  nomineeName?: string;
  nomineeRelation?: string;
  nomineeContact?: string;
  nomineeAddress?: string;
  nomineeWhatsapp?: string;
  nomineeNid?: string;
  nomineeVerificationStatus: string;
  daysUntilExpiry?: number | null;
  expiringSoon?: boolean;
}

interface EmployeeDetail extends EmployeeSummary {
  presentAddress?: string;
  permanentAddress?: string;
  hasReference?: boolean;
  referenceName?: string;
  referenceContact?: string;
  referenceRelationship?: string;
  referenceNotes?: string;
  contractHistory: Array<{
    id: string;
    level: string;
    contractMonths: number;
    claimCycleDays: number;
    startDate: string;
    endDate?: string;
    status: string;
    notes?: string;
  }>;
  compensationHistory: Array<{
    id: string;
    changeKind: string;
    title?: string;
    amount?: string;
    ratePercent?: string;
    currency: string;
    effectiveFrom: string;
    notes?: string;
  }>;
  commissionSummary?: {
    totalEarned: number;
    availableBalance: number;
    settledBalance: number;
  };
  commissions?: Array<{
    id: string;
    commissionAmt: string;
    baseAmount: string;
    status: string;
    createdAt: string;
    serviceCase?: {
      caseCode: string;
      category: string;
      destination?: string | null;
    };
  }>;
  allowances: Array<{
    id: string;
    kind: string;
    title: string;
    amount: string;
    currency: string;
    frequency: string;
    notes?: string;
  }>;
  benefitClaims: Array<{
    id: string;
    periodStart: string;
    periodEnd: string;
    claimDate: string;
    amount: string;
    currency: string;
    status: string;
    paidAt?: string;
    notes?: string;
  }>;
}

interface OnboardingApp {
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
  createdAt: string;
}

const inputCls =
  'border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus-visible:ring-[#E2136E]';
const selectCls =
  'flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 py-0 leading-10 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#E2136E]';

export default function EmployeesAdminPage() {
  const [tab, setTab] = useState<'employees' | 'onboarding' | 'branches' | 'contracts'>('employees');
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [bannerMsg, setBannerMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [employees, setEmployees] = useState<EmployeeSummary[]>([]);
  const [rbacRoles, setRbacRoles] = useState<Array<{ id: string; code: string; name: string }>>([]);
  const [quickRoleId, setQuickRoleId] = useState('');
  const [selectedEmp, setSelectedEmp] = useState<EmployeeDetail | null>(null);
  const [empDocuments, setEmpDocuments] = useState<
    Array<{ id: string; documentType: string; fileName: string; fileSizeBytes: number; createdAt: string }>
  >([]);
  const [lightboxDoc, setLightboxDoc] = useState<{
    id: string;
    documentType: string;
    fileName: string;
    fileSizeBytes: number;
  } | null>(null);
  const [onboardingApps, setOnboardingApps] = useState<OnboardingApp[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [companies, setCompanies] = useState<Array<{ id: string; brandName: string }>>([]);
  const [contractTypes, setContractTypes] = useState<ContractType[]>([]);
  const [expiring, setExpiring] = useState<EmployeeSummary[]>([]);
  const [expiringOpen, setExpiringOpen] = useState(false);
  const [empSearch, setEmpSearch] = useState('');

  const fmtEmpEnum = (v?: string | null) =>
    (v ?? '')
      .replace(/_/g, ' ')
      .toLowerCase()
      .replace(/(^|\s)\S/g, (ch) => ch.toUpperCase());

  const fmtCur = (cur?: string | null) => (cur === 'BDT' || !cur ? '৳' : `${cur} `);

  // Admin action form states
  const [salaryAmt, setSalaryAmt] = useState('');
  const [salaryEff, setSalaryEff] = useState(new Date().toISOString().slice(0, 10));
  const [salaryNotes, setSalaryNotes] = useState('');

  const [commRate, setCommRate] = useState('');
  const [commCat, setCommCat] = useState('Air Ticket & Visa Commission');
  const [commEff, setCommEff] = useState(new Date().toISOString().slice(0, 10));

  const [allowKind, setAllowKind] = useState<'ALLOWANCE' | 'OTHER_BENEFIT'>('ALLOWANCE');
  const [allowTitle, setAllowTitle] = useState('');
  const [allowAmount, setAllowAmount] = useState('');
  const [allowFreq, setAllowFreq] = useState<'MONTHLY' | 'BI_WEEKLY' | 'ONE_TIME'>('MONTHLY');

  const [contractLevel, setContractLevel] = useState('LEVEL_1');
  const [contractTypeId, setContractTypeId] = useState('');
  const [contractMonths, setContractMonths] = useState('3');
  const [contractStart, setContractStart] = useState(new Date().toISOString().slice(0, 10));
  const [claimCycleDays, setClaimCycleDays] = useState('30');
  const [contractNotes, setContractNotes] = useState('');

  const [claimStart, setClaimStart] = useState(new Date().toISOString().slice(0, 10));
  const [claimEnd, setClaimEnd] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 14);
    return d.toISOString().slice(0, 10);
  });
  const [claimAmt, setClaimAmt] = useState('');
  const [claimNotes, setClaimNotes] = useState('');

  // Branch create form
  const [newBranchCode, setNewBranchCode] = useState('');
  const [newBranchName, setNewBranchName] = useState('');
  const [newBranchCity, setNewBranchCity] = useState('Jessore');
  const [newBranchAddress, setNewBranchAddress] = useState('');

  // Contract Type create form
  const [newCtCode, setNewCtCode] = useState('');
  const [newCtName, setNewCtName] = useState('');
  const [newCtMonths, setNewCtMonths] = useState('3');
  const [newCtCycle, setNewCtCycle] = useState('30');
  const [newCtDesc, setNewCtDesc] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    setAuthError(null);
    try {
      const [empRes, obRes, brRes, compRes, ctRes, expRes, rolesRes] = await Promise.all([
        fetch(`${API_BASE}/employees`, { credentials: 'include' }),
        fetch(`${API_BASE}/onboarding`, { credentials: 'include' }),
        fetch(`${API_BASE}/organization/branches`, { credentials: 'include' }),
        fetch(`${API_BASE}/organization/companies`, { credentials: 'include' }),
        fetch(`${API_BASE}/employees/contract-types`, { credentials: 'include' }),
        fetch(`${API_BASE}/employees/contracts/expiring?days=30`, { credentials: 'include' }),
        fetch(`${API_BASE}/rbac/roles`, { credentials: 'include' }),
      ]);
      if (rolesRes.ok) {
        const rList = await rolesRes.json();
        if (Array.isArray(rList)) {
          setRbacRoles(rList.map((r: { id: string; code: string; name: string }) => ({ id: r.id, code: r.code, name: r.name })));
        }
      }

      if (empRes.status === 401 || empRes.status === 403) {
        setAuthError('Please log in as an Administrator to access the HR Admin Panel.');
        setLoading(false);
        return;
      }

      if (empRes.ok) setEmployees(await empRes.json());
      if (obRes.ok) setOnboardingApps(await obRes.json());
      if (brRes.ok) setBranches(await brRes.json());
      if (compRes.ok) setCompanies(await compRes.json());
      if (ctRes.ok) setContractTypes(await ctRes.json());
      if (expRes.ok) setExpiring(await expRes.json());
    } catch {
      setBannerMsg({ type: 'err', text: 'Failed to connect to API server.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
    if (typeof window !== 'undefined') {
      const empId = new URLSearchParams(window.location.search).get('employeeId');
      if (empId) {
        loadEmployeeDetail(empId);
      }
    }
  }, [loadAll]);

  const loadEmployeeDetail = async (id: string) => {
    const [res, docsRes] = await Promise.all([
      fetch(`${API_BASE}/employees/${id}`, { credentials: 'include' }),
      fetch(`${API_BASE}/documents?ownerId=${id}`, { credentials: 'include' }),
    ]);
    if (res.ok) {
      const detail: EmployeeDetail = await res.json();
      setSelectedEmp(detail);
      setSalaryAmt(detail.basicSalary ?? '0');
      setCommRate(detail.salesCommissionRate ?? '0');
      setCommCat(detail.salesCommissionCategory ?? 'Air Ticket & Visa Commission');
      setContractLevel(detail.employmentLevel);
      setContractTypeId(detail.contractTypeId ?? '');
      setContractMonths(String(detail.contractMonths ?? 3));
      setClaimCycleDays(String(detail.claimCycleDays ?? 30));
    }
    if (docsRes.ok) {
      setEmpDocuments(await docsRes.json());
    } else {
      setEmpDocuments([]);
    }
  };

  const apiAction = async (
    url: string,
    method: 'POST' | 'PATCH' | 'DELETE',
    body?: unknown,
    successText?: string,
  ) => {
    setBannerMsg(null);
    try {
      const res = await fetch(`${API_BASE}${url}`, {
        method,
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = Array.isArray(json.message)
          ? json.message.join(', ')
          : typeof json.message === 'string' && json.message.trim()
            ? json.message
            : 'Operation failed. Please check your inputs.';
        setBannerMsg({ type: 'err', text: msg });
        return false;
      }
      if (successText) {
        setBannerMsg({ type: 'ok', text: successText });
      }
      await loadAll();
      if (selectedEmp) {
        await loadEmployeeDetail(selectedEmp.id);
      }
      return true;
    } catch {
      setBannerMsg({ type: 'err', text: 'Network error while communicating with server.' });
      return false;
    }
  };

  if (authError) {
    return (
      <AppShell title="HR Admin Panel">
        <div className="mx-auto max-w-lg rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center">
          <ShieldAlert className="mx-auto h-10 w-10 text-amber-600" />
          <h2 className="mt-3 text-lg font-bold text-slate-900">Administrator Login Required</h2>
          <p className="mt-1 text-xs text-slate-600">{authError}</p>
          <Link href="/login">
            <Button className="mt-4 bg-[#E2136E] text-white hover:bg-[#c81061]">
              Go to Login
            </Button>
          </Link>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell title="HR & Employee Management Admin Panel">
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-extrabold tracking-tight text-slate-900">
              <Users className="h-6 w-6 text-[#E2136E]" />
              Employee Registration &amp; HR Admin Panel
            </h1>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              onClick={loadAll}
              disabled={loading}
              className="gap-1.5 border-slate-200 bg-white text-xs text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
            <Link href="/onboarding">
              <Button className="gap-1.5 bg-[#E2136E] text-xs text-white hover:bg-[#c81061]">
                <Plus className="h-3.5 w-3.5" />
                New Registration
              </Button>
            </Link>
          </div>
        </div>

        {expiring.length > 0 && (
          <div className="rounded-2xl border border-amber-200/90 bg-amber-50/80 px-4 py-3 text-xs text-amber-900">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                <span className="font-bold">Contract Expiration Alert:</span>
                <span>{expiring.length} contract(s) expiring within 30 days</span>
              </div>
              <button
                type="button"
                onClick={() => setExpiringOpen((v) => !v)}
                className="rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-900 transition hover:bg-amber-100"
              >
                {expiringOpen ? 'Hide List' : 'View List'}
              </button>
            </div>
            {expiringOpen && (
              <div className="mt-2.5 grid gap-1.5 border-t border-amber-200/80 pt-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {expiring.map((e) => (
                  <button
                    key={e.id}
                    type="button"
                    onClick={() => loadEmployeeDetail(e.id)}
                    className="flex items-center justify-between rounded-xl bg-white/80 px-2.5 py-1.5 text-left text-[11px] font-medium hover:bg-white"
                  >
                    <span className="truncate font-semibold text-slate-800">{e.fullName}</span>
                    <span className="shrink-0 tabular-nums text-amber-700">
                      {e.contractEndDate?.slice(0, 10)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {bannerMsg && (
          <div
            className={`flex items-center gap-2 rounded-xl border p-3 text-xs font-medium ${
              bannerMsg.type === 'ok'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-rose-200 bg-rose-50 text-rose-800'
            }`}
          >
            {bannerMsg.type === 'ok' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <XCircle className="h-4 w-4 shrink-0" />
            )}
            <span>{bannerMsg.text}</span>
          </div>
        )}

        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
          {[
            { id: 'employees', label: `Employees & Compensation (${employees.length})` },
            { id: 'onboarding', label: `Onboarding Queue (${onboardingApps.length})` },
            { id: 'branches', label: `Branches (${branches.length})` },
            { id: 'contracts', label: `Contract Types (${contractTypes.length})` },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as typeof tab)}
              className={`rounded-xl px-4 py-2 text-xs font-semibold transition ${
                tab === item.id
                  ? 'bg-[#E2136E] text-white shadow-sm'
                  : 'border border-slate-200 bg-white text-slate-600 hover:border-[#E2136E]/40'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* TAB 1: EMPLOYEES & COMPENSATION */}
        {tab === 'employees' && (
          <div className="grid gap-5 lg:grid-cols-12">
            <div className="min-w-0 space-y-3 lg:col-span-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-slate-800">Registered Employees</h2>
                <input
                  value={empSearch}
                  onChange={(e) => setEmpSearch(e.target.value)}
                  placeholder="Search name, ID, branch..."
                  className="h-8 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-800 outline-none focus:border-[#E2136E] sm:w-52"
                />
              </div>
              {employees.length === 0 ? (
                <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-500">
                  No approved employees yet. Approve a submission from the Onboarding Queue tab to create an employee profile.
                </div>
              ) : (
                <div className="max-h-[680px] space-y-2.5 overflow-y-auto pr-1">
                {employees
                  .filter((emp) => {
                    const q = empSearch.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      emp.fullName.toLowerCase().includes(q) ||
                      emp.employeeCode.toLowerCase().includes(q) ||
                      (emp.branch?.name ?? '').toLowerCase().includes(q) ||
                      (emp.position ?? '').toLowerCase().includes(q)
                    );
                  })
                  .map((emp) => (
                  <button
                    key={emp.id}
                    type="button"
                    onClick={() => {
                      setAllowTitle('');
                      setAllowAmount('');
                      setBannerMsg(null);
                      loadEmployeeDetail(emp.id);
                    }}
                    className={`w-full rounded-2xl border p-4 text-left transition ${
                      selectedEmp?.id === emp.id
                        ? 'border-[#E2136E] bg-[#E2136E]/5 shadow-sm'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-slate-900">{emp.fullName}</p>
                        <p className="text-[11px] text-slate-500">
                          {emp.employeeCode} • {emp.jobCategory ?? emp.category} — {emp.position ?? 'Staff'}
                        </p>
                      </div>
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-bold text-slate-700">
                        {fmtEmpEnum(emp.employmentLevel)} ({emp.contractMonths}m)
                      </span>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-2 text-[11px] text-slate-600">
                      <span>Branch: {emp.branch?.name ?? 'Unassigned'}</span>
                      <span>• Salary: {fmtCur(emp.currency)}{Number(emp.basicSalary).toLocaleString()}</span>
                      <span>• Nominee: {fmtEmpEnum(emp.nomineeVerificationStatus)}</span>
                    </div>
                  </button>
                ))}
                </div>
              )}
            </div>

            <div className="lg:col-span-7">
              {!selectedEmp ? (
                <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-xs text-slate-500">
                  Select an employee on the left to manage Basic Salary, Sales Commission, Allowances, Branch, Reporting Manager, Contract Progression, Nominee Verification, and 15-Day Benefit Claims.
                </div>
              ) : (
                <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
                    <div>
                      <h3 className="text-lg font-extrabold text-slate-900">{selectedEmp.fullName}</h3>
                      <p className="text-xs text-slate-500">
                        {selectedEmp.employeeCode} • {selectedEmp.email} • {selectedEmp.mobileNumber}
                      </p>
                      <p className="mt-1 text-xs text-slate-600">
                        Nationality: <strong>{selectedEmp.nationality ?? 'N/A'}</strong> • Education:{' '}
                        <strong>
                          {selectedEmp.educationLevel
                            ? fmtEmpEnum(selectedEmp.educationLevel)
                            : 'N/A'}
                        </strong>
                      </p>
                      {selectedEmp.hasReference && (
                        <p className="mt-1 text-xs text-slate-600">
                          Reference: <strong>{selectedEmp.referenceName}</strong> ({selectedEmp.referenceRelationship}) — {selectedEmp.referenceContact}
                        </p>
                      )}
                    </div>
                    <div className="text-right text-xs">
                      <span className="inline-block rounded-full bg-[#E2136E]/10 px-3 py-1 font-bold text-[#E2136E]">
                        {fmtEmpEnum(selectedEmp.employmentLevel)} • {selectedEmp.contractMonths} Months
                      </span>
                      {selectedEmp.contractEndDate && (
                        <p className="mt-1 text-[11px] text-slate-500">
                          Ends: {selectedEmp.contractEndDate.slice(0, 10)}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Branch & Reporting Manager */}
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold text-slate-700">Assigned Branch</Label>
                      <select
                        value={selectedEmp.branchId}
                        onChange={(e) =>
                          apiAction(
                            `/employees/${selectedEmp.id}/branch`,
                            'PATCH',
                            { branchId: e.target.value },
                            'Branch updated.',
                          )
                        }
                        className={selectCls}
                      >
                        {branches
                          .filter((b) => b.isActive || b.id === selectedEmp.branchId)
                          .map((b) => (
                            <option key={b.id} value={b.id}>
                              {b.name} — {b.city}
                              {b.isActive ? '' : ' (OFF)'}
                            </option>
                          ))}
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold text-slate-700">Reporting Manager</Label>
                      <select
                        value={selectedEmp.reportingManagerId ?? ''}
                        onChange={(e) =>
                          apiAction(
                            `/employees/${selectedEmp.id}/manager`,
                            'PATCH',
                            { managerId: e.target.value || null },
                            'Reporting manager updated.',
                          )
                        }
                        className={selectCls}
                      >
                        <option value="">Unassigned</option>
                        {employees
                          .filter((m) => m.id !== selectedEmp.id)
                          .map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.fullName} ({m.employeeCode})
                            </option>
                          ))}
                      </select>
                    </div>
                  </div>

                  {/* Quick RBAC Role Switcher */}
                  {rbacRoles.length > 0 && selectedEmp.userId && (
                    <div className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5">
                      <div className="min-w-[200px] flex-1 space-y-1.5">
                        <Label className="text-xs font-bold text-slate-700">
                          Quick Role &amp; Access Level Assignment
                        </Label>
                        <select
                          value={quickRoleId}
                          onChange={(e) => setQuickRoleId(e.target.value)}
                          className={selectCls}
                        >
                          <option value="">Select Role to Assign...</option>
                          {rbacRoles.map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.name} ({r.code})
                            </option>
                          ))}
                        </select>
                      </div>
                      <Button
                        type="button"
                        disabled={!quickRoleId}
                        onClick={() => {
                          if (!quickRoleId || !selectedEmp.userId) return;
                          apiAction(
                            `/rbac/assignments`,
                            'POST',
                            { userId: selectedEmp.userId, roleId: quickRoleId, branchId: selectedEmp.branchId },
                            `Assigned new role to ${selectedEmp.fullName}.`,
                          );
                          setQuickRoleId('');
                        }}
                        className="h-10 bg-[#E2136E] px-4 text-xs font-bold text-white hover:bg-[#c8105f]"
                      >
                        Assign Role
                      </Button>
                    </div>
                  )}

                  {/* Compensation Section: Basic Salary & Sales Commission */}
                  <div className="grid gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2">
                    <div className="space-y-2">
                      <h4 className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                        <CreditCard className="h-3.5 w-3.5 text-[#E2136E]" />
                        Basic Salary ({selectedEmp.currency})
                      </h4>
                      <Input
                        value={salaryAmt}
                        onChange={(e) => setSalaryAmt(e.target.value)}
                        placeholder="Basic Salary"
                        className={inputCls}
                      />
                      <Input
                        type="date"
                        value={salaryEff}
                        onChange={(e) => setSalaryEff(e.target.value)}
                        className={inputCls}
                      />
                      <Input
                        value={salaryNotes}
                        onChange={(e) => setSalaryNotes(e.target.value)}
                        placeholder="Revision notes"
                        className={inputCls}
                      />
                      <Button
                        size="sm"
                        className="w-full bg-[#E2136E] text-xs text-white hover:bg-[#c81061]"
                        onClick={() =>
                          apiAction(
                            `/employees/${selectedEmp.id}/salary`,
                            'PATCH',
                            {
                              basicSalary: salaryAmt,
                              currency: selectedEmp.currency,
                              effectiveFrom: salaryEff,
                              notes: salaryNotes || undefined,
                            },
                            'Basic salary updated & recorded in history.',
                          )
                        }
                      >
                        Save Basic Salary
                      </Button>
                    </div>

                    <div className="space-y-2">
                      <h4 className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                        <BadgeCheck className="h-3.5 w-3.5 text-[#E2136E]" />
                        Sales Commission (%)
                      </h4>
                      <Input
                        value={commRate}
                        onChange={(e) => setCommRate(e.target.value)}
                        placeholder="Rate % (e.g. 5.5)"
                        className={inputCls}
                      />
                      <Input
                        value={commCat}
                        onChange={(e) => setCommCat(e.target.value)}
                        placeholder="Commission Category"
                        className={inputCls}
                      />
                      <Input
                        type="date"
                        value={commEff}
                        onChange={(e) => setCommEff(e.target.value)}
                        className={inputCls}
                      />
                      <Button
                        size="sm"
                        className="w-full bg-slate-900 text-xs text-white hover:bg-slate-800"
                        onClick={() =>
                          apiAction(
                            `/employees/${selectedEmp.id}/commission`,
                            'PATCH',
                            {
                              ratePercent: commRate,
                              category: commCat,
                              effectiveFrom: commEff,
                            },
                            'Sales commission updated & recorded in history.',
                          )
                        }
                      >
                        Save Sales Commission
                      </Button>

                      <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs">
                        <div className="font-bold text-emerald-900">
                          Commission Wallet Balance: ৳
                          {(selectedEmp.commissionSummary?.availableBalance ?? 0).toLocaleString()}
                        </div>
                        <div className="mt-0.5 text-[11px] text-emerald-700">
                          Total Earned: ৳{(selectedEmp.commissionSummary?.totalEarned ?? 0).toLocaleString()} • Settled: ৳
                          {(selectedEmp.commissionSummary?.settledBalance ?? 0).toLocaleString()}
                        </div>
                        {selectedEmp.commissions && selectedEmp.commissions.length > 0 && (
                          <div className="mt-2 max-h-28 space-y-1 overflow-y-auto border-t border-emerald-200/70 pt-2">
                            {selectedEmp.commissions.slice(0, 6).map((cm) => (
                              <div key={cm.id} className="flex items-center justify-between text-[11px]">
                                <span className="truncate font-medium text-slate-700">
                                  {cm.serviceCase?.caseCode ?? 'Case'} ({fmtEmpEnum(cm.status)})
                                </span>
                                <span className="font-bold text-emerald-700">
                                  +৳{Number(cm.commissionAmt).toLocaleString()}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Interactive Employee Balance & Compensation Donut Chart */}
                  <InteractiveDonutCard
                    title="Employee Balance & Compensation Overview"
                    totalLabel="Total Package"
                    size={195}
                    strokeWidth={24}
                    data={[
                      {
                        label: 'Commission Balance',
                        value: selectedEmp.commissionSummary?.availableBalance ?? 0,
                        color: '#E2136E',
                      },
                      {
                        label: 'Settled Commissions',
                        value: selectedEmp.commissionSummary?.settledBalance ?? 0,
                        color: '#10b981',
                      },
                      {
                        label: 'Basic Salary',
                        value: Number(selectedEmp.basicSalary || 0),
                        color: '#2563eb',
                      },
                      {
                        label: 'Allowances',
                        value: Number(selectedEmp.allowancesTotal || 0),
                        color: '#f59e0b',
                      },
                    ]}
                  />

                  {/* Allowances & Other Benefits */}
                  <div className="space-y-3 rounded-xl border border-slate-200 p-4">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-bold text-slate-900">
                        Allowances &amp; Other Benefits (Total: {selectedEmp.currency}{' '}
                        {Number(selectedEmp.allowancesTotal).toLocaleString()})
                      </h4>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-4">
                      <select
                        value={allowKind}
                        onChange={(e) => setAllowKind(e.target.value as 'ALLOWANCE' | 'OTHER_BENEFIT')}
                        className={selectCls}
                      >
                        <option value="ALLOWANCE">Allowance</option>
                        <option value="OTHER_BENEFIT">Other Benefit</option>
                      </select>
                      <Input
                        value={allowTitle}
                        onChange={(e) => setAllowTitle(e.target.value)}
                        placeholder="Title (e.g. Transport)"
                        className={inputCls}
                      />
                      <Input
                        value={allowAmount}
                        onChange={(e) => setAllowAmount(e.target.value)}
                        placeholder="Amount"
                        className={inputCls}
                      />
                      <div className="flex gap-1.5">
                        <select
                          value={allowFreq}
                          onChange={(e) => setAllowFreq(e.target.value as typeof allowFreq)}
                          className={selectCls}
                        >
                          <option value="MONTHLY">Monthly</option>
                          <option value="BI_WEEKLY">15-Day</option>
                          <option value="ONE_TIME">One-Time</option>
                        </select>
                        <Button
                          size="sm"
                          className="bg-[#E2136E] text-white hover:bg-[#c81061]"
                          onClick={() =>
                            apiAction(
                              `/employees/${selectedEmp.id}/allowances`,
                              'POST',
                              {
                                kind: allowKind,
                                title: allowTitle,
                                amount: allowAmount,
                                currency: selectedEmp.currency,
                                frequency: allowFreq,
                              },
                              'Allowance/Benefit added.',
                            )
                          }
                        >
                          Add
                        </Button>
                      </div>
                    </div>
                    {selectedEmp.allowances.length > 0 && (
                      <div className="space-y-1.5">
                        {selectedEmp.allowances.map((al) => (
                          <div
                            key={al.id}
                            className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-1.5 text-xs"
                          >
                            <span>
                              <strong>{al.title}</strong> ({al.kind} • {al.frequency}) — {al.currency}{' '}
                              {Number(al.amount).toLocaleString()}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                apiAction(
                                  `/employees/${selectedEmp.id}/allowances/${al.id}`,
                                  'DELETE',
                                  undefined,
                                  'Allowance removed.',
                                )
                              }
                              className="text-rose-600 hover:text-rose-800"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Contract Progression & Custom Period */}
                  <div className="space-y-3 rounded-xl border border-slate-200 p-4">
                    <h4 className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                      <CalendarClock className="h-3.5 w-3.5 text-[#E2136E]" />
                      Contract Level, Type &amp; Progression
                    </h4>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <select
                        value={contractLevel}
                        onChange={(e) => {
                          const lvl = e.target.value;
                          setContractLevel(lvl);
                          if (lvl === 'LEVEL_1') {
                            setContractMonths('3');
                            setClaimCycleDays('30');
                          } else if (lvl === 'LEVEL_2') {
                            setContractMonths('6');
                            setClaimCycleDays('15');
                          } else if (lvl === 'LEVEL_3') {
                            setContractMonths('12');
                            setClaimCycleDays('30');
                          }
                        }}
                        className={selectCls}
                      >
                        <option value="LEVEL_1">Level 1 (3 Months)</option>
                        <option value="LEVEL_2">Level 2 (6 Months • 15-Day Claim)</option>
                        <option value="LEVEL_3">Level 3 (12 Months)</option>
                        <option
                          value="CUSTOM"
                          disabled={!selectedEmp.level3Completed && selectedEmp.employmentLevel !== 'LEVEL_3'}
                        >
                          Custom (Requires Level 3 Completion)
                        </option>
                      </select>
                      <select
                        value={contractTypeId}
                        onChange={(e) => setContractTypeId(e.target.value)}
                        className={selectCls}
                      >
                        <option value="">Select Contract Type</option>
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
                    </div>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <Input
                        type="number"
                        value={contractMonths}
                        onChange={(e) => setContractMonths(e.target.value)}
                        placeholder="Months"
                        className={inputCls}
                      />
                      <Input
                        type="number"
                        value={claimCycleDays}
                        onChange={(e) => setClaimCycleDays(e.target.value)}
                        placeholder="Claim Cycle Days (15 or 30)"
                        className={inputCls}
                      />
                      <Input
                        value={contractNotes}
                        onChange={(e) => setContractNotes(e.target.value)}
                        placeholder="Approval / Progression notes"
                        className={inputCls}
                      />
                    </div>
                    <Button
                      size="sm"
                      className="bg-slate-900 text-xs text-white hover:bg-slate-800"
                      onClick={() => {
                        if (contractTypes.length > 0 && !contractTypeId) {
                          setBannerMsg({ type: 'err', text: 'Please select a Contract Type before assigning.' });
                          return;
                        }
                        apiAction(
                          `/employees/${selectedEmp.id}/contracts`,
                          'POST',
                          {
                            employmentLevel: contractLevel,
                            contractTypeId: contractTypeId || undefined,
                            contractMonths: Number(contractMonths),
                            startDate: contractStart,
                            claimCycleDays: Number(claimCycleDays),
                            notes: contractNotes || undefined,
                          },
                          'Contract progression updated & logged.',
                        );
                      }}
                    >
                      Assign / Progress Contract
                    </Button>
                    {selectedEmp.contractHistory.length > 0 && (
                      <div className="space-y-1 pt-2 text-[11px] text-slate-600">
                        <p className="font-bold text-slate-700">Contract History:</p>
                        {selectedEmp.contractHistory.map((ch) => (
                          <div key={ch.id} className="flex justify-between rounded bg-slate-50 px-2.5 py-1">
                            <span>
                              {ch.level} ({ch.contractMonths}m, {ch.claimCycleDays}d cycle) — {ch.status}
                            </span>
                            <span>
                              {ch.startDate.slice(0, 10)} → {ch.endDate?.slice(0, 10) ?? 'Open'}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Nominee Verification */}
                  <div className="space-y-2 rounded-xl border border-slate-200 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                        <UserCheck className="h-3.5 w-3.5 text-[#E2136E]" />
                        Nominee Information &amp; Verification ({selectedEmp.nomineeVerificationStatus})
                      </h4>
                      <div className="flex gap-2">
                        {(['PENDING', 'VERIFIED', 'REJECTED'] as const).map((st) => (
                          <Button
                            key={st}
                            size="sm"
                            variant={selectedEmp.nomineeVerificationStatus === st ? 'default' : 'outline'}
                            className={`h-7 text-[11px] ${
                              selectedEmp.nomineeVerificationStatus === st
                                ? 'bg-slate-900 text-white hover:bg-slate-800'
                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                            }`}
                            onClick={() =>
                              apiAction(
                                `/employees/${selectedEmp.id}/nominee-verification`,
                                'PATCH',
                                { status: st },
                                `Nominee marked as ${st}.`,
                              )
                            }
                          >
                            {st}
                          </Button>
                        ))}
                      </div>
                    </div>
                    <div className="grid gap-1 text-xs text-slate-600 sm:grid-cols-2">
                      <p>Name: <strong>{selectedEmp.nomineeName ?? 'N/A'}</strong></p>
                      <p>Relation: <strong>{selectedEmp.nomineeRelation ?? 'N/A'}</strong></p>
                      <p>Contact: <strong>{selectedEmp.nomineeContact ?? 'N/A'}</strong></p>
                      <p>WhatsApp: <strong>{selectedEmp.nomineeWhatsapp ?? 'N/A'}</strong></p>
                      <p className="sm:col-span-2">Address: <strong>{selectedEmp.nomineeAddress ?? 'N/A'}</strong></p>
                    </div>
                  </div>

                  {/* Employee Stored Documents (Role-Based Access) */}
                  <div className="space-y-2 rounded-xl border border-slate-200 p-4">
                    <h4 className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                      <FileCheck2 className="h-3.5 w-3.5 text-[#E2136E]" />
                      Employee Documents ({empDocuments.length})
                    </h4>
                    {empDocuments.length === 0 ? (
                      <p className="text-xs text-slate-500">No documents uploaded for this employee yet.</p>
                    ) : (
                      <div className="grid gap-2 sm:grid-cols-2">
                        {empDocuments.map((doc) => (
                          <button
                            key={doc.id}
                            type="button"
                            onClick={() => setLightboxDoc(doc)}
                            className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-left text-xs hover:border-[#E2136E]"
                          >
                            <div className="min-w-0">
                              <p className="truncate font-semibold text-slate-800">{formatDocLabel(doc.documentType)}</p>
                              <p className="truncate text-[10px] text-slate-500">
                                {doc.fileName} • {Math.max(1, Math.round(doc.fileSizeBytes / 1024))} KB
                              </p>
                            </div>
                            <span className="ml-2 shrink-0 font-semibold text-[#E2136E]">View</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Level-Based Benefit Claim Cycle (15-Day for Level 2) */}
                  <div className="space-y-3 rounded-xl border border-slate-200 p-4">
                    <h4 className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                      <FileCheck2 className="h-3.5 w-3.5 text-[#E2136E]" />
                      Salary &amp; Benefits Claim Cycle ({selectedEmp.claimCycleDays}-Day Policy)
                    </h4>
                    <div className="grid gap-2 sm:grid-cols-4">
                      <Input
                        type="date"
                        value={claimStart}
                        onChange={(e) => setClaimStart(e.target.value)}
                        className={inputCls}
                      />
                      <Input
                        type="date"
                        value={claimEnd}
                        onChange={(e) => setClaimEnd(e.target.value)}
                        className={inputCls}
                      />
                      <Input
                        value={claimAmt}
                        onChange={(e) => setClaimAmt(e.target.value)}
                        placeholder="Claim Amount"
                        className={inputCls}
                      />
                      <Button
                        size="sm"
                        className="bg-[#E2136E] text-xs text-white hover:bg-[#c81061]"
                        onClick={() =>
                          apiAction(
                            `/employees/${selectedEmp.id}/claims`,
                            'POST',
                            {
                              periodStart: claimStart,
                              periodEnd: claimEnd,
                              amount: claimAmt,
                              currency: selectedEmp.currency,
                              notes: claimNotes || undefined,
                            },
                            'Benefit claim submitted.',
                          )
                        }
                      >
                        Submit Claim
                      </Button>
                    </div>
                    {selectedEmp.benefitClaims.length > 0 && (
                      <div className="space-y-1.5">
                        {selectedEmp.benefitClaims.map((cl) => (
                          <div
                            key={cl.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs"
                          >
                            <span>
                              {cl.periodStart.slice(0, 10)} → {cl.periodEnd.slice(0, 10)} •{' '}
                              <strong>
                                {cl.currency} {Number(cl.amount).toLocaleString()}
                              </strong>{' '}
                              • <span className="font-bold">{cl.status}</span>
                            </span>
                            <div className="flex gap-1.5">
                              {cl.status === 'PENDING' && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-6 px-2 text-[10px]"
                                  onClick={() =>
                                    apiAction(
                                      `/employees/claims/${cl.id}`,
                                      'PATCH',
                                      { status: 'APPROVED' },
                                      'Claim approved.',
                                    )
                                  }
                                >
                                  Approve
                                </Button>
                              )}
                              {(cl.status === 'PENDING' || cl.status === 'APPROVED') && (
                                <Button
                                  size="sm"
                                  className="h-6 bg-emerald-600 px-2 text-[10px] text-white hover:bg-emerald-700"
                                  onClick={() =>
                                    apiAction(
                                      `/employees/claims/${cl.id}`,
                                      'PATCH',
                                      { status: 'PAID' },
                                      'Claim marked as PAID.',
                                    )
                                  }
                                >
                                  Mark Paid
                                </Button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: ONBOARDING QUEUE */}
        {tab === 'onboarding' && (
          <div className="space-y-3">
            {onboardingApps.map((app) => (
              <div
                key={app.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
              >
                <div>
                  <p className="text-sm font-bold text-slate-900">
                    {app.fullName}{' '}
                    <span className="text-xs font-normal text-slate-500">
                      ({app.generatedEmployeeId})
                    </span>
                  </p>
                  <p className="text-xs text-slate-500">
                    {app.email} • {app.mobileNumber} • {app.jobCategory ?? app.employeeCategory} —{' '}
                    {app.position ?? 'Applicant'}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-600">
                    Nominee: <strong>{app.nomineeName}</strong> (WhatsApp: {app.nomineeWhatsappNumber ?? 'N/A'}) •
                    Nominee Status: <strong>{app.nomineeVerificationStatus}</strong>
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-slate-100 px-3 py-1 text-[11px] font-bold text-slate-700">
                    {app.status}
                  </span>
                  {app.nomineeVerificationStatus === 'PENDING' && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="text-xs"
                      onClick={() =>
                        apiAction(
                          `/onboarding/${app.id}/nominee-verification`,
                          'PATCH',
                          { status: 'VERIFIED' },
                          'Nominee verified.',
                        )
                      }
                    >
                      Verify Nominee
                    </Button>
                  )}
                  {(app.status === 'SUBMITTED' || app.status === 'UNDER_REVIEW') && (
                    <>
                      <Button
                        size="sm"
                        className="bg-emerald-600 text-xs text-white hover:bg-emerald-700"
                        onClick={() =>
                          apiAction(
                            `/onboarding/${app.id}/status`,
                            'PATCH',
                            { status: 'APPROVED' },
                            'Application approved and Employee Profile created.',
                          )
                        }
                      >
                        Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="border-rose-300 text-xs text-rose-700 hover:bg-rose-50"
                        onClick={() =>
                          apiAction(
                            `/onboarding/${app.id}/status`,
                            'PATCH',
                            { status: 'REJECTED', notes: 'Rejected by Admin' },
                            'Application rejected.',
                          )
                        }
                      >
                        Reject
                      </Button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* TAB 3: BRANCHES */}
        {tab === 'branches' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E2136E]/20 bg-[#E2136E]/[0.04] px-4 py-3">
              <div>
                <p className="text-sm font-bold text-slate-900">Branch & Organization Feature Hub</p>
                <p className="text-xs text-slate-600">
                  Configure branch managers, shift policies, enabled service sectors, monthly revenue targets, and custom invoice prefixes.
                </p>
              </div>
              <Link
                href="/organization"
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#E2136E] px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-[#c81061]"
              >
                <Building2 className="h-3.5 w-3.5" />
                Open Branch Management →
              </Link>
            </div>
            <div className="grid gap-5 lg:grid-cols-12">
            <div className="space-y-3 lg:col-span-7">
              {branches.map((b) => (
                <div
                  key={b.id}
                  className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
                >
                  <div>
                    <p className="flex items-center gap-2 text-sm font-bold text-slate-900">
                      <Building2 className="h-4 w-4 text-[#E2136E]" />
                      {b.name} <span className="font-mono text-xs text-slate-400">({b.code})</span>
                    </p>
                    <p className="mt-1 text-xs text-slate-600">
                      {b.address} • {b.city}, {b.country}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        apiAction(
                          `/organization/branches/${b.id}/status`,
                          'PATCH',
                          { isActive: !b.isActive },
                          `Branch "${b.name}" turned ${!b.isActive ? 'ON' : 'OFF'}.`,
                        )
                      }
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-bold transition ${
                        b.isActive
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                          : 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
                      }`}
                    >
                      <span>{b.isActive ? 'Active • ON' : 'OFF'}</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-5">
              <h3 className="text-sm font-bold text-slate-900">Add New Branch</h3>
              <Input
                placeholder="Branch Code (e.g. JSR-L5)"
                value={newBranchCode}
                onChange={(e) => setNewBranchCode(e.target.value)}
                className={inputCls}
              />
              <Input
                placeholder="Branch Name"
                value={newBranchName}
                onChange={(e) => setNewBranchName(e.target.value)}
                className={inputCls}
              />
              <Input
                placeholder="City"
                value={newBranchCity}
                onChange={(e) => setNewBranchCity(e.target.value)}
                className={inputCls}
              />
              <Input
                placeholder="Full Address (e.g. Jessore, Jess Tower, Level 3, Room 309)"
                value={newBranchAddress}
                onChange={(e) => setNewBranchAddress(e.target.value)}
                className={inputCls}
              />
              <Button
                className="w-full bg-[#E2136E] text-xs text-white hover:bg-[#c81061]"
                onClick={() =>
                  apiAction(
                    '/organization/branches',
                    'POST',
                    {
                      companyId: companies[0]?.id,
                      code: newBranchCode,
                      name: newBranchName,
                      country: 'Bangladesh',
                      city: newBranchCity,
                      address: newBranchAddress,
                    },
                    'New branch created.',
                  )
                }
              >
                Create Branch
              </Button>
            </div>
            </div>
          </div>
        )}

        {/* TAB 4: CONTRACT TYPES */}
        {tab === 'contracts' && (
          <div className="grid gap-5 lg:grid-cols-12">
            <div className="space-y-3 lg:col-span-7">
              {contractTypes.map((ct) => (
                <div
                  key={ct.id}
                  className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
                >
                  <div>
                    <p className="text-sm font-bold text-slate-900">
                      {ct.name} <span className="font-mono text-xs text-slate-400">({ct.code})</span>
                    </p>
                    <p className="mt-1 text-xs text-slate-600">
                      Default Duration: <strong>{ct.defaultMonths} Months</strong> • Claim Cycle:{' '}
                      <strong>{ct.claimCycleDays} Days</strong>
                    </p>
                    {ct.description && (
                      <p className="mt-1 text-[11px] text-slate-500">{ct.description}</p>
                    )}
                  </div>
                </div>
              ))}
            </div>
            <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-5">
              <h3 className="text-sm font-bold text-slate-900">Create Contract Type</h3>
              <Input
                placeholder="Code (e.g. CUSTOM_24M)"
                value={newCtCode}
                onChange={(e) => setNewCtCode(e.target.value)}
                className={inputCls}
              />
              <Input
                placeholder="Contract Type Name"
                value={newCtName}
                onChange={(e) => setNewCtName(e.target.value)}
                className={inputCls}
              />
              <div className="grid grid-cols-2 gap-2">
                <Input
                  type="number"
                  placeholder="Months"
                  value={newCtMonths}
                  onChange={(e) => setNewCtMonths(e.target.value)}
                  className={inputCls}
                />
                <Input
                  type="number"
                  placeholder="Claim Cycle Days"
                  value={newCtCycle}
                  onChange={(e) => setNewCtCycle(e.target.value)}
                  className={inputCls}
                />
              </div>
              <Input
                placeholder="Description"
                value={newCtDesc}
                onChange={(e) => setNewCtDesc(e.target.value)}
                className={inputCls}
              />
              <Button
                className="w-full bg-[#E2136E] text-xs text-white hover:bg-[#c81061]"
                onClick={() =>
                  apiAction(
                    '/employees/contract-types',
                    'POST',
                    {
                      code: newCtCode,
                      name: newCtName,
                      defaultMonths: Number(newCtMonths),
                      claimCycleDays: Number(newCtCycle),
                      description: newCtDesc || undefined,
                    },
                    'Contract type created.',
                  )
                }
              >
                Create Contract Type
              </Button>
            </div>
          </div>
        )}
      </div>
      <DocumentLightboxModal doc={lightboxDoc} onClose={() => setLightboxDoc(null)} />
    </AppShell>
  );
}
