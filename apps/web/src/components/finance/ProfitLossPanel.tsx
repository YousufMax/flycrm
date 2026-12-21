'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Building2,
  ChevronDown,
  ChevronUp,
  Coins,
  Download,
  FileSpreadsheet,
  FileText,
  Printer,
  RefreshCw,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

interface StatementsPayload {
  profitAndLoss: {
    totalSalesRevenue: number;
    glOtherIncome: number;
    grossRevenue?: number;
    totalSupplierCost: number;
    grossProfit: number;
    glOperatingExpenses: number;
    glSalaryExpenses?: number;
    totalCommissions: number;
    totalRefunds: number;
    netRevenue?: number;
    totalCost?: number;
    netProfit: number;
  };
  cashAndBank: {
    totalInvoiced: number;
    totalCollected: number;
    outstandingReceivables: number;
  };
  branchReports: Array<{
    branchId: string;
    branchCode: string;
    branchName: string;
    city: string;
    isActive?: boolean;
    isArchived?: boolean;
    caseCount: number;
    revenue: number;
    collected: number;
    outstandingDue: number;
  }>;
}

type PnlPreset = 'all' | 'thisMonth' | 'lastMonth' | 'thisQuarter' | 'ytd' | 'custom';
type PnlBranchKey =
  | 'branchName'
  | 'caseCount'
  | 'revenue'
  | 'collected'
  | 'outstandingDue';

const PRESETS: Array<{ key: Exclude<PnlPreset, 'custom'>; label: string }> = [
  { key: 'all', label: 'All time' },
  { key: 'thisMonth', label: 'This month' },
  { key: 'lastMonth', label: 'Last month' },
  { key: 'thisQuarter', label: 'This quarter' },
  { key: 'ytd', label: 'This year' },
];

const BRANCH_COLUMNS: Array<{ key: PnlBranchKey; label: string; align: 'left' | 'right' }> = [
  { key: 'branchName', label: 'Branch', align: 'left' },
  { key: 'caseCount', label: 'Files', align: 'right' },
  { key: 'revenue', label: 'Income', align: 'right' },
  { key: 'collected', label: 'Received', align: 'right' },
  { key: 'outstandingDue', label: 'Due', align: 'right' },
];

function dateInputValue(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function rangeForPreset(preset: Exclude<PnlPreset, 'custom'>): { from: string; to: string } {
  if (preset === 'all') return { from: '', to: '' };
  const now = new Date();
  const today = dateInputValue(now);
  if (preset === 'thisMonth') {
    return { from: dateInputValue(new Date(now.getFullYear(), now.getMonth(), 1)), to: today };
  }
  if (preset === 'lastMonth') {
    const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const end = new Date(now.getFullYear(), now.getMonth(), 0);
    return { from: dateInputValue(start), to: dateInputValue(end) };
  }
  if (preset === 'thisQuarter') {
    const qStartMonth = Math.floor(now.getMonth() / 3) * 3;
    return { from: dateInputValue(new Date(now.getFullYear(), qStartMonth, 1)), to: today };
  }
  return { from: dateInputValue(new Date(now.getFullYear(), 0, 1)), to: today };
}

function displayDate(value: string): string {
  if (!value) return '';
  const d = new Date(`${value}T00:00:00`);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

function money(value: number): string {
  return Math.round(Math.abs(value)).toLocaleString('en-US');
}

function signedMoney(value: number): string {
  return `${value < 0 ? '−' : ''}${Math.round(Math.abs(value)).toLocaleString('en-US')}`;
}

function pctLabel(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '—';
  return `${value.toFixed(1)}%`;
}

function initialsOf(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? '')
      .join('') || '—'
  );
}

const CARD_SHADOW =
  'shadow-[0_1px_2px_rgba(15,23,42,0.04),0_18px_44px_-28px_rgba(15,23,42,0.28)]';

function PnlRow({ label, amount }: { label: string; amount: number }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2.5">
      <span className="text-[12.5px] font-medium text-slate-700">{label}</span>
      <span
        className={`text-[12.5px] font-semibold tabular-nums ${
          amount < 0 ? 'text-rose-600' : 'text-slate-950'
        }`}
      >
        {signedMoney(amount)}
      </span>
    </div>
  );
}

