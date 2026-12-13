'use client';

import React, { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';

const PRESET_COUNTS = [2, 3, 4, 5, 6] as const;

interface ApplicantCountSelectorProps {
  value: number;
  onChange: (count: number) => void;
  min?: number;
  max?: number;
  compact?: boolean;
}

/**
 * Quick-select pills (2..6) plus a clearly visible Custom count input (up to max)
 * for Multiple Apply mode.
 */
export function ApplicantCountSelector({
  value,
  onChange,
  min = 2,
  max = 20,
  compact = false,
}: ApplicantCountSelectorProps) {
  const [customDraft, setCustomDraft] = useState<string>(
    value > 6 ? String(value) : '',
  );

  useEffect(() => {
    setCustomDraft(value > 6 ? String(value) : '');
  }, [value]);

  const isCustomActive = value > 6;

  return (
    <div className="flex flex-wrap items-center gap-2">
      {PRESET_COUNTS.map((n) => (
        <button
          key={n}
          type="button"
          onClick={() => {
            setCustomDraft('');
            onChange(n);
          }}
          className={cn(
            'rounded-xl border text-xs font-bold transition',
            compact ? 'h-9 w-10' : 'h-10 w-11',
            value === n
              ? 'border-[#E2136E] bg-pink-50 text-[#E2136E]'
              : 'border-slate-300 bg-white text-slate-700 hover:border-[#E2136E]/50',
          )}
        >
          {n}
        </button>
      ))}

      <input
        type="number"
        min={min}
        max={max}
        aria-label="Custom applicant count"
        placeholder="Custom"
        value={customDraft}
        onChange={(e) => {
          const raw = e.target.value.replace(/^0+(?=\d)/, '');
          setCustomDraft(raw);
          const parsed = parseInt(raw, 10);
          if (!Number.isNaN(parsed) && parsed >= min) {
            onChange(Math.min(max, parsed));
          }
        }}
        onBlur={() => {
          const parsed = parseInt(customDraft, 10);
          if (!Number.isNaN(parsed) && parsed >= min) {
            const clamped = Math.min(max, parsed);
            onChange(clamped);
            setCustomDraft(clamped > 6 ? String(clamped) : '');
          } else {
            setCustomDraft(value > 6 ? String(value) : '');
          }
        }}
        className={cn(
          'rounded-xl border px-2.5 text-center text-xs font-bold transition placeholder:font-semibold placeholder:text-slate-400 focus:border-[#E2136E] focus:outline-none focus:ring-2 focus:ring-[#E2136E]/25',
          compact ? 'h-9 w-24' : 'h-10 w-24',
          isCustomActive
            ? 'border-[#E2136E] bg-pink-50 text-[#E2136E]'
            : 'border-slate-300 bg-white text-slate-900',
        )}
      />
    </div>
  );
}
