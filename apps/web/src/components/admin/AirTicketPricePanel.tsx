'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  Plane,
  Plus,
  Power,
  Search,
  X,
} from 'lucide-react';
import {
  CountryFlag,
  SearchableCountrySelect,
} from '@/components/ui/country-phone-input';

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

interface AirTicketRouteItem {
  id: string;
  fromCountryCode: string;
  fromCountry: string;
  toCountryCode: string;
  toCountry: string;
  oneWayPrice: number;
  returnPrice: number;
  isActive: boolean;
  updatedAt: string;
}

export function AirTicketPricePanel({
  onNotice,
  onError,
}: {
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}) {
  const [routes, setRoutes] = useState<AirTicketRouteItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');

  // Add route form
  const [fromCountry, setFromCountry] = useState('');
  const [toCountry, setToCountry] = useState('');
  const [oneWayPrice, setOneWayPrice] = useState('');
  const [returnPrice, setReturnPrice] = useState('');
  const [saving, setSaving] = useState(false);

  // Edit modal
  const [editing, setEditing] = useState<AirTicketRouteItem | null>(null);
  const [editOneWay, setEditOneWay] = useState('');
  const [editReturn, setEditReturn] = useState('');
  const [updating, setUpdating] = useState(false);

  const onErrorRef = useRef(onError);
  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  const loadRoutes = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (statusFilter !== 'ALL') params.set('status', statusFilter);
      const res = await fetch(
        `${API_BASE}/config-center/air-ticket-routes?${params.toString()}`,
        { credentials: 'include' },
      );
      if (res.ok) {
        setRoutes(await res.json());
      } else {
        const err = await res.json().catch(() => null);
        onErrorRef.current(err?.message ?? 'Failed to load Air Ticket route prices.');
      }
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter]);

  useEffect(() => {
    loadRoutes();
  }, [loadRoutes]);

  const handleAddRoute = async (e: React.FormEvent) => {
    e.preventDefault();
    const ow = oneWayPrice.replace(/[^\d.]/g, '').trim();
    const rt = returnPrice.replace(/[^\d.]/g, '').trim();
    if (!fromCountry || !toCountry) {
      onError('Please select both Departure and Arrival countries.');
      return;
    }
    if (fromCountry === toCountry) {
      onError('Departure and Arrival countries cannot be the same.');
      return;
    }
    if (!ow || Number(ow) <= 0 || !rt || Number(rt) <= 0) {
      onError('Enter valid numeric prices greater than zero for both One-Way and Return tickets.');
      return;
    }

    setSaving(true);
    try {
      const res = await fetch(`${API_BASE}/config-center/air-ticket-routes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          fromCountry,
          toCountry,
          oneWayPrice: Number(ow),
          returnPrice: Number(rt),
        }),
      });
      if (res.ok) {
        onNotice(`Added route price: ${fromCountry} → ${toCountry}`);
        setFromCountry('');
        setToCountry('');
        setOneWayPrice('');
        setReturnPrice('');
        await loadRoutes();
      } else {
        const err = await res.json().catch(() => null);
        onError(err?.message ?? 'Could not save route price.');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (route: AirTicketRouteItem) => {
    const res = await fetch(
      `${API_BASE}/config-center/air-ticket-routes/${route.id}/toggle`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ isActive: !route.isActive }),
      },
    );
    if (res.ok) {
      onNotice(
        `${route.fromCountry} → ${route.toCountry} marked ${!route.isActive ? 'Active' : 'Inactive'}.`,
      );
      await loadRoutes();
    } else {
      const err = await res.json().catch(() => null);
      onError(err?.message ?? 'Failed to update route status.');
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    const ow = editOneWay.replace(/[^\d.]/g, '').trim();
    const rt = editReturn.replace(/[^\d.]/g, '').trim();
    if (!ow || Number(ow) <= 0 || !rt || Number(rt) <= 0) {
      onError('Prices must be valid numbers greater than zero.');
      return;
    }
    setUpdating(true);
    try {
      const res = await fetch(
        `${API_BASE}/config-center/air-ticket-routes/${editing.id}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            oneWayPrice: Number(ow),
            returnPrice: Number(rt),
          }),
        },
      );
      if (res.ok) {
        onNotice(`Updated prices for ${editing.fromCountry} → ${editing.toCountry}.`);
        setEditing(null);
        await loadRoutes();
      } else {
        const err = await res.json().catch(() => null);
        onError(err?.message ?? 'Failed to update route prices.');
      }
    } finally {
      setUpdating(false);
    }
  };

  return (
    <div className="space-y-4 rounded-2xl border border-pink-100 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-pink-50 text-[#E2136E]">
            <Plane className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-extrabold text-slate-900">
              Air Ticket Price Management
            </h3>
          </div>
        </div>
        <span className="rounded-full bg-slate-100 px-3 py-1 text-[11px] font-bold text-slate-600">
          {routes.length} Route{routes.length === 1 ? '' : 's'}
        </span>
      </div>

      {/* Add Route Form (All 198 countries with flags, numeric digits only — no currency) */}
      <form
        onSubmit={handleAddRoute}
        className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-2 lg:grid-cols-5"
      >
        <div className="space-y-1">
          <label className="text-[11px] font-bold text-slate-700">
            Departure Country (From) *
          </label>
          <SearchableCountrySelect
            value={fromCountry}
            onChange={(name) => setFromCountry(name)}
            placeholder="Select Departure Country"
          />
        </div>
        <div className="space-y-1">
          <label className="text-[11px] font-bold text-slate-700">
            Arrival Country (To) *
          </label>
          <SearchableCountrySelect
            value={toCountry}
            onChange={(name) => setToCountry(name)}
            placeholder="Select Arrival Country"
          />
        </div>
        <div className="space-y-1">
          <label className="text-[11px] font-bold text-slate-700">
            One-Way / Single Price *
          </label>
          <input
            type="text"
            inputMode="numeric"
            value={oneWayPrice}
            onChange={(e) => setOneWayPrice(e.target.value.replace(/[^\d.]/g, ''))}
            placeholder="e.g. 25000"
            className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold tabular-nums text-slate-900 outline-none focus:border-[#E2136E] focus:ring-2 focus:ring-[#E2136E]/20"
            required
          />
        </div>
        <div className="space-y-1">
          <label className="text-[11px] font-bold text-slate-700">
            Return Ticket Price *
          </label>
          <input
            type="text"
            inputMode="numeric"
            value={returnPrice}
            onChange={(e) => setReturnPrice(e.target.value.replace(/[^\d.]/g, ''))}
            placeholder="e.g. 45000"
            className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold tabular-nums text-slate-900 outline-none focus:border-[#E2136E] focus:ring-2 focus:ring-[#E2136E]/20"
            required
          />
        </div>
        <div className="flex items-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-[#E2136E] px-4 text-xs font-bold text-white shadow-sm transition hover:bg-[#c8105f] disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            {saving ? 'Saving...' : 'Add Route'}
          </button>
        </div>
      </form>

      {/* Search & Status Filter */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by Departure or Arrival country..."
            className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 pl-8 pr-3 outline-none focus:border-[#E2136E]"
          />
        </div>
        <select
          aria-label="Filter routes by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'ACTIVE' | 'INACTIVE')}
          className="h-9 rounded-xl border border-slate-200 bg-slate-50 px-3 font-semibold text-slate-700"
        >
          <option value="ALL">All Status</option>
          <option value="ACTIVE">Active Only</option>
          <option value="INACTIVE">Inactive Only</option>
        </select>
      </div>

      {/* Configured Routes Table */}
      <div className="overflow-x-auto rounded-xl border border-slate-200">
        <table className="w-full min-w-[640px] text-left text-xs">
          <thead className="bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
            <tr>
              <th className="px-4 py-3">Departure (From)</th>
              <th className="px-4 py-3">Arrival (To)</th>
              <th className="px-4 py-3 text-right">One-Way / Single</th>
              <th className="px-4 py-3 text-right">Return Ticket</th>
              <th className="px-4 py-3 text-center">Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 bg-white">
            {loading ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                  Loading configured routes...
                </td>
              </tr>
            ) : routes.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                  No Air Ticket routes configured yet. Add a route above.
                </td>
              </tr>
            ) : (
              routes.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3">
                    <span className="inline-flex items-center gap-2 font-semibold text-slate-900">
                      <CountryFlag code={r.fromCountryCode} className="h-3.5 w-5" />
                      {r.fromCountry}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span className="inline-flex items-center gap-2 font-semibold text-slate-900">
                      <CountryFlag code={r.toCountryCode} className="h-3.5 w-5" />
                      {r.toCountry}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right font-bold tabular-nums text-slate-900">
                    {r.oneWayPrice.toLocaleString('en-US', { maximumFractionDigits: 2 })}
                  </td>
                  <td className="px-4 py-3 text-right font-bold tabular-nums text-slate-900">
                    {r.returnPrice.toLocaleString('en-US', { maximumFractionDigits: 2 })}
                  </td>
                  <td className="px-4 py-3 text-center">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10.5px] font-bold ${
                        r.isActive
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {r.isActive ? (
                        <>
                          <CheckCircle2 className="h-3 w-3" /> Active
                        </>
                      ) : (
                        'Inactive'
                      )}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setEditing(r);
                          setEditOneWay(String(r.oneWayPrice));
                          setEditReturn(String(r.returnPrice));
                        }}
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:border-[#E2136E] hover:text-[#E2136E]"
                      >
                        <Edit3 className="h-3 w-3" /> Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggle(r)}
                        className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-semibold ${
                          r.isActive
                            ? 'border-rose-200 bg-rose-50/60 text-rose-700 hover:bg-rose-100'
                            : 'border-emerald-200 bg-emerald-50/60 text-emerald-700 hover:bg-emerald-100'
                        }`}
                      >
                        <Power className="h-3 w-3" />
                        {r.isActive ? 'Deactivate' : 'Activate'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Edit Route Prices Modal */}
      {editing && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-xs"
          onClick={() => setEditing(null)}
        >
          <form
            onSubmit={handleSaveEdit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl text-xs"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h4 className="text-sm font-extrabold text-slate-900">
                  Edit Air Ticket Prices
                </h4>
                <p className="mt-0.5 flex items-center gap-1.5 text-[11px] font-semibold text-slate-600">
                  <CountryFlag code={editing.fromCountryCode} className="h-3 w-4" />
                  {editing.fromCountry} →
                  <CountryFlag code={editing.toCountryCode} className="h-3 w-4" />
                  {editing.toCountry}
                </p>
              </div>
              <button type="button" onClick={() => setEditing(null)}>
                <X className="h-4 w-4 text-slate-500" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="font-bold text-slate-700">
                  One-Way / Single Price
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={editOneWay}
                  onChange={(e) => setEditOneWay(e.target.value.replace(/[^\d.]/g, ''))}
                  placeholder="Enter one-way price (e.g. 45000)"
                  className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-bold tabular-nums outline-none focus:border-[#E2136E]"
                  required
                />
              </div>
              <div className="space-y-1">
                <label className="font-bold text-slate-700">
                  Return Ticket Price
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={editReturn}
                  onChange={(e) => setEditReturn(e.target.value.replace(/[^\d.]/g, ''))}
                  placeholder="Enter return price (e.g. 82000)"
                  className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-bold tabular-nums outline-none focus:border-[#E2136E]"
                  required
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="h-9 rounded-xl border border-slate-200 px-4 font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={updating}
                className="h-9 rounded-xl bg-[#E2136E] px-5 font-bold text-white hover:bg-[#c8105f] disabled:opacity-50"
              >
                {updating ? 'Saving...' : 'Save Prices'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
