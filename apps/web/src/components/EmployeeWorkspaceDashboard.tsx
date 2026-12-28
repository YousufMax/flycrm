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
  Utensils,
  Wallet,
  X,
} from 'lucide-react';
import {
  CorporatePayslipModal,
  type CorporatePayslipData,
} from '@/components/finance/CorporatePayslipModal';
import { InteractiveDonutCard } from '@/components/ui/interactive-donut-card';
import { useI18n } from '@/lib/i18n';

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

type BreakCategory = 'PRAYER' | 'LUNCH' | 'TEA' | 'OTHER';

interface AttendanceBreakEntry {
  id: string;
  type: BreakCategory;
  note: string;
  plannedMinutes: number;
  startedAt: string;
  endedAt: string | null;
  durationSeconds: number;
}

const BREAK_OPTIONS: Array<{
  type: BreakCategory;
  label: string;
  labelBn: string;
  defaultMins: number;
  placeholder: string;
}> = [
  { type: 'PRAYER', label: 'Prayer Break', labelBn: 'নামাজের ব্রেক', defaultMins: 15, placeholder: 'e.g., Zuhr / Asr prayer (optional)' },
  { type: 'LUNCH', label: 'Lunch Break', labelBn: 'দুপুরের খাবার', defaultMins: 45, placeholder: 'e.g., Lunch break (optional)' },
  { type: 'TEA', label: 'Tea Break', labelBn: 'চা বিরতি', defaultMins: 15, placeholder: 'e.g., Tea / coffee break (optional)' },
  { type: 'OTHER', label: 'Other Break', labelBn: 'অন্যান্য ব্রেক', defaultMins: 15, placeholder: 'Write your break reason...' },
];