function PnlTotal({ label, value }: { label: string; value: number }) {
  return (
    <div className="mt-2 flex items-center justify-between gap-4 rounded-xl bg-slate-50/90 px-3 py-2.5 ring-1 ring-inset ring-slate-100">
      <span className="text-[12px] font-semibold text-slate-900">{label}</span>
      <span
        className={`text-[14px] font-semibold tabular-nums ${
          value < 0 ? 'text-rose-600' : 'text-slate-950'
        }`}
      >
        {signedMoney(value)}
      </span>
    </div>
  );
}

function PnlSkeleton() {
  return (
    <div className="animate-pulse space-y-4" aria-hidden="true">
      <div className="grid gap-3 sm:grid-cols-2">
        {[0, 1].map((i) => (
          <div key={i} className={`h-[138px] rounded-[26px] border border-slate-200/70 bg-white p-5 ${CARD_SHADOW}`}>
            <div className="h-9 w-9 rounded-2xl bg-slate-100" />
            <div className="mt-4 h-3 w-24 rounded-full bg-slate-100" />
            <div className="mt-3 h-7 w-36 rounded-lg bg-slate-100" />
          </div>
        ))}
      </div>
      <div className="grid gap-4 xl:grid-cols-12">
        <div className={`h-[420px] rounded-[26px] border border-slate-200/70 bg-white xl:col-span-7 ${CARD_SHADOW}`} />
        <div className={`h-[300px] rounded-[26px] border border-slate-200/70 bg-white xl:col-span-5 ${CARD_SHADOW}`} />
      </div>
    </div>
  );
}

