'use client';

import React from 'react';
import { CheckCircle2, Download, Printer, X } from 'lucide-react';
import { amountToWords } from '@/lib/number-to-words';
import { QrCodeImage } from '@/components/ui/QrCodeImage';
import { BarcodeSvg } from '@/components/crm/BarcodeSvg';
import { downloadCorporatePayslipPdf } from '@/lib/payslip-pdf';
import { useCompanySettings } from '@/lib/company-settings';

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

export interface CorporatePayslipData {
  itemId: string;
  periodMonth: string;
  employeeName: string;
  employeeCode: string;
  position?: string | null;
  branchName?: string | null;
  branchCode?: string | null;
  branchAddress?: string | null;
  branchPhone?: string | null;
  branchEmail?: string | null;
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

function formatSalaryMonth(periodMonth: string): string {
  const m = String(periodMonth || '').match(/^(\d{4})-(\d{2})$/);
  if (!m) return periodMonth || '—';
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, 1));
  return dt.toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function CorporatePayslipModal({
  slip,
  onClose,
}: {
  slip: CorporatePayslipData;
  onClose: () => void;
}) {
  const { settings: company } = useCompanySettings();
  const bonusAmt = Math.max(0, slip.customBonus ?? 0);
  const baseAllowance = Math.max(0, slip.performanceAllowance - bonusAmt);
  const customDedAmt = Math.max(0, slip.customDeduction ?? 0);
  const baseDeduction = Math.max(0, slip.advanceDeduction - customDedAmt);
  const grossEarnings = slip.basicSalary + slip.performanceAllowance;
  const totalDeductions = slip.advanceDeduction;
  const isPaid = slip.status === 'PAID' || Boolean(slip.paidAt);
  const salaryMonthLabel = formatSalaryMonth(slip.periodMonth);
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
      role="dialog"
      aria-modal="true"
      aria-label="Official Corporate Payslip"
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
      }}
      className="fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto bg-slate-900/65 p-4 pt-16 backdrop-blur-xs print:static print:bg-white print:p-0"
    >
      <div className="relative my-4 w-full max-w-2xl overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl print:my-0 print:max-w-none print:rounded-none print:border-0 print:shadow-none">
        {/* Top Brand Accent Bar */}
        <div className="h-1.5 w-full bg-gradient-to-r from-[#E2136E] via-[#c8105f] to-[#0f172a]" />

        {/* Large Corporate Image Watermark (never hidden by table fills) */}
        <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center">
          <img
            src={company.logoUrl || '/fly-foreign-logo.png'}
            alt={`${company.companyName} Watermark`}
            className="w-[340px] max-w-[78%] select-none opacity-[0.12] sm:w-[400px]"
          />
          <span className="mt-1 select-none text-[10px] font-extrabold tracking-[0.22em] text-[#E2136E]/[0.18]">
            {isPaid ? 'OFFICIAL CORPORATE PAYSLIP • PAID' : 'OFFICIAL CORPORATE PAYSLIP'}
          </span>
        </div>

        <div className="relative p-6 sm:p-8">
          {/* Header: Brand Logo + Branch Info + Scannable QR */}
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-5">
            <div>
              <img
                src={company.logoUrl || '/fly-foreign-logo.png'}
                alt={company.companyName}
                className="h-12 w-auto object-contain"
              />
              <div className="mt-1.5 text-[11px] font-semibold text-slate-700">
                {slip.branchName || company.companyName || 'Head Office'}
                {slip.branchCode ? ` (${slip.branchCode})` : ''}
              </div>
              <div className="text-[10.5px] text-slate-500">
                {slip.branchAddress || company.address || ''}
                {slip.branchPhone || company.phone
                  ? ` • Tel: ${slip.branchPhone || company.phone}`
                  : ''}
              </div>
            </div>
            <div className="flex items-start gap-3">
              <div className="flex flex-col items-end">
                <BarcodeSvg
                  value={slipNo}
                  height={30}
                  showText={false}
                  className="max-w-[140px]"
                />
                <div className="mt-1 font-mono text-[10px] font-bold text-slate-700">
                  {slipNo}
                </div>
              </div>
              <div className="flex flex-col items-center rounded-2xl border border-slate-200 bg-slate-50/80 p-1.5">
                <QrCodeImage
                  value={`FLY_FOREIGN|PAYSLIP|${slipNo}|${slip.employeeCode}|${slip.netPayable}BDT|${slip.branchName || 'HQ'}|${slip.status}`}
                  size={56}
                  alt="Payslip Verification QR"
                />
                <span className="mt-0.5 text-[8px] font-extrabold uppercase tracking-wider text-slate-600">
                  Scan Verify
                </span>
              </div>
            </div>
          </div>

          {/* Title & Salary Month Banner */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-base font-extrabold tracking-tight text-slate-900">
                Official Salary Payslip — {salaryMonthLabel}
              </div>
              <div className="text-[11px] font-semibold text-slate-500">
                Salary Month: <span className="font-bold text-[#E2136E]">{salaryMonthLabel}</span> ({slip.periodMonth})
              </div>
            </div>
            <span
              className={`rounded-full px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider ${
                isPaid
                  ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                  : 'bg-amber-50 text-amber-700 ring-1 ring-amber-200'
              }`}
            >
              {isPaid ? 'PAID' : slip.status}
            </span>
          </div>

          {/* Employee & Payout Metadata Grid */}
          <div className="mt-4 grid grid-cols-2 gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 text-xs sm:grid-cols-4">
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

          {/* Salary Earnings (and Deductions only when present on historical records) */}
          <div className={`mt-5 grid grid-cols-1 gap-4 ${totalDeductions > 0 ? 'sm:grid-cols-2' : ''}`}>
            <div className="overflow-hidden rounded-2xl border border-slate-200">
              <div className="border-b border-slate-200 bg-emerald-50/70 px-4 py-2 text-[11px] font-bold uppercase tracking-wider text-emerald-800">
                {totalDeductions > 0 || baseAllowance > 0 || bonusAmt > 0 ? 'Earnings' : 'Salary Breakdown'}
              </div>
              <div className="divide-y divide-slate-100 px-4 text-xs">
                <div className="flex justify-between py-2.5">
                  <span className="text-slate-600">
                    Basic Monthly Salary ({salaryMonthLabel})
                  </span>
                  <span className="font-bold tabular-nums text-slate-900">
                    {slip.basicSalary.toLocaleString()}
                  </span>
                </div>
                {baseAllowance > 0 && (
                  <div className="flex justify-between py-2.5">
                    <span className="text-slate-600">Performance / Allowance</span>
                    <span className="font-bold tabular-nums text-emerald-700">
                      +{baseAllowance.toLocaleString()}
                    </span>
                  </div>
                )}
                {bonusAmt > 0 && (
                  <div className="flex justify-between py-2.5">
                    <span className="text-slate-600">
                      {slip.customBonusTitle || 'Special Bonus'}
                    </span>
                    <span className="font-bold tabular-nums text-emerald-700">
                      +{bonusAmt.toLocaleString()}
                    </span>
                  </div>
                )}
                <div className="flex justify-between py-2.5 font-extrabold text-slate-900">
                  <span>{totalDeductions > 0 ? 'Gross Earnings' : 'Total Monthly Salary'}</span>
                  <span className="tabular-nums">{grossEarnings.toLocaleString()}</span>
                </div>
              </div>
            </div>

            {totalDeductions > 0 && (
              <div className="overflow-hidden rounded-2xl border border-slate-200">
                <div className="border-b border-slate-200 bg-rose-50/70 px-4 py-2 text-[11px] font-bold uppercase tracking-wider text-rose-800">
                  Deductions
                </div>
                <div className="divide-y divide-slate-100 px-4 text-xs">
                  {baseDeduction > 0 && (
                    <div className="flex justify-between py-2.5">
                      <span className="text-slate-600">Advance / Loan Deduction</span>
                      <span className="font-bold tabular-nums text-rose-600">
                        -{baseDeduction.toLocaleString()}
                      </span>
                    </div>
                  )}
                  {customDedAmt > 0 && (
                    <div className="flex justify-between py-2.5">
                      <span className="text-slate-600">
                        {slip.customDeductionTitle || 'Other Deduction'}
                      </span>
                      <span className="font-bold tabular-nums text-rose-600">
                        -{customDedAmt.toLocaleString()}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between py-2.5 font-extrabold text-slate-900">
                    <span>Total Deductions</span>
                    <span className="tabular-nums text-rose-700">
                      -{totalDeductions.toLocaleString()}
                    </span>
                  </div>
                </div>
              </div>
            )}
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
                {slip.netPayable.toLocaleString()}
              </div>
            </div>
          </div>

          {/* Employee & Corporate Authority Signatures */}
          <div className="mt-10 flex flex-wrap items-end justify-between gap-6">
            <div className="w-52 border-t border-slate-400 pt-2 text-center">
              <div className="text-[11px] font-bold text-slate-800">
                Employee Signature
              </div>
              <div className="mt-0.5 truncate text-[10px] text-slate-500">
                {slip.employeeName}
              </div>
            </div>
            <div className="w-52 border-t border-slate-400 pt-2 text-center">
              <div className="text-[11px] font-bold text-slate-800">
                Authorized Corporate Signatory
              </div>
              <div className="mt-0.5 truncate text-[10px] text-slate-500">
                {company.companyName || 'Fly Foreign'}
              </div>
            </div>
          </div>

          <div className="mt-5 border-t border-slate-100 pt-3 text-center text-[10px] text-slate-400">
            This is a computer-generated official corporate payslip from {company.companyName || 'Fly Foreign'}.
          </div>

          {/* Action Buttons (Hidden in Print) */}
          <div className="mt-5 flex flex-wrap items-center justify-end gap-2 print:hidden">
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
              onClick={async () => {
                await downloadCorporatePayslipPdf({
                  slipNo,
                  periodMonth: slip.periodMonth,
                  employeeName: slip.employeeName,
                  employeeCode: slip.employeeCode,
                  position: slip.position || 'Staff',
                  branchName: slip.branchName || 'Head Office',
                  branchCode: slip.branchCode || 'HQ',
                  branchAddress: slip.branchAddress || company.address || '',
                  branchPhone: slip.branchPhone || company.phone || '',
                  branchEmail: slip.branchEmail || company.email || '',
                  basicSalary: slip.basicSalary,
                  performanceAllowance: slip.performanceAllowance,
                  customBonus: slip.customBonus ?? 0,
                  customBonusTitle: slip.customBonusTitle,
                  advanceDeduction: slip.advanceDeduction,
                  customDeduction: slip.customDeduction ?? 0,
                  customDeductionTitle: slip.customDeductionTitle,
                  netPayable: slip.netPayable,
                  status: slip.status,
                  paymentMethod: slip.paymentMethod,
                  referenceNo: slip.referenceNo,
                  paidAt: slip.paidAt,
                });
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#E2136E] px-5 text-xs font-bold text-white shadow-sm hover:bg-[#c8105f]"
            >
              <Download className="h-3.5 w-3.5" />
              Download Corporate PDF
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Printer className="h-3.5 w-3.5" />
              Print
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
