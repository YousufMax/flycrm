'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CURRENCIES,
  CurrencyMeta,
  findCurrencyByCode,
  formatCurrencyAmountUi,
} from '@fly-foreign/shared';
import { Check, ChevronDown, Globe2, Info, Search } from 'lucide-react';
import { CountryFlag } from '@/components/ui/country-phone-input';

export interface AdditionalCurrencyValue {
  showBdt: boolean;
  showAdditionalCurrency: boolean;
  additionalCurrencyCode: string;
  additionalCurrencyAmount: string;
}

export const DEFAULT_ADDITIONAL_CURRENCY: AdditionalCurrencyValue = {
  showBdt: true,
  showAdditionalCurrency: false,
  additionalCurrencyCode: '',
  additionalCurrencyAmount: '',
};

export function toEditableAdditionalCurrency(inv?: {
  showBdt?: boolean | null;
  showAdditionalCurrency?: boolean | null;
  additionalCurrencyCode?: string | null;
  additionalCurrencyAmount?: string | number | null;
} | null): AdditionalCurrencyValue {
  const showAdd = Boolean(inv?.showAdditionalCurrency);
  const showBdt =
    inv?.showBdt !== undefined && inv?.showBdt !== null
      ? Boolean(inv.showBdt)
      : true;
  const rawAmt = inv?.additionalCurrencyAmount;
  const numAmt = rawAmt !== undefined && rawAmt !== null && String(rawAmt).trim() !== '' ? Number(rawAmt) : NaN;
  return {
    showBdt: !showBdt && !showAdd ? true : showBdt,
    showAdditionalCurrency: showAdd,
    additionalCurrencyCode: inv?.additionalCurrencyCode ? String(inv.additionalCurrencyCode).toUpperCase() : '',
    additionalCurrencyAmount: Number.isFinite(numAmt) && numAmt > 0 ? String(numAmt) : '',
  };
}

export function validateAdditionalCurrencyClient(
  val: AdditionalCurrencyValue,
): string | null {
  if (!val.showAdditionalCurrency) return null;
  if (!val.additionalCurrencyCode.trim()) {
    return 'Please select a currency when "Show Additional Currency Amount" is enabled.';
  }
  const parsed = Number(val.additionalCurrencyAmount.trim());
  if (!val.additionalCurrencyAmount.trim() || !Number.isFinite(parsed) || parsed <= 0) {
    return 'Please enter a valid positive Additional Currency Amount.';
  }
  return null;
}

interface AdditionalCurrencyDisplaySectionProps {
  value: AdditionalCurrencyValue;
  onChange: (next: AdditionalCurrencyValue) => void;
  bdtPreviewAmount?: number;
  compact?: boolean;
}

