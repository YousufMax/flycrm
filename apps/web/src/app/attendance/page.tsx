'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { PermissionAction } from '@fly-foreign/shared';
import { AppShell } from '@/components/AppShell';
import { PremiumDatePicker } from '@/components/ui/premium-date-picker';
import { usePermissions } from '@/lib/permissions';
import {
  CalendarPlus,
  CheckCircle2,
  Clock,
  LogIn,
  LogOut,
  Users,
} from 'lucide-react';

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

function humanizeAttEnum(val: string | null | undefined): string {
  const s = String(val || '').trim();
  if (!s) return '—';
  return s
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

interface EmployeeOption {
  id: string;
  employeeCode: string;
  fullName: string;
  companyId: string;
  branchId: string;
}

interface AttendanceRow {
  id: string;
  employeeId: string;
  workDate: string;
  checkInAt?: string | null;
  checkOutAt?: string | null;
  status: string;
  lateMinutes?: number;
  earlyLeaveMins?: number;
  overtimeMinutes?: number;
  geoLocation?: string | null;
  employee?: { id: string; fullName: string; employeeCode: string } | null;
}

interface LeaveRow {
  id: string;
  employeeId: string;
  leaveType: string;
  startDate: string;
  endDate: string;
  daysCount: string;
  reason: string;
  status: string;
  employee?: { id: string; fullName: string; employeeCode: string } | null;
}

export default function AttendancePage() {
  const { ctx, loading: permsLoading, canAny } = usePermissions();
  const canApproveLeave =
    !permsLoading &&
    Boolean(ctx) &&
    (ctx!.isOwnership || canAny(['leave_management'], PermissionAction.APPROVE));
  const canCreateAttendance =
    !permsLoading &&
    Boolean(ctx) &&
    (ctx!.isOwnership || canAny(['attendance'], PermissionAction.CREATE));
  const canViewAllStaff =
    !permsLoading &&
    Boolean(ctx) &&
    (ctx!.isOwnership || canAny(['onboarding', 'employees'], PermissionAction.VIEW));
  const [employees, setEmployees] = useState<EmployeeOption[]>([]);
  const [records, setRecords] = useState<AttendanceRow[]>([]);
  const [leaves, setLeaves] = useState<LeaveRow[]>([]);
  const [selectedEmpId, setSelectedEmpId] = useState('');
  const [leaveEmpId, setLeaveEmpId] = useState('');
  const [geoLocation, setGeoLocation] = useState('Head Office');
  const [leaveType, setLeaveType] = useState('CASUAL');
  const [customLeaveType, setCustomLeaveType] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [reason, setReason] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [attSearch, setAttSearch] = useState('');
  const [attStatusFilter, setAttStatusFilter] = useState('ALL');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [empRes, meRes, attRes, lvRes] = await Promise.all([
        canViewAllStaff
          ? fetch(`${API_BASE}/employees`, { credentials: 'include' })
          : Promise.resolve(null),
        fetch(`${API_BASE}/employees/me`, { credentials: 'include' }),
        fetch(`${API_BASE}/attendance`, { credentials: 'include' }),
        fetch(`${API_BASE}/attendance/leaves`, { credentials: 'include' }),
      ]);
      let empList: EmployeeOption[] = [];
      if (empRes && empRes.ok) {
        empList = await empRes.json();
      } else if (meRes.ok) {
        const me = await meRes.json();
        const ep = me?.employeeProfile ?? me;
        if (ep?.id) {
          empList = [
            {
              id: ep.id,
              employeeCode: ep.employeeCode ?? 'STAFF',
              fullName: ep.fullName ?? me?.username ?? 'My Profile',
              companyId: ep.companyId ?? '',
              branchId: ep.branchId ?? '',
            },
          ];
        }
      }
      if (empList.length > 0) {
        setEmployees(empList);
        setSelectedEmpId((prev) => prev || empList[0].id);
        setLeaveEmpId((prev) => prev || empList[0].id);
      }
      if (attRes.ok) {
        setRecords(await attRes.json());
      } else {
        const err = await attRes.json().catch(() => null);
        setError(
          attRes.status === 401
            ? 'Sign in required to load attendance records.'
            : (err?.message ?? `Unable to load attendance records (HTTP ${attRes.status}).`),
        );
      }
      if (lvRes.ok) {
        setLeaves(await lvRes.json());
      } else if (lvRes.status !== 401) {
        const err = await lvRes.json().catch(() => null);
        setError((prev) => prev ?? (err?.message ?? `Unable to load leave requests (HTTP ${lvRes.status}).`));
      }
    } catch {
      setError('Failed to load attendance data.');
    } finally {
      setLoading(false);
    }
  }, [canViewAllStaff, permsLoading]);

  useEffect(() => {
    if (!permsLoading) {
      loadData();
    }
  }, [loadData, permsLoading]);

  const selectedEmp = employees.find((e) => e.id === selectedEmpId);
  const leaveEmp = employees.find((e) => e.id === leaveEmpId) ?? selectedEmp;

  const handleCheckIn = async () => {
    if (!selectedEmp || submitting) return;
    setError(null);
    setNotice(null);
    setSubmitting(true);
    try {
      const res = await fetch(`${API_BASE}/attendance/check-in`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          companyId: selectedEmp.companyId,
          branchId: selectedEmp.branchId,
          employeeId: selectedEmp.id,
          geoLocation: geoLocation.trim() || 'Office',
        }),
      });
      if (res.ok) {
        setNotice(`Checked in ${selectedEmp.fullName} successfully.`);
        await loadData();
      } else {
        const data = await res.json().catch(() => null);
        setError(data?.message ?? 'Check-in failed.');
      }
    } catch {
      setError('Network error while recording check-in.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCheckOut = async () => {
    if (!selectedEmp || submitting) return;
    setError(null);
    setNotice(null);
    setSubmitting(true);
    try {
      const res = await fetch(`${API_BASE}/attendance/check-out`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          companyId: selectedEmp.companyId,
          employeeId: selectedEmp.id,
        }),
      });
      if (res.ok) {
        setNotice(`Checked out ${selectedEmp.fullName} successfully.`);
        await loadData();
      } else {
        const data = await res.json().catch(() => null);
        setError(data?.message ?? 'Check-out failed.');
      }
    } catch {
      setError('Network error while recording check-out.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLeaveRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!leaveEmp) {
      setError('Please select an employee for the leave request.');
      return;
    }
    if (!startDate || !endDate) {
      setError('Please pick both Start Date and End Date for the leave request.');
      return;
    }
    if (new Date(endDate).getTime() < new Date(startDate).getTime()) {
      setError('End Date cannot be earlier than Start Date.');
      return;
    }
    if (!reason.trim()) {
      setError('Please enter a leave reason.');
      return;
    }
    const daysCount = Math.max(
      1,
      Math.ceil(
        (new Date(endDate).getTime() - new Date(startDate).getTime()) /
          86_400_000,
      ) + 1,
    );
    const resolvedLeaveType =
      leaveType === '__CUSTOM__'
        ? customLeaveType.trim() || 'OTHER'
        : leaveType;
    if (submitting) return;
    setSubmitting(true);
    try {
      const res = await fetch(`${API_BASE}/attendance/leaves`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          companyId: leaveEmp.companyId,
          employeeId: leaveEmp.id,
          leaveType: resolvedLeaveType,
          startDate,
          endDate,
          daysCount,
          reason: reason.trim(),
        }),
      });
      if (res.ok) {
        setNotice(`Leave request submitted for ${leaveEmp.fullName} (${daysCount} day(s)).`);
        setLeaveType('CASUAL');
        setReason('');
        setCustomLeaveType('');
        setStartDate('');
        setEndDate('');
        await loadData();
      } else {
        const data = await res.json().catch(() => null);
        setError(data?.message ?? 'Failed to submit leave request.');
      }
    } catch {
      setError('Network error while submitting leave request.');
    } finally {
      setSubmitting(false);
    }
  };

  const updateLeaveStatus = async (id: string, status: 'APPROVED' | 'REJECTED') => {
    if (submitting) return;
    setError(null);
    setNotice(null);
    setSubmitting(true);
    try {
      const res = await fetch(`${API_BASE}/attendance/leaves/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ status }),
      });
      if (res.ok) {
        setNotice(`Leave request marked as ${humanizeAttEnum(status)}.`);
        await loadData();
      } else {
        const err = await res.json().catch(() => null);
        setError(err?.message ?? 'Failed to update leave status.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const empMap = new Map(employees.map((e) => [e.id, e]));

  return (
    <AppShell title="Attendance & Leave">
      <div className="mb-6">
        <h1 className="flex items-center gap-2 text-2xl font-extrabold tracking-tight text-slate-900">
          <Clock className="h-6 w-6 text-[#E2136E]" />
          Attendance &amp; Leave
        </h1>
      </div>

      {notice && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800">
          <CheckCircle2 className="h-4 w-4" />
          {notice}
        </div>
      )}
      {error && (
        <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-800">
          {error}
        </div>
      )}

      <div className="mb-6 grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
            <LogIn className="h-4 w-4 text-[#E2136E]" />
            Quick Daily Check-In &amp; Check-Out
          </h2>
          <div className="space-y-3 text-xs">
            <select
              value={selectedEmpId}
              onChange={(e) => setSelectedEmpId(e.target.value)}
              className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-0 leading-9"
            >
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.employeeCode} — {emp.fullName}
                </option>
              ))}
            </select>
            <input
              value={geoLocation}
              onChange={(e) => setGeoLocation(e.target.value)}
              placeholder="Check-in Location / Branch"
              className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3"
            />
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={handleCheckIn}
                disabled={!selectedEmp || submitting || !canCreateAttendance}
                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-[#E2136E] font-semibold text-white hover:bg-[#c8105f] disabled:opacity-50"
              >
                <LogIn className="h-3.5 w-3.5" /> Record Check-In
              </button>
              <button
                type="button"
                onClick={handleCheckOut}
                disabled={!selectedEmp || submitting || !canCreateAttendance}
                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-900 font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                <LogOut className="h-3.5 w-3.5" /> Record Check-Out
              </button>
            </div>
          </div>
        </div>

        <form
          onSubmit={handleLeaveRequest}
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
        >
          <h2 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
            <CalendarPlus className="h-4 w-4 text-[#E2136E]" />
            Submit Leave Request
          </h2>
          <div className="mb-3 grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
            <select
              value={leaveEmpId}
              onChange={(e) => setLeaveEmpId(e.target.value)}
              className="h-9 rounded-xl border border-slate-200 bg-slate-50 px-3 py-0 leading-9"
            >
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.employeeCode} — {emp.fullName}
                </option>
              ))}
            </select>
            <div className="space-y-1.5">
              <select
                value={leaveType}
                onChange={(e) => setLeaveType(e.target.value)}
                className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-0 leading-9"
              >
                <option value="CASUAL">Casual Leave</option>
                <option value="SICK">Sick Leave</option>
                <option value="ANNUAL">Annual Leave</option>
                <option value="__CUSTOM__">+ Custom Leave Type...</option>
              </select>
              {leaveType === '__CUSTOM__' && (
                <input
                  required
                  value={customLeaveType}
                  onChange={(e) => setCustomLeaveType(e.target.value)}
                  placeholder="Type custom leave type (e.g. Maternity, Study)..."
                  className="h-9 w-full rounded-xl border border-[#E2136E]/60 bg-white px-3"
                />
              )}
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
            <PremiumDatePicker
              value={startDate}
              onChange={setStartDate}
              placeholder="Start Date"
            />
            <PremiumDatePicker
              value={endDate}
              onChange={setEndDate}
              placeholder="End Date"
            />
          </div>
          <div className="mt-3 flex flex-wrap gap-2 text-xs">
            <input
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Leave reason..."
              className="h-9 min-w-[180px] flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3"
            />
            <button
              type="submit"
              disabled={!leaveEmp}
              className="h-9 rounded-xl bg-slate-900 px-4 font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              Submit Leave
            </button>
          </div>
        </form>
      </div>

      {/* Attendance Mobile Cards + Desktop Table */}
      <div className="mb-6 rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-3 text-sm font-bold text-slate-900">
          <Users className="h-4 w-4 text-[#E2136E]" />
          Recent Attendance Logs ({records.length})
        </div>
        <div className="divide-y divide-slate-100 md:hidden">
          {loading ? (
            <div className="p-6 text-center text-xs text-slate-400">Loading attendance logs...</div>
          ) : records.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400">
              No attendance records yet. Use Quick Daily Check-In above.
            </div>
          ) : (
            records.map((r) => {
              const emp = r.employee ?? empMap.get(r.employeeId);
              return (
                <div key={`mob-${r.id}`} className="p-4 text-xs space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900">
                      {emp ? `${emp.fullName} (${emp.employeeCode})` : r.employeeId}
                    </span>
                    <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                      {humanizeAttEnum(r.status)}
                      {r.lateMinutes ? ` (${r.lateMinutes}m late)` : ''}
                    </span>
                  </div>
                  <div className="text-slate-600 tabular-nums">
                    {new Date(r.workDate).toLocaleDateString()} • In:{' '}
                    {r.checkInAt ? new Date(r.checkInAt).toLocaleTimeString() : '—'} • Out:{' '}
                    {r.checkOutAt ? new Date(r.checkOutAt).toLocaleTimeString() : '—'}
                  </div>
                  <div className="text-[11px] text-slate-500">{r.geoLocation || '—'}</div>
                </div>
              );
            })
          )}
        </div>
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Employee</th>
                <th className="px-4 py-3 font-semibold">Date</th>
                <th className="px-4 py-3 font-semibold">Check-In</th>
                <th className="px-4 py-3 font-semibold">Check-Out</th>
                <th className="px-4 py-3 font-semibold">Location</th>
                <th className="px-4 py-3 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-slate-400">
                    Loading attendance logs...
                  </td>
                </tr>
              ) : records.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-slate-400">
                    No attendance records yet. Use Quick Daily Check-In above.
                  </td>
                </tr>
              ) : (
                records.map((r) => {
                  const emp = r.employee ?? empMap.get(r.employeeId);
                  return (
                    <tr key={r.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-semibold text-slate-900">
                        {emp ? `${emp.fullName} (${emp.employeeCode})` : r.employeeId}
                      </td>
                      <td className="px-4 py-3 tabular-nums text-slate-600">
                        {new Date(r.workDate).toLocaleDateString()}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-700">
                        {r.checkInAt ? new Date(r.checkInAt).toLocaleTimeString() : '—'}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-700">
                        {r.checkOutAt ? new Date(r.checkOutAt).toLocaleTimeString() : '—'}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{r.geoLocation || '—'}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            r.status === 'LATE'
                              ? 'bg-amber-50 text-amber-700'
                              : 'bg-emerald-50 text-emerald-700'
                          }`}
                        >
                          {humanizeAttEnum(r.status)}
                          {r.lateMinutes ? ` (${r.lateMinutes}m late)` : ''}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Leave Requests & Approvals */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-3 text-sm font-bold text-slate-900">
          <CalendarPlus className="h-4 w-4 text-[#E2136E]" />
          Leave Requests &amp; Approvals ({leaves.length})
        </div>
        {leaves.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-400">
            No leave requests submitted yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Employee</th>
                  <th className="px-4 py-3 font-semibold">Type &amp; Days</th>
                  <th className="px-4 py-3 font-semibold">Dates</th>
                  <th className="px-4 py-3 font-semibold">Reason</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {leaves.map((lv) => (
                  <tr key={lv.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-semibold text-slate-900">
                      {lv.employee
                        ? `${lv.employee.fullName} (${lv.employee.employeeCode})`
                        : lv.employeeId}
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-semibold text-slate-800">
                        {humanizeAttEnum(lv.leaveType)}
                      </span>{' '}
                      <span className="text-slate-500">({Number(lv.daysCount)}d)</span>
                    </td>
                    <td className="px-4 py-3 tabular-nums text-slate-600">
                      {new Date(lv.startDate).toLocaleDateString()} –{' '}
                      {new Date(lv.endDate).toLocaleDateString()}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{lv.reason}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          lv.status === 'APPROVED'
                            ? 'bg-emerald-100 text-emerald-800'
                            : lv.status === 'REJECTED'
                              ? 'bg-rose-100 text-rose-700'
                              : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {humanizeAttEnum(lv.status)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {lv.status === 'PENDING' ? (
                        canApproveLeave ? (
                          <div className="inline-flex gap-1.5">
                            <button
                              type="button"
                              onClick={() => updateLeaveStatus(lv.id, 'APPROVED')}
                              className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={() => updateLeaveStatus(lv.id, 'REJECTED')}
                              className="rounded-lg border border-rose-200 px-2.5 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-50"
                            >
                              Reject
                            </button>
                          </div>
                        ) : (
                          <span className="text-[11px] font-medium text-amber-600">
                            Awaiting Approval
                          </span>
                        )
                      ) : (
                        <span className="text-[11px] text-slate-400">Reviewed</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </AppShell>
  );
}
