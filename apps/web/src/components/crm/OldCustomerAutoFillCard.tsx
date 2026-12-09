'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Phone,
  Search,
  UserCheck,
  Users,
} from 'lucide-react';

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

export interface SimpleCustomerOption {
  id: string;
  customerCode: string;
  fullName: string;
  phone?: string;
}

export interface AutoFilledCustomerDetail {
  id: string;
  customerCode: string;
  fullName: string;
  phone?: string;
  whatsapp?: string | null;
  email?: string | null;
  nationality?: string | null;
  passportNumber?: string | null;
  passportExpiryDate?: string | null;
  city?: string | null;
  country?: string | null;
  applicants?: Array<{
    id: string;
    fullName: string;
    relationship: string;
    passportNumber?: string | null;
  }>;
  _count?: {
    serviceCases?: number;
  };
}

export function isPassportExpiringSoon(expiryIso?: string | null): boolean {
  if (!expiryIso) return false;
  const exp = new Date(expiryIso).getTime();
  if (Number.isNaN(exp)) return false;
  const sixMonthsFromNow = Date.now() + 180 * 24 * 60 * 60 * 1000;
  return exp <= sixMonthsFromNow;
}

export function OldCustomerAutoFillCard({
  customers,
  selectedCustomerId,
  onSelectCustomerId,
  onLoadedDetail,
}: {
  customers: SimpleCustomerOption[];
  selectedCustomerId: string;
  onSelectCustomerId: (id: string) => void;
  onLoadedDetail?: (detail: AutoFilledCustomerDetail | null) => void;
}) {
  const [query, setQuery] = useState('');
  const [detail, setDetail] = useState<AutoFilledCustomerDetail | null>(null);
  const [loading, setLoading] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return customers.slice(0, 40);
    return customers
      .filter(
        (c) =>
          c.fullName.toLowerCase().includes(q) ||
          c.customerCode.toLowerCase().includes(q) ||
          (c.phone ?? '').toLowerCase().includes(q),
      )
      .slice(0, 40);
  }, [customers, query]);

  useEffect(() => {
    if (!selectedCustomerId) {
      setDetail(null);
      onLoadedDetail?.(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    fetch(`${API_BASE}/operations/customers/${selectedCustomerId}`, {
      credentials: 'include',
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: AutoFilledCustomerDetail | null) => {
        if (cancelled) return;
        setDetail(data);
        onLoadedDetail?.(data);
      })
      .catch(() => {
        if (!cancelled) {
          setDetail(null);
          onLoadedDetail?.(null);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedCustomerId, onLoadedDetail]);

  const passportSoon = isPassportExpiringSoon(detail?.passportExpiryDate);

  return (
    <div className="space-y-3 rounded-2xl border border-slate-200/90 bg-slate-50/70 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <UserCheck className="h-4 w-4 text-[#E2136E]" />
          <span className="text-xs font-bold text-slate-900">
            Select Customer (Auto-Fill)
          </span>
        </div>
        <span className="text-[11px] font-medium text-slate-500">
          {customers.length} registered clients
        </span>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by name, phone, or FF-CUS code..."
            className="h-9 w-full rounded-xl border border-slate-200 bg-white pl-8 pr-3 text-xs text-slate-800 outline-none focus:border-[#E2136E] focus:ring-2 focus:ring-[#E2136E]/15"
          />
        </div>
        <select
          value={selectedCustomerId}
          onChange={(e) => onSelectCustomerId(e.target.value)}
          className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 outline-none focus:border-[#E2136E]"
        >
          <option value="">-- Choose customer --</option>
          {filtered.map((c) => (
            <option key={c.id} value={c.id}>
              {c.customerCode} — {c.fullName} {c.phone ? `(${c.phone})` : ''}
            </option>
          ))}
        </select>
      </div>

      {loading && (
        <div className="text-[11px] font-medium text-slate-500">
          Loading saved client profile...
        </div>
      )}

      {detail && !loading && (
        <div className="rounded-xl border border-emerald-200/80 bg-white p-3.5 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                  <CheckCircle2 className="h-3 w-3" /> Auto-Filled
                </span>
                <span className="font-mono text-[11px] font-bold text-[#E2136E]">
                  {detail.customerCode}
                </span>
                <span className="text-xs font-bold text-slate-900">
                  {detail.fullName}
                </span>
              </div>
              <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-600">
                {detail.phone && (
                  <span className="inline-flex items-center gap-1">
                    <Phone className="h-3 w-3 text-slate-400" />
                    {detail.phone}
                  </span>
                )}
                {detail.nationality && <span>Nationality: {detail.nationality}</span>}
                <span>
                  Passport:{' '}
                  <strong className="font-mono text-slate-800">
                    {detail.passportNumber || 'Not set'}
                  </strong>
                </span>
                {detail.city && (
                  <span>
                    Location: {detail.city}
                    {detail.country ? `, ${detail.country}` : ''}
                  </span>
                )}
              </div>
            </div>

            {detail.applicants && detail.applicants.length > 0 && (
              <div className="flex items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700">
                <Users className="h-3.5 w-3.5 text-[#E2136E]" />
                {detail.applicants.length} Saved Applicant(s)
              </div>
            )}
          </div>

          {passportSoon && (
            <div className="mt-2.5 flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-[11px] font-semibold text-amber-800">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
              Passport expires within 6 months (
              {new Date(detail.passportExpiryDate!).toLocaleDateString()}). Verify before visa submission.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
