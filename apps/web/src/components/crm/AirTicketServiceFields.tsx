'use client';

import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Plane } from 'lucide-react';
import { SearchableCountrySelect } from '@/components/ui/country-phone-input';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

export interface AirTicketDraft {
  fromCountry: string;
  toCountry: string;
  ticketType: 'ONE_WAY' | 'RETURN';
  departureDate: string;
  returnDate: string;
  flightInfo: string;
}

export interface AirTicketLookupState {
  loading: boolean;
  configured: boolean;
  price: number | null;
  message: string | null;
}

export const EMPTY_AIR_TICKET: AirTicketDraft = {
  fromCountry: '',
  toCountry: '',
  ticketType: 'ONE_WAY',
  departureDate: '',
  returnDate: '',
  flightInfo: '',
};

export function AirTicketServiceFields({
  value,
  onChange,
  onLookupChange,
}: {
  value: AirTicketDraft;
  onChange: (next: AirTicketDraft) => void;
  onLookupChange: (state: AirTicketLookupState) => void;
}) {
  const [lookup, setLookup] = useState<AirTicketLookupState>({
    loading: false,
    configured: false,
    price: null,
    message: null,
  });

  const onLookupChangeRef = useRef(onLookupChange);
  useEffect(() => {
    onLookupChangeRef.current = onLookupChange;
  }, [onLookupChange]);

  const bothCountriesSelected = Boolean(value.fromCountry && value.toCountry);

  useEffect(() => {
    let cancelled = false;
    if (!value.fromCountry || !value.toCountry) {
      const emptyState: AirTicketLookupState = {
        loading: false,
        configured: false,
        price: null,
        message: null,
      };
      setLookup(emptyState);
      onLookupChangeRef.current(emptyState);
      return;
    }

    if (value.fromCountry === value.toCountry) {
      const sameState: AirTicketLookupState = {
        loading: false,
        configured: false,
        price: null,
        message: 'Departure and Arrival countries cannot be the same.',
      };
      setLookup(sameState);
      onLookupChangeRef.current(sameState);
      return;
    }

    const loadingState: AirTicketLookupState = {
      loading: true,
      configured: false,
      price: null,
      message: null,
    };
    setLookup(loadingState);
    onLookupChangeRef.current(loadingState);

    const params = new URLSearchParams({
      fromCountry: value.fromCountry,
      toCountry: value.toCountry,
      ticketType: value.ticketType,
    });

    fetch(`${API_BASE}/config-center/air-ticket-routes/lookup?${params.toString()}`, {
      credentials: 'include',
    })
      .then(async (res) => {
        if (!res.ok) {
          const err = await res.json().catch(() => null);
          throw new Error(err?.message ?? 'Failed to retrieve ticket price.');
        }
        return res.json();
      })
      .then((data) => {
        if (cancelled) return;
        const next: AirTicketLookupState = data?.configured
          ? {
              loading: false,
              configured: true,
              price: Number(data.price),
              message: null,
            }
          : {
              loading: false,
              configured: false,
              price: null,
              message:
                data?.message ??
                `Price is not configured for ${value.fromCountry} → ${value.toCountry}.`,
            };
        setLookup(next);
        onLookupChangeRef.current(next);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const failState: AirTicketLookupState = {
          loading: false,
          configured: false,
          price: null,
          message:
            err instanceof Error
              ? err.message
              : 'Could not retrieve Air Ticket price.',
        };
        setLookup(failState);
        onLookupChangeRef.current(failState);
      });

    return () => {
      cancelled = true;
    };
  }, [value.fromCountry, value.toCountry, value.ticketType]);

  return (
    <div className="space-y-4 rounded-xl border border-pink-200 bg-pink-50/30 p-5">
      <div className="flex items-center gap-2 border-b border-pink-100 pb-3">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#E2136E] text-white">
          <Plane className="h-4 w-4" />
        </div>
        <h3 className="text-sm font-bold text-slate-900">Air Ticket</h3>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {/* 1. Departure */}
        <div className="space-y-1.5">
          <Label className="text-slate-700">Departure Country (From) *</Label>
          <SearchableCountrySelect
            value={value.fromCountry}
            onChange={(name) => onChange({ ...value, fromCountry: name })}
            placeholder="Select Departure Country"
          />
        </div>

        {/* 2. Arrival */}
        <div className="space-y-1.5">
          <Label className="text-slate-700">Arrival Country (To) *</Label>
          <SearchableCountrySelect
            value={value.toCountry}
            onChange={(name) => onChange({ ...value, toCountry: name })}
            placeholder="Select Arrival Country"
          />
        </div>

        {/* 3. Ticket Type */}
        <div className="space-y-1.5">
          <Label className="text-slate-700">Ticket Type *</Label>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() =>
                onChange({ ...value, ticketType: 'ONE_WAY', returnDate: '' })
              }
              className={`h-10 rounded-lg border px-2 text-xs font-bold transition ${
                value.ticketType === 'ONE_WAY'
                  ? 'border-[#E2136E] bg-[#E2136E] text-white'
                  : 'border-slate-300 bg-white text-slate-700 hover:border-[#E2136E]'
              }`}
            >
              One-Way / Single Ticket
            </button>
            <button
              type="button"
              onClick={() => onChange({ ...value, ticketType: 'RETURN' })}
              className={`h-10 rounded-lg border px-2 text-xs font-bold transition ${
                value.ticketType === 'RETURN'
                  ? 'border-[#E2136E] bg-[#E2136E] text-white'
                  : 'border-slate-300 bg-white text-slate-700 hover:border-[#E2136E]'
              }`}
            >
              Return Ticket
            </button>
          </div>
        </div>

        {/* 4. Departure Date */}
        <div className="space-y-1.5">
          <Label className="text-slate-700">Departure Date</Label>
          <Input
            type="date"
            value={value.departureDate}
            onChange={(e) =>
              onChange({ ...value, departureDate: e.target.value })
            }
            className="border-slate-300 bg-white"
          />
        </div>

        {/* 5. Return Date — ONLY shown for Return Ticket */}
        {value.ticketType === 'RETURN' && (
          <div className="space-y-1.5">
            <Label className="text-slate-700">Return Date *</Label>
            <Input
              type="date"
              required
              min={value.departureDate || undefined}
              value={value.returnDate}
              onChange={(e) =>
                onChange({ ...value, returnDate: e.target.value })
              }
              className="border-slate-300 bg-white"
            />
          </div>
        )}

        {/* 6. Ticket Price (Digits only, NO currency, NO "(Auto)" label) */}
        <div className="space-y-1.5">
          <Label className="text-slate-700">Ticket Price</Label>
          <div className="flex h-10 items-center rounded-md border border-slate-300 bg-white px-3 text-sm font-extrabold tabular-nums text-slate-900">
            {!bothCountriesSelected ? (
              <span className="text-xs font-medium text-slate-400">—</span>
            ) : lookup.loading ? (
              <span className="text-xs font-medium text-slate-400">
                Loading...
              </span>
            ) : lookup.configured && lookup.price !== null ? (
              <span className="flex items-center gap-1.5 text-emerald-700">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                {lookup.price.toLocaleString('en-US', {
                  maximumFractionDigits: 2,
                })}
              </span>
            ) : (
              <span className="text-xs font-semibold text-amber-700">
                Not configured
              </span>
            )}
          </div>
        </div>

        {/* 7. Flight Information (Optional) */}
        <div className="space-y-1.5 sm:col-span-2 lg:col-span-3">
          <Label className="text-slate-700">
            Flight Information (Optional)
          </Label>
          <Input
            value={value.flightInfo}
            onChange={(e) =>
              onChange({ ...value, flightInfo: e.target.value })
            }
            placeholder="e.g. AirAsia AK-71 / PNR ABC123"
            className="border-slate-300 bg-white"
          />
        </div>
      </div>

      {/* Warning banner ONLY when both countries are selected and route is invalid/unconfigured */}
      {bothCountriesSelected && !lookup.loading && !lookup.configured && lookup.message && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <span>{lookup.message}</span>
        </div>
      )}
    </div>
  );
}