export function AdditionalCurrencyDisplaySection({
  value,
  onChange,
  bdtPreviewAmount = 0,
  compact = false,
}: AdditionalCurrencyDisplaySectionProps) {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [fallbackNotice, setFallbackNotice] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!dropdownOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
        setSearch('');
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDropdownOpen(false);
        setSearch('');
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [dropdownOpen]);

  const selectedCurrency: CurrencyMeta | null = useMemo(
    () => findCurrencyByCode(value.additionalCurrencyCode),
    [value.additionalCurrencyCode],
  );

  const filteredCurrencies = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return CURRENCIES;
    return CURRENCIES.filter(
      (c) =>
        c.code.toLowerCase().includes(q) ||
        c.name.toLowerCase().includes(q) ||
        c.symbol.toLowerCase().includes(q) ||
        c.primaryCountry.toLowerCase().includes(q) ||
        c.countries.some((country) => country.toLowerCase().includes(q)),
    );
  }, [search]);

  const popularMatches = useMemo(
    () => filteredCurrencies.filter((c) => c.popular),
    [filteredCurrencies],
  );
  const otherMatches = useMemo(
    () => filteredCurrencies.filter((c) => !c.popular),
    [filteredCurrencies],
  );

  const toggleShowBdt = (checked: boolean) => {
    if (!checked && !value.showAdditionalCurrency) {
      // Safe default: prevent disabling both display options
      setFallbackNotice(true);
      onChange({ ...value, showBdt: true });
      return;
    }
    setFallbackNotice(false);
    onChange({ ...value, showBdt: checked });
  };

  const toggleShowAdditional = (checked: boolean) => {
    if (!checked && !value.showBdt) {
      // Retain safe BDT default when turning off the only enabled option
      setFallbackNotice(true);
      onChange({
        ...value,
        showBdt: true,
        showAdditionalCurrency: false,
      });
      return;
    }
    setFallbackNotice(false);
    onChange({
      ...value,
      showAdditionalCurrency: checked,
      additionalCurrencyCode:
        checked && !value.additionalCurrencyCode ? 'MYR' : value.additionalCurrencyCode,
    });
  };

  const handleAmountChange = (raw: string) => {
    if (raw === '') {
      onChange({ ...value, additionalCurrencyAmount: '' });
      return;
    }
    // Reject negative signs and non-numeric characters
    if (!/^\d*\.?\d{0,4}$/.test(raw)) return;
    const cleaned = raw.replace(/^0+(?=\d)/, '');
    onChange({ ...value, additionalCurrencyAmount: cleaned });
  };

  const parsedAdditionalAmt = Number(value.additionalCurrencyAmount);
  const hasValidAdditionalAmt =
    Number.isFinite(parsedAdditionalAmt) && parsedAdditionalAmt > 0 && Boolean(selectedCurrency);

  const renderCurrencyOption = (c: CurrencyMeta) => {
    const isSelected = c.code === selectedCurrency?.code;
    const countrySummary =
      c.countries.length > 2
        ? `${c.primaryCountry} (${c.countries.slice(1, 4).join(', ')}...)`
        : c.countries.join(', ');
    return (
      <button
        key={c.code}
        type="button"
        onClick={() => {
          onChange({ ...value, additionalCurrencyCode: c.code });
          setDropdownOpen(false);
          setSearch('');
        }}
        className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition hover:bg-pink-50/70 ${
          isSelected ? 'bg-pink-50 font-semibold text-[#E2136E]' : 'text-slate-700'
        }`}
      >
        <span className="flex min-w-0 items-center gap-2.5">
          <CountryFlag code={c.flagCountryCode} className="h-3.5 w-5" />
          <span className="min-w-0 truncate">
            <span className="font-bold text-slate-900">{c.code}</span>
            <span className="mx-1 text-slate-400">—</span>
            <span className="font-medium text-slate-800">{c.name}</span>
            <span className="ml-1 text-[11px] font-semibold text-slate-500">
              ({c.symbol})
            </span>
            <span className="block truncate text-[10px] font-normal text-slate-400">
              {countrySummary}
            </span>
          </span>
        </span>
        {isSelected && <Check className="h-3.5 w-3.5 shrink-0 text-[#E2136E]" />}
      </button>
    );
  };

  return (
    <div
      className={`rounded-2xl border border-slate-200 bg-slate-50/70 ${
        compact ? 'space-y-3 p-3.5' : 'space-y-3.5 p-4'
      }`}
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
          <Globe2 className="h-4 w-4 text-[#E2136E]" />
          <span>Additional Currency Display</span>
          <span className="text-[11px] font-medium text-slate-400">(Optional)</span>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[10.5px] font-bold text-indigo-700">
          Invoice PDF Only
        </span>
      </div>

      {/* Two Independent Currency Display Tick Marks */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <label
          className={`flex cursor-pointer items-center justify-between gap-2.5 rounded-xl border px-3 py-2.5 text-xs transition ${
            value.showBdt
              ? 'border-[#E2136E]/40 bg-white shadow-2xs ring-1 ring-[#E2136E]/15'
              : 'border-slate-200 bg-white/70 text-slate-500 hover:border-slate-300'
          }`}
        >
          <span className="flex items-center gap-2.5">
            <input
              type="checkbox"
              checked={value.showBdt}
              onChange={(e) => toggleShowBdt(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 accent-[#E2136E]"
            />
            <CountryFlag code="BD" className="h-3.5 w-5" />
            <span className="font-semibold text-slate-800">Show BDT Amount</span>
          </span>
          <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600">
            BDT (৳)
          </span>
        </label>

        <label
          className={`flex cursor-pointer items-center justify-between gap-2.5 rounded-xl border px-3 py-2.5 text-xs transition ${
            value.showAdditionalCurrency
              ? 'border-[#E2136E]/40 bg-white shadow-2xs ring-1 ring-[#E2136E]/15'
              : 'border-slate-200 bg-white/70 text-slate-500 hover:border-slate-300'
          }`}
        >
          <span className="flex items-center gap-2.5">
            <input
              type="checkbox"
              checked={value.showAdditionalCurrency}
              onChange={(e) => toggleShowAdditional(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 accent-[#E2136E]"
            />
            {selectedCurrency ? (
              <CountryFlag code={selectedCurrency.flagCountryCode} className="h-3.5 w-5" />
            ) : (
              <Globe2 className="h-4 w-4 text-slate-400" />
            )}
            <span className="font-semibold text-slate-800">
              Show Additional Currency Amount
            </span>
          </span>
          {selectedCurrency && (
            <span className="rounded-md bg-pink-50 px-1.5 py-0.5 text-[10px] font-bold text-[#E2136E]">
              {selectedCurrency.code} ({selectedCurrency.symbol})
            </span>
          )}
        </label>
      </div>

      {fallbackNotice && (
        <div className="flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-[11px] font-semibold text-amber-800">
          <Info className="h-3.5 w-3.5 shrink-0" />
          At least one currency must remain enabled for the Invoice PDF. BDT display was kept ON.
        </div>
      )}

      {/* Currency Selector & Manual Amount Input */}
      {value.showAdditionalCurrency && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {/* Searchable World Currency Dropdown with Flags */}
          <div ref={dropdownRef} className="relative">
            <label className="mb-1 block text-[11px] font-semibold text-slate-600">
              Select Currency *
            </label>
            <button
              type="button"
              onClick={() => setDropdownOpen((o) => !o)}
              className="flex h-9 w-full items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 transition hover:border-slate-300 focus:border-[#E2136E] focus:outline-none focus:ring-2 focus:ring-[#E2136E]/20"
            >
              {selectedCurrency ? (
                <span className="flex min-w-0 items-center gap-2">
                  <CountryFlag
                    code={selectedCurrency.flagCountryCode}
                    className="h-3.5 w-5"
                  />
                  <span className="truncate font-semibold text-slate-900">
                    {selectedCurrency.code} — {selectedCurrency.name} ({selectedCurrency.symbol})
                  </span>
                </span>
              ) : (
                <span className="text-slate-400">Select Currency</span>
              )}
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            </button>

            {dropdownOpen && (
              <div className="absolute left-0 right-0 z-40 mt-1.5 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
                <div className="flex items-center gap-2 border-b border-slate-100 bg-slate-50/70 px-3 py-2">
                  <Search className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                  <input
                    type="text"
                    autoFocus
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search country, currency name, or code (e.g. Malaysia, MYR, USD)..."
                    className="w-full bg-transparent text-xs text-slate-900 outline-none placeholder:text-slate-400"
                  />
                </div>
                <div className="max-h-60 overflow-y-auto py-1">
                  {filteredCurrencies.length === 0 ? (
                    <div className="px-3 py-4 text-center text-xs text-slate-400">
                      No matching currency or country found.
                    </div>
                  ) : (
                    <>
                      {popularMatches.length > 0 && (
                        <>
                          <div className="px-3 py-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                            Popular Currencies
                          </div>
                          {popularMatches.map(renderCurrencyOption)}
                        </>
                      )}
                      {otherMatches.length > 0 && (
                        <>
                          <div className="mt-1 border-t border-slate-100 px-3 py-1.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                            All World Currencies
                          </div>
                          {otherMatches.map(renderCurrencyOption)}
                        </>
                      )}
                    </>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Manual Additional Currency Amount Input */}
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-600">
              Additional Currency Amount *
            </label>
            <div className="relative flex items-center">
              {selectedCurrency && (
                <span className="pointer-events-none absolute left-3 text-xs font-bold text-slate-500">
                  {selectedCurrency.symbol}
                </span>
              )}
              <input
                type="text"
                inputMode="decimal"
                value={value.additionalCurrencyAmount}
                onChange={(e) => handleAmountChange(e.target.value)}
                placeholder={selectedCurrency ? `e.g. 22635 (${selectedCurrency.code})` : 'e.g. 22635'}
                className={`h-9 w-full rounded-xl border border-slate-200 bg-white pr-3 text-xs font-bold text-slate-900 placeholder:font-normal placeholder:text-slate-400 focus:border-[#E2136E] focus:outline-none focus:ring-2 focus:ring-[#E2136E]/20 ${
                  selectedCurrency
                    ? selectedCurrency.symbol.length > 2
                      ? 'pl-12'
                      : 'pl-9'
                    : 'pl-3'
                }`}
              />
            </div>
          </div>
        </div>
      )}

      {/* Live Invoice PDF Display Preview */}
      {(value.showAdditionalCurrency || !value.showBdt) && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-2 text-slate-600">
            <span className="font-bold uppercase tracking-wider text-[10px] text-slate-400">
              Invoice PDF Preview:
            </span>
            {value.showBdt && (
              <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 font-bold text-slate-900">
                <CountryFlag code="BD" className="h-3 w-4" />
                BDT: ৳{Math.max(0, bdtPreviewAmount).toLocaleString('en-US')}
              </span>
            )}
            {value.showAdditionalCurrency && selectedCurrency && hasValidAdditionalAmt && (
              <span className="inline-flex items-center gap-1 rounded-md bg-pink-50 px-2 py-0.5 font-bold text-[#E2136E]">
                <CountryFlag code={selectedCurrency.flagCountryCode} className="h-3 w-4" />
                {selectedCurrency.code}: {formatCurrencyAmountUi(parsedAdditionalAmt, selectedCurrency.code)}
              </span>
            )}
            {value.showAdditionalCurrency && (!selectedCurrency || !hasValidAdditionalAmt) && (
              <span className="font-semibold text-amber-700">
                Enter a valid positive amount for {selectedCurrency?.code || 'selected currency'}
              </span>
            )}
            {!value.showBdt && value.showAdditionalCurrency && (
              <span className="rounded-md bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                BDT hidden on client Invoice PDF
              </span>
            )}
          </div>
          <span className="text-[10.5px] text-slate-400">
            Display only — never affects BDT accounting or P&amp;L.
          </span>
        </div>
      )}
    </div>
  );
}