function breakLabel(type: string, locale: string): string {
  const found = BREAK_OPTIONS.find((o) => o.type === type);
  if (!found) return type;
  return locale === 'bn' ? found.labelBn : found.label;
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
    todayBreakMinutes?: number;
    breaks?: AttendanceBreakEntry[];
    activeBreak?: AttendanceBreakEntry | null;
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
    totalBreakMinutes?: number;
    totalBreakHours?: number;
    autoClosedDays?: number;
    tips: string[];
  };
  earnings: {
    monthlySalary: number;
    totalCommissionEarned: number;
    paidCommission: number;
    pendingCommission: number;
    totalSalaryPaid: number;
    myIncome?: number;
    pendingIncome?: number;
  };
  salarySchedule?: {
    payDayOfMonth: number;
    payTiming: 'NEXT_MONTH' | 'SAME_MONTH';
    currentMonth: string;
    nextScheduledPayDate: string;
    customNote?: string;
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
  const { locale } = useI18n();
  const [data, setData] = useState<EmployeeDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [checkingIn, setCheckingIn] = useState(false);
  const [checkingOut, setCheckingOut] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [dutyError, setDutyError] = useState<string | null>(null);

  // Server-synced Break Modal & Timer state
  const [breakModalOpen, setBreakModalOpen] = useState(false);
  const [breakType, setBreakType] = useState<BreakCategory>('TEA');
  const [breakNote, setBreakNote] = useState('');
  const [breakPlannedMins, setBreakPlannedMins] = useState<number>(15);
  const [breakSubmitting, setBreakSubmitting] = useState(false);
  const [breakModalError, setBreakModalError] = useState<string | null>(null);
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
  }, []);

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (!breakModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setBreakModalOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [breakModalOpen]);

  const todayBreaks = data?.todayDuty?.breaks ?? [];
  const activeBreak = data?.todayDuty?.activeBreak ?? null;
  const onBreak = Boolean(activeBreak);

  const openBreakModal = () => {
    setBreakType('TEA');
    setBreakNote('');
    setBreakPlannedMins(15);
    setBreakModalError(null);
    setBreakModalOpen(true);
  };

  const handleStartBreak = async (e: React.FormEvent) => {
    e.preventDefault();
    setBreakModalError(null);
    const trimmedNote = breakNote.trim();
    if (breakType === 'OTHER' && !trimmedNote) {
      setBreakModalError(locale === 'bn' ? 'অনুগ্রহ করে ব্রেকের কারণ লিখুন।' : 'Please enter a reason for your break.');
      return;
    }
    const mins = Math.round(Number(breakPlannedMins));
    if (!Number.isFinite(mins) || mins < 1 || mins > 240) {
      setBreakModalError(locale === 'bn' ? 'সময় ১ থেকে ২৪০ মিনিটের মধ্যে দিন।' : 'Duration must be between 1 and 240 minutes.');
      return;
    }

    setBreakSubmitting(true);
    setNotice(null);
    setDutyError(null);
    try {
      const res = await fetch(`${API_BASE}/attendance/break/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          type: breakType,
          note: trimmedNote,
          plannedMinutes: mins,
        }),
      });
      if (res.ok) {
        setBreakModalOpen(false);
        setNotice(
          `${breakLabel(breakType, locale)} started (${mins} min) — Duty timer automatically paused.`,
        );
        await loadDashboard();
      } else {
        const err = await res.json().catch(() => ({}));
        setBreakModalError(
          typeof err?.message === 'string'
            ? err.message
            : 'Unable to start break right now.',
        );
      }
    } catch {
      setBreakModalError('Network error while starting break.');
    } finally {
      setBreakSubmitting(false);
    }
  };

  const handleEndBreak = async () => {
    setBreakSubmitting(true);
    setNotice(null);
    setDutyError(null);
    try {
      const res = await fetch(`${API_BASE}/attendance/break/end`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({}),
      });
      if (res.ok) {
        setNotice('Break ended — Duty timer resumed automatically.');
        await loadDashboard();
      } else {
        const err = await res.json().catch(() => ({}));
        setDutyError(
          typeof err?.message === 'string' ? err.message : 'Unable to resume duty right now.',
        );
      }
    } catch {
      setDutyError('Network error while ending break.');
    } finally {
      setBreakSubmitting(false);
    }
  };

  const handleQuickCheckIn = async () => {
    setCheckingIn(true);
    setNotice(null);
    setDutyError(null);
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
      } else {
        const err = await res.json().catch(() => ({}));
        setDutyError(
          typeof err?.message === 'string'
            ? err.message
            : 'Unable to check in right now. Please try again.',
        );
      }
    } catch {
      setDutyError('Network error while checking in. Please check your connection.');
    } finally {
      setCheckingIn(false);
    }
  };

  const handleQuickCheckOut = async () => {
    setCheckingOut(true);
    setNotice(null);
    setDutyError(null);
    try {
      const totalBreakMins = Math.round(currentBreakSec / 60);
      const res = await fetch(`${API_BASE}/attendance/check-out`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ breakMinutes: totalBreakMins }),
      });
      if (res.ok) {
        setNotice('Duty completed! Exact Check-Out time & net worked hours saved.');
        await loadDashboard();
      } else {
        const err = await res.json().catch(() => ({}));
        setDutyError(
          typeof err?.message === 'string'
            ? err.message
            : 'Unable to check out right now. Please try again.',
        );
      }
    } catch {
      setDutyError('Network error while checking out. Please check your connection.');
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

  // Compute Live Break & Duty Seconds from server-synced AttendanceRecord.breaksJson
  const closedBreakSec = todayBreaks.reduce(
    (s, b) => s + (b.endedAt ? Number(b.durationSeconds) || 0 : 0),
    0,
  );
  const activeBreakElapsedSec = activeBreak
    ? Math.max(0, Math.floor((nowMs - new Date(activeBreak.startedAt).getTime()) / 1000))
    : 0;
  const activeBreakOverMin = activeBreak
    ? Math.max(0, Math.floor(activeBreakElapsedSec / 60) - activeBreak.plannedMinutes)
    : 0;
  const currentBreakSec = closedBreakSec + activeBreakElapsedSec;

  const liveDutySec = useMemo(() => {
    if (!data?.todayDuty?.checkInAt) return 0;
    const startMs = new Date(data.todayDuty.checkInAt).getTime();
    const endMs = hasValidCheckOut
      ? new Date(data.todayDuty.checkOutAt!).getTime()
      : activeBreak
        ? new Date(activeBreak.startedAt).getTime()
        : nowMs;
    return Math.max(0, Math.floor((endMs - startMs) / 1000) - closedBreakSec);
  }, [data, hasValidCheckOut, nowMs, activeBreak, closedBreakSec]);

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

  const liveMonthlyBreakHours = useMemo(() => {
    const dbBreakHrs = Math.max(0, data?.performance.totalBreakHours ?? 0);
    const liveBreakHrs = currentBreakSec / 3600;
    return Math.round(Math.max(dbBreakHrs, liveBreakHrs) * 100) / 100;
  }, [data, currentBreakSec]);

  const workHoursDonut = useMemo(() => {
    return [
      { label: 'Worked Duty Hours', value: liveMonthlyHours, color: '#E2136E' },
      { label: 'Monthly Break Hours', value: liveMonthlyBreakHours, color: '#f59e0b' },
    ];
  }, [liveMonthlyHours, liveMonthlyBreakHours]);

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
                  {activeBreak
                    ? `On ${breakLabel(activeBreak.type, locale)}`
                    : 'Live Duty Time'}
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
                  <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    <span>{activeBreak ? `${activeBreak.plannedMinutes}m Plan` : 'Break'}</span>
                    {activeBreakOverMin > 0 && (
                      <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[9px] font-extrabold normal-case text-amber-700">
                        +{activeBreakOverMin}m over
                      </span>
                    )}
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
                  disabled={breakSubmitting}
                  onClick={onBreak ? handleEndBreak : openBreakModal}
                  className={`btn-zoom inline-flex h-10 items-center gap-1.5 rounded-xl px-4 text-xs font-semibold text-white shadow-sm disabled:opacity-60 ${
                    onBreak
                      ? 'bg-emerald-600 hover:bg-emerald-700'
                      : 'bg-amber-500 hover:bg-amber-600'
                  }`}
                >
                  {onBreak ? (
                    <>
                      <Play className="h-3.5 w-3.5" /> {breakSubmitting ? 'Resuming...' : 'Resume Duty'}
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
              <>
                <Link
                  href="/crm/new"
                  className="btn-zoom inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#E2136E] px-4 text-xs font-semibold text-white shadow-sm hover:bg-[#c8105f]"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  + New Customer
                </Link>
                <Link
                  href="/crm?view=leads&new=1"
                  className="btn-zoom inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#E2136E]/35 bg-white px-4 text-xs font-semibold text-[#E2136E] shadow-sm hover:bg-[#E2136E]/5"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  {locale === 'bn' ? '+ নতুন লিড' : '+ Add New Lead'}
                </Link>
              </>
            )}
          </div>
        </div>

        {notice && (
          <div className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {notice}
          </div>
        )}
        {dutyError && (
          <div className="mt-3 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-800">
            <Clock className="h-4 w-4 shrink-0" />
            {dutyError}
          </div>
        )}
        {todayBreaks.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              {locale === 'bn' ? 'আজকের ব্রেক:' : "Today's Breaks:"}
            </span>
            {todayBreaks.map((b) => {
              const durMins = b.endedAt
                ? Math.max(1, Math.round((Number(b.durationSeconds) || 0) / 60))
                : Math.floor(activeBreakElapsedSec / 60);
              const isOver = durMins > b.plannedMinutes;
              return (
                <span
                  key={b.id}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                    !b.endedAt
                      ? 'border-amber-300 bg-amber-50 text-amber-800'
                      : isOver
                        ? 'border-rose-200 bg-rose-50 text-rose-700'
                        : 'border-slate-200 bg-slate-50 text-slate-700'
                  }`}
                >
                  <Coffee className="h-3 w-3" />
                  <span>{breakLabel(b.type, locale)}</span>
                  {b.note ? <span className="text-slate-500">• {b.note}</span> : null}
                  <span className="font-mono text-[10.5px] opacity-80">
                    ({b.endedAt ? `${durMins}m` : 'Active'} / {b.plannedMinutes}m)
                  </span>
                </span>
              );
            })}
          </div>
        )}
      </div>

      {/* 4 Core Employee KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>{locale === 'bn' ? 'আমার ইনকাম' : 'My Income'}</span>
            <Wallet className="h-4 w-4 text-[#2563eb]" />
          </div>
          <div className="mt-2 text-2xl font-extrabold tabular-nums text-slate-900">
            {loading
              ? '...'
              : `${(
                  data?.earnings.myIncome ??
                  (data?.earnings.totalSalaryPaid ?? 0) +
                    (data?.earnings.paidCommission ?? 0)
                ).toLocaleString()}`}
          </div>
          <div className="mt-1 text-[11px] font-semibold text-slate-500">
            {locale === 'bn' ? 'মাসিক বেতন' : 'Monthly Salary'}:{' '}
            {(data?.earnings.monthlySalary ?? 0).toLocaleString()} •{' '}
            {locale === 'bn' ? 'কমিশন' : 'Commission'}:{' '}
            {(data?.earnings.paidCommission ?? 0).toLocaleString()}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Total Commission</span>
            <TrendingUp className="h-4 w-4 text-[#E2136E]" />
          </div>
          <div className="mt-2 text-2xl font-extrabold tabular-nums text-[#E2136E]">
            {loading ? '...' : `${(data?.earnings.totalCommissionEarned ?? 0).toLocaleString()}`}
          </div>
          <div className="mt-1 text-[11px] font-semibold text-emerald-600">
            Paid: {(data?.earnings.paidCommission ?? 0).toLocaleString()} • Pending: 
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
            Present: {data?.performance.presentDays ?? 0}{' '}
            {(data?.performance.presentDays ?? 0) === 1 ? 'day' : 'days'} • Late:{' '}
            {data?.performance.lateDays ?? 0}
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
          totalLabel="Performance"
          valuePrefix=""
          valueSuffix="%"
          centerTotalOverride={data?.performance.scorePct ?? 0}
          size={185}
          strokeWidth={22}
          data={performanceDonut}
        />
        <InteractiveDonutCard
          title="Monthly Duty & Break Hours"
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
              Performance Tips
            </h2>
          </div>
          <div className="flex flex-wrap gap-2">
            {canViewExpenses && (
              <Link
                href="/finance"
                className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:border-[#E2136E]/40 hover:text-[#E2136E]"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
                {locale === 'bn' ? 'ক্যাশ ফ্লো' : 'Cash Flow'}
              </Link>
            )}
            <Link
              href="/attendance"
              className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:border-[#E2136E]/40 hover:text-[#E2136E]"
            >
              <Clock className="h-3.5 w-3.5 text-blue-600" />
              Attendance &amp; Leave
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
                  Monthly Salary Schedule ({curYear})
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
                <div className="space-y-1 text-right text-[11px] text-slate-500">
                  <div>
                    Pay Day: <strong className="text-slate-800">Day {data.salarySchedule.payDayOfMonth}</strong> (
                    {data.salarySchedule.payTiming === 'NEXT_MONTH' ? 'Next Month' : 'Same Month'}) • Next Pay Date:{' '}
                    <strong className="text-[#E2136E]">
                      {fmtDate(data.salarySchedule.nextScheduledPayDate)}
                    </strong>
                  </div>
                  {data.salarySchedule.customNote ? (
                    <div className="inline-flex rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[10.5px] font-semibold text-amber-800">
                      Note: {data.salarySchedule.customNote}
                    </div>
                  ) : null}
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
              Salary &amp; Commission History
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
                        {row.amount.toLocaleString()}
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

      {breakModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs"
          onClick={() => !breakSubmitting && setBreakModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-extrabold tracking-tight text-slate-900">
                  {locale === 'bn' ? 'ব্রেক শুরু করুন' : 'Take a Break'}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  {locale === 'bn'
                    ? 'ব্রেকের ধরন, সময় এবং চাইলে নিজের নোট লিখুন।'
                    : 'Choose break type, duration, and an optional reason.'}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setBreakModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleStartBreak} className="mt-4 space-y-4">
              <div>
                <label className="mb-2 block text-xs font-bold text-slate-700">
                  {locale === 'bn' ? 'ব্রেকের ধরন' : 'Break Type'}
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  {BREAK_OPTIONS.map((opt) => {
                    const selected = breakType === opt.type;
                    return (
                      <button
                        key={opt.type}
                        type="button"
                        onClick={() => {
                          setBreakType(opt.type);
                          setBreakPlannedMins(opt.defaultMins);
                          setBreakModalError(null);
                        }}
                        className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left text-xs font-bold transition ${
                          selected
                            ? 'border-[#E2136E] bg-[#E2136E]/5 text-[#E2136E] ring-2 ring-[#E2136E]/15'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                        }`}
                      >
                        {opt.type === 'LUNCH' ? (
                          <Utensils className="h-4 w-4 shrink-0" />
                        ) : opt.type === 'TEA' ? (
                          <Coffee className="h-4 w-4 shrink-0" />
                        ) : (
                          <Clock className="h-4 w-4 shrink-0" />
                        )}
                        <span>{locale === 'bn' ? opt.labelBn : opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-bold text-slate-700">
                  {locale === 'bn' ? 'কিসের ব্রেক (নোট)' : 'Break Reason / Note'}
                  {breakType === 'OTHER' ? (
                    <span className="ml-1 text-rose-500">*</span>
                  ) : (
                    <span className="ml-1 font-normal text-slate-400">
                      ({locale === 'bn' ? 'ঐচ্ছিক' : 'optional'})
                    </span>
                  )}
                </label>
                <input
                  type="text"
                  maxLength={160}
                  value={breakNote}
                  onChange={(e) => setBreakNote(e.target.value)}
                  placeholder={BREAK_OPTIONS.find((o) => o.type === breakType)?.placeholder}
                  className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#E2136E] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#E2136E]/15"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-bold text-slate-700">
                  {locale === 'bn' ? 'কত মিনিটের ব্রেক?' : 'Duration (Minutes)'}
                </label>
                <div className="mb-2 flex flex-wrap gap-1.5">
                  {[10, 15, 30, 45, 60].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setBreakPlannedMins(m)}
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                        breakPlannedMins === m
                          ? 'border-amber-500 bg-amber-500 text-white'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-amber-300'
                      }`}
                    >
                      {m} min
                    </button>
                  ))}
                </div>
                <input
                  type="number"
                  min={1}
                  max={240}
                  value={breakPlannedMins}
                  onChange={(e) => setBreakPlannedMins(Number(e.target.value))}
                  placeholder="Enter break duration in minutes (e.g. 30)"
                  className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 text-xs font-semibold tabular-nums text-slate-900 focus:border-[#E2136E] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#E2136E]/15"
                />
              </div>

              {breakModalError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                  {breakModalError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  disabled={breakSubmitting}
                  onClick={() => setBreakModalOpen(false)}
                  className="h-10 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  {locale === 'bn' ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={breakSubmitting}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-amber-500 px-5 text-xs font-bold text-white shadow-sm hover:bg-amber-600 disabled:opacity-60"
                >
                  <Coffee className="h-3.5 w-3.5" />
                  {breakSubmitting
                    ? locale === 'bn' ? 'শুরু হচ্ছে...' : 'Starting...'
                    : locale === 'bn' ? 'ব্রেক শুরু করুন' : 'Start Break'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
