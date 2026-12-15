'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Award,
  Calendar,
  CheckCircle2,
  Clock,
  Coffee,
  FileSpreadsheet,
  Play,
  Printer,
  Search,
  TrendingUp,
  UserPlus,
  Wallet,
} from 'lucide-react';
import {
  CorporatePayslipModal,
  type CorporatePayslipData,
} from '@/components/finance/CorporatePayslipModal';
import { InteractiveDonutCard } from '@/components/ui/interactive-donut-card';

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

interface HistoryItem {
  id: string;
  type: 'SALARY' | 'COMMISSION';
  title: string;
  source: string;
  amount: number;
  status: string;
  earnedAt: string;
  paidAt: string | null;
  payslip?: CorporatePayslipData;
}

interface EmployeeDashboardData {
  profile: {
    fullName: string;
    employeeCode: string;
    position: string;
    department: string;
    branchName: string;
    baseSalary: number;
  };
  todayDuty: {
    checkInAt: string | null;
    checkOutAt: string | null;
    status: string;
    workedMinutes: number;
    shiftStart: string;
    shiftEnd: string;
  };
  performance: {
    scorePct: number;
    grade: string;
    punctualityPct: number;
    presentDays: number;
    lateDays: number;
    completedCases: number;
    activeCases: number;
    totalWorkHours: number;
    tips: string[];
  };
  earnings: {
    monthlySalary: number;
    totalCommissionEarned: number;
    paidCommission: number;
    pendingCommission: number;
    totalSalaryPaid: number;
  };
  salarySchedule?: {
    payDayOfMonth: number;
    payTiming: 'NEXT_MONTH' | 'SAME_MONTH';
    currentMonth: string;
    nextScheduledPayDate: string;
    joiningDate?: string | null;
  };
  history: HistoryItem[];
}

