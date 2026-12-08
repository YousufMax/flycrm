'use client';

import React from 'react';
import { AppShell } from '@/components/AppShell';
import { BarChart3, TrendingUp, Globe2, Wallet } from 'lucide-react';

export default function ReportsPage() {
  const kpis = [
    { label: 'Total Revenue', value: '৳ 4,850,000', sub: 'All Branches Consolidated' },
    { label: 'Gross Profit', value: '৳ 1,120,000', sub: '23.1% Margin' },
    { label: 'Outstanding Receivables', value: '৳ 340,000', sub: '12 Open Invoices' },
    { label: 'Payroll & Commission Cost', value: '৳ 515,000', sub: 'Approved Snapshots' },
  ];

  const countryServices = [
    { country: 'United Kingdom', category: 'VISA / STUDENT', cases: 42, profit: '৳ 410,000' },
    { country: 'Canada', category: 'STUDENT_CONSULTANCY', cases: 28, profit: '৳ 360,000' },
    { country: 'UAE (Dubai)', category: 'AIR_TICKET / VISA', cases: 65, profit: '৳ 215,000' },
    { country: 'Indonesia (Bali)', category: 'ICONIC_TOUR', cases: 19, profit: '৳ 135,000' },
  ];

  return (
    <AppShell title="BI & Analytics">
      <div className="mb-6">
        <h1 className="flex items-center gap-2 text-2xl font-extrabold tracking-tight text-slate-900">
          <BarChart3 className="h-6 w-6 text-[#E2136E]" />
          Business Intelligence, Performance Overview &amp; Country Service Base
        </h1>
        <p className="text-xs text-slate-500">
          Consolidated &amp; branch-wise analytics backed by `/api/v1/reports/kpis`.
        </p>
      </div>

      <div className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {kpis.map((k) => (
          <div key={k.label} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>{k.label}</span>
              <TrendingUp className="h-4 w-4 text-[#E2136E]" />
            </div>
            <div className="mt-2 text-2xl font-extrabold text-slate-900">{k.value}</div>
            <div className="mt-1 text-[11px] font-medium text-emerald-600">{k.sub}</div>
          </div>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="mb-4 flex items-center gap-2 text-sm font-bold text-slate-900">
            <Globe2 className="h-4 w-4 text-[#E2136E]" />
            Country Service Base Breakdown
          </h2>
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-slate-500">
              <tr>
                <th className="py-2 font-semibold">Country</th>
                <th className="py-2 font-semibold">Service Base</th>
                <th className="py-2 font-semibold">Cases</th>
                <th className="py-2 font-semibold">Profit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {countryServices.map((row) => (
                <tr key={row.country}>
                  <td className="py-2.5 font-semibold text-slate-900">{row.country}</td>
                  <td className="py-2.5 text-slate-600">{row.category}</td>
                  <td className="py-2.5 text-slate-700">{row.cases}</td>
                  <td className="py-2.5 font-bold text-emerald-600">{row.profit}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="mb-4 flex items-center gap-2 text-sm font-bold text-slate-900">
            <Wallet className="h-4 w-4 text-emerald-600" />
            Performance Overview &amp; Export Readiness
          </h2>
          <p className="text-xs text-slate-600">
            Branch performance, employee/agent productivity, lead conversion rate, CLV, refund ratio, and Excel/PDF export queues are isolated from transactional writes.
          </p>
        </div>
      </div>
    </AppShell>
  );
}
