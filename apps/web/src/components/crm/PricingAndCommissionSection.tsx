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

export function computeCommissionPreview(v: PricingCommissionValue): number {
  const val = Number(v.commissionValue) || 0;
  if (val <= 0 || v.commissionType === 'NONE' || !v.assignedEmployeeId) return 0;
  if (v.commissionType === 'FIXED') return val;
  const selling = Number(v.sellingPrice) || 0;
  const cost = Number(v.supplierCost) || 0;
  const margin = Math.max(0, selling - cost);
  if (v.commissionType === 'PERCENT_SELLING') return (selling * val) / 100;
  if (v.commissionType === 'PERCENT_MARGIN') return (margin * val) / 100;
  return 0;
}

export function PricingAndCommissionSection({
  value,
  onChange,
  employees,
}: {
  value: PricingCommissionValue;
  onChange: (next: PricingCommissionValue) => void;
  employees: EmployeeSelectOption[];
}) {
  const selling = Number(value.sellingPrice) || 0;
  const advance = Number(value.advancePayment) || 0;
  const cost = Number(value.supplierCost) || 0;
  const due = Math.max(0, selling - advance);
  const margin = selling - cost;

  const commAmount = useMemo(() => computeCommissionPreview(value), [value]);

  const updatePrice = (patch: Partial<PricingCommissionValue>) => {
    const next = { ...value, ...patch };
    if ('regularPrice' in patch || 'discount' in patch) {
      const reg = Number(next.regularPrice) || 0;
      const disc = Number(next.discount) || 0;
      next.sellingPrice = String(Math.max(0, reg - disc));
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
            Due: ৳{due.toLocaleString()}
          </span>
          <span
            className={`rounded-full px-2.5 py-0.5 ${
              margin >= 0
                ? 'bg-emerald-100 text-emerald-700'
                : 'bg-rose-100 text-rose-700'
            }`}
          >
            Net Margin: ৳{margin.toLocaleString()}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <div>
          <label className="mb-1 block text-[11px] font-semibold text-slate-600">
            Regular Price (৳)
          </label>
          <input
            type="number"
            min="0"
            value={value.regularPrice}
            onChange={(e) => updatePrice({ regularPrice: e.target.value })}
            className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-semibold text-slate-600">
            Discount (৳)
          </label>
          <input
            type="number"
            min="0"
            value={value.discount}
            onChange={(e) => updatePrice({ discount: e.target.value })}
            className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-semibold text-slate-600">
            Selling Price (৳)
          </label>
          <input
            type="number"
            min="0"
            value={value.sellingPrice}
            onChange={(e) => updatePrice({ sellingPrice: e.target.value })}
            className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-900"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-semibold text-slate-600">
            Advance Paid (৳)
          </label>
          <input
            type="number"
            min="0"
            value={value.advancePayment}
            onChange={(e) => updatePrice({ advancePayment: e.target.value })}
            className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-semibold text-slate-600">
            Supplier Cost (৳)
          </label>
          <input
            type="number"
            min="0"
            value={value.supplierCost}
            onChange={(e) => updatePrice({ supplierCost: e.target.value })}
            className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs"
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
              className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs"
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
              className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs"
            >
              <option value="NONE">No Commission</option>
              <option value="FIXED">Fixed Amount (৳)</option>
              <option value="PERCENT_SELLING">% of Selling Price</option>
              <option value="PERCENT_MARGIN">% of Net Margin</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-600">
              {value.commissionType === 'FIXED' ? 'Commission Amount (৳)' : 'Commission Rate (%)'}
            </label>
            <input
              type="number"
              min="0"
              step="0.01"
              disabled={value.commissionType === 'NONE' || !value.assignedEmployeeId}
              value={value.commissionValue}
              onChange={(e) => updatePrice({ commissionValue: e.target.value })}
              placeholder={value.commissionType === 'FIXED' ? 'e.g. 500' : 'e.g. 5'}
              className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs disabled:bg-slate-100"
            />
          </div>
        </div>

        {commAmount > 0 && (
          <div className="mt-2 inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11px] font-semibold text-emerald-800">
            + ৳{commAmount.toLocaleString()} will be added to this employee&apos;s Commission Balance upon save.
          </div>
        )}
      </div>
    </div>
  );
}
