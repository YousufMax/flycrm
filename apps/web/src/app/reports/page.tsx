'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import {
  ContourLineChart,
  type ContourDataPoint,
} from '@/components/ui/contour-line-chart';
import { InteractiveDonutCard } from '@/components/ui/interactive-donut-card';
import { BarChart3, Download, Globe2, TrendingUp, Wallet } from 'lucide-react';

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

interface CountryBreakdownItem {
  destination: string | null;
  category: string;
  _count: { id: number };
  _sum: { sellingPrice: string | null; profitAmount: string | null };
}

interface ReportsKpiResponse {
  totalRevenue: number;
  totalSupplierCost: number;
  grossProfit: number;
  totalCases: number;
  outstandingReceivables: number;
  payrollCost: number;
  commissionCost: number;
  enforcedBranchId?: string | null;
  branches?: Array<{ id: string; code: string; name: string; city: string }>;
  countryServiceBase: CountryBreakdownItem[];
}

export default function ReportsPage() {
  const [data, setData] = useState<ReportsKpiResponse | null>(null);
  const [branchId, setBranchId] = useState('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const params = new URLSearchParams();
    if (branchId !== 'ALL') params.set('branchId', branchId);
    if (dateFrom) params.set('dateFrom', dateFrom);
    if (dateTo) params.set('dateTo', dateTo);
    const qs = params.toString() ? `?${params.toString()}` : '';

    fetch(`${API_BASE}/reports/kpis${qs}`, { credentials: 'include' })
      .then(async (res) => {
        if (!res.ok) throw new Error('Sign in required to load live BI analytics.');
        return res.json();
      })
      .then((json: ReportsKpiResponse) => {
        if (!cancelled) setData(json);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load reports.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [branchId, dateFrom, dateTo]);

  const revenue = data?.totalRevenue ?? 0;
  const profit = data?.grossProfit ?? 0;
  const marginPct = revenue > 0 ? ((profit / revenue) * 100).toFixed(1) : '0.0';

  const financialChartData = useMemo(
    () => [
      { label: 'Gross Profit', value: Math.max(0, data?.grossProfit ?? 0), color: '#10b981' },
      { label: 'Supplier Cost', value: Math.max(0, data?.totalSupplierCost ?? 0), color: '#2563eb' },
      {
        label: 'Payroll & Commission',
        value: Math.max(0, (data?.payrollCost ?? 0) + (data?.commissionCost ?? 0)),
        color: '#E2136E',
      },
      {
        label: 'Outstanding Due',
        value: Math.max(0, data?.outstandingReceivables ?? 0),
        color: '#f59e0b',
      },
    ],
    [data],
  );

  const formatSectorLabel = (val: string) =>
    val
      .replace(/_/g, ' ')
      .toLowerCase()
      .replace(/\b\w/g, (ch) => ch.toUpperCase());

  const sectorChartData = useMemo(() => {
    const palette = ['#E2136E', '#2563eb', '#10b981', '#f59e0b', '#8b5cf6', '#06b6d4'];
    const map = new Map<string, number>();
    for (const row of data?.countryServiceBase ?? []) {
      const label = formatSectorLabel(row.category);
      map.set(label, (map.get(label) ?? 0) + Number(row._sum.sellingPrice ?? 0));
    }
    return Array.from(map.entries())
      .map(([label, value], i) => ({
        label,
        value,
        color: palette[i % palette.length],
      }))
      .sort((a, b) => b.value - a.value);
  }, [data]);

  const contourPoints = useMemo<ContourDataPoint[]>(() => {
    const rows = data?.countryServiceBase ?? [];
    const counts = new Map<string, number>();
    for (const r of rows) {
      const k = r.destination || 'Global';
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    return rows.map((r, i) => {
      const baseDest = r.destination || 'Global';
      const catLabel = formatSectorLabel(r.category);
      const uniqueLabel =
        (counts.get(baseDest) ?? 0) > 1
          ? `${baseDest.slice(0, 7)}·${catLabel.split(' ')[0]}`
          : baseDest;
      return {
        id: `rep-${i}`,
        label: uniqueLabel,
        subtitle: `${baseDest} • ${catLabel}`,
        top: Math.max(0, Number(r._sum.sellingPrice ?? 0)),
        base: Math.max(0, Number(r._sum.profitAmount ?? 0)),
        count: r._count.id,
      };
    });
  }, [data]);

  const kpis = [
    {
      label: 'Total Revenue',
      value: `৳ ${revenue.toLocaleString()}`,
      sub: `${data?.totalCases ?? 0} Service Cases`,
    },
    {
      label: 'Gross Profit',
      value: `৳ ${profit.toLocaleString()}`,
      sub: `${marginPct}% Margin`,
    },
    {
      label: 'Outstanding Receivables',
      value: `৳ ${(data?.outstandingReceivables ?? 0).toLocaleString()}`,
      sub: 'Unpaid Invoice Balance',
    },
    {
      label: 'Payroll & Commission Cost',
      value: `৳ ${((data?.payrollCost ?? 0) + (data?.commissionCost ?? 0)).toLocaleString()}`,
      sub: 'Approved & Settled',
    },
  ];

  const exportCsv = () => {
    if (!data) return;
    const rows = [
      ['Country', 'Service Category', 'Cases', 'Revenue', 'Profit'],
      ...data.countryServiceBase.map((r) => [
        r.destination || 'Global',
        r.category,
        String(r._count.id),
        String(Number(r._sum.sellingPrice ?? 0)),
        String(Number(r._sum.profitAmount ?? 0)),
      ]),
    ];
    const csv = rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `fly-foreign-bi-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <AppShell title="BI & Analytics">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-extrabold tracking-tight text-slate-900">
            <BarChart3 className="h-6 w-6 text-[#E2136E]" />
            Business Intelligence &amp; Analytics
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={data?.enforcedBranchId ?? branchId}
            disabled={Boolean(data?.enforcedBranchId)}
            onChange={(e) => setBranchId(e.target.value)}
            className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700"
          >
            <option value="ALL">All Branches</option>
            {(data?.branches ?? []).map((b) => (
              <option key={b.id} value={b.id}>
                {b.name} ({b.city})
              </option>
            ))}
          </select>
          <label className="flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-500">
            <span>From</span>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="bg-transparent text-xs font-medium text-slate-700 outline-none"
            />
          </label>
          <label className="flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-500">
            <span>To</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="bg-transparent text-xs font-medium text-slate-700 outline-none"
            />
          </label>
          <button
            type="button"
            onClick={exportCsv}
            disabled={!data}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 shadow-sm hover:border-[#E2136E] hover:text-[#E2136E] disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      {error && (
        <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-semibold text-amber-800">
          {error}
        </div>
      )}

      <div className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {kpis.map((k) => (
          <div key={k.label} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>{k.label}</span>
              <TrendingUp className="h-4 w-4 text-[#E2136E]" />
            </div>
            <div className="mt-2 text-2xl font-extrabold text-slate-900">
              {loading ? '...' : k.value}
            </div>
            <div className="mt-1 text-[11px] font-medium text-emerald-600">{k.sub}</div>
          </div>
        ))}
      </div>

      <div className="mb-8">
        <ContourLineChart
          title="Destination & Sector Revenue vs Gross Profit Contour"
          subtitle="Interactive multi-strata revenue crest, profit ribbon, and target simulator"
          topLabel="Gross Revenue"
          baseLabel="Gross Profit"
          spreadLabel="Supplier Cost"
          data={contourPoints}
        />
      </div>

      <div className="mb-8 grid gap-6 lg:grid-cols-2">
        <InteractiveDonutCard
          title="Financial Overview Breakdown"
          totalLabel="Total Volume"
          data={financialChartData}
        />
        <InteractiveDonutCard
          title="Sales by Service Sector"
          totalLabel="Total Sales"
          data={
            sectorChartData.length > 0
              ? sectorChartData
              : [{ label: 'No Sales Yet', value: 0, color: '#94a3b8' }]
          }
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="mb-4 flex items-center gap-2 text-sm font-bold text-slate-900">
            <Globe2 className="h-4 w-4 text-[#E2136E]" />
            Country &amp; Service Breakdown
          </h2>
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-slate-500">
              <tr>
                <th className="py-2 font-semibold">Country</th>
                <th className="py-2 font-semibold">Service</th>
                <th className="py-2 font-semibold">Cases</th>
                <th className="py-2 font-semibold">Profit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {!data || data.countryServiceBase.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-6 text-center text-slate-400">
                    {loading ? 'Loading live analytics...' : 'No service cases recorded yet.'}
                  </td>
                </tr>
              ) : (
                data.countryServiceBase.map((row, idx) => (
                  <tr key={`${row.destination}-${row.category}-${idx}`}>
                    <td className="py-2.5 font-semibold text-slate-900">
                      {row.destination || 'Global'}
                    </td>
                    <td className="py-2.5 text-slate-600">
                      {formatSectorLabel(row.category)}
                    </td>
                    <td className="py-2.5 text-slate-700">{row._count.id}</td>
                    <td className="py-2.5 font-bold text-emerald-600">
                      ৳ {Number(row._sum.profitAmount ?? 0).toLocaleString()}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="mb-4 flex items-center gap-2 text-sm font-bold text-slate-900">
            <Wallet className="h-4 w-4 text-emerald-600" />
            Cost &amp; Margin Summary
          </h2>
          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3">
              <span className="text-slate-600">Total Supplier Cost</span>
              <span className="font-bold text-slate-900">
                ৳ {(data?.totalSupplierCost ?? 0).toLocaleString()}
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3">
              <span className="text-slate-600">Approved Payroll Cost</span>
              <span className="font-bold text-slate-900">
                ৳ {(data?.payrollCost ?? 0).toLocaleString()}
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3">
              <span className="text-slate-600">Settled Commissions</span>
              <span className="font-bold text-slate-900">
                ৳ {(data?.commissionCost ?? 0).toLocaleString()}
              </span>
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
