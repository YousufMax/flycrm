'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  BadgePercent,
  Building2,
  CheckCircle2,
  Coins,
  FileSpreadsheet,
  Lock,
  Plus,
  Printer,
  RotateCcw,
  Users,
  Wallet,
} from 'lucide-react';

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

interface JournalLineItem {
  id: string;
  debit: string;
  credit: string;
  account?: { code: string; name: string; type: string };
}

interface JournalRow {
  id: string;
  entryNumber: string;
  entryDate: string;
  description: string;
  status: string;
  lines: JournalLineItem[];
}

export function DoubleEntryGlPanel({
  onNotice,
  onError,
}: {
  onNotice: (m: string) => void;
  onError: (m: string) => void;
}) {
  const [journals, setJournals] = useState<JournalRow[]>([]);
  const [kind, setKind] = useState<'EXPENSE' | 'INCOME'>('EXPENSE');
  const [category, setCategory] = useState('Office Rent');
  const [customCategory, setCustomCategory] = useState('');
  const [method, setMethod] = useState('CASH');
  const [customMethod, setCustomMethod] = useState('');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);

  const loadJournals = useCallback(async () => {
    const res = await fetch(`${API_BASE}/finance/journals`, {
      credentials: 'include',
    });
    if (res.ok) setJournals(await res.json());
  }, []);

  useEffect(() => {
    loadJournals();
  }, [loadJournals]);

  const expensePresets = [
    'Office Rent',
    'Electricity & Internet',
    'Marketing & Ads',
    'Embassy / Vendor Payment',
    'Staff Refreshment',
    'Transport & Courier',
    'CUSTOM',
  ];
  const incomePresets = [
    'Consultancy Fee',
    'Document Attestation',
    'Express Processing Fee',
    'Commission Received',
    'CUSTOM',
  ];
  const presets = kind === 'EXPENSE' ? expensePresets : incomePresets;

  const submitQuickEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedCat =
      category === 'CUSTOM' ? customCategory.trim() || 'Custom Entry' : category;
    const resolvedMethod =
      method === 'CUSTOM' ? customMethod.trim() || 'CUSTOM' : method;
    if (!amount || Number(amount) <= 0) {
      onError('Please enter a valid amount greater than 0.');
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`${API_BASE}/finance/quick-entry`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          kind,
          category: resolvedCat,
          method: resolvedMethod,
          amount,
          description,
        }),
      });
      if (res.ok) {
        onNotice(`Posted ${kind.toLowerCase()} entry: ${resolvedCat} (৳${Number(amount).toLocaleString()}).`);
        setAmount('');
        setDescription('');
        setCustomCategory('');
        await loadJournals();
      } else {
        const d = await res.json().catch(() => null);
        onError(d?.message ?? 'Failed to post ledger entry.');
      }
    } finally {
      setSaving(false);
    }
  };

  let totalIncome = 0;
  let totalExpense = 0;
  for (const j of journals) {
    for (const l of j.lines ?? []) {
      if (l.account?.type === 'REVENUE') totalIncome += Number(l.credit || 0);
      if (l.account?.type === 'EXPENSE') totalExpense += Number(l.debit || 0);
    }
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Recorded Ledger Income
          </div>
          <div className="mt-1 text-2xl font-extrabold tabular-nums text-emerald-600">
            ৳{totalIncome.toLocaleString()}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Recorded Office Expenses
          </div>
          <div className="mt-1 text-2xl font-extrabold tabular-nums text-rose-600">
            ৳{totalExpense.toLocaleString()}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Net Ledger Balance
          </div>
          <div className="mt-1 text-2xl font-extrabold tabular-nums text-slate-900">
            ৳{(totalIncome - totalExpense).toLocaleString()}
          </div>
        </div>
      </div>

      <form
        onSubmit={submitQuickEntry}
        className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm text-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Lock className="h-4 w-4 text-[#E2136E]" />
            Record Daily Income / Expense (আয়-ব্যয় • Auto Double-Entry)
          </div>
          <div className="flex rounded-xl border border-slate-200 bg-slate-50 p-0.5">
            {(['EXPENSE', 'INCOME'] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => {
                  setKind(k);
                  setCategory(k === 'EXPENSE' ? 'Office Rent' : 'Consultancy Fee');
                }}
                className={`rounded-lg px-3 py-1 text-xs font-bold transition ${
                  kind === k
                    ? k === 'EXPENSE'
                      ? 'bg-rose-600 text-white'
                      : 'bg-emerald-600 text-white'
                    : 'text-slate-600'
                }`}
              >
                {k === 'EXPENSE' ? 'Expense (ব্যয়)' : 'Income (আয়)'}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="h-9 rounded-xl border border-slate-200 bg-slate-50 px-3"
          >
            {presets.map((p) => (
              <option key={p} value={p}>
                {p === 'CUSTOM' ? '+ Custom Category...' : p}
              </option>
            ))}
          </select>

          {category === 'CUSTOM' && (
            <input
              required
              value={customCategory}
              onChange={(e) => setCustomCategory(e.target.value)}
              placeholder="Enter custom category name..."
              className="h-9 rounded-xl border border-[#E2136E]/50 bg-white px-3"
            />
          )}

          <select
            value={method}
            onChange={(e) => setMethod(e.target.value)}
            className="h-9 rounded-xl border border-slate-200 bg-slate-50 px-3"
          >
            <option value="CASH">Cash</option>
            <option value="BKASH">bKash</option>
            <option value="NAGAD">Nagad</option>
            <option value="BANK">Bank Account</option>
            <option value="CUSTOM">+ Custom Method...</option>
          </select>

          {method === 'CUSTOM' && (
            <input
              required
              value={customMethod}
              onChange={(e) => setCustomMethod(e.target.value)}
              placeholder="Custom payment method..."
              className="h-9 rounded-xl border border-[#E2136E]/50 bg-white px-3"
            />
          )}

          <input
            type="number"
            min="1"
            required
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="Amount (৳)"
            className="h-9 rounded-xl border border-slate-200 bg-slate-50 px-3 font-bold"
          />

          <input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Note / Reference (optional)"
            className="h-9 rounded-xl border border-slate-200 bg-slate-50 px-3"
          />
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#E2136E] px-5 font-semibold text-white hover:bg-[#c8105f] disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" />
            {saving ? 'Posting...' : `Post ${kind === 'EXPENSE' ? 'Expense' : 'Income'} Entry`}
          </button>
        </div>
      </form>

      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
            <tr>
              <th className="px-4 py-3 font-semibold">Entry #</th>
              <th className="px-4 py-3 font-semibold">Date</th>
              <th className="px-4 py-3 font-semibold">Description</th>
              <th className="px-4 py-3 font-semibold">Debit / Credit Lines</th>
              <th className="px-4 py-3 font-semibold">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {journals.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                  No ledger entries yet. Record your first daily income or expense above.
                </td>
              </tr>
            ) : (
              journals.map((j) => (
                <tr key={j.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-bold tabular-nums text-[#E2136E]">
                    {j.entryNumber}
                  </td>
                  <td className="px-4 py-3 tabular-nums text-slate-600">
                    {new Date(j.entryDate).toLocaleDateString()}
                  </td>
                  <td className="px-4 py-3 font-medium text-slate-900">
                    {j.description}
                  </td>
                  <td className="px-4 py-3 text-[11px] text-slate-600">
                    {(j.lines ?? []).map((l) => (
                      <div key={l.id} className="tabular-nums">
                        {l.account?.name ?? 'Account'}:{' '}
                        {Number(l.debit) > 0
                          ? `Dr ৳${Number(l.debit).toLocaleString()}`
                          : `Cr ৳${Number(l.credit).toLocaleString()}`}
                      </div>
                    ))}
                  </td>
                  <td className="px-4 py-3">
                    <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                      {j.status}
                    </span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

interface PayrollRunRow {
  id: string;
  periodMonth: string;
  status: string;
  totalNetPay: string;
  items: Array<{
    id: string;
    basicSalary: string;
    performanceAllowance: string;
    advanceDeduction: string;
    netPayable: string;
    employee?: { fullName: string; employeeCode: string; position?: string | null } | null;
  }>;
}

export function PayrollGeneratorPanel({
  onNotice,
  onError,
}: {
  onNotice: (m: string) => void;
  onError: (m: string) => void;
}) {
  const [runs, setRuns] = useState<PayrollRunRow[]>([]);
  const [periodMonth, setPeriodMonth] = useState(new Date().toISOString().slice(0, 7));
  const [customBonusTitle, setCustomBonusTitle] = useState('');
  const [customBonus, setCustomBonus] = useState('0');
  const [customDeductionTitle, setCustomDeductionTitle] = useState('');
  const [customDeduction, setCustomDeduction] = useState('0');
  const [autoApprove, setAutoApprove] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [printSlipItem, setPrintSlipItem] = useState<{
    periodMonth: string;
    runStatus: string;
    item: PayrollRunRow['items'][number];
  } | null>(null);

  const loadRuns = useCallback(async () => {
    const res = await fetch(`${API_BASE}/finance/payroll`, {
      credentials: 'include',
    });
    if (res.ok) setRuns(await res.json());
  }, []);

  useEffect(() => {
    loadRuns();
  }, [loadRuns]);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setGenerating(true);
    try {
      const res = await fetch(`${API_BASE}/finance/payroll/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          periodMonth,
          customBonusTitle: customBonusTitle.trim() || undefined,
          customBonus,
          customDeductionTitle: customDeductionTitle.trim() || undefined,
          customDeduction,
          autoApprove,
        }),
      });
      if (res.ok) {
        onNotice(`Generated payroll sheet for ${periodMonth}.`);
        await loadRuns();
      } else {
        const d = await res.json().catch(() => null);
        onError(d?.message ?? 'Failed to generate payroll.');
      }
    } finally {
      setGenerating(false);
    }
  };

  const approveRun = async (id: string) => {
    const res = await fetch(`${API_BASE}/finance/payroll/${id}/approve`, {
      method: 'PATCH',
      credentials: 'include',
    });
    if (res.ok) {
      onNotice('Payroll run approved.');
      await loadRuns();
    }
  };

  return (
    <div className="space-y-5">
      <form
        onSubmit={handleGenerate}
        className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm text-xs"
      >
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <Users className="h-4 w-4 text-[#E2136E]" />
          Generate Monthly Payroll Sheet (with Custom Bonus / Deduction)
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-5">
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-600">
              Payroll Month
            </label>
            <input
              type="month"
              value={periodMonth}
              onChange={(e) => setPeriodMonth(e.target.value)}
              className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-600">
              Custom Bonus Title
            </label>
            <input
              value={customBonusTitle}
              onChange={(e) => setCustomBonusTitle(e.target.value)}
              placeholder="e.g. Eid / KPI Bonus"
              className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-600">
              Bonus per Staff (৳)
            </label>
            <input
              type="number"
              min="0"
              value={customBonus}
              onChange={(e) => setCustomBonus(e.target.value)}
              className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-600">
              Custom Deduction Title
            </label>
            <input
              value={customDeductionTitle}
              onChange={(e) => setCustomDeductionTitle(e.target.value)}
              placeholder="e.g. Late / Advance"
              className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-600">
              Deduction (৳)
            </label>
            <input
              type="number"
              min="0"
              value={customDeduction}
              onChange={(e) => setCustomDeduction(e.target.value)}
              className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="inline-flex items-center gap-2 font-semibold text-slate-700">
            <input
              type="checkbox"
              checked={autoApprove}
              onChange={(e) => setAutoApprove(e.target.checked)}
              className="accent-[#E2136E]"
            />
            Approve payroll immediately
          </label>
          <button
            type="submit"
            disabled={generating}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#E2136E] px-5 font-semibold text-white hover:bg-[#c8105f] disabled:opacity-50"
          >
            <Wallet className="h-3.5 w-3.5" />
            {generating ? 'Generating...' : 'Generate Payroll Sheet'}
          </button>
        </div>
      </form>

      {runs.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-400">
          No payroll runs generated yet. Select a month above and click Generate Payroll Sheet.
        </div>
      ) : (
        runs.map((run) => (
          <div
            key={run.id}
            className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/70 px-5 py-3.5">
              <div className="flex items-center gap-3">
                <span className="text-sm font-extrabold text-slate-900">
                  Month: {run.periodMonth}
                </span>
                <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                  {run.status}
                </span>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-xs font-bold tabular-nums text-slate-900">
                  Total Net Payable: ৳{Number(run.totalNetPay).toLocaleString()} ({run.items.length}{' '}
                  staff)
                </span>
                {run.status === 'DRAFT' && (
                  <button
                    type="button"
                    onClick={() => approveRun(run.id)}
                    className="rounded-lg bg-emerald-600 px-3 py-1 text-xs font-semibold text-white"
                  >
                    Approve
                  </button>
                )}
              </div>
            </div>
            <div className="max-h-64 overflow-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-100 text-slate-500">
                  <tr>
                    <th className="px-4 py-2 font-semibold">Employee</th>
                    <th className="px-4 py-2 text-right font-semibold">Basic</th>
                    <th className="px-4 py-2 text-right font-semibold">Allowances &amp; Bonus</th>
                    <th className="px-4 py-2 text-right font-semibold">Deduction</th>
                    <th className="px-4 py-2 text-right font-semibold">Net Payable</th>
                    <th className="px-4 py-2 text-right font-semibold">Slip PDF</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {run.items.slice(0, 20).map((it) => (
                    <tr key={it.id}>
                      <td className="px-4 py-2 font-semibold text-slate-900">
                        {it.employee?.fullName ?? 'Employee'}{' '}
                        <span className="text-[10.5px] text-slate-400">
                          ({it.employee?.employeeCode})
                        </span>
                      </td>
                      <td className="px-4 py-2 text-right tabular-nums">
                        ৳{Number(it.basicSalary).toLocaleString()}
                      </td>
                      <td className="px-4 py-2 text-right tabular-nums text-emerald-700">
                        +৳{Number(it.performanceAllowance).toLocaleString()}
                      </td>
                      <td className="px-4 py-2 text-right tabular-nums text-rose-600">
                        -৳{Number(it.advanceDeduction).toLocaleString()}
                      </td>
                      <td className="px-4 py-2 text-right font-bold tabular-nums text-slate-900">
                        ৳{Number(it.netPayable).toLocaleString()}
                      </td>
                      <td className="px-4 py-2 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            setPrintSlipItem({
                              periodMonth: run.periodMonth,
                              runStatus: run.status,
                              item: it,
                            })
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:border-[#E2136E] hover:text-[#E2136E]"
                        >
                          <Printer className="h-3 w-3" /> Salary Slip
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ))
      )}

      {printSlipItem && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 p-4 print:static print:bg-white print:p-0">
          <div className="mx-auto max-w-2xl rounded-2xl border border-slate-200 bg-white p-8 shadow-2xl print:border-0 print:shadow-none text-xs">
            <div className="mb-4 flex items-center justify-between border-b border-slate-200 pb-4">
              <div>
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#E2136E]">
                  Fly Foreign International • Official Employee Salary Slip
                </div>
                <h2 className="text-lg font-extrabold text-slate-900">
                  {printSlipItem.item.employee?.fullName ?? 'Employee'} (
                  {printSlipItem.item.employee?.employeeCode})
                </h2>
                <div className="text-[11px] text-slate-500">
                  Period: {printSlipItem.periodMonth} • Run Status: {printSlipItem.runStatus}
                </div>
              </div>
              <div className="text-right font-mono text-[11px] text-slate-500">
                Issued: {new Date().toLocaleDateString('en-GB')}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div>
                Basic Salary: <strong>৳{Number(printSlipItem.item.basicSalary).toLocaleString()}</strong>
              </div>
              <div>
                Allowances &amp; Bonus:{' '}
                <strong className="text-emerald-700">
                  +৳{Number(printSlipItem.item.performanceAllowance).toLocaleString()}
                </strong>
              </div>
              <div>
                Deductions:{' '}
                <strong className="text-rose-600">
                  -৳{Number(printSlipItem.item.advanceDeduction).toLocaleString()}
                </strong>
              </div>
              <div>
                Net Payable:{' '}
                <strong className="text-base text-[#E2136E]">
                  ৳{Number(printSlipItem.item.netPayable).toLocaleString()}
                </strong>
              </div>
            </div>

            <div className="mt-10 grid grid-cols-2 gap-10 pt-4 text-center">
              <div className="border-t border-slate-400 pt-1.5 font-bold">
                CEO — Fly Foreign (Authorized Signature)
              </div>
              <div className="border-t border-slate-400 pt-1.5 font-bold">
                {printSlipItem.item.employee?.fullName ?? 'Employee'} (Employee Signature)
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-2 print:hidden">
              <button
                type="button"
                onClick={() => setPrintSlipItem(null)}
                className="h-9 rounded-xl border border-slate-200 px-4 font-semibold"
              >
                Close
              </button>
              <button
                type="button"
                onClick={async () => {
                  await fetch(`${API_BASE}/finance/print-log`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    credentials: 'include',
                    body: JSON.stringify({
                      entityType: 'PayrollSlip',
                      entityId: printSlipItem.item.id,
                      documentNumber: `${printSlipItem.periodMonth}-${printSlipItem.item.employee?.employeeCode ?? 'EMP'}`,
                      copyLabel: 'SALARY_SLIP_PDF',
                    }),
                  }).catch(() => {});
                  window.print();
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#E2136E] px-4 font-semibold text-white"
              >
                <Printer className="h-3.5 w-3.5" /> Print / Save Salary Slip PDF
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

interface CommissionRow {
  id: string;
  baseAmount: string;
  commissionAmt: string;
  status: string;
  createdAt: string;
  employee?: { id: string; fullName: string; employeeCode: string } | null;
  serviceCase?: { caseCode: string; category: string; destination?: string | null } | null;
}

export function CommissionEnginePanel({
  onNotice,
  onError,
}: {
  onNotice: (m: string) => void;
  onError: (m: string) => void;
}) {
  const [commissions, setCommissions] = useState<CommissionRow[]>([]);
  const [printOpen, setPrintOpen] = useState(false);

  const loadCommissions = useCallback(async () => {
    const res = await fetch(`${API_BASE}/finance/commissions`, {
      credentials: 'include',
    });
    if (res.ok) setCommissions(await res.json());
  }, []);

  useEffect(() => {
    loadCommissions();
  }, [loadCommissions]);

  const settleOne = async (c: CommissionRow) => {
    const res = await fetch(`${API_BASE}/finance/commissions/${c.id}/settle`, {
      method: 'PATCH',
      credentials: 'include',
    });
    if (res.ok) {
      onNotice(
        `Settled ৳${Number(c.commissionAmt).toLocaleString()} commission for ${c.employee?.fullName ?? 'Employee'}.`,
      );
      await loadCommissions();
    } else {
      onError('Could not settle commission.');
    }
  };

  const unpaidTotal = commissions
    .filter((c) => c.status === 'APPROVED' || c.status === 'PENDING')
    .reduce((s, c) => s + Number(c.commissionAmt), 0);
  const settledTotal = commissions
    .filter((c) => c.status === 'SETTLED')
    .reduce((s, c) => s + Number(c.commissionAmt), 0);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Total Earned Commissions
          </div>
          <div className="mt-1 text-2xl font-extrabold tabular-nums text-slate-900">
            ৳{(unpaidTotal + settledTotal).toLocaleString()}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Available (Unpaid Wallet)
          </div>
          <div className="mt-1 text-2xl font-extrabold tabular-nums text-[#E2136E]">
            ৳{unpaidTotal.toLocaleString()}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Settled (Paid Out)
          </div>
          <div className="mt-1 text-2xl font-extrabold tabular-nums text-emerald-600">
            ৳{settledTotal.toLocaleString()}
          </div>
        </div>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5 text-sm font-bold text-slate-900">
          <span className="flex items-center gap-2">
            <BadgePercent className="h-4 w-4 text-[#E2136E]" />
            Employee Commissions &amp; Instant Payout Settlement ({commissions.length})
          </span>
          <button
            type="button"
            onClick={() => setPrintOpen(true)}
            className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:border-[#E2136E] hover:text-[#E2136E]"
          >
            <Printer className="h-3.5 w-3.5" /> Print Commission Statement
          </button>
        </div>
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
            <tr>
              <th className="px-4 py-3 font-semibold">Employee</th>
              <th className="px-4 py-3 font-semibold">Service File</th>
              <th className="px-4 py-3 text-right font-semibold">Base Amount</th>
              <th className="px-4 py-3 text-right font-semibold">Commission</th>
              <th className="px-4 py-3 font-semibold">Status</th>
              <th className="px-4 py-3 text-right font-semibold">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {commissions.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                  No commissions recorded yet. Add a custom commission on any customer or service file.
                </td>
              </tr>
            ) : (
              commissions.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-semibold text-slate-900">
                    {c.employee?.fullName ?? 'Employee'}{' '}
                    <span className="text-[10.5px] text-slate-400">
                      ({c.employee?.employeeCode})
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span className="font-bold tabular-nums text-[#E2136E]">
                      {c.serviceCase?.caseCode ?? '—'}
                    </span>{' '}
                    <span className="text-slate-500">
                      • {c.serviceCase?.category?.replace(/_/g, ' ')}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums text-slate-600">
                    ৳{Number(c.baseAmount).toLocaleString()}
                  </td>
                  <td className="px-4 py-3 text-right font-extrabold tabular-nums text-emerald-700">
                    ৳{Number(c.commissionAmt).toLocaleString()}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        c.status === 'SETTLED'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-pink-50 text-[#E2136E]'
                      }`}
                    >
                      {c.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    {c.status === 'SETTLED' ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Paid Out
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => settleOne(c)}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#E2136E] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#c8105f]"
                      >
                        <Coins className="h-3 w-3" /> Settle / Pay Out
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {printOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 p-4 print:static print:bg-white print:p-0">
          <div className="mx-auto max-w-3xl rounded-2xl bg-white p-6 shadow-2xl print:p-0 print:shadow-none text-xs">
            <div className="mb-4 flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#E2136E]">
                  Fly Foreign International • Employee Commission Ledger Statement
                </div>
                <h3 className="text-lg font-extrabold text-slate-900">
                  Earned: ৳{(unpaidTotal + settledTotal).toLocaleString()} • Settled: ৳
                  {settledTotal.toLocaleString()} • Due: ৳{unpaidTotal.toLocaleString()}
                </h3>
              </div>
              <span className="font-mono text-[11px] text-slate-500">
                {new Date().toLocaleDateString('en-GB')}
              </span>
            </div>
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50">
                <tr>
                  <th className="px-3 py-2">Employee</th>
                  <th className="px-3 py-2">Service Case</th>
                  <th className="px-3 py-2 text-right">Commission</th>
                  <th className="px-3 py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {commissions.map((c) => (
                  <tr key={c.id}>
                    <td className="px-3 py-2 font-semibold">{c.employee?.fullName ?? 'Staff'}</td>
                    <td className="px-3 py-2">{c.serviceCase?.caseCode ?? '—'}</td>
                    <td className="px-3 py-2 text-right font-bold">
                      ৳{Number(c.commissionAmt).toLocaleString()}
                    </td>
                    <td className="px-3 py-2">{c.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="mt-5 flex justify-end gap-2 print:hidden">
              <button
                type="button"
                onClick={() => setPrintOpen(false)}
                className="h-9 rounded-xl border border-slate-200 px-4 font-semibold"
              >
                Close
              </button>
              <button
                type="button"
                onClick={async () => {
                  await fetch(`${API_BASE}/finance/print-log`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    credentials: 'include',
                    body: JSON.stringify({
                      entityType: 'CommissionStatement',
                      documentNumber: `COMM-STMT-${new Date().toISOString().slice(0, 10)}`,
                      copyLabel: 'COMMISSION_STATEMENT_PDF',
                    }),
                  }).catch(() => {});
                  window.print();
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#E2136E] px-4 font-semibold text-white"
              >
                <Printer className="h-3.5 w-3.5" /> Print / Save PDF
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

interface StatementsPayload {
  profitAndLoss: {
    totalSalesRevenue: number;
    glOtherIncome: number;
    totalSupplierCost: number;
    grossProfit: number;
    glOperatingExpenses: number;
    totalCommissions: number;
    totalRefunds: number;
    netProfit: number;
  };
  cashAndBank: {
    cashCollection: number;
    bankCollection: number;
    mobileBankingCollection: number;
    cardCollection: number;
    dailyCollections: number;
    totalInvoiced: number;
    totalCollected: number;
    outstandingReceivables: number;
  };
  branchReports: Array<{
    branchId: string;
    branchCode: string;
    branchName: string;
    city: string;
    caseCount: number;
    revenue: number;
    supplierCost: number;
    grossProfit: number;
    collected: number;
    outstandingDue: number;
    commissions: number;
    refunds: number;
    netBranchContribution: number;
  }>;
}

export function FinancialStatementsPanel() {
  const [data, setData] = useState<StatementsPayload | null>(null);
  const [creditNotes, setCreditNotes] = useState<
    Array<{
      id: string;
      creditNoteNumber: string;
      kind: string;
      method: string;
      amount: string;
      reason: string;
      createdAt: string;
    }>
  >([]);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const loadStatements = useCallback(async () => {
    const params = new URLSearchParams();
    if (dateFrom) params.set('dateFrom', dateFrom);
    if (dateTo) params.set('dateTo', dateTo);
    const [stRes, cnRes] = await Promise.all([
      fetch(`${API_BASE}/finance/statements?${params.toString()}`, {
        credentials: 'include',
      }),
      fetch(`${API_BASE}/finance/credit-notes`, { credentials: 'include' }),
    ]);
    if (stRes.ok) setData(await stRes.json());
    if (cnRes.ok) setCreditNotes(await cnRes.json());
  }, [dateFrom, dateTo]);

  useEffect(() => {
    loadStatements();
  }, [loadStatements]);

  const pl = data?.profitAndLoss;
  const cb = data?.cashAndBank;

  return (
    <div className="space-y-5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
          <FileSpreadsheet className="h-4 w-4 text-[#E2136E]" />
          Profit &amp; Loss, Daily Cash vs Bank &amp; Branch-Wise Financial Reports
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex h-8 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50/70 px-2.5 text-[11px] font-semibold text-slate-500">
            <span>From</span>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="bg-transparent text-xs font-medium text-slate-700 outline-none"
            />
          </label>
          <label className="flex h-8 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50/70 px-2.5 text-[11px] font-semibold text-slate-500">
            <span>To</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="bg-transparent text-xs font-medium text-slate-700 outline-none"
            />
          </label>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 font-semibold text-slate-800 shadow-2xs transition hover:border-[#E2136E] hover:text-[#E2136E]"
          >
            <Printer className="h-3.5 w-3.5" /> Print Report
          </button>
        </div>
      </div>

      {pl && cb && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-2">
            <h3 className="text-sm font-extrabold text-slate-900 mb-3">
              Income Statement (Profit &amp; Loss)
            </h3>
            <div className="flex justify-between">
              <span className="text-slate-600">Service Sales Revenue</span>
              <strong className="tabular-nums">৳{pl.totalSalesRevenue.toLocaleString()}</strong>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">GL Other Income</span>
              <strong className="tabular-nums text-emerald-700">+৳{pl.glOtherIncome.toLocaleString()}</strong>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">Supplier Costs</span>
              <strong className="tabular-nums text-rose-600">-৳{pl.totalSupplierCost.toLocaleString()}</strong>
            </div>
            <div className="flex justify-between border-t border-slate-100 pt-2">
              <span className="font-bold text-slate-900">Gross Profit</span>
              <strong className="tabular-nums">৳{pl.grossProfit.toLocaleString()}</strong>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">Operating Expenses (GL)</span>
              <strong className="tabular-nums text-rose-600">-৳{pl.glOperatingExpenses.toLocaleString()}</strong>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">Employee Commissions</span>
              <strong className="tabular-nums text-rose-600">-৳{pl.totalCommissions.toLocaleString()}</strong>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">Refunds &amp; Credit Notes Issued</span>
              <strong className="tabular-nums text-amber-700">
                {pl.totalRefunds > 0 ? `-৳${pl.totalRefunds.toLocaleString()}` : '৳0'}
              </strong>
            </div>
            <div className="flex justify-between border-t border-slate-200 pt-2 text-sm">
              <span className="font-extrabold text-slate-900">Net Profit</span>
              <strong className="tabular-nums text-[#E2136E]">৳{pl.netProfit.toLocaleString()}</strong>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-2">
            <h3 className="text-sm font-extrabold text-slate-900 mb-3">
              Daily Cash Summary &amp; Channel Balances
            </h3>
            <div className="flex justify-between rounded-xl bg-emerald-50/70 px-3 py-2">
              <span className="font-bold text-emerald-800">Today Confirmed Collections</span>
              <strong className="tabular-nums text-emerald-900">৳{cb.dailyCollections.toLocaleString()}</strong>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">Cash Account Collections</span>
              <strong className="tabular-nums">৳{cb.cashCollection.toLocaleString()}</strong>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">Bank Transfer Collections</span>
              <strong className="tabular-nums">৳{cb.bankCollection.toLocaleString()}</strong>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">Mobile Banking (bKash / Nagad)</span>
              <strong className="tabular-nums">৳{cb.mobileBankingCollection.toLocaleString()}</strong>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">Card Collections</span>
              <strong className="tabular-nums">৳{cb.cardCollection.toLocaleString()}</strong>
            </div>
            <div className="flex justify-between border-t border-slate-200 pt-2 text-sm">
              <span className="font-extrabold text-slate-900">Total Outstanding Receivables</span>
              <strong className="tabular-nums text-rose-600">৳{cb.outstandingReceivables.toLocaleString()}</strong>
            </div>
          </div>
        </div>
      )}

      {/* Branch-Wise P&L Table */}
      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-3.5 text-sm font-bold text-slate-900">
          <Building2 className="h-4 w-4 text-[#E2136E]" />
          Branch-Wise Financial Performance ({data?.branchReports.length ?? 0})
        </div>
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
            <tr>
              <th className="px-4 py-3 font-semibold">Branch</th>
              <th className="px-4 py-3 text-right font-semibold">Files</th>
              <th className="px-4 py-3 text-right font-semibold">Revenue</th>
              <th className="px-4 py-3 text-right font-semibold">Gross Profit</th>
              <th className="px-4 py-3 text-right font-semibold">Collected</th>
              <th className="px-4 py-3 text-right font-semibold">Due</th>
              <th className="px-4 py-3 text-right font-semibold">Net Contribution</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {(data?.branchReports ?? []).map((b) => (
              <tr key={b.branchId}>
                <td className="px-4 py-3 font-bold text-slate-900">
                  {b.branchName} <span className="text-[10.5px] font-normal text-slate-400">({b.city})</span>
                </td>
                <td className="px-4 py-3 text-right tabular-nums">{b.caseCount}</td>
                <td className="px-4 py-3 text-right tabular-nums">৳{b.revenue.toLocaleString()}</td>
                <td className="px-4 py-3 text-right tabular-nums text-emerald-700">৳{b.grossProfit.toLocaleString()}</td>
                <td className="px-4 py-3 text-right tabular-nums">৳{b.collected.toLocaleString()}</td>
                <td className="px-4 py-3 text-right tabular-nums text-rose-600">৳{b.outstandingDue.toLocaleString()}</td>
                <td className="px-4 py-3 text-right font-extrabold tabular-nums text-[#E2136E]">
                  ৳{b.netBranchContribution.toLocaleString()}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Credit Notes & Refunds */}
      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-3.5 text-sm font-bold text-slate-900">
          <RotateCcw className="h-4 w-4 text-[#E2136E]" />
          Refunds &amp; Credit Notes Register ({creditNotes.length})
        </div>
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
            <tr>
              <th className="px-4 py-2.5 font-semibold">Credit Note #</th>
              <th className="px-4 py-2.5 font-semibold">Kind / Method</th>
              <th className="px-4 py-2.5 font-semibold">Reason</th>
              <th className="px-4 py-2.5 text-right font-semibold">Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {creditNotes.map((cn) => (
              <tr key={cn.id}>
                <td className="px-4 py-2.5 font-mono font-bold text-[#E2136E]">{cn.creditNoteNumber}</td>
                <td className="px-4 py-2.5">{cn.kind} • {cn.method}</td>
                <td className="px-4 py-2.5 text-slate-600">{cn.reason}</td>
                <td className="px-4 py-2.5 text-right font-bold text-rose-600 tabular-nums">
                  ৳{Number(cn.amount).toLocaleString()}
                </td>
              </tr>
            ))}
            {creditNotes.length === 0 && (
              <tr>
                <td colSpan={4} className="px-4 py-6 text-center text-slate-400">
                  No refunds or credit notes issued yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
