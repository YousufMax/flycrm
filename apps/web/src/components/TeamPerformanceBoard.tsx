'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Award, Clock, Search, Users } from 'lucide-react';

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

interface TeamPerfRow {
  employeeId: string;
  employeeCode: string;
  fullName: string;
  position: string;
  branchName: string;
  todayStatus: 'ON_DUTY' | 'LATE' | 'COMPLETED' | 'NOT_CHECKED_IN';
  todayCheckInAt: string | null;
  todayCheckOutAt: string | null;
  presentDays: number;
  lateDays: number;
  punctualityPct: number;
  totalWorkHours: number;
  totalCases: number;
  completedCases: number;
  totalCommissionEarned: number;
  scorePct: number;
  grade: string;
}

interface TeamPerfResponse {
  totalStaff: number;
  checkedInToday: number;
  onDutyNow: number;
  avgPerformancePct: number;
  rows: TeamPerfRow[];
}

function fmtTime(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
}

export function TeamPerformanceBoard() {
  const [data, setData] = useState<TeamPerfResponse | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ON_DUTY' | 'COMPLETED' | 'NOT_CHECKED_IN'>('ALL');

  useEffect(() => {
    fetch(`${API_BASE}/employees/team-performance`, { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) setData(d);
      })
      .catch(() => {});
  }, []);

  const filtered = useMemo(() => {
    const rows = data?.rows ?? [];
    const q = search.trim().toLowerCase();
    return rows
      .filter((r) => {
        if (statusFilter === 'ON_DUTY' && r.todayStatus !== 'ON_DUTY' && r.todayStatus !== 'LATE') return false;
        if (statusFilter === 'COMPLETED' && r.todayStatus !== 'COMPLETED') return false;
        if (statusFilter === 'NOT_CHECKED_IN' && r.todayStatus !== 'NOT_CHECKED_IN') return false;
        if (!q) return true;
        return (
          r.fullName.toLowerCase().includes(q) ||
          r.employeeCode.toLowerCase().includes(q) ||
          r.position.toLowerCase().includes(q) ||
          r.branchName.toLowerCase().includes(q)
        );
      })
      .slice(0, 15);
  }, [data, search, statusFilter]);

  if (!data) return null;

  return (
    <div className="mt-6 overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <div className="flex items-center gap-2">
          <Award className="h-4 w-4 text-[#E2136E]" />
          <h2 className="text-sm font-bold text-slate-900">
            Live Team Duty &amp; Performance Leaderboard (সব এমপ্লয়ি পারফরম্যান্স)
          </h2>
          <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
            {data.onDutyNow} On Duty Now
          </span>
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
            Avg Score: {data.avgPerformancePct}%
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-xs">
            {(
              [
                { id: 'ALL', label: `All (${data.totalStaff})` },
                { id: 'ON_DUTY', label: `On Duty (${data.onDutyNow})` },
                { id: 'COMPLETED', label: 'Completed' },
                { id: 'NOT_CHECKED_IN', label: 'Not In' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id)}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                  statusFilter === f.id
                    ? 'bg-[#E2136E] text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5">
            <Search className="h-3.5 w-3.5 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search employee, branch..."
              className="w-40 bg-transparent text-xs text-slate-800 outline-none placeholder:text-slate-400"
            />
          </div>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            <tr>
              <th className="px-5 py-3">Employee</th>
              <th className="px-4 py-3">Branch</th>
              <th className="px-4 py-3">Today Duty Status</th>
              <th className="px-4 py-3">In / Out</th>
              <th className="px-4 py-3">Punctuality &amp; Hours</th>
              <th className="px-4 py-3 text-right">Commission</th>
              <th className="px-5 py-3 text-right">Performance</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.map((row) => (
              <tr key={row.employeeId} className="hover:bg-slate-50/70">
                <td className="px-5 py-3">
                  <div className="font-semibold text-slate-900">{row.fullName}</div>
                  <div className="text-[11px] text-slate-500">
                    {row.employeeCode} • {row.position}
                  </div>
                </td>
                <td className="px-4 py-3 text-slate-600">{row.branchName}</td>
                <td className="px-4 py-3">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10.5px] font-bold ${
                      row.todayStatus === 'ON_DUTY'
                        ? 'bg-emerald-50 text-emerald-700'
                        : row.todayStatus === 'LATE'
                          ? 'bg-amber-50 text-amber-700'
                          : row.todayStatus === 'COMPLETED'
                            ? 'bg-blue-50 text-blue-700'
                            : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    <Clock className="h-3 w-3" />
                    {row.todayStatus === 'ON_DUTY'
                      ? 'On Duty'
                      : row.todayStatus === 'LATE'
                        ? 'Late (On Duty)'
                        : row.todayStatus === 'COMPLETED'
                          ? 'Completed'
                          : 'Not Checked In'}
                  </span>
                </td>
                <td className="px-4 py-3 tabular-nums text-slate-600">
                  {fmtTime(row.todayCheckInAt)} / {fmtTime(row.todayCheckOutAt)}
                </td>
                <td className="px-4 py-3 text-slate-600">
                  <span className="font-semibold text-slate-800">{row.punctualityPct}%</span> •{' '}
                  {row.totalWorkHours}h ({row.presentDays}d)
                </td>
                <td className="px-4 py-3 text-right font-bold tabular-nums text-[#E2136E]">
                  ৳{row.totalCommissionEarned.toLocaleString()}
                </td>
                <td className="px-5 py-3 text-right">
                  <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2 py-0.5 font-bold tabular-nums text-emerald-700">
                    {row.scorePct}% ({row.grade})
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
