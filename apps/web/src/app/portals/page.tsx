'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { AppShell } from '@/components/AppShell';
import { PermissionAction } from '@fly-foreign/shared';
import { usePermissions } from '@/lib/permissions';
import {
  ArrowUpRight,
  BadgePercent,
  CheckCircle2,
  Clock,
  FileText,
  MapPin,
  Plane,
  Search,
  UserCircle2,
  Users,
  Wallet,
} from 'lucide-react';

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

interface EmpItem {
  id: string;
  employeeCode: string;
  fullName: string;
  position?: string | null;
  department?: string | null;
  baseSalary?: string;
}

interface CommItem {
  id: string;
  commissionAmt: string;
  status: string;
  employee?: { id: string; fullName: string; employeeCode: string } | null;
  serviceCase?: { caseCode: string; category: string } | null;
}

interface CaseItem {
  id: string;
  caseCode: string;
  orderCode?: string | null;
  category: string;
  destination?: string | null;
  status: string;
  sellingPrice: string;
  customer?: { fullName: string; customerCode: string } | null;
}

export default function PortalsPage() {
  const [portal, setPortal] = useState<'employee' | 'agent' | 'customer'>('employee');
  const [employees, setEmployees] = useState<EmpItem[]>([]);
  const [commissions, setCommissions] = useState<CommItem[]>([]);
  const [cases, setCases] = useState<CaseItem[]>([]);
  const [benefitClaims, setBenefitClaims] = useState<Array<{ id: string; claimedAmount: string; status: string }>>([]);
  const [attendanceCount, setAttendanceCount] = useState(0);
  const [trackCode, setTrackCode] = useState('');

  // Customer Air Ticket request
  const [airName, setAirName] = useState('');
  const [airPhone, setAirPhone] = useState('');
  const [airPassport, setAirPassport] = useState('');
  const [airNationality, setAirNationality] = useState('Bangladeshi');
  const [airTripType, setAirTripType] = useState<'ONE_WAY' | 'RETURN' | 'MULTI_CITY'>('ONE_WAY');
  const [airScope, setAirScope] = useState<'INTERNATIONAL' | 'DOMESTIC'>('INTERNATIONAL');
  const [airFrom, setAirFrom] = useState('Dhaka (DAC)');
  const [airTo, setAirTo] = useState('Dubai (DXB)');
  const [airDate, setAirDate] = useState('');
  const [airReturnDate, setAirReturnDate] = useState('');
  const [airAdults, setAirAdults] = useState(1);
  const [airChildren, setAirChildren] = useState(0);
  const [airInfants, setAirInfants] = useState(0);
  const [multiLegs, setMultiLegs] = useState<Array<{ from: string; to: string; date: string }>>([
    { from: 'Dubai (DXB)', to: 'Kuala Lumpur (KUL)', date: '' },
  ]);
  const [airNotice, setAirNotice] = useState<string | null>(null);

  const { ctx, loading: permsLoading, canAny } = usePermissions();
  const canViewAllEmps = !permsLoading && Boolean(ctx) && (ctx!.isOwnership || canAny(['onboarding'], PermissionAction.VIEW));
  const canViewAllComms = !permsLoading && Boolean(ctx) && (ctx!.isOwnership || canAny(['commissions', 'finance'], PermissionAction.VIEW));
  const canViewAllBenefits = !permsLoading && Boolean(ctx) && (ctx!.isOwnership || canAny(['payroll', 'finance'], PermissionAction.VIEW));

  const loadPortalData = useCallback(async () => {
    if (permsLoading || !ctx) return;
    try {
      const [empR, commR, caseR, attR, benR, myDashR] = await Promise.all([
        canViewAllEmps ? fetch(`${API_BASE}/employees`, { credentials: 'include' }) : Promise.resolve(null),
        canViewAllComms ? fetch(`${API_BASE}/finance/commissions`, { credentials: 'include' }) : Promise.resolve(null),
        fetch(`${API_BASE}/operations/cases`, { credentials: 'include' }),
        fetch(`${API_BASE}/attendance`, { credentials: 'include' }),
        canViewAllBenefits ? fetch(`${API_BASE}/finance/benefits`, { credentials: 'include' }) : Promise.resolve(null),
        !canViewAllComms ? fetch(`${API_BASE}/employees/my-dashboard`, { credentials: 'include' }) : Promise.resolve(null),
      ]);
      if (empR && empR.ok) setEmployees(await empR.json());
      if (commR && commR.ok) setCommissions(await commR.json());
      if (caseR.ok) {
        const cData = await caseR.json();
        setCases(Array.isArray(cData) ? cData.slice(0, 8) : []);
      }
      if (attR.ok) {
        const aData = await attR.json();
        setAttendanceCount(Array.isArray(aData) ? aData.length : 0);
      }
      if (benR && benR.ok) {
        setBenefitClaims(await benR.json());
      }
      if (myDashR && myDashR.ok) {
        const md = await myDashR.json();
        if (md?.profile?.employeeCode || md?.profile?.fullName) {
          setEmployees([
            {
              id: md.profile.id ?? md.profile.employeeCode ?? 'self',
              employeeCode: md.profile.employeeCode ?? 'STAFF',
              fullName: md.profile.fullName ?? 'My Profile',
              position: md.profile.position ?? 'Employee',
              baseSalary: String(md.earnings?.monthlySalary ?? 0),
            },
          ]);
        }
        const commHist = Array.isArray(md?.history)
          ? md.history
              .filter((h: { type?: string }) => h.type === 'COMMISSION')
              .map((h: { id: string; amount: number; status: string }) => ({
                id: h.id,
                commissionAmt: String(h.amount ?? 0),
                status: h.status ?? 'PENDING',
              }))
          : [];
        setCommissions(commHist);
      }
    } catch {
      // Ignore unauthorized portal views silently
    }
  }, [permsLoading, ctx, canViewAllEmps, canViewAllComms, canViewAllBenefits]);

  useEffect(() => {
    loadPortalData();
  }, [loadPortalData]);

  const totalPendingComm = commissions
    .filter((c) => c.status !== 'SETTLED' && c.status !== 'PAID')
    .reduce((s, c) => s + Number(c.commissionAmt || 0), 0);

  const totalSettledComm = commissions
    .filter((c) => c.status === 'SETTLED' || c.status === 'PAID')
    .reduce((s, c) => s + Number(c.commissionAmt || 0), 0);

  const submitSelfAirTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!airName.trim() || !airPhone.trim()) return;
    const routeDesc =
      airTripType === 'MULTI_CITY'
        ? `${airFrom} -> ${airTo} (${airDate || 'TBD'}) + ${multiLegs.map((l) => `${l.from} -> ${l.to} (${l.date || 'TBD'})`).join(' + ')}`
        : `${airFrom} -> ${airTo} (${airTripType}${airReturnDate ? `, Return ${airReturnDate}` : ''}, ${airScope}, ${airDate || 'Flexible'})`;
    const paxDesc = `Pax: ${airAdults}A/${airChildren}C/${airInfants}I`;
    const custRes = await fetch(`${API_BASE}/operations/customers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        customerType: 'NEW',
        fullName: airName.trim(),
        phone: airPhone.trim(),
        passportNumber: airPassport.trim() || undefined,
        nationality: airNationality.trim() || undefined,
        applicationMode: 'SINGLE',
        createOrder: true,
        orderCategory: 'AIR_TICKET',
        orderDestination: `${routeDesc} • ${paxDesc}`,
      }),
    });
    if (custRes.ok) {
      const data = await custRes.json();
      setAirNotice(
        `Air Ticket request submitted! Customer ID: ${data.customer?.customerCode ?? ''}${data.order?.orderCode ? ` • Order: ${data.order.orderCode}` : ''}`,
      );
      setAirName('');
      setAirPhone('');
      setAirPassport('');
      await loadPortalData();
    }
  };

  return (
    <AppShell title="Employee & Agent Portals">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="flex items-center gap-2 text-2xl font-extrabold tracking-tight text-slate-900">
          <UserCircle2 className="h-6 w-6 text-[#E2136E]" />
          Employee, Agent &amp; Customer Portals
        </h1>
        <Link
          href="/track"
          className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:border-[#E2136E]/40 hover:text-[#E2136E]"
        >
          <Search className="h-3.5 w-3.5" />
          Open Public Client Tracker
          <ArrowUpRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      <div className="mb-6 flex flex-wrap gap-2">
        {[
          { id: 'employee', label: 'Employee Portal' },
          { id: 'agent', label: 'Agent Portal (B2B / Field / Ref)' },
          { id: 'customer', label: 'Customer Portal' },
        ].map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => setPortal(p.id as typeof portal)}
            className={`btn-zoom rounded-xl px-4 py-2 text-xs font-semibold ${
              portal === p.id
                ? 'bg-[#E2136E] text-white shadow-sm'
                : 'border border-slate-200 bg-white text-slate-600 hover:border-[#E2136E]/40'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      {portal === 'employee' && (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-bold text-[#E2136E]">
                  <Clock className="h-4 w-4" />
                  Shift &amp; Attendance ({attendanceCount} logs)
                </div>
                <Link
                  href="/attendance"
                  className="text-[11px] font-bold text-[#E2136E] hover:underline"
                >
                  Check-In →
                </Link>
              </div>
              <p className="mt-2 text-xs text-slate-600">
                Standard Shift: 10:00 AM – 8:00 PM • 1 Hr Break • Friday Holiday.
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-bold text-emerald-700">
                  <Wallet className="h-4 w-4" />
                  Commission Wallet
                </div>
                <Link
                  href="/finance"
                  className="text-[11px] font-bold text-emerald-700 hover:underline"
                >
                  Payouts →
                </Link>
              </div>
              <div className="mt-2 flex items-baseline gap-4">
                <div>
                  <div className="text-[10px] text-slate-400">Pending</div>
                  <div className="text-lg font-extrabold tabular-nums text-slate-900">
                    ৳{totalPendingComm.toLocaleString()}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-400">Settled</div>
                  <div className="text-lg font-extrabold tabular-nums text-emerald-700">
                    ৳{totalSettledComm.toLocaleString()}
                  </div>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                  <Users className="h-4 w-4 text-[#E2136E]" />
                  Active Staff ({employees.length})
                </div>
                <Link
                  href="/directory"
                  className="text-[11px] font-bold text-slate-700 hover:underline"
                >
                  Directory →
                </Link>
              </div>
              <p className="mt-2 text-xs text-slate-600">
                15-Day Claims:{' '}
                <strong>
                  {benefitClaims.length} submitted (৳
                  {benefitClaims
                    .reduce((s, c) => s + Number(c.claimedAmount || 0), 0)
                    .toLocaleString()}
                  )
                </strong>
              </p>
            </div>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-100 px-4 py-3 text-xs font-extrabold text-slate-900">
              Staff &amp; Recent Assigned Files
            </div>
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Employee</th>
                  <th className="px-4 py-2.5 font-semibold">Department / Role</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Earned Commission</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Profile</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {employees.slice(0, 8).map((emp) => {
                  const empComm = commissions
                    .filter((c) => c.employee?.id === emp.id)
                    .reduce((s, c) => s + Number(c.commissionAmt || 0), 0);
                  return (
                    <tr key={emp.id} className="hover:bg-slate-50/60">
                      <td className="px-4 py-2.5 font-bold text-slate-900">
                        {emp.fullName}{' '}
                        <span className="font-mono text-[10.5px] font-normal text-slate-400">
                          ({emp.employeeCode})
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-slate-600">
                        {emp.position || emp.department || 'Staff'}
                      </td>
                      <td className="px-4 py-2.5 text-right font-bold tabular-nums text-[#E2136E]">
                        ৳{empComm.toLocaleString()}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <Link
                          href={`/employees?employeeId=${emp.id}`}
                          prefetch={false}
                          className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:border-[#E2136E] hover:text-[#E2136E]"
                        >
                          Open Wallet
                        </Link>
                      </td>
                    </tr>
                  );
                })}
                {employees.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-4 py-6 text-center text-slate-400">
                      No staff records loaded.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {portal === 'agent' && (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center gap-2 text-xs font-bold text-[#E2136E]">
                <MapPin className="h-4 w-4" />
                Live Service Files ({cases.length} Recent)
              </div>
              <p className="mt-1.5 text-xs text-slate-600">
                Active travel &amp; visa orders tracked across B2B and direct agency channels.
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center gap-2 text-xs font-bold text-emerald-700">
                <BadgePercent className="h-4 w-4" />
                Commission Snapshots ({commissions.length})
              </div>
              <p className="mt-1.5 text-xs text-slate-600">
                Pending Payout: <strong>৳{totalPendingComm.toLocaleString()}</strong> • Settled:{' '}
                <strong>৳{totalSettledComm.toLocaleString()}</strong>
              </p>
            </div>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Case / Order</th>
                  <th className="px-4 py-2.5 font-semibold">Customer</th>
                  <th className="px-4 py-2.5 font-semibold">Sector</th>
                  <th className="px-4 py-2.5 font-semibold">Stage</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Track</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {cases.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-2.5 font-mono font-bold text-[#E2136E]">
                      {c.caseCode}
                    </td>
                    <td className="px-4 py-2.5 font-semibold text-slate-900">
                      {c.customer?.fullName ?? 'Client'}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">
                      {c.category} {c.destination ? `• ${c.destination}` : ''}
                    </td>
                    <td className="px-4 py-2.5">
                      <span className="rounded-full bg-pink-50 px-2.5 py-0.5 text-[10.5px] font-bold text-[#E2136E]">
                        {c.status}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <Link
                        href={`/track?code=${encodeURIComponent(c.caseCode)}`}
                        className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:border-[#E2136E] hover:text-[#E2136E]"
                      >
                        Live View
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {portal === 'customer' && (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center gap-2 text-xs font-bold text-[#E2136E]">
                <FileText className="h-4 w-4" />
                Live Application &amp; Passport Tracker
              </div>
              <div className="mt-3 flex gap-2">
                <input
                  value={trackCode}
                  onChange={(e) => setTrackCode(e.target.value)}
                  placeholder="Enter FF-APP-... or FF-ORD-..."
                  className="h-9 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs"
                />
                <Link
                  href={trackCode.trim() ? `/track?code=${encodeURIComponent(trackCode.trim())}` : '/track'}
                  className="inline-flex h-9 items-center rounded-xl bg-[#E2136E] px-4 text-xs font-semibold text-white hover:bg-[#c8105f]"
                >
                  Track Now
                </Link>
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="text-xs font-bold text-emerald-700">Invoices, Payments &amp; Support</div>
              <p className="mt-2 text-xs text-slate-600">
                Download QR-verified PDF invoices, check payment due status, or open Support Tickets from Accounting.
              </p>
              <Link
                href="/finance"
                className="mt-2 inline-block text-xs font-bold text-emerald-700 hover:underline"
              >
                Open Accounting &amp; Invoices →
              </Link>
            </div>
          </div>

          <form
            onSubmit={submitSelfAirTicket}
            className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm text-xs"
          >
            <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
              <Plane className="h-4 w-4 text-[#E2136E]" />
              Client Self-Fill Air Ticket Booking Request
            </div>
            {airNotice && (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 font-semibold text-emerald-800">
                <CheckCircle2 className="h-4 w-4" /> {airNotice}
              </div>
            )}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
              <input
                value={airName}
                onChange={(e) => setAirName(e.target.value)}
                placeholder="Passenger / Client Name *"
                className="h-9 rounded-xl border border-slate-200 px-3"
              />
              <input
                value={airPhone}
                onChange={(e) => setAirPhone(e.target.value)}
                placeholder="Phone Number *"
                className="h-9 rounded-xl border border-slate-200 px-3"
              />
              <input
                value={airPassport}
                onChange={(e) => setAirPassport(e.target.value)}
                placeholder="Passport Number"
                className="h-9 rounded-xl border border-slate-200 px-3"
              />
              <input
                value={airNationality}
                onChange={(e) => setAirNationality(e.target.value)}
                placeholder="Nationality"
                className="h-9 rounded-xl border border-slate-200 px-3"
              />
              <select
                value={airTripType}
                onChange={(e) =>
                  setAirTripType(e.target.value as 'ONE_WAY' | 'RETURN' | 'MULTI_CITY')
                }
                className="h-9 rounded-xl border border-slate-200 px-3 font-semibold"
              >
                <option value="ONE_WAY">One Way</option>
                <option value="RETURN">Return</option>
                <option value="MULTI_CITY">Multi-City</option>
              </select>
              <select
                value={airScope}
                onChange={(e) =>
                  setAirScope(e.target.value as 'INTERNATIONAL' | 'DOMESTIC')
                }
                className="h-9 rounded-xl border border-slate-200 px-3"
              >
                <option value="INTERNATIONAL">International</option>
                <option value="DOMESTIC">Domestic</option>
              </select>
              <input
                value={airFrom}
                onChange={(e) => setAirFrom(e.target.value)}
                placeholder="From City"
                className="h-9 rounded-xl border border-slate-200 px-3"
              />
              <input
                value={airTo}
                onChange={(e) => setAirTo(e.target.value)}
                placeholder="Destination (e.g. Dubai)"
                className="h-9 rounded-xl border border-slate-200 px-3"
              />
              <input
                type="date"
                value={airDate}
                onChange={(e) => setAirDate(e.target.value)}
                className="h-9 rounded-xl border border-slate-200 px-3"
                title="Departure Date"
              />
              {airTripType === 'RETURN' && (
                <input
                  type="date"
                  value={airReturnDate}
                  onChange={(e) => setAirReturnDate(e.target.value)}
                  className="h-9 rounded-xl border border-slate-200 px-3"
                  title="Return Date"
                />
              )}
              <div className="flex items-center gap-1.5 sm:col-span-2">
                <label className="flex-1 text-[11px] font-semibold text-slate-600">
                  Adult
                  <input
                    type="number"
                    min={1}
                    value={airAdults}
                    onChange={(e) => setAirAdults(Math.max(1, Number(e.target.value)))}
                    className="mt-0.5 h-8 w-full rounded-lg border border-slate-200 px-2"
                  />
                </label>
                <label className="flex-1 text-[11px] font-semibold text-slate-600">
                  Child
                  <input
                    type="number"
                    min={0}
                    value={airChildren}
                    onChange={(e) => setAirChildren(Math.max(0, Number(e.target.value)))}
                    className="mt-0.5 h-8 w-full rounded-lg border border-slate-200 px-2"
                  />
                </label>
                <label className="flex-1 text-[11px] font-semibold text-slate-600">
                  Infant
                  <input
                    type="number"
                    min={0}
                    value={airInfants}
                    onChange={(e) => setAirInfants(Math.max(0, Number(e.target.value)))}
                    className="mt-0.5 h-8 w-full rounded-lg border border-slate-200 px-2"
                  />
                </label>
              </div>
            </div>

            {airTripType === 'MULTI_CITY' && (
              <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <div className="flex items-center justify-between font-bold text-slate-700">
                  <span>Multi-City Additional Segments</span>
                  <button
                    type="button"
                    onClick={() =>
                      setMultiLegs((prev) => [...prev, { from: '', to: '', date: '' }])
                    }
                    className="rounded-lg bg-white border border-slate-200 px-2.5 py-1 text-[11px] text-[#E2136E]"
                  >
                    + Add Flight Leg
                  </button>
                </div>
                {multiLegs.map((leg, i) => (
                  <div key={i} className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <input
                      value={leg.from}
                      onChange={(e) =>
                        setMultiLegs((prev) =>
                          prev.map((x, idx) => (idx === i ? { ...x, from: e.target.value } : x)),
                        )
                      }
                      placeholder={`Leg ${i + 2} From`}
                      className="h-8 rounded-lg border border-slate-200 bg-white px-2.5"
                    />
                    <input
                      value={leg.to}
                      onChange={(e) =>
                        setMultiLegs((prev) =>
                          prev.map((x, idx) => (idx === i ? { ...x, to: e.target.value } : x)),
                        )
                      }
                      placeholder={`Leg ${i + 2} To`}
                      className="h-8 rounded-lg border border-slate-200 bg-white px-2.5"
                    />
                    <input
                      type="date"
                      value={leg.date}
                      onChange={(e) =>
                        setMultiLegs((prev) =>
                          prev.map((x, idx) => (idx === i ? { ...x, date: e.target.value } : x)),
                        )
                      }
                      className="h-8 rounded-lg border border-slate-200 bg-white px-2.5"
                    />
                  </div>
                ))}
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                className="h-9 rounded-xl bg-[#E2136E] px-5 font-semibold text-white hover:bg-[#c8105f]"
              >
                Submit Air Ticket Request
              </button>
            </div>
            <p className="text-[11px] text-amber-700">
              Disclaimer: Flight cancellations, delays, schedule changes and airline operational issues are subject to airline policies (ফ্লাইট ডিলে বা ক্যান্সেলের জন্য সংশ্লিষ্ট এয়ারলাইন্স দায়ী; ফ্লাই ফরেন নয়).
            </p>
          </form>
        </div>
      )}
    </AppShell>
  );
}
