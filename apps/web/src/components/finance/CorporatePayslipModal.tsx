'use client';

import React from 'react';
import { CheckCircle2, Printer, X } from 'lucide-react';
import { amountToWords } from '@/lib/number-to-words';

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

export interface CorporatePayslipData {
  itemId: string;
  periodMonth: string;
  employeeName: string;
  employeeCode: string;
  position?: string | null;
  branchName?: string | null;
  basicSalary: number;
  performanceAllowance: number;
  advanceDeduction: number;
  customBonus?: number;
  customBonusTitle?: string | null;
  customDeduction?: number;
  customDeductionTitle?: string | null;
  netPayable: number;
  status: string;
  paymentMethod?: string | null;
  referenceNo?: string | null;
  paidAt?: string | null;
  paidBy?: string | null;
}

export function CorporatePayslipModal({
  slip,
  onClose,
}: {
  slip: CorporatePayslipData;
  onClose: () => void;
}) {
  const grossEarnings =
    slip.basicSalary + slip.performanceAllowance + (slip.customBonus ?? 0);
  const totalDeductions =
    slip.advanceDeduction + (slip.customDeduction ?? 0);
  const isPaid = slip.status === 'PAID' || slip.status === 'APPROVED';
  const slipNo = `FF-PAY-${slip.periodMonth}-${slip.employeeCode.replace(/[^A-Z0-9]/gi, '').slice(-4)}`;

  const handlePrint = async () => {
    try {
      await fetch(`${API_BASE}/finance/print-log`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          entityType: 'PayrollSlip',
          entityId: slip.itemId,
          documentNumber: slipNo,
          copyLabel: 'CORPORATE_PAYSLIP_PDF',
        }),
      });
    } catch {
      // ignore print log offline
    }
    window.print();
  };

  return (
    <div
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
      }}
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/65 p-4 backdrop-blur-xs print:static print:bg-white print:p-0"
    >
      <div className="relative my-4 w-full max-w-2xl overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl print:my-0 print:max-w-none print:rounded-none print:border-0 print:shadow-none">
        {/* Top Brand Accent Bar */}
        <div className="h-1.5 w-full bg-gradient-to-r from-[#E2136E] via-[#c8105f] to-[#0f172a]" />

        {/* Subtle Corporate Watermark */}
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <span className="rotate-[-26deg] select-none text-6xl font-black tracking-[0.2em] text-[#E2136E]/[0.05] sm:text-7xl">
            {isPaid ? 'FLY FOREIGN • PAID' : 'FLY FOREIGN'}
          </span>
        </div>

        <div className="relative p-6 sm:p-8">
          {/* Header: Brand Logo + Payslip Title */}
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-5">
            <div className="flex items-center gap-3.5">
              <img
                src="/assets/logo.jpg"
                alt="Fly Foreign"
                className="h-12 w-12 rounded-2xl object-cover ring-2 ring-[#E2136E]/20"
              />
              <div>
                <div className="text-lg font-black tracking-tight text-slate-900">
                  FLY FOREIGN
                </div>
                <div className="text-[11px] font-medium text-slate-500">
                  Official Corporate Salary Payslip • www.flyforeign.info
                </div>
              </div>
            </div>
            <div className="text-right">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-[11px] font-bold text-emerald-700 ring-1 ring-emerald-200">
                <CheckCircle2 className="h-3.5 w-3.5" />
                {slip.status}
              </div>
              <div className="mt-1.5 font-mono text-xs font-bold text-[#E2136E]">
                {slipNo}
              </div>
              <div className="text-[11px] text-slate-500">
                Pay Period: <strong className="text-slate-800">{slip.periodMonth}</strong>
              </div>
            </div>
          </div>

          {/* Employee & Payout Metadata Grid */}
          <div className="mt-5 grid grid-cols-2 gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 text-xs sm:grid-cols-4">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Employee Name
              </div>
              <div className="mt-0.5 font-bold text-slate-900">{slip.employeeName}</div>
            </div>
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Employee ID
              </div>
              <div className="mt-0.5 font-mono font-bold text-slate-800">{slip.employeeCode}</div>
            </div>
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Designation
              </div>
              <div className="mt-0.5 font-semibold text-slate-800">{slip.position || 'Staff'}</div>
            </div>
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Branch
              </div>
              <div className="mt-0.5 font-semibold text-slate-800">{slip.branchName || 'Head Office'}</div>
            </div>
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Payment Method
              </div>
              <div className="mt-0.5 font-semibold text-slate-800">
                {(slip.paymentMethod || 'Bank Transfer').replace(/_/g, ' ')}
              </div>
            </div>
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Transaction Ref #
              </div>
              <div className="mt-0.5 font-mono font-semibold text-slate-800">
                {slip.referenceNo || '—'}
              </div>
            </div>
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Disbursed Date
              </div>
              <div className="mt-0.5 font-semibold text-slate-800">
                {slip.paidAt
                  ? new Date(slip.paidAt).toLocaleDateString('en-GB', {
                      day: '2-digit',
                      month: 'short',
                      year: 'numeric',
                    })
                  : 'Pending'}
              </div>
            </div>
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Authorized By
              </div>
              <div className="mt-0.5 font-semibold text-slate-800">
                {slip.paidBy || 'Accounts / Admin'}
              </div>
            </div>
          </div>

          {/* 2-Column Earnings vs Deductions Table */}
          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="overflow-hidden rounded-2xl border border-slate-200">
              <div className="border-b border-slate-200 bg-emerald-50/70 px-4 py-2 text-[11px] font-bold uppercase tracking-wider text-emerald-800">
                Earnings (আয়)
              </div>
              <div className="divide-y divide-slate-100 px-4 text-xs">
                <div className="flex justify-between py-2.5">
                  <span className="text-slate-600">Basic Salary</span>
                  <span className="font-bold tabular-nums text-slate-900">
                    ৳{slip.basicSalary.toLocaleString()}
                  </span>
                </div>
                <div className="flex justify-between py-2.5">
                  <span className="text-slate-600">Performance / Allowance</span>
                  <span className="font-bold tabular-nums text-emerald-700">
                    +৳{slip.performanceAllowance.toLocaleString()}
                  </span>
                </div>
                {(slip.customBonus ?? 0) > 0 && (
                  <div className="flex justify-between py-2.5">
                    <span className="text-slate-600">
                      {slip.customBonusTitle || 'Special Bonus'}
                    </span>
                    <span className="font-bold tabular-nums text-emerald-700">
                      +৳{(slip.customBonus ?? 0).toLocaleString()}
                    </span>
                  </div>
                )}
                <div className="flex justify-between py-2.5 font-extrabold text-slate-900">
                  <span>Gross Earnings</span>
                  <span className="tabular-nums">৳{grossEarnings.toLocaleString()}</span>
                </div>
              </div>
            </div>

            <div className="overflow-hidden rounded-2xl border border-slate-200">
              <div className="border-b border-slate-200 bg-rose-50/70 px-4 py-2 text-[11px] font-bold uppercase tracking-wider text-rose-800">
                Deductions (কর্তন)
              </div>
              <div className="divide-y divide-slate-100 px-4 text-xs">
                <div className="flex justify-between py-2.5">
                  <span className="text-slate-600">Advance / Loan Deduction</span>
                  <span className="font-bold tabular-nums text-rose-600">
                    -৳{slip.advanceDeduction.toLocaleString()}
                  </span>
                </div>
                {(slip.customDeduction ?? 0) > 0 && (
                  <div className="flex justify-between py-2.5">
                    <span className="text-slate-600">
                      {slip.customDeductionTitle || 'Other Deduction'}
                    </span>
                    <span className="font-bold tabular-nums text-rose-600">
                      -৳{(slip.customDeduction ?? 0).toLocaleString()}
                    </span>
                  </div>
                )}
                <div className="flex justify-between py-2.5 font-extrabold text-slate-900">
                  <span>Total Deductions</span>
                  <span className="tabular-nums text-rose-700">
                    -৳{totalDeductions.toLocaleString()}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Net Payable Highlight Box + Amount in Words */}
          <div className="mt-5 rounded-2xl bg-gradient-to-r from-[#0f172a] to-[#1e293b] p-5 text-white">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                  Net Salary Paid (সর্বমোট প্রদেয়)
                </div>
                <div className="mt-1 text-xs italic text-slate-300">
                  In Words: {amountToWords(Math.round(slip.netPayable))}
                </div>
              </div>
              <div className="text-3xl font-black tracking-tight tabular-nums text-white">
                ৳{slip.netPayable.toLocaleString()}
              </div>
            </div>
          </div>

          {/* 3-Signature Corporate Authority Block */}
          <div className="mt-10 grid grid-cols-3 gap-6 text-center text-[11px] text-slate-600">
            <div className="border-t border-slate-300 pt-2">
              <div className="font-bold text-slate-800">{slip.employeeName}</div>
              <div>Employee Signature</div>
            </div>
            <div className="border-t border-slate-300 pt-2">
              <div className="font-bold text-slate-800">Accounts &amp; HR Dept.</div>
              <div>Prepared &amp; Verified By</div>
            </div>
            <div className="border-t border-slate-300 pt-2">
              <div className="font-bold text-slate-800">CEO / Managing Director</div>
              <div>Fly Foreign Authority</div>
            </div>
          </div>

          <div className="mt-5 border-t border-slate-100 pt-3 text-center text-[10px] text-slate-400">
            This is a computer-generated official corporate payslip from Fly Foreign Enterprise ERP.
          </div>

          {/* Action Buttons (Hidden in Print) */}
          <div className="mt-5 flex items-center justify-end gap-2 print:hidden">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <X className="h-3.5 w-3.5" />
              Close
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#E2136E] px-5 text-xs font-bold text-white shadow-sm hover:bg-[#c8105f]"
            >
              <Printer className="h-3.5 w-3.5" />
              Print / Download Official PDF
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
