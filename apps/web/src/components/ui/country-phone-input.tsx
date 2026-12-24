'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  COUNTRIES,
  CountryMeta,
  findCountryByCode,
  formatNationalPhone,
  validatePhoneForCountry,
} from '@fly-foreign/shared';
import { ChevronDown, Search } from 'lucide-react';

export function CountryFlag({ code, className = 'h-3.5 w-5' }: { code: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  const clean = (code || 'BD').toLowerCase();
  if (failed) {
    return (
      <span className="inline-flex h-3.5 w-5 items-center justify-center rounded-[2px] bg-slate-200 text-[9px] font-bold uppercase text-slate-700">
        {clean}
      </span>
    );
  }
  return (
    <img
      src={`https://flagcdn.com/w40/${clean}.png`}
      alt={code}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      className={`${className} shrink-0 rounded-[2px] border border-slate-200/80 object-cover`}
    />
  );
}

interface CountryPhoneInputProps {
  id?: string;
  label?: string;
  countryCode: string;
  onCountryChange: (country: CountryMeta) => void;
  value: string;
  onChange: (formattedValue: string) => void;
  required?: boolean;
  disabled?: boolean;
}

export function CountryPhoneInput({
  id,
  countryCode,
  onCountryChange,
  value,
  onChange,
  required,
  disabled,
}: CountryPhoneInputProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [touched, setTouched] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setSearch('');
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        setSearch('');
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const selected = useMemo(() => findCountryByCode(countryCode), [countryCode]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return COUNTRIES;
    return COUNTRIES.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.dialCode.includes(q) ||
        c.code.toLowerCase().includes(q),
    );
  }, [search]);

  const validation = useMemo(
    () => validatePhoneForCountry(value, countryCode),
    [value, countryCode],
  );

  return (
    <div ref={containerRef} className="relative">
      <div className="flex items-stretch">
        <button
          type="button"
          disabled={disabled}
          aria-expanded={open}
          aria-haspopup="listbox"
          aria-label={`Select country code (${selected.name} ${selected.dialCode})`}
          onClick={() => setOpen((v) => !v)}
          className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-l-md border border-r-0 border-slate-300 bg-slate-50 px-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-[#E2136E] disabled:opacity-60"
        >
          <CountryFlag code={selected.code} />
          <span className="font-sans">{selected.dialCode}</span>
          <ChevronDown className={`h-3.5 w-3.5 text-slate-500 transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>
        <input
          id={id}
          type="tel"
          inputMode="numeric"
          pattern="[0-9]*"
          required={required}
          disabled={disabled}
          value={value.replace(/\D/g, '')}
          onBlur={() => setTouched(true)}
          onChange={(e) => {
            const formatted = formatNationalPhone(e.target.value, countryCode);
            onChange(formatted);
          }}
          placeholder={selected.placeholder.replace(/\D/g, '')}
          className="h-10 min-w-0 w-full rounded-r-md border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#E2136E] disabled:bg-slate-100"
        />
      </div>

      {open && (
        <div
          role="listbox"
          className="absolute left-0 top-11 z-50 w-72 max-w-[calc(100vw-2.5rem)] rounded-xl border border-slate-200 bg-white p-2 shadow-xl"
        >
          <div className="mb-2 flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5">
            <Search className="h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search country or dial code..."
              className="w-full bg-transparent text-xs text-slate-800 outline-none"
              autoFocus
            />
          </div>
          <div className="max-h-52 overflow-y-auto">
            {filtered.map((c) => (
              <button
                key={c.code}
                type="button"
                onClick={() => {
                  onCountryChange(c);
                  onChange(formatNationalPhone(value, c.code));
                  setOpen(false);
                  setSearch('');
                }}
                className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs hover:bg-[#E2136E]/10 ${
                  c.code === selected.code ? 'bg-[#E2136E]/10 font-semibold text-[#E2136E]' : 'text-slate-700'
                }`}
              >
                <span className="flex items-center gap-2.5 font-sans">
                  <CountryFlag code={c.code} />
                  <span className="font-medium">{c.name}</span>
                </span>
                <span className="font-sans text-[11px] font-semibold text-slate-500">{c.dialCode}</span>
              </button>
            ))}
            {filtered.length === 0 && (
              <p className="py-3 text-center text-xs text-slate-400">No country found</p>
            )}
          </div>
        </div>
      )}

      {touched && value.trim().length > 0 && !validation.valid && (
        <p className="mt-1 text-[11px] text-rose-600">{validation.error}</p>
      )}
    </div>
  );
}

