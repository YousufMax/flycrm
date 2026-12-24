'use client';

import React, { useMemo } from 'react';
import { amountToWords } from '@/lib/number-to-words';
import { Coins, UserCheck } from 'lucide-react';

export type CommissionType =
  | 'NONE'
  | 'FIXED'
  | 'PERCENT_SELLING'
  | 'PERCENT_MARGIN';

export interface EmployeeSelectOption {
  id: string;
  employeeCode: string;
  fullName: string;
  position?: string | null;
}

export interface PricingCommissionValue {
  regularPrice: string;
  discount: string;
  sellingPrice: string;
  advancePayment: string;
  supplierCost: string;
  assignedEmployeeId: string;
  commissionType: CommissionType;
  commissionValue: string;
}

export const EMPTY_PRICING_COMMISSION: PricingCommissionValue = {
  regularPrice: '',
  discount: '',
  sellingPrice: '',
  advancePayment: '',
  supplierCost: '',
  assignedEmployeeId: '',
  commissionType: 'NONE',
  commissionValue: '',
};

export function toEditableAmount(raw?: string | number | null): string {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? String(n) : '';
}

function sanitizeAmountInput(raw: string): string {
  if (!raw) return '';
  return raw.replace(/^0+(?=\d)/, '');
}

export function computeCommissionPreview(v: PricingCommissionValue): number {
  const val = Number(v.commissionValue) || 0;
  if (val <= 0 || v.commissionType === 'NONE') return 0;
  if (v.commissionType === 'FIXED') return val;
  const selling = Number(v.sellingPrice) || 0;
  const cost = Number(v.supplierCost) || 0;
  const margin = Math.max(0, selling - cost);
  if (v.commissionType === 'PERCENT_SELLING') return (selling * val) / 100;
  if (v.commissionType === 'PERCENT_MARGIN') return (margin * val) / 100;
  return 0;
}

const priceInputCls =
  'h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#E2136E] focus:outline-none focus:ring-2 focus:ring-[#E2136E]/20';

