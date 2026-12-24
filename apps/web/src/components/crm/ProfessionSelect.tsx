'use client';

import React from 'react';

export const PROFESSION_OPTIONS = [
  'Student',
  'Business Owner',
  'Government Employee',
  'Private Employee',
  'Teacher',
  'Freelancer',
  'Self-Employed',
  'Other',
] as const;

export function ProfessionSelect({
  value,
  onChange,
  disabled,
  className = 'h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#E2136E] focus:outline-none focus:ring-2 focus:ring-[#E2136E]/20 disabled:bg-slate-50',
}: {
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
  className?: string;
}) {
  const trimmed = value.trim();
  const isPreset =
    trimmed !== '' && PROFESSION_OPTIONS.some((opt) => opt === trimmed);
  const isCustom =
    trimmed === '__CUSTOM__' || (trimmed !== '' && !isPreset);
  const selectValue = isPreset ? trimmed : isCustom ? '__CUSTOM__' : '';

  return (
    <div className="space-y-1.5">
      <select
        disabled={disabled}
        value={selectValue}
        onChange={(e) => {
          const v = e.target.value;
          if (v === '__CUSTOM__') {
            onChange('__CUSTOM__');
          } else {
            onChange(v);
          }
        }}
        className={className}
      >
        <option value="">Select Profession</option>
        {PROFESSION_OPTIONS.map((opt) => (
          <option key={opt} value={opt}>
            {opt}
          </option>
        ))}
        <option value="__CUSTOM__">+ Custom Profession...</option>
      </select>
      {selectValue === '__CUSTOM__' && (
        <input
          disabled={disabled}
          value={trimmed === '__CUSTOM__' ? '' : value}
          onChange={(e) => onChange(e.target.value || '__CUSTOM__')}
          placeholder="Type custom profession / occupation..."
          className={`${className} border-[#E2136E]/60`}
        />
      )}
    </div>
  );
}
