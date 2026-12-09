'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { PremiumDatePicker } from '@/components/ui/premium-date-picker';
import {
  CalendarPlus,
  CheckCircle2,
  Clock,
  LogIn,
  Users,
} from 'lucide-react';

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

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
  status: string;
  lateMinutes?: number;
  geoLocation?: string | null;
}

export default function AttendancePage() {
  const [employees, setEmployees] = useState<EmployeeOption[]>([]);
  const [records, setRecords] = useState<AttendanceRow[]>([]);
  const [selectedEmpId, setSelectedEmpId] = useState('');
  const [geoLocation, setGeoLocation] = useState('Head Office');
  const [leaveType, setLeaveType] = useState('CASUAL');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [reason, setReason] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [empRes, attRes] = await Promise.all([
        fetch(`${API_BASE}/employees`, { credentials: 'include' }),
        fetch(`${API_BASE}/attendance`, { credentials: 'include' }),
      ]);
      if (empRes.ok) {
        const empList: EmployeeOption[] = await empRes.json();
        setEmployees(empList);
        if (empList.length > 0) {
          setSelectedEmpId((prev) => prev || empList[0].id);
        }
      }
      if (attRes.ok) {
        setRecords(await attRes.json());
      } else {
        setError('Sign in required to load attendance records.');
      }
    } catch {
      setError('Failed to load attendance data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const selectedEmp = employees.find((e) => e.id === selectedEmpId);

  const handleCheckIn = async () => {
    if (!selectedEmp) return;
    setError(null);
    setNotice(null);
    const res = await fetch(`${API_BASE}/attendance/check-in`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        companyId: selectedEmp.companyId,
        branchId: selectedEmp.branchId,
        employeeId: selectedEmp.id,
        geoLocation,
      }),
    });
    if (res.ok) {
      setNotice(`Checked in ${selectedEmp.fullName} successfully.`);
      await loadData();
    } else {
      const data = await res.json().catch(() => null);
      setError(data?.message ?? 'Check-in failed.');
    }
  };

  const handleLeaveRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEmp || !startDate || !endDate || !reason.trim()) return;
    setError(null);
    setNotice(null);
    const daysCount = Math.max(
      1,
      Math.ceil(
        (new Date(endDate).getTime() - new Date(startDate).getTime()) /
          86_400_000,
      ) + 1,
    );
    const res = await fetch(`${API_BASE}/attendance/leaves`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        companyId: selectedEmp.companyId,
        employeeId: selectedEmp.id,
        leaveType,
        startDate,
        endDate,
        daysCount,
        reason: reason.trim(),
      }),
    });
    if (res.ok) {
      setNotice(`Leave request submitted for ${selectedEmp.fullName} (${daysCount} day(s)).`);
      setReason('');
    } else {
      const data = await res.json().catch(() => null);
      setError(data?.message ?? 'Failed to submit leave request.');
    }
  };

  const empMap = new Map(employees.map((e) => [e.id, e]));

  return (
    <AppShell title="Attendance & Leave">
      <div className="mb-6">
        <h1 className="flex items-center gap-2 text-2xl font-extrabold tracking-tight text-slate-900">
          <Clock className="h-6 w-6 text-[#E2136E]" />
          HRM Attendance &amp; Leave Management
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
            Quick Daily Check-In
          </h2>
          <div className="space-y-3 text-xs">
            <select
              value={selectedEmpId}
              onChange={(e) => setSelectedEmpId(e.target.value)}
              className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3"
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
            <button
              type="button"
              onClick={handleCheckIn}
              disabled={!selectedEmp}
              className="h-9 w-full rounded-xl bg-[#E2136E] font-semibold text-white hover:bg-[#c8105f] disabled:opacity-50"
            >
              Record Check-In Now
            </button>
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
          <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
            <select
              value={leaveType}
              onChange={(e) => setLeaveType(e.target.value)}
              className="h-9 rounded-xl border border-slate-200 bg-slate-50 px-3"
            >
              <option value="CASUAL">Casual Leave</option>
              <option value="SICK">Sick Leave</option>
              <option value="ANNUAL">Annual Leave</option>
            </select>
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
          <div className="mt-3 flex gap-2 text-xs">
            <input
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Leave reason..."
              className="h-9 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3"
            />
            <button
              type="submit"
              disabled={!selectedEmp}
              className="h-9 rounded-xl bg-slate-900 px-4 font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
            >
              Submit Leave
            </button>
          </div>
        </form>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-3 text-sm font-bold text-slate-900">
          <Users className="h-4 w-4 text-[#E2136E]" />
          Recent Attendance Logs ({records.length})
        </div>
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
            <tr>
              <th className="px-4 py-3 font-semibold">Employee</th>
              <th className="px-4 py-3 font-semibold">Date</th>
              <th className="px-4 py-3 font-semibold">Check-In</th>
              <th className="px-4 py-3 font-semibold">Location</th>
              <th className="px-4 py-3 font-semibold">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-slate-400">
                  Loading attendance logs...
                </td>
              </tr>
            ) : records.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-slate-400">
                  No attendance records yet. Use Quick Daily Check-In above.
                </td>
              </tr>
            ) : (
              records.map((r) => {
                const emp = empMap.get(r.employeeId);
                return (
                  <tr key={r.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-semibold text-slate-900">
                      {emp ? `${emp.fullName} (${emp.employeeCode})` : r.employeeId}
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {new Date(r.workDate).toLocaleDateString()}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-700">
                      {r.checkInAt ? new Date(r.checkInAt).toLocaleTimeString() : '—'}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{r.geoLocation || '—'}</td>
                    <td className="px-4 py-3">
                      <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                        {r.status}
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
    </AppShell>
  );
}