export function PricingAndCommissionSection({
  value,
  onChange,
  employees,
  lockRegularPrice = false,
}: {
  value: PricingCommissionValue;
  onChange: (next: PricingCommissionValue) => void;
  employees: EmployeeSelectOption[];
  lockRegularPrice?: boolean;
}) {
  const selling = Number(value.sellingPrice) || 0;
  const advance = Number(value.advancePayment) || 0;
  const cost = Number(value.supplierCost) || 0;
  const due = Math.max(0, selling - advance);
  const margin = selling - cost;

  const commAmount = useMemo(() => computeCommissionPreview(value), [value]);

  const updatePrice = (patch: Partial<PricingCommissionValue>) => {
    const sanitizedPatch: Partial<PricingCommissionValue> = { ...patch };
    for (const key of [
      'regularPrice',
      'discount',
      'sellingPrice',
      'advancePayment',
      'supplierCost',
      'commissionValue',
    ] as const) {
      if (typeof sanitizedPatch[key] === 'string') {
        sanitizedPatch[key] = sanitizeAmountInput(sanitizedPatch[key]!);
      }
    }

    const next = { ...value, ...sanitizedPatch };
    if ('regularPrice' in sanitizedPatch || 'discount' in sanitizedPatch) {
      const hasRegular = next.regularPrice.trim() !== '';
      const hasDiscount = next.discount.trim() !== '';
      if (!hasRegular && !hasDiscount) {
        next.sellingPrice = '';
      } else {
        const reg = Number(next.regularPrice) || 0;
        const disc = Number(next.discount) || 0;
        const computed = Math.max(0, reg - disc);
        next.sellingPrice = computed > 0 ? String(computed) : '';
      }
    }
    onChange(next);
  };

  return (
    <div className="space-y-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
          <Coins className="h-4 w-4 text-[#E2136E]" />
          Service Pricing, Payment &amp; Margin
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
          <span
            className={`rounded-full px-2.5 py-0.5 ${
              due === 0 && selling > 0
                ? 'bg-emerald-100 text-emerald-700'
                : 'bg-rose-100 text-rose-700'
            }`}
          >
            Due: {due.toLocaleString()}
          </span>
          <span
            className={`rounded-full px-2.5 py-0.5 ${
              margin >= 0
                ? 'bg-emerald-100 text-emerald-700'
                : 'bg-rose-100 text-rose-700'
            }`}
          >
            Net Margin: {margin.toLocaleString()}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <div>
          <label className="mb-1 block text-[11px] font-semibold text-slate-600">
            Regular Price
          </label>
          <input
            type="number"
            min="0"
            readOnly={lockRegularPrice}
            placeholder={lockRegularPrice ? 'Auto from Ticket Price' : 'e.g. 15000'}
            value={value.regularPrice === '0' ? '' : value.regularPrice}
            onChange={(e) => {
              if (lockRegularPrice) return;
              updatePrice({ regularPrice: e.target.value });
            }}
            className={`${priceInputCls} ${lockRegularPrice ? 'bg-slate-100 font-bold text-slate-700 cursor-not-allowed' : ''}`}
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-semibold text-slate-600">
            Discount
          </label>
          <input
            type="number"
            min="0"
            placeholder="Optional"
            value={value.discount === '0' ? '' : value.discount}
            onChange={(e) => updatePrice({ discount: e.target.value })}
            className={priceInputCls}
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-semibold text-slate-600">
            Selling Price
          </label>
          <input
            type="number"
            min="0"
            readOnly={lockRegularPrice}
            placeholder={lockRegularPrice ? 'Auto from Ticket Price' : 'Auto / Custom'}
            value={value.sellingPrice === '0' ? '' : value.sellingPrice}
            onChange={(e) => {
              if (lockRegularPrice) return;
              updatePrice({ sellingPrice: e.target.value });
            }}
            className={`${priceInputCls} font-bold ${lockRegularPrice ? 'bg-slate-100 text-emerald-800 cursor-not-allowed' : ''}`}
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-semibold text-slate-600">
            Advance Paid
          </label>
          <input
            type="number"
            min="0"
            placeholder="Optional"
            value={value.advancePayment === '0' ? '' : value.advancePayment}
            onChange={(e) => updatePrice({ advancePayment: e.target.value })}
            className={priceInputCls}
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-semibold text-slate-600">
            Cost
          </label>
          <input
            type="number"
            min="0"
            placeholder="Optional"
            value={value.supplierCost === '0' ? '' : value.supplierCost}
            onChange={(e) => updatePrice({ supplierCost: e.target.value })}
            className={priceInputCls}
          />
        </div>
      </div>

      {selling > 0 && (
        <div className="text-[11px] text-slate-600">
          In Words: <strong>{amountToWords(selling, 'BDT')}</strong>
        </div>
      )}

      {/* Employee Assignment & Custom Commission */}
      <div className="border-t border-slate-200/80 pt-3">
        <div className="mb-2 flex items-center gap-2 text-xs font-bold text-slate-900">
          <UserCheck className="h-4 w-4 text-[#E2136E]" />
          Entered By / Assigned Employee &amp; Custom Commission
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-600">
              Assigned Employee
            </label>
            <select
              value={value.assignedEmployeeId}
              onChange={(e) => updatePrice({ assignedEmployeeId: e.target.value })}
              className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900"
            >
              <option value="">-- Select Employee --</option>
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.fullName} ({emp.employeeCode})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-600">
              Commission Type
            </label>
            <select
              value={value.commissionType}
              onChange={(e) =>
                updatePrice({ commissionType: e.target.value as CommissionType })
              }
              className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900"
            >
              <option value="NONE">No Commission</option>
              <option value="FIXED">Fixed Amount</option>
              <option value="PERCENT_SELLING">% of Selling Price</option>
              <option value="PERCENT_MARGIN">% of Net Margin</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-600">
              {value.commissionType === 'FIXED' ? 'Commission Amount' : 'Commission Rate (%)'}
            </label>
            <input
              type="number"
              min="0"
              step="0.01"
              disabled={value.commissionType === 'NONE'}
              value={value.commissionValue === '0' ? '' : value.commissionValue}
              onChange={(e) => updatePrice({ commissionValue: e.target.value })}
              placeholder={value.commissionType === 'FIXED' ? 'e.g. 500' : 'e.g. 5'}
              className={`${priceInputCls} disabled:bg-slate-100`}
            />
          </div>
        </div>

        {commAmount > 0 && (
          <div className="mt-2 inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11px] font-semibold text-emerald-800">
            + {commAmount.toLocaleString()} will be added to this employee&apos;s Commission Balance upon save.
          </div>
        )}
      </div>
    </div>
  );
}