export function ProfitLossPanel() {
  const [data, setData] = useState<StatementsPayload | null>(null);
  const [fetching, setFetching] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [preset, setPreset] = useState<PnlPreset>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sort, setSort] = useState<{ key: PnlBranchKey; dir: 'asc' | 'desc' }>({
    key: 'revenue',
    dir: 'desc',
  });

  const loadStatements = useCallback(async () => {
    setFetching(true);
    setError(null);
    const params = new URLSearchParams();
    if (dateFrom) params.set('dateFrom', dateFrom);
    if (dateTo) params.set('dateTo', dateTo);
    try {
      const res = await fetch(`${API_BASE}/finance/statements?${params.toString()}`, {
        credentials: 'include',
      });
      if (!res.ok) throw new Error('Could not load the profit and loss report.');
      setData((await res.json()) as StatementsPayload);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the report.');
    } finally {
      setFetching(false);
    }
  }, [dateFrom, dateTo]);

  useEffect(() => {
    void loadStatements();
  }, [loadStatements]);

  const applyPreset = (next: Exclude<PnlPreset, 'custom'>) => {
    const range = rangeForPreset(next);
    setPreset(next);
    setDateFrom(range.from);
    setDateTo(range.to);
  };

  const pl = data?.profitAndLoss;
  const cb = data?.cashAndBank;

  const sortedBranches = useMemo(() => {
    const arr = [...(data?.branchReports ?? [])];
    arr.sort((a, b) => {
      const av = a[sort.key];
      const bv = b[sort.key];
      const cmp =
        typeof av === 'string' && typeof bv === 'string'
          ? av.localeCompare(bv)
          : Number(av) - Number(bv);
      return sort.dir === 'asc' ? cmp : -cmp;
    });
    return arr;
  }, [data, sort]);

  const grossRevenue = pl
    ? pl.grossRevenue ?? pl.totalSalesRevenue + pl.glOtherIncome
    : 0;
  const totalRefunds = pl?.totalRefunds ?? 0;
  const netRevenue = pl ? pl.netRevenue ?? grossRevenue - totalRefunds : 0;
  const salaryExpenses = pl?.glSalaryExpenses ?? 0;
  // Refunds are contra-revenue and NEVER included in operating costs.
  const totalCost = pl
    ? pl.totalCost ??
      pl.totalSupplierCost +
        pl.glOperatingExpenses +
        salaryExpenses +
        pl.totalCommissions
    : 0;
  const netMargin =
    netRevenue > 0 && pl ? (pl.netProfit / netRevenue) * 100 : null;
  const collectionRate =
    cb && cb.totalInvoiced > 0
      ? Math.min(100, Math.max(0, (cb.totalCollected / cb.totalInvoiced) * 100))
      : 0;

  const branchTotals = (data?.branchReports ?? []).reduce(
    (acc, b) => ({
      files: acc.files + b.caseCount,
      revenue: acc.revenue + b.revenue,
      collected: acc.collected + b.collected,
      due: acc.due + b.outstandingDue,
    }),
    { files: 0, revenue: 0, collected: 0, due: 0 },
  );

  const rangeLabel =
    !dateFrom && !dateTo
      ? 'All time'
      : `${dateFrom ? displayDate(dateFrom) : 'Beginning'} – ${dateTo ? displayDate(dateTo) : 'Today'}`;

  const exportCsv = () => {
    if (!pl || !cb) return;
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const rows: Array<Array<string | number>> = [];
    rows.push(['Fly Foreign — Profit & Loss']);
    rows.push(['Period', rangeLabel]);
    rows.push(['Generated', new Date().toLocaleString()]);
    rows.push([]);
    rows.push(['Profit & Loss', 'Amount']);
    rows.push(['Service sales', pl.totalSalesRevenue]);
    rows.push(['Other income', pl.glOtherIncome]);
    rows.push(['Gross income', grossRevenue]);
    rows.push(['Less: Refunds', -totalRefunds]);
    rows.push(['Net income', netRevenue]);
    rows.push(['Supplier & service cost', pl.totalSupplierCost]);
    rows.push(['Office & other cost', pl.glOperatingExpenses]);
    rows.push(['Staff salaries', salaryExpenses]);
    rows.push(['Employee commission', pl.totalCommissions]);
    rows.push(['Total cost', totalCost]);
    rows.push(['Profit', pl.netProfit]);
    rows.push([]);
    rows.push(['Payments', 'Amount']);
    rows.push(['Billed', cb.totalInvoiced]);
    rows.push(['Received', cb.totalCollected]);
    rows.push(['Due', cb.outstandingReceivables]);
    rows.push([]);
    rows.push(['Branch', 'Status', 'Files', 'Income', 'Received', 'Due']);
    for (const b of sortedBranches) {
      rows.push([
        b.branchName,
        b.branchId === '__UNASSIGNED__' ? 'Unassigned' : b.isArchived ? 'Archived' : 'Active',
        b.caseCount,
        b.revenue,
        b.collected,
        b.outstandingDue,
      ]);
    }
    const csv = '\uFEFF' + rows.map((r) => r.map(esc).join(',')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `profit-loss-${dateFrom || 'all'}-${dateTo || 'today'}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4 bg-[#f5f5f7]/60 p-1.5 text-xs sm:p-3">
      {/* Header */}
      <div className={`rounded-[28px] border border-slate-200/70 bg-white p-5 sm:p-6 ${CARD_SHADOW}`}>
        <div className="flex flex-col gap-5 xl:flex-row xl:items-start xl:justify-between">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#E2136E]/10 text-[#E2136E]">
              <FileSpreadsheet className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-2xl font-semibold tracking-tight text-slate-950 sm:text-[28px]">
                Profit &amp; Loss
              </h2>
              <p className="mt-1.5 text-[11.5px] text-slate-500">{rangeLabel}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <button
              type="button"
              onClick={() => void loadStatements()}
              disabled={fetching}
              aria-label="Refresh report"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 transition hover:border-slate-300 hover:text-slate-950 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${fetching ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-4 text-[11.5px] font-semibold text-slate-700 transition hover:border-slate-300 hover:text-slate-950"
            >
              <Printer className="h-3.5 w-3.5" /> Print
            </button>
            <button
              type="button"
              onClick={exportCsv}
              disabled={!pl || !cb}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-slate-950 px-4 text-[11.5px] font-semibold text-white transition hover:bg-slate-800 disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5" /> Export CSV
            </button>
          </div>
        </div>
        <div className="mt-5 flex flex-col gap-3 border-t border-slate-100 pt-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="inline-flex w-fit max-w-full flex-wrap items-center gap-0.5 rounded-2xl bg-slate-100/90 p-1 print:hidden">
            {PRESETS.map((p) => {
              const active = preset === p.key;
              return (
                <button
                  key={p.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => applyPreset(p.key)}
                  className={`rounded-xl px-3 py-1.5 text-[11px] font-semibold transition ${
                    active
                      ? 'bg-white text-slate-950 shadow-[0_1px_3px_rgba(15,23,42,0.12)]'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex h-9 items-center gap-2 rounded-full border border-slate-200 bg-white px-3.5 text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">
              From
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => {
                  setDateFrom(e.target.value);
                  setPreset('custom');
                }}
                className="bg-transparent text-[11.5px] font-medium normal-case tracking-normal text-slate-800 outline-none"
              />
            </label>
            <span className="text-slate-300">→</span>
            <label className="flex h-9 items-center gap-2 rounded-full border border-slate-200 bg-white px-3.5 text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">
              To
              <input
                type="date"
                value={dateTo}
                onChange={(e) => {
                  setDateTo(e.target.value);
                  setPreset('custom');
                }}
                className="bg-transparent text-[11.5px] font-medium normal-case tracking-normal text-slate-800 outline-none"
              />
            </label>
          </div>
        </div>
      </div>

      {error && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-[11.5px] font-medium text-rose-700">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadStatements()}
            className="rounded-full bg-white px-3 py-1 text-[10.5px] font-semibold text-rose-700 ring-1 ring-rose-200"
          >
            Try again
          </button>
        </div>
      )}

      {!pl || !cb ? (
        fetching ? (
          <PnlSkeleton />
        ) : (
          <div className={`flex flex-col items-center justify-center rounded-[28px] border border-slate-200/70 bg-white px-6 py-16 text-center ${CARD_SHADOW}`}>
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
              <FileText className="h-5 w-5" />
            </div>
            <div className="mt-3 text-sm font-semibold text-slate-900">No report data</div>
            <div className="mt-1 text-[11.5px] text-slate-500">Choose another date range or try again.</div>
          </div>
        )
      ) : (
        <>
          {/* Two cards: Profit and Cost */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="relative overflow-hidden rounded-[26px] bg-[#1d1d1f] p-5 text-white shadow-[0_18px_40px_-22px_rgba(15,23,42,0.65)]">
              <div className="pointer-events-none absolute -right-8 -top-10 h-36 w-36 rounded-full bg-[#E2136E]/30 blur-2xl" />
              <div className="relative flex items-center justify-between">
                <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-white/10">
                  {pl.netProfit >= 0 ? <TrendingUp className="h-4 w-4" /> : <TrendingDown className="h-4 w-4" />}
                </span>
                <span className="rounded-full bg-white/10 px-2.5 py-1 text-[10px] font-semibold text-white/80">
                  {pctLabel(netMargin)} of income
                </span>
              </div>
              <div className="relative mt-4 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-white/45">
                Profit
              </div>
              <div className="relative mt-1 text-[26px] font-semibold leading-tight tracking-tight tabular-nums sm:text-[28px]">
                {signedMoney(pl.netProfit)}
              </div>
              <div className="relative mt-2 text-[10.5px] text-white/45">
                Money left after all costs
              </div>
            </div>

            <div className={`rounded-[26px] border border-slate-200/70 bg-white p-5 ${CARD_SHADOW}`}>
              <div className="flex items-center justify-between">
                <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
                  <Coins className="h-4 w-4" />
                </span>
              </div>
              <div className="mt-4 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-slate-400">
                Cost
              </div>
              <div className="mt-1 text-[26px] font-semibold leading-tight tracking-tight text-slate-950 tabular-nums sm:text-[28px]">
                {money(totalCost)}
              </div>
              <div className="mt-2 text-[10.5px] text-slate-500">
                All costs together
              </div>
            </div>
          </div>

          {/* Profit calculation + payments */}
          <div className="grid gap-4 xl:grid-cols-12">
            <section className={`rounded-[28px] border border-slate-200/70 bg-white p-5 sm:p-6 xl:col-span-7 ${CARD_SHADOW}`}>
              <div>
                <h3 className="text-[15px] font-semibold tracking-tight text-slate-950">Profit &amp; Loss</h3>
                <p className="mt-1 text-[11px] text-slate-500">{rangeLabel}</p>
              </div>

              <div className="mt-5">
                <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">Income</div>
                <div className="mt-1 divide-y divide-slate-50">
                  <PnlRow label="Service sales" amount={pl.totalSalesRevenue} />
                  <PnlRow label="Other income" amount={pl.glOtherIncome} />
                  <PnlRow label="Gross income" amount={grossRevenue} />
                  <PnlRow label="Less: Refunds" amount={totalRefunds > 0 ? -totalRefunds : 0} />
                </div>
                <PnlTotal label="Net income" value={netRevenue} />
              </div>

              <div className="mt-5">
                <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">Cost</div>
                <div className="mt-1 divide-y divide-slate-50">
                  <PnlRow label="Supplier & service cost" amount={pl.totalSupplierCost} />
                  <PnlRow label="Office & other cost" amount={pl.glOperatingExpenses} />
                  <PnlRow label="Staff salaries" amount={salaryExpenses} />
                  <PnlRow label="Employee commission" amount={pl.totalCommissions} />
                </div>
                <PnlTotal label="Total cost" value={totalCost} />
              </div>

              <div
                className={`mt-4 flex flex-col gap-3 rounded-2xl p-5 sm:flex-row sm:items-center sm:justify-between ${
                  pl.netProfit >= 0 ? 'bg-[#1d1d1f] text-white' : 'bg-rose-950 text-white'
                }`}
              >
                <div>
                  <div className="text-[13px] font-semibold text-white">Profit</div>
                  <div className="mt-0.5 text-[10.5px] text-white/50">Income minus cost</div>
                </div>
                <div className="text-left sm:text-right">
                  <div className="text-[28px] font-semibold leading-none tracking-tight tabular-nums">
                    {signedMoney(pl.netProfit)}
                  </div>
                  <div className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[10.5px] font-medium text-white/80">
                    {pctLabel(netMargin)} of income
                  </div>
                </div>
              </div>
            </section>

            {/* Payments */}
            <section className={`rounded-[28px] border border-slate-200/70 bg-white p-5 sm:p-6 xl:col-span-5 ${CARD_SHADOW}`}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-[15px] font-semibold tracking-tight text-slate-950">Payments received &amp; due</h3>
                  <p className="mt-1 text-[11px] text-slate-500">Money received and money still due</p>
                </div>
                <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-semibold text-emerald-700">
                  {collectionRate.toFixed(1)}% received
                </span>
              </div>
              <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${collectionRate}%` }} />
              </div>
              <div className="mt-4 grid grid-cols-3 gap-2">
                <div className="rounded-2xl bg-slate-50 px-3 py-2.5">
                  <div className="text-[9.5px] font-semibold uppercase tracking-[0.08em] text-slate-400">Billed</div>
                  <div className="mt-1 text-[12.5px] font-semibold text-slate-900 tabular-nums">{money(cb.totalInvoiced)}</div>
                </div>
                <div className="rounded-2xl bg-emerald-50/70 px-3 py-2.5">
                  <div className="text-[9.5px] font-semibold uppercase tracking-[0.08em] text-emerald-700/70">Received</div>
                  <div className="mt-1 text-[12.5px] font-semibold text-emerald-800 tabular-nums">{money(cb.totalCollected)}</div>
                </div>
                <div className="rounded-2xl bg-rose-50/70 px-3 py-2.5">
                  <div className="text-[9.5px] font-semibold uppercase tracking-[0.08em] text-rose-700/70">Due</div>
                  <div className="mt-1 text-[12.5px] font-semibold text-rose-700 tabular-nums">{money(cb.outstandingReceivables)}</div>
                </div>
              </div>
            </section>
          </div>

          {/* Branch summary */}
          <section className={`overflow-hidden rounded-[28px] border border-slate-200/70 bg-white ${CARD_SHADOW}`}>
            <div className="flex flex-col gap-2 px-5 pb-3 pt-5 sm:flex-row sm:items-center sm:justify-between sm:px-6 sm:pt-6">
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-2xl bg-slate-100 text-slate-700">
                  <Building2 className="h-4 w-4" />
                </span>
                <div>
                  <h3 className="text-[15px] font-semibold tracking-tight text-slate-950">Branch summary</h3>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {sortedBranches.length} branches <span className="text-slate-300">•</span> Click a heading to sort
                  </p>
                </div>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-xs">
                <thead className="border-y border-slate-100 bg-slate-50/70">
                  <tr>
                    {BRANCH_COLUMNS.map((col) => {
                      const active = sort.key === col.key;
                      return (
                        <th
                          key={col.key}
                          className={`px-4 py-3 text-[10px] font-semibold uppercase tracking-[0.09em] text-slate-500 ${col.align === 'right' ? 'text-right' : 'text-left'}`}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setSort((prev) =>
                                prev.key === col.key
                                  ? { key: col.key, dir: prev.dir === 'asc' ? 'desc' : 'asc' }
                                  : { key: col.key, dir: col.key === 'branchName' ? 'asc' : 'desc' },
                              )
                            }
                            className={`inline-flex items-center gap-1 transition hover:text-slate-900 ${active ? 'text-slate-900' : ''}`}
                          >
                            {col.label}
                            {active ? (
                              sort.dir === 'asc' ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />
                            ) : null}
                          </button>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sortedBranches.map((b) => (
                    <tr key={b.branchId} className="transition hover:bg-slate-50/70">
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-3">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-[10px] font-bold text-slate-600">
                            {initialsOf(b.branchName)}
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <div className="max-w-[280px] truncate text-[12px] font-semibold text-slate-900" title={b.branchName}>{b.branchName}</div>
                              {b.isArchived && (
                                <span className="shrink-0 rounded-full bg-amber-50 px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-wide text-amber-700 ring-1 ring-amber-200">
                                  {b.branchId === '__UNASSIGNED__' ? 'Unassigned' : 'Archived'}
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 flex items-center gap-1.5 text-[10.5px] text-slate-400">
                              <span className="font-mono">{b.branchCode}</span>
                              {b.city ? <><span className="text-slate-300">•</span><span>{b.city}</span></> : null}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-right tabular-nums text-slate-600">{b.caseCount}</td>
                      <td className="px-4 py-3.5 text-right font-medium tabular-nums text-slate-900">{money(b.revenue)}</td>
                      <td className="px-4 py-3.5 text-right tabular-nums text-emerald-700">{money(b.collected)}</td>
                      <td className={`px-4 py-3.5 text-right tabular-nums ${b.outstandingDue > 0 ? 'font-medium text-rose-600' : 'text-slate-400'}`}>
                        {money(b.outstandingDue)}
                      </td>
                    </tr>
                  ))}
                  {sortedBranches.length === 0 && (
                    <tr>
                      <td colSpan={BRANCH_COLUMNS.length} className="px-4 py-10 text-center text-[11.5px] text-slate-400">
                        No branches found.
                      </td>
                    </tr>
                  )}
                </tbody>
                {sortedBranches.length > 0 && (
                  <tfoot>
                    <tr className="border-t border-slate-200 bg-slate-50/80 font-semibold text-slate-900">
                      <td className="px-4 py-3.5 text-[11.5px]">Total <span className="font-normal text-slate-400">({sortedBranches.length} branches)</span></td>
                      <td className="px-4 py-3.5 text-right tabular-nums">{branchTotals.files}</td>
                      <td className="px-4 py-3.5 text-right tabular-nums">{money(branchTotals.revenue)}</td>
                      <td className="px-4 py-3.5 text-right tabular-nums text-emerald-700">{money(branchTotals.collected)}</td>
                      <td className="px-4 py-3.5 text-right tabular-nums text-rose-600">{money(branchTotals.due)}</td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