interface SearchableNationalitySelectProps {
  id?: string;
  value: string;
  onChange: (nationality: string, country: CountryMeta) => void;
}

export function SearchableNationalitySelect({
  id,
  value,
  onChange,
}: SearchableNationalitySelectProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setSearch('');
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        setSearch('');
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const matched = useMemo(
    () =>
      COUNTRIES.find(
        (c) =>
          c.nationality.toLowerCase() === value.toLowerCase() ||
          c.name.toLowerCase() === value.toLowerCase(),
      ),
    [value],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return COUNTRIES;
    return COUNTRIES.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.nationality.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q),
    );
  }, [search]);

  return (
    <div ref={containerRef} className="relative">
      <button
        id={id}
        type="button"
        aria-expanded={open}
        aria-haspopup="listbox"
        onClick={() => setOpen((v) => !v)}
        className="flex h-10 w-full items-center justify-between rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
      >
        <span className="flex min-w-0 items-center gap-2.5 font-sans">
          {matched ? (
            <>
              <CountryFlag code={matched.code} />
              <span className="truncate">{value}</span>
            </>
          ) : value ? (
            <span className="truncate">{value}</span>
          ) : (
            <span className="truncate text-slate-400">Select Nationality</span>
          )}
        </span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div role="listbox" className="absolute left-0 top-11 z-50 w-full min-w-[260px] max-w-[calc(100vw-2.5rem)] rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
          <div className="mb-2 flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5">
            <Search className="h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search country or nationality..."
              className="w-full bg-transparent text-xs text-slate-800 outline-none"
              autoFocus
            />
          </div>
          <div className="max-h-52 overflow-y-auto">
            {filtered.map((c) => (
              <button
                key={c.code}
                type="button"
                onClick={() => {
                  onChange(c.nationality, c);
                  setOpen(false);
                  setSearch('');
                }}
                className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs text-slate-700 hover:bg-[#E2136E]/10"
              >
                <span className="flex items-center gap-2.5 font-sans">
                  <CountryFlag code={c.code} />
                  <span className="font-medium">{c.nationality}</span>
                </span>
                <span className="text-[11px] text-slate-400">{c.name}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function SearchableCountrySelect({
  value,
  onChange,
  placeholder = 'Select Country',
}: {
  value: string;
  onChange: (countryName: string, country: CountryMeta) => void;
  placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setSearch('');
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        setSearch('');
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const matched = useMemo(() => {
    const v = value.trim().toLowerCase();
    if (!v) return undefined;
    const exact = COUNTRIES.find(
      (c) => c.name.toLowerCase() === v || c.code.toLowerCase() === v,
    );
    if (exact) return exact;
    if (v.includes('uae') || v.includes('dubai')) {
      return COUNTRIES.find((c) => c.code === 'AE');
    }
    if (v.includes('uk') || v.includes('united kingdom')) {
      return COUNTRIES.find((c) => c.code === 'GB');
    }
    if (v.includes('usa')) {
      return COUNTRIES.find((c) => c.code === 'US');
    }
    return COUNTRIES.find((c) => v.includes(c.name.toLowerCase()));
  }, [value]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return COUNTRIES;
    return COUNTRIES.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q) ||
        c.dialCode.includes(q),
    );
  }, [search]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="listbox"
        onClick={() => setOpen((v) => !v)}
        className="flex h-10 w-full items-center justify-between rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
      >
        <span className="flex min-w-0 items-center gap-2.5 font-sans">
          {matched ? (
            <>
              <CountryFlag code={matched.code} />
              <span className="truncate">{value}</span>
            </>
          ) : value ? (
            <span className="truncate">{value}</span>
          ) : (
            <span className="truncate text-slate-400">{placeholder}</span>
          )}
        </span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div role="listbox" className="absolute left-0 top-11 z-50 w-full min-w-[260px] max-w-[calc(100vw-2.5rem)] rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
          <div className="mb-2 flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5">
            <Search className="h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search country..."
              className="w-full bg-transparent text-xs text-slate-800 outline-none"
              autoFocus
            />
          </div>
          <div className="max-h-52 overflow-y-auto">
            {filtered.map((c) => (
              <button
                key={c.code}
                type="button"
                onClick={() => {
                  onChange(c.name, c);
                  setOpen(false);
                  setSearch('');
                }}
                className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs text-slate-700 hover:bg-[#E2136E]/10"
              >
                <span className="flex items-center gap-2.5 font-sans">
                  <CountryFlag code={c.code} />
                  <span className="font-medium">{c.name}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
