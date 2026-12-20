'use client';

import React from 'react';
import { Check } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

interface AddressPairFieldsProps {
  presentAddress: string;
  onPresentAddressChange: (value: string) => void;
  permanentAddress: string;
  onPermanentAddressChange: (value: string) => void;
  sameAsPresent: boolean;
  onSameAsPresentChange: (same: boolean) => void;
  inputClassName?: string;
  labelClassName?: string;
}

/**
 * Renders Present Address and Permanent Address inputs with a toggle button
 * to copy and sync Present Address into Permanent Address when both match.
 */
export function AddressPairFields({
  presentAddress,
  onPresentAddressChange,
  permanentAddress,
  onPermanentAddressChange,
  sameAsPresent,
  onSameAsPresentChange,
  inputClassName,
  labelClassName,
}: AddressPairFieldsProps) {
  const handleToggleSame = () => {
    const next = !sameAsPresent;
    onSameAsPresentChange(next);
    if (next) {
      onPermanentAddressChange(presentAddress);
    }
  };

  return (
    <div className="space-y-4 sm:col-span-2 lg:col-span-3">
      <div className="space-y-1.5">
        <Label className={cn('text-slate-700', labelClassName)}>
          Present Address
        </Label>
        <Input
          value={presentAddress}
          onChange={(e) => {
            const val = e.target.value;
            onPresentAddressChange(val);
            if (sameAsPresent) {
              onPermanentAddressChange(val);
            }
          }}
          placeholder="House, Road, Area..."
          className={inputClassName}
        />
      </div>

      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Label className={cn('text-slate-700', labelClassName)}>
            Permanent Address
          </Label>
          <button
            type="button"
            aria-pressed={sameAsPresent}
            onClick={handleToggleSame}
            className={cn(
              'inline-flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors',
              sameAsPresent
                ? 'border-[#E2136E] bg-[#E2136E]/10 text-[#E2136E]'
                : 'border-slate-300 bg-slate-50 text-slate-700 hover:border-[#E2136E]/50 hover:bg-[#E2136E]/5',
            )}
          >
            <span
              className={cn(
                'flex h-3.5 w-3.5 items-center justify-center rounded border',
                sameAsPresent
                  ? 'border-[#E2136E] bg-[#E2136E] text-white'
                  : 'border-slate-400 bg-white',
              )}
            >
              {sameAsPresent && <Check className="h-2.5 w-2.5 stroke-[3]" />}
            </span>
            Same as Present Address
          </button>
        </div>
        <Input
          value={sameAsPresent ? presentAddress : permanentAddress}
          onChange={(e) => onPermanentAddressChange(e.target.value)}
          disabled={sameAsPresent}
          placeholder="Permanent House, Road, Village, District..."
          className={cn(
            inputClassName,
            sameAsPresent && 'bg-slate-100 text-slate-600',
          )}
        />
      </div>
    </div>
  );
}
