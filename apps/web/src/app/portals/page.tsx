'use client';

import React, { useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { UserCircle2, Clock, MapPin, FileText, Plane, CheckCircle2 } from 'lucide-react';

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

export default function PortalsPage() {
  const [portal, setPortal] = useState<'employee' | 'agent' | 'customer'>('employee');
  const [airName, setAirName] = useState('');
  const [airPhone, setAirPhone] = useState('');
  const [airTripType, setAirTripType] = useState<'ONE_WAY' | 'RETURN' | 'MULTI_CITY'>('ONE_WAY');
  const [airScope, setAirScope] = useState<'INTERNATIONAL' | 'DOMESTIC'>('INTERNATIONAL');
  const [airFrom, setAirFrom] = useState('Dhaka (DAC)');
  const [airTo, setAirTo] = useState('Dubai (DXB)');
  const [airDate, setAirDate] = useState('');
  const [airNotice, setAirNotice] = useState<string | null>(null);

  const submitSelfAirTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!airName.trim() || !airPhone.trim()) return;
    const custRes = await fetch(`${API_BASE}/operations/customers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        customerType: 'NEW',
        fullName: airName.trim(),
        phone: airPhone.trim(),
        applicationMode: 'SINGLE',
        createOrder: true,
        orderCategory: 'AIR_TICKET',
        orderDestination: `${airFrom} -> ${airTo} (${airTripType}, ${airScope}, ${airDate || 'Flexible'})`,
      }),
    });
    if (custRes.ok) {
      const data = await custRes.json();
      setAirNotice(
        `Air Ticket request submitted! Customer ID: ${data.customer?.customerCode ?? ''}${data.order?.orderCode ? ` • Order: ${data.order.orderCode}` : ''}`,
      );
      setAirName('');
      setAirPhone('');
    }
  };

  return (
    <AppShell title="Employee & Agent Portals">
      <div className="mb-6">
        <h1 className="flex items-center gap-2 text-2xl font-extrabold tracking-tight text-slate-900">
          <UserCircle2 className="h-6 w-6 text-[#E2136E]" />
          Employee, Agent &amp; Customer Portals
        </h1>
        <p className="text-xs text-slate-500">
          Centralized IAM authentication with strict ABAC record isolation per portal.
        </p>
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
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center gap-2 text-xs font-bold text-[#E2136E]">
              <Clock className="h-4 w-4" />
              Shift Policy: 10:00 AM – 8:00 PM
            </div>
            <p className="mt-2 text-xs text-slate-600">
              1 Hour Break • Weekly Holiday: Friday • Check-In / Check-Out &amp; Leave Requests.
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="text-xs font-bold text-emerald-700">My Income &amp; Salary Invoice</div>
            <p className="mt-2 text-xs text-slate-600">
              View monthly Salary Slips (CEO + Employee Dual Signatures), Performance Allowance KPI, and 2-Week Benefit Claims.
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="text-xs font-bold text-slate-900">Employment Level &amp; Contract</div>
            <p className="mt-2 text-xs text-slate-600">
              Track 3-Month Contract → Permanent status &amp; Level 1 → Level 2 (6-month) progression.
            </p>
          </div>
        </div>
      )}

      {portal === 'agent' && (
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center gap-2 text-xs font-bold text-[#E2136E]">
              <MapPin className="h-4 w-4" />
              B2B / Field Agent Territory &amp; Sales
            </div>
            <p className="mt-2 text-xs text-slate-600">
              Assigned Leads, Customer References, Agent Location, and Real-Time Case Tracking.
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="text-xs font-bold text-emerald-700">Commission &amp; Payout History</div>
            <p className="mt-2 text-xs text-slate-600">
              View transaction-level approved Commission Snapshots and settlement history.
            </p>
          </div>
        </div>
      )}

      {portal === 'customer' && (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center gap-2 text-xs font-bold text-[#E2136E]">
                <FileText className="h-4 w-4" />
                My Applications &amp; Documents
              </div>
              <p className="mt-2 text-xs text-slate-600">
                Track Visa, Student, Air Ticket &amp; Tour Package milestones, and submit required documents securely.
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="text-xs font-bold text-emerald-700">Invoices, Payments &amp; Support</div>
              <p className="mt-2 text-xs text-slate-600">
                Download QR-verified PDF invoices, view Cash/Bank/Card payment history, and open Support Tickets.
              </p>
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
                placeholder="Client Full Name *"
                className="h-9 rounded-xl border border-slate-200 px-3"
              />
              <input
                value={airPhone}
                onChange={(e) => setAirPhone(e.target.value)}
                placeholder="Phone Number *"
                className="h-9 rounded-xl border border-slate-200 px-3"
              />
              <select
                value={airTripType}
                onChange={(e) =>
                  setAirTripType(e.target.value as 'ONE_WAY' | 'RETURN' | 'MULTI_CITY')
                }
                className="h-9 rounded-xl border border-slate-200 px-3"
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
              />
              <button
                type="submit"
                className="h-9 rounded-xl bg-[#E2136E] font-semibold text-white hover:bg-[#c8105f]"
              >
                Submit Air Ticket Request
              </button>
            </div>
            <p className="text-[11px] text-amber-700">
              Disclaimer: ফ্লাইট ডিলে, ক্যান্সেল বা শিডিউল সংক্রান্ত কোনো সমস্যার জন্য সংশ্লিষ্ট এয়ারলাইন্স কোম্পানির সাথে যোগাযোগ করতে হবে; ফ্লাই ফরেন এর দায়ভার নেবে না।
            </p>
          </form>
        </div>
      )}
    </AppShell>
  );
}