function formatHMS(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function fmtDate(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

function fmtTime(iso: string | null): string {
  if (!iso) return 'Not Checked In';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
}

export function EmployeeWorkspaceDashboard({
  canAddClient,
  canViewExpenses,
}: {
  canAddClient: boolean;
  canViewExpenses: boolean;
}) {
  const [data, setData] = useState<EmployeeDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [checkingIn, setCheckingIn] = useState(false);
  const [checkingOut, setCheckingOut] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Break Auto-Pause Timer state (persisted per day in localStorage)
  const todayKey = useMemo(
    () =>
      `ff-break-state-${new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(
        new Date(),
      )}`,
    [],
  );
  const [onBreak, setOnBreak] = useState(false);
  const [breakStartedAt, setBreakStartedAt] = useState<number | null>(null);
  const [accumulatedBreakSec, setAccumulatedBreakSec] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // History Table Filters
  const [historyFilter, setHistoryFilter] = useState<'ALL' | 'COMMISSION' | 'SALARY' | 'PAID' | 'PENDING'>('ALL');
  const [historySearch, setHistorySearch] = useState('');
  const [activePayslip, setActivePayslip] = useState<CorporatePayslipData | null>(null);
  const [scheduleYear, setScheduleYear] = useState<number>(() => new Date().getFullYear());

  const loadDashboard = async () => {
    try {
      const res = await fetch(`${API_BASE}/employees/my-dashboard`, { credentials: 'include' });
      if (res.ok) {
        setData(await res.json());
      }
    } catch {
      // ignore offline
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard();
    try {
      const raw = localStorage.getItem(todayKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        setOnBreak(Boolean(parsed.onBreak));
        setBreakStartedAt(parsed.breakStartedAt ?? null);
        setAccumulatedBreakSec(Number(parsed.accumulatedBreakSec ?? 0));
      }
    } catch {
      // ignore
    }
  }, [todayKey]);

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const persistBreakState = (nextOnBreak: boolean, nextStartedAt: number | null, nextAccSec: number) => {
    setOnBreak(nextOnBreak);
    setBreakStartedAt(nextStartedAt);
    setAccumulatedBreakSec(nextAccSec);
    try {
      localStorage.setItem(
        todayKey,
        JSON.stringify({
          onBreak: nextOnBreak,
          breakStartedAt: nextStartedAt,
          accumulatedBreakSec: nextAccSec,
        }),
      );
    } catch {
      // ignore
    }
  };

  const handleToggleBreak = () => {
    if (!onBreak) {
      persistBreakState(true, Date.now(), accumulatedBreakSec);
      setNotice('Break started — Duty timer automatically paused.');
    } else {
      const elapsed = breakStartedAt ? Math.floor((Date.now() - breakStartedAt) / 1000) : 0;
      persistBreakState(false, null, accumulatedBreakSec + elapsed);
      setNotice('Break ended — Duty timer resumed automatically.');
    }
  };

  const handleQuickCheckIn = async () => {
    setCheckingIn(true);
    setNotice(null);
    try {
      const res = await fetch(`${API_BASE}/attendance/check-in`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ geoLocation: 'Office' }),
      });
      if (res.ok) {
        setNotice('Duty started! Exact Check-In time recorded.');
        await loadDashboard();
      }
    } finally {
      setCheckingIn(false);
    }
  };

  const handleQuickCheckOut = async () => {
    setCheckingOut(true);
    setNotice(null);
    try {
      const totalBreakMins = Math.round(currentBreakSec / 60);
      if (onBreak) {
        persistBreakState(false, null, currentBreakSec);
      }
      const res = await fetch(`${API_BASE}/attendance/check-out`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ breakMinutes: totalBreakMins }),
      });
      if (res.ok) {
        setNotice('Duty completed! Exact Check-Out time & net worked hours saved.');
        await loadDashboard();
      }
    } finally {
      setCheckingOut(false);
    }
  };

  const hasValidCheckOut = Boolean(
    data?.todayDuty?.checkOutAt &&
      data?.todayDuty?.checkInAt &&
      new Date(data.todayDuty.checkOutAt).getTime() >=
        new Date(data.todayDuty.checkInAt).getTime(),
  );

  // Compute Live Duty Seconds (auto-paused during break)
  const currentBreakSec =
    accumulatedBreakSec + (onBreak && breakStartedAt ? Math.floor((nowMs - breakStartedAt) / 1000) : 0);

  const liveDutySec = useMemo(() => {
    if (!data?.todayDuty?.checkInAt) return 0;
    const startMs = new Date(data.todayDuty.checkInAt).getTime();
    const endMs = hasValidCheckOut
      ? new Date(data.todayDuty.checkOutAt!).getTime()
      : onBreak && breakStartedAt
        ? breakStartedAt
        : nowMs;
    return Math.max(0, Math.floor((endMs - startMs) / 1000) - accumulatedBreakSec);
  }, [data, hasValidCheckOut, nowMs, onBreak, breakStartedAt, accumulatedBreakSec]);

  const filteredHistory = useMemo(() => {
    const list = data?.history ?? [];
    const q = historySearch.trim().toLowerCase();
    return list.filter((item) => {
      if (historyFilter === 'COMMISSION' && item.type !== 'COMMISSION') return false;
      if (historyFilter === 'SALARY' && item.type !== 'SALARY') return false;
      if (historyFilter === 'PAID' && !['PAID', 'SETTLED'].includes(item.status)) return false;
      if (historyFilter === 'PENDING' && ['PAID', 'SETTLED'].includes(item.status)) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.source.toLowerCase().includes(q) ||
        item.status.toLowerCase().includes(q)
      );
    });
  }, [data, historyFilter, historySearch]);

  const earningsDonut = useMemo(
    () => [
      { label: 'Monthly Salary', value: data?.earnings.monthlySalary ?? 0, color: '#2563eb' },
      { label: 'Paid Commission', value: data?.earnings.paidCommission ?? 0, color: '#10b981' },
      { label: 'Pending Commission', value: data?.earnings.pendingCommission ?? 0, color: '#E2136E' },
    ],
    [data],
  );

  const performanceDonut = useMemo(() => {
    const score = Math.min(100, Math.max(0, data?.performance.scorePct ?? 0));
    const punctualityPart = Math.round(((data?.performance.punctualityPct ?? 100) * 0.55));
    const deliveryPart = Math.max(0, score - punctualityPart);
    const remainingGap = Math.max(0, 100 - score);
    return [
      { label: 'Punctuality Score', value: punctualityPart, color: '#10b981' },
      { label: 'File Delivery Score', value: deliveryPart, color: '#2563eb' },
      { label: 'Growth Target Gap', value: remainingGap, color: '#e2e8f0' },
    ];
  }, [data]);

  const liveMonthlyHours = useMemo(() => {
    const dbHrs = Math.max(0, data?.performance.totalWorkHours ?? 0);
    const liveSessionHrs = liveDutySec / 3600;
    return Math.round(Math.max(dbHrs, liveSessionHrs) * 100) / 100;
  }, [data, liveDutySec]);

  const workHoursDonut = useMemo(() => {
    const worked = liveMonthlyHours;
    const monthlyTarget = 200; // 25 days x 8 hrs standard monthly target
    const breakHrs = Math.round((currentBreakSec / 3600) * 100) / 100;
    const remaining = Math.max(0, Math.round((monthlyTarget - worked) * 10) / 10);
    return [
      { label: 'Worked Duty Hours', value: worked, color: '#E2136E' },
      { label: 'Break Hours (Today)', value: breakHrs, color: '#f59e0b' },
      { label: 'Remaining Target', value: remaining, color: '#e2e8f0' },
    ];
  }, [liveMonthlyHours, currentBreakSec]);

  return (
    <div className="space-y-6">
      {/* Header & Live Duty / Break Control Strip */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-extrabold tracking-tight text-slate-900">
                {data?.profile.fullName ?? 'Staff Workspace'}
              </h1>
              <span className="rounded-full bg-[#E2136E]/10 px-2.5 py-0.5 text-[11px] font-bold text-[#E2136E]">
                {data?.profile.employeeCode ?? 'STAFF'}
              </span>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                {data?.profile.position ?? 'Employee'} • {data?.profile.branchName ?? 'Head Office'}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Shift: <span className="font-semibold text-slate-700">{data?.todayDuty.shiftStart ?? '10:00'} – {data?.todayDuty.shiftEnd ?? '19:00'}</span> • Check-In:{' '}
              <span className="font-semibold text-slate-700">{fmtTime(data?.todayDuty.checkInAt ?? null)}</span>
            </p>
          </div>

          {/* Live Duty Clock + Auto-Pause Break Controls */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  {onBreak ? 'Duty Paused (On Break)' : 'Live Duty Time'}
                </div>
                <div
                  className={`font-mono text-base font-extrabold tabular-nums ${
                    onBreak ? 'text-amber-600' : 'text-emerald-600'
                  }`}
                >
                  {formatHMS(liveDutySec)}
                </div>
              </div>
              {currentBreakSec > 0 && (
                <div className="border-l border-slate-200 pl-3">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Break
                  </div>
                  <div className="font-mono text-xs font-bold tabular-nums text-amber-600">
                    {formatHMS(currentBreakSec)}
                  </div>
                </div>
              )}
            </div>

            {!data?.todayDuty.checkInAt ? (
              <button
                type="button"
                disabled={checkingIn}
                onClick={handleQuickCheckIn}
                className="btn-zoom inline-flex h-10 items-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60"
              >
                <Play className="h-3.5 w-3.5" />
                {checkingIn ? 'Checking In...' : 'Start Duty (Check-In)'}
              </button>
            ) : !hasValidCheckOut ? (
              <>
                <button
                  type="button"
                  onClick={handleToggleBreak}
                  className={`btn-zoom inline-flex h-10 items-center gap-1.5 rounded-xl px-4 text-xs font-semibold text-white shadow-sm ${
                    onBreak
                      ? 'bg-emerald-600 hover:bg-emerald-700'
                      : 'bg-amber-500 hover:bg-amber-600'
                  }`}
                >
                  {onBreak ? (
                    <>
                      <Play className="h-3.5 w-3.5" /> Resume Duty
                    </>
                  ) : (
                    <>
                      <Coffee className="h-3.5 w-3.5" /> Take Break
                    </>
                  )}
                </button>
                <button
                  type="button"
                  disabled={checkingOut}
                  onClick={handleQuickCheckOut}
                  className="btn-zoom inline-flex h-10 items-center gap-1.5 rounded-xl bg-slate-900 px-4 text-xs font-semibold text-white shadow-sm hover:bg-slate-800 disabled:opacity-60"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {checkingOut ? 'Ending...' : 'End Duty'}
                </button>
              </>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 text-xs font-bold text-emerald-700">
                  <CheckCircle2 className="h-4 w-4" />
                  Duty Completed ({fmtTime(data?.todayDuty.checkOutAt ?? null)})
                </span>
                <button
                  type="button"
                  disabled={checkingIn}
                  onClick={handleQuickCheckIn}
                  className="btn-zoom inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:border-[#E2136E] hover:text-[#E2136E]"
                >
                  <Play className="h-3.5 w-3.5 text-emerald-600" />
                  {checkingIn ? 'Starting...' : 'Resume / New Shift'}
                </button>
              </div>
            )}

            {canAddClient && (
              <Link
                href="/crm/new"
                className="btn-zoom inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#E2136E] px-4 text-xs font-semibold text-white shadow-sm hover:bg-[#c8105f]"
              >
                <UserPlus className="h-3.5 w-3.5" />
                + New Customer
              </Link>
            )}
          </div>
        </div>

        {notice && (
          <div className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {notice}
          </div>
        )}
      </div>

      {/* 4 Core Employee KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Monthly Salary (স্যালারি)</span>
            <Wallet className="h-4 w-4 text-[#2563eb]" />
          </div>
          <div className="mt-2 text-2xl font-extrabold tabular-nums text-slate-900">
            {loading ? '...' : `৳${(data?.earnings.monthlySalary ?? 0).toLocaleString()}`}
          </div>
          <div className="mt-1 text-[11px] font-semibold text-slate-500">
            Total Paid Out: ৳{(data?.earnings.totalSalaryPaid ?? 0).toLocaleString()}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Total Commission (কমিশন)</span>
            <TrendingUp className="h-4 w-4 text-[#E2136E]" />
          </div>
          <div className="mt-2 text-2xl font-extrabold tabular-nums text-[#E2136E]">
            {loading ? '...' : `৳${(data?.earnings.totalCommissionEarned ?? 0).toLocaleString()}`}
          </div>
          <div className="mt-1 text-[11px] font-semibold text-emerald-600">
            Paid: ৳{(data?.earnings.paidCommission ?? 0).toLocaleString()} • Pending: ৳
            {(data?.earnings.pendingCommission ?? 0).toLocaleString()}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Performance Rate</span>
            <Award className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-extrabold tabular-nums text-emerald-600">
              {loading ? '...' : `${data?.performance.scorePct ?? 0}%`}
            </span>
            <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[10.5px] font-bold text-emerald-700">
              {data?.performance.grade ?? '—'}
            </span>
          </div>
          <div className="mt-1 text-[11px] font-semibold text-slate-500">
            Punctuality: {data?.performance.punctualityPct ?? 100}% • Files: {data?.performance.completedCases ?? 0}/
            {data?.performance.activeCases ?? 0}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Monthly Duty Hours</span>
            <Clock className="h-4 w-4 text-amber-500" />
          </div>
          <div className="mt-2 text-2xl font-extrabold tabular-nums text-slate-900">
            {loading ? '...' : `${liveMonthlyHours} hrs`}
          </div>
          <div className="mt-1 text-[11px] font-semibold text-slate-500">
            Present: {data?.performance.presentDays ?? 0} days • Late: {data?.performance.lateDays ?? 0}
          </div>
        </div>
      </div>

      {/* 3 Interactive Apple-Style Donut Charts: Salary, Performance & Monthly Work Hours */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <InteractiveDonutCard
          title="My Salary & Commission Mix"
          totalLabel="Total Package"
          size={185}
          strokeWidth={22}
          data={earningsDonut}
        />
        <InteractiveDonutCard
          title="Performance Rate Breakdown"
          totalLabel={data?.performance.grade ?? 'Performance'}
          valuePrefix=""
          valueSuffix="%"
          centerTotalOverride={data?.performance.scorePct ?? 0}
          size={185}
          strokeWidth={22}
          data={performanceDonut}
        />
        <InteractiveDonutCard
          title="Monthly Duty Hours (200h Goal)"
          totalLabel="Worked This Month"
          valuePrefix=""
          valueSuffix=" hrs"
          centerTotalOverride={liveMonthlyHours}
          size={185}
          strokeWidth={22}
          data={workHoursDonut}
        />
      </div>

      {/* Performance Growth Coach + Quick Actions */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-bold text-slate-900">
              Performance Insights &amp; Growth Coach
            </h2>
          </div>
          <div className="flex flex-wrap gap-2">
            {canViewExpenses && (
              <Link
                href="/finance"
                className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:border-[#E2136E]/40 hover:text-[#E2136E]"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
                Expense Ledger (আয়-ব্যয়)
              </Link>
            )}
            <Link
              href="/attendance"
              className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:border-[#E2136E]/40 hover:text-[#E2136E]"
            >
              <Clock className="h-3.5 w-3.5 text-blue-600" />
              Attendance &amp; Leave
            </Link>
            <Link
              href="/portals"
              className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:border-[#E2136E]/40 hover:text-[#E2136E]"
            >
              <Wallet className="h-3.5 w-3.5 text-[#E2136E]" />
              My Staff Portal
            </Link>
          </div>
        </div>
        <div className="mt-3 grid grid-cols-1 gap-2 md:grid-cols-2">
          {(data?.performance.tips ?? []).map((tip, idx) => (
            <div
              key={idx}
              className="flex items-start gap-2 rounded-xl border border-slate-100 bg-slate-50/80 px-3.5 py-2.5 text-xs text-slate-700"
            >
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
              <span>{tip}</span>
            </div>
          ))}
        </div>
      </div>

      {/* 12-Month Salary Schedule & Payout Status */}
      {(() => {
        const baseYear = new Date().getFullYear();
        const salaryRows = (data?.history ?? []).filter((h) => h.type === 'SALARY');
        const yearSet = new Set<number>([baseYear - 1, baseYear, baseYear + 1]);
        salaryRows.forEach((r) => {
          const y = Number(String(r.payslip?.periodMonth ?? '').slice(0, 4));
          if (y >= 2020 && y <= 2099) yearSet.add(y);
        });
        const years = Array.from(yearSet).sort((a, b) => a - b);
        const curYear = scheduleYear;
        return (
          <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Calendar className="h-4 w-4 text-[#E2136E]" />
                <h2 className="text-sm font-bold text-slate-900">
                  Monthly Salary Schedule ({curYear}) — কোন মাসের স্যালারি কবে
                </h2>
                <select
                  aria-label="Select Salary Schedule Year"
                  value={curYear}
                  onChange={(e) => setScheduleYear(Number(e.target.value))}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-bold text-slate-700 outline-none focus:border-[#E2136E]"
                >
                  {years.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>
              {data?.salarySchedule && (
                <div className="text-[11px] text-slate-500">
                  Pay Day: <strong className="text-slate-800">Day {data.salarySchedule.payDayOfMonth}</strong> (
                  {data.salarySchedule.payTiming === 'NEXT_MONTH' ? 'Next Month' : 'Same Month'}) • Next Pay Date:{' '}
                  <strong className="text-[#E2136E]">
                    {fmtDate(data.salarySchedule.nextScheduledPayDate)}
                  </strong>
                </div>
              )}
            </div>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6 lg:grid-cols-12">
              {Array.from({ length: 12 }, (_, mIdx) => {
                const ym = `${curYear}-${String(mIdx + 1).padStart(2, '0')}`;
                const mLabel = new Date(curYear, mIdx, 1).toLocaleDateString('en-US', { month: 'short' });
                const match = salaryRows.find((r) => r.payslip?.periodMonth === ym);
                const st = match?.status ?? 'UPCOMING';
                const isPaid = st === 'PAID';
                const isApproved = st === 'APPROVED';
                return (
                  <button
                    key={ym}
                    type="button"
                    disabled={!match?.payslip}
                    onClick={() => {
                      if (match?.payslip) setActivePayslip(match.payslip);
                    }}
                    className={`rounded-xl border p-2 text-center transition ${
                      isPaid
                        ? 'border-emerald-200 bg-emerald-50/70 hover:border-emerald-400 cursor-pointer'
                        : isApproved
                          ? 'border-sky-200 bg-sky-50/70 hover:border-sky-400 cursor-pointer'
                          : match
                            ? 'border-amber-200 bg-amber-50/70 cursor-pointer'
                            : 'border-slate-200 bg-slate-50/60 cursor-default'
                    }`}
                    title={match ? `Click to view ${ym} Payslip` : `No salary sheet for ${ym}`}
                  >
                    <div className="text-[11px] font-extrabold text-slate-900">{mLabel}</div>
                    <div
                      className={`mt-0.5 text-[9.5px] font-bold ${
                        isPaid
                          ? 'text-emerald-700'
                          : isApproved
                            ? 'text-sky-700'
                            : match
                              ? 'text-amber-700'
                              : 'text-slate-400'
                      }`}
                    >
                      {isPaid ? 'Paid' : isApproved ? 'Pending' : match ? 'Draft' : '—'}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        );
      })()}

      {/* Apollo-Style Searchable & Filterable Salary & Commission History Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-2">
            <Wallet className="h-4 w-4 text-[#E2136E]" />
            <h2 className="text-sm font-bold text-slate-900">
              Salary &amp; Commission Payment History (আয় ও কমিশন হিস্টোরি)
            </h2>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-slate-600">
              {filteredHistory.length}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-xs">
              {(['ALL', 'COMMISSION', 'SALARY', 'PAID', 'PENDING'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setHistoryFilter(f)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                    historyFilter === f
                      ? 'bg-[#E2136E] text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5">
              <Search className="h-3.5 w-3.5 text-slate-400" />
              <input
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Search source, client, month..."
                className="w-44 bg-transparent text-xs text-slate-800 outline-none placeholder:text-slate-400"
              />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-5 py-3">Type</th>
                <th className="px-4 py-3">Source / Client / Month</th>
                <th className="px-4 py-3">Earned Date</th>
                <th className="px-4 py-3">Paid Date</th>
                <th className="px-4 py-3 text-right">Amount</th>
                <th className="px-5 py-3 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredHistory.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-10 text-center text-xs text-slate-400">
                    No salary or commission payout records found yet.
                  </td>
                </tr>
              ) : (
                filteredHistory.map((row) => {
                  const isPaid = ['PAID', 'SETTLED', 'APPROVED'].includes(row.status);
                  return (
                    <tr key={row.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3">
                        <span
                          className={`inline-flex rounded-md px-2 py-0.5 text-[10.5px] font-bold ${
                            row.type === 'COMMISSION'
                              ? 'bg-[#E2136E]/10 text-[#E2136E]'
                              : 'bg-blue-50 text-blue-700'
                          }`}
                        >
                          {row.type}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{row.title}</div>
                        <div className="text-[11px] text-slate-500">{row.source}</div>
                      </td>
                      <td className="px-4 py-3 text-slate-600">{fmtDate(row.earnedAt)}</td>
                      <td className="px-4 py-3 text-slate-600">{fmtDate(row.paidAt)}</td>
                      <td className="px-4 py-3 text-right font-bold tabular-nums text-slate-900">
                        ৳{row.amount.toLocaleString()}
                      </td>
                      <td className="px-5 py-3 text-right">
                        <div className="inline-flex items-center justify-end gap-2">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 text-[10.5px] font-bold ${
                              isPaid
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-amber-50 text-amber-700'
                            }`}
                          >
                            {row.status}
                          </span>
                          {row.type === 'SALARY' && row.payslip && (
                            <button
                              type="button"
                              onClick={() => setActivePayslip(row.payslip!)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10.5px] font-bold text-slate-700 hover:border-[#E2136E] hover:text-[#E2136E]"
                            >
                              <Printer className="h-3 w-3" />
                              Payslip PDF
                            </button>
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

      {activePayslip && (
        <CorporatePayslipModal
          slip={activePayslip}
          onClose={() => setActivePayslip(null)}
        />
      )}
    </div>
  );
}
