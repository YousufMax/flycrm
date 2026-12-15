'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BadgePercent,
  Building2,
  Calendar,
  CheckCircle2,
  Coins,
  FileSpreadsheet,
  Lock,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Settings2,
  Trash2,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  CorporatePayslipModal,
  type CorporatePayslipData,
} from '@/components/finance/CorporatePayslipModal';
import { PermissionAction } from '@fly-foreign/shared';
import { usePermissions } from '@/lib/permissions';
import { InteractiveDonutCard } from '@/components/ui/interactive-donut-card';

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

function formatLedgerBdt(val: number): string {
  const abs = Math.abs(Math.round(val)).toLocaleString();
  return val < 0 ? `-৳${abs}` : `৳${abs}`;
}

function cleanLedgerDescription(desc: string | null | undefined): string {
  return String(desc || '').replace(/^\[undefined\]\s*/i, '').trim() || 'Ledger Entry';
}

function humanizeStatusLabel(raw: string | null | undefined): string {
  const v = String(raw || '').trim();
  if (!v) return '—';
  return v
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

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
  readOnly = false,
}: {
  onNotice: (m: string) => void;
  onError: (m: string) => void;
  readOnly?: boolean;
}) {
  const [journals, setJournals] = useState<JournalRow[]>([]);
  const [invoiceCollected, setInvoiceCollected] = useState(0);
  const [branches, setBranches] = useState<Array<{ id: string; code: string; name: string; isActive?: boolean }>>([]);
  const [selectedBranchId, setSelectedBranchId] = useState('');
  const [expenseCategories, setExpenseCategories] = useState<string[]>([
    'Office Rent',
    'Electricity & Internet',
    'Staff Salary & Bonus',
    'Marketing & Ads',
    'Embassy / Vendor Payment',
    'Office Supplies & Printing',
    'Staff Refreshment',
    'Transport & Courier',
    'Maintenance & Repairs',
    'Software & Server',
  ]);
  const [incomeCategories, setIncomeCategories] = useState<string[]>([
    'Consultancy Fee',
    'Document Attestation',
    'Express Processing Fee',
    'Commission Received',
    'Service Charge',
  ]);
  const [kind, setKind] = useState<'EXPENSE' | 'INCOME'>('EXPENSE');
  const [category, setCategory] = useState('Office Rent');
  const [customCategory, setCustomCategory] = useState('');
  const [saveCustomCat, setSaveCustomCat] = useState(true);
  const [method, setMethod] = useState('CASH');
  const [customMethod, setCustomMethod] = useState('');
  const [amount, setAmount] = useState('');
  const [entryDate, setEntryDate] = useState(() =>
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(new Date()),
  );
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);

  // Category Manager & Filters
  const [manageOpen, setManageOpen] = useState(false);
  const [newCatInput, setNewCatInput] = useState('');
  const [ledgerSearch, setLedgerSearch] = useState('');
  const [ledgerKindFilter, setLedgerKindFilter] = useState<'ALL' | 'EXPENSE' | 'INCOME'>('ALL');
  const [ledgerBranchFilter, setLedgerBranchFilter] = useState('ALL');

  const { ctx, loading: permsLoading, canAny } = usePermissions();
  const canViewStatements =
    !permsLoading &&
    Boolean(ctx) &&
    (ctx!.isOwnership || canAny(['finance', 'accounting', 'reports'], PermissionAction.VIEW));

  const loadData = useCallback(async () => {
    if (permsLoading || !ctx) return;
    const [jRes, catRes, brRes, stRes] = await Promise.all([
      fetch(`${API_BASE}/finance/journals`, { credentials: 'include' }),
      fetch(`${API_BASE}/finance/ledger-categories`, { credentials: 'include' }),
      fetch(`${API_BASE}/organization/branches`, { credentials: 'include' }),
      canViewStatements
        ? fetch(`${API_BASE}/finance/statements`, { credentials: 'include' })
        : Promise.resolve(null),
    ]);
    if (jRes.ok) setJournals(await jRes.json());
    if (stRes && stRes.ok) {
      const st = await stRes.json();
      setInvoiceCollected(Number(st?.cashAndBank?.totalCollected ?? 0));
    }
    if (catRes.ok) {
      const c = await catRes.json();
      if (Array.isArray(c.expenseCategories) && c.expenseCategories.length > 0) {
        setExpenseCategories(c.expenseCategories);
      }
      if (Array.isArray(c.incomeCategories) && c.incomeCategories.length > 0) {
        setIncomeCategories(c.incomeCategories);
      }
    }
    if (brRes.ok) {
      const list = await brRes.json();
      const active = Array.isArray(list)
        ? list.filter((b: { isActive?: boolean }) => b.isActive !== false)
        : [];
      setBranches(active);
      if (active.length > 0) setSelectedBranchId((prev) => prev || active[0].id);
    }
  }, [permsLoading, ctx, canViewStatements]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const activeCategoryList = kind === 'EXPENSE' ? expenseCategories : incomeCategories;

  const persistCategories = async (nextExpense: string[], nextIncome: string[], msg: string) => {
    const res = await fetch(`${API_BASE}/finance/ledger-categories`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        expenseCategories: nextExpense,
        incomeCategories: nextIncome,
      }),
    });
    if (res.ok) {
      const saved = await res.json();
      setExpenseCategories(saved.expenseCategories);
      setIncomeCategories(saved.incomeCategories);
      onNotice(msg);
    } else {
      onError('Failed to save custom categories.');
    }
  };

  const handleAddPermanentCategory = async () => {
    const clean = newCatInput.trim();
    if (clean.length < 2) return;
    if (kind === 'EXPENSE') {
      if (expenseCategories.includes(clean)) {
        onError(`"${clean}" already exists.`);
        return;
      }
      await persistCategories([...expenseCategories, clean], incomeCategories, `Added "${clean}" to Expense categories.`);
      setCategory(clean);
    } else {
      if (incomeCategories.includes(clean)) {
        onError(`"${clean}" already exists.`);
        return;
      }
      await persistCategories(expenseCategories, [...incomeCategories, clean], `Added "${clean}" to Income categories.`);
      setCategory(clean);
    }
    setNewCatInput('');
  };

  const handleRemovePermanentCategory = async (name: string) => {
    if (kind === 'EXPENSE') {
      const next = expenseCategories.filter((x) => x !== name);
      if (next.length === 0) return;
      await persistCategories(next, incomeCategories, `Removed "${name}" from Expense categories.`);
      if (category === name) setCategory(next[0]);
    } else {
      const next = incomeCategories.filter((x) => x !== name);
      if (next.length === 0) return;
      await persistCategories(expenseCategories, next, `Removed "${name}" from Income categories.`);
      if (category === name) setCategory(next[0]);
    }
  };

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
    if (category === 'CUSTOM' && !customCategory.trim()) {
      onError('Please type your custom expense/income category name.');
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
          entryDate,
          description,
          branchId: selectedBranchId || undefined,
          saveCustomCategory: category === 'CUSTOM' && saveCustomCat,
        }),
      });
      if (res.ok) {
        onNotice(
          `Posted ${kind.toLowerCase()} entry: ${resolvedCat} (৳${Number(amount).toLocaleString()}).`,
        );
        setAmount('');
        setDescription('');
        if (category === 'CUSTOM' && saveCustomCat) {
          setCategory(resolvedCat);
        }
        setCustomCategory('');
        await loadData();
      } else {
        const d = await res.json().catch(() => null);
        onError(d?.message ?? 'Failed to post ledger entry.');
      }
    } finally {
      setSaving(false);
    }
  };

  const {
    totalIncome,
    totalExpense,
    officeExpense,
    salaryExpense,
    refundExpense,
    expenseBreakdown,
  } = useMemo(() => {
    let inc = 0;
    let exp = 0;
    let sal = 0;
    let ref = 0;
    const byCat = new Map<string, number>();
    for (const j of journals) {
      for (const l of j.lines ?? []) {
        if (l.account?.type === 'REVENUE') {
          inc += Number(l.credit || 0) - Number(l.debit || 0);
        }
        if (l.account?.type === 'EXPENSE') {
          const val = Number(l.debit || 0) - Number(l.credit || 0);
          exp += val;
          const code = l.account?.code || '';
          if (code === '4900-REFUNDS') ref += val;
          else if (code === '5000-SALARY') sal += val;
          const label = l.account?.name || 'Other Expense';
          byCat.set(label, (byCat.get(label) ?? 0) + val);
        }
      }
    }
    const off = Math.max(0, exp - sal - ref);
    const palette = ['#E2136E', '#2563eb', '#f59e0b', '#10b981', '#8b5cf6', '#06b6d4', '#64748b'];
    const breakdown = Array.from(byCat.entries())
      .filter(([, value]) => value > 0)
      .map(([label, value], i) => ({
        label,
        value,
        color: palette[i % palette.length],
      }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 7);
    return {
      totalIncome: inc,
      totalExpense: exp,
      officeExpense: off,
      salaryExpense: sal,
      refundExpense: ref,
      expenseBreakdown:
        breakdown.length > 0 ? breakdown : [{ label: 'No Expenses Yet', value: 0, color: '#94a3b8' }],
    };
  }, [journals]);

  const combinedIncome = invoiceCollected + totalIncome;
  const netCashPosition = combinedIncome - totalExpense;

  const filteredJournals = useMemo(() => {
    const q = ledgerSearch.trim().toLowerCase();
    return journals.filter((j) => {
      const desc = cleanLedgerDescription(j.description);
      const hasExpenseLine = (j.lines ?? []).some((l) => l.account?.type === 'EXPENSE');
      const hasRevenueLine = (j.lines ?? []).some((l) => l.account?.type === 'REVENUE');
      if (ledgerKindFilter === 'EXPENSE' && !hasExpenseLine && !desc.toUpperCase().includes('[EXPENSE]')) {
        return false;
      }
      if (ledgerKindFilter === 'INCOME' && !hasRevenueLine && !desc.toUpperCase().includes('[INCOME]')) {
        return false;
      }
      if (ledgerBranchFilter !== 'ALL' && !desc.includes(`[${ledgerBranchFilter}]`)) return false;
      if (!q) return true;
      return (
        j.entryNumber.toLowerCase().includes(q) ||
        desc.toLowerCase().includes(q) ||
        (j.lines ?? []).some((l) => (l.account?.name ?? '').toLowerCase().includes(q))
      );
    });
  }, [journals, ledgerSearch, ledgerKindFilter, ledgerBranchFilter]);

  const exportLedgerCsv = () => {
    const rows = [
      ['Entry #', 'Date', 'Description', 'Accounts', 'Amount (BDT)', 'Status'],
      ...filteredJournals.map((j) => {
        const debitSum = (j.lines ?? []).reduce((s, l) => s + Number(l.debit || 0), 0);
        const accounts = (j.lines ?? [])
          .map((l) => l.account?.name || l.account?.code || '')
          .filter(Boolean)
          .join(' / ');
        return [
          j.entryNumber,
          new Date(j.entryDate).toLocaleDateString('en-CA'),
          cleanLedgerDescription(j.description),
          accounts,
          String(debitSum),
          j.status,
        ];
      }),
    ];
    const csv = '\uFEFF' + rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `fly-foreign-expense-ledger-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onNotice(`Exported ${filteredJournals.length} ledger entries to CSV.`);
  };

  return (
    <div className="space-y-5">
      {/* Top KPI + Expense Breakdown Donut */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:col-span-7 lg:grid-cols-1">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Total Recorded Income (Invoices + GL)
            </div>
            <div className="mt-1 text-2xl font-extrabold tabular-nums text-emerald-600">
              ৳{combinedIncome.toLocaleString()}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              Invoice Collections: <strong>৳{invoiceCollected.toLocaleString()}</strong> • Direct GL Income:{' '}
              <strong>৳{totalIncome.toLocaleString()}</strong>
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Recorded Expenses &amp; Outflows (GL)
            </div>
            <div className="mt-1 text-2xl font-extrabold tabular-nums text-rose-600">
              ৳{totalExpense.toLocaleString()}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              Office/Custom: <strong>৳{officeExpense.toLocaleString()}</strong> • Payroll:{' '}
              <strong>৳{salaryExpense.toLocaleString()}</strong> • Refunds:{' '}
              <strong>৳{refundExpense.toLocaleString()}</strong>
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Net Cash &amp; Ledger Balance
            </div>
            <div
              className={`mt-1 text-2xl font-extrabold tabular-nums ${
                netCashPosition < 0 ? 'text-rose-600' : 'text-emerald-700'
              }`}
            >
              {formatLedgerBdt(netCashPosition)}
            </div>
          </div>
        </div>
        <div className="lg:col-span-5">
          <InteractiveDonutCard
            title="Expense Breakdown (Where Money Goes)"
            totalLabel="Total Spent"
            valuePrefix="৳"
            size={150}
            strokeWidth={18}
            data={expenseBreakdown}
          />
        </div>
      </div>

      {/* Apple-Model Quick Entry Studio (Accountants / Owners Only) */}
      {readOnly ? (
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-slate-50/90 px-4 py-3 text-xs text-slate-600">
          <span className="flex items-center gap-2 font-semibold text-slate-700">
            <Lock className="h-3.5 w-3.5 text-[#E2136E]" />
            Expense Transparency View (Read-Only) — You can view &amp; search where company funds were spent.
          </span>
        </div>
      ) : (
      <form
        onSubmit={submitQuickEntry}
        className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm text-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Lock className="h-4 w-4 text-[#E2136E]" />
            Record Daily Income / Expense (আয়-ব্যয় • Auto Double-Entry)
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setManageOpen((v) => !v)}
              className={`inline-flex h-8 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition ${
                manageOpen
                  ? 'border-[#E2136E] bg-pink-50 text-[#E2136E]'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Settings2 className="h-3.5 w-3.5" />
              Manage Categories ({activeCategoryList.length})
            </button>
            <div className="flex rounded-xl border border-slate-200 bg-slate-50 p-0.5">
              {(['EXPENSE', 'INCOME'] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => {
                    setKind(k);
                    setCategory(
                      k === 'EXPENSE'
                        ? (expenseCategories[0] ?? 'Office Rent')
                        : (incomeCategories[0] ?? 'Consultancy Fee'),
                    );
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
        </div>

        {/* Permanent Custom Category Manager Drawer */}
        {manageOpen && (
          <div className="space-y-3 rounded-xl border border-[#E2136E]/25 bg-pink-50/35 p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-slate-900">
                Permanent {kind === 'EXPENSE' ? 'Expense' : 'Income'} Categories Manager
              </span>
              <button
                type="button"
                onClick={() => setManageOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-white hover:text-slate-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={newCatInput}
                onChange={(e) => setNewCatInput(e.target.value)}
                placeholder={`New permanent ${kind.toLowerCase()} category (e.g. Generator Fuel, Visa Printing)...`}
                className="h-9 flex-1 min-w-[220px] rounded-xl border border-slate-200 bg-white px-3 text-xs outline-none focus:border-[#E2136E]"
              />
              <button
                type="button"
                onClick={() => void handleAddPermanentCategory()}
                className="inline-flex h-9 items-center gap-1 rounded-xl bg-[#E2136E] px-4 text-xs font-bold text-white hover:bg-[#c8105f]"
              >
                <Plus className="h-3.5 w-3.5" /> Save Category
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {activeCategoryList.map((catName) => (
                <span
                  key={catName}
                  className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-[11px] font-semibold text-slate-700"
                >
                  {catName}
                  {activeCategoryList.length > 1 && (
                    <button
                      type="button"
                      onClick={() => void handleRemovePermanentCategory(catName)}
                      className="text-slate-400 hover:text-rose-600"
                      title={`Remove ${catName}`}
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </span>
              ))}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {branches.length > 0 && (
            <select
              aria-label="Expense Branch"
              value={selectedBranchId}
              onChange={(e) => setSelectedBranchId(e.target.value)}
              className="block h-10 w-full truncate rounded-xl border border-slate-200 bg-pink-50/30 px-3 py-0 font-semibold leading-10 text-slate-800"
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.code})
                </option>
              ))}
            </select>
          )}

          <select
            aria-label="Expense or Income Category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="block h-10 w-full truncate rounded-xl border border-slate-200 bg-slate-50 px-3 py-0 font-semibold leading-10 text-slate-800"
          >
            {activeCategoryList.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
            <option value="CUSTOM">+ Custom Category...</option>
          </select>

          <select
            aria-label="Payment Method"
            value={method}
            onChange={(e) => setMethod(e.target.value)}
            className="h-10 rounded-xl border border-slate-200 bg-slate-50 px-3 py-0 leading-10"
          >
            <option value="CASH">Cash</option>
            <option value="BKASH">bKash</option>
            <option value="NAGAD">Nagad</option>
            <option value="BANK">Bank Account</option>
            <option value="CUSTOM">+ Custom Method...</option>
          </select>

          <input
            type="number"
            min="1"
            required
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="Amount (৳)"
            className="h-10 rounded-xl border border-slate-200 bg-slate-50 px-3 font-bold"
          />

          <input
            type="date"
            value={entryDate}
            onChange={(e) => setEntryDate(e.target.value)}
            className="h-10 rounded-xl border border-slate-200 bg-slate-50 px-3"
          />
        </div>

        {(category === 'CUSTOM' || method === 'CUSTOM') && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {category === 'CUSTOM' && (
              <div className="space-y-1.5">
                <input
                  required
                  value={customCategory}
                  onChange={(e) => setCustomCategory(e.target.value)}
                  placeholder="Enter custom expense/income name (e.g. AC Repair, Guest Lunch)..."
                  className="h-10 w-full rounded-xl border border-[#E2136E]/60 bg-pink-50/20 px-3 font-semibold"
                />
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-slate-600">
                  <input
                    type="checkbox"
                    checked={saveCustomCat}
                    onChange={(e) => setSaveCustomCat(e.target.checked)}
                    className="accent-[#E2136E]"
                  />
                  Save permanently to {kind === 'EXPENSE' ? 'Expense' : 'Income'} category list for future use
                </label>
              </div>
            )}
            {method === 'CUSTOM' && (
              <input
                required
                value={customMethod}
                onChange={(e) => setCustomMethod(e.target.value)}
                placeholder="Enter custom payment method (e.g. Rocket, City Bank Card)..."
                className="h-10 w-full rounded-xl border border-[#E2136E]/60 bg-pink-50/20 px-3 font-semibold"
              />
            )}
          </div>
        )}

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Where / Purpose Note (কোথায় ও কী কাজে টাকা খরচ হলো, ভাউচার/রিসিপ্ট নং)..."
            className="h-10 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3"
          />
          <button
            type="submit"
            disabled={saving}
            className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#E2136E] px-5 font-bold text-white shadow-sm hover:bg-[#c8105f] disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" />
            {saving ? 'Posting...' : `Post ${kind === 'EXPENSE' ? 'Expense' : 'Income'} Entry`}
          </button>
        </div>
      </form>
      )}

      {/* Search & Filter Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm text-xs">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
          <input
            type="text"
            value={ledgerSearch}
            onChange={(e) => setLedgerSearch(e.target.value)}
            placeholder="Search by expense category, note, branch code, or entry #..."
            className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 pl-8 pr-3 text-xs outline-none focus:border-[#E2136E]"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={ledgerKindFilter}
            onChange={(e) => setLedgerKindFilter(e.target.value as 'ALL' | 'EXPENSE' | 'INCOME')}
            className="h-9 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold"
          >
            <option value="ALL">All Entries ({journals.length})</option>
            <option value="EXPENSE">Expenses Only</option>
            <option value="INCOME">Income Only</option>
          </select>
          {branches.length > 0 && (
            <select
              value={ledgerBranchFilter}
              onChange={(e) => setLedgerBranchFilter(e.target.value)}
              className="h-9 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold"
            >
              <option value="ALL">All Branches</option>
              {branches.map((b) => (
                <option key={b.id} value={b.code}>
                  {b.name} ({b.code})
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={exportLedgerCsv}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 hover:border-[#E2136E] hover:text-[#E2136E]"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 hover:border-[#E2136E] hover:text-[#E2136E]"
          >
            <Printer className="h-3.5 w-3.5 text-slate-600" />
            Print
          </button>
        </div>
      </div>

      <div className="space-y-2.5 md:hidden">
        {filteredJournals.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-400">
            No matching ledger entries found.
          </div>
        ) : (
          filteredJournals.map((j) => (
            <div
              key={`mob-${j.id}`}
              className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm text-xs space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold tabular-nums text-[#E2136E]">{j.entryNumber}</span>
                <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                  {humanizeStatusLabel(j.status)}
                </span>
              </div>
              <div className="font-semibold text-slate-900">
                {cleanLedgerDescription(j.description)}
              </div>
              <div className="text-[11px] text-slate-500">
                {new Date(j.entryDate).toLocaleDateString()}
              </div>
              <div className="space-y-1 border-t border-slate-100 pt-2 text-[11px] text-slate-600">
                {(j.lines ?? []).map((l) => (
                  <div key={l.id} className="flex justify-between tabular-nums">
                    <span>{l.account?.name ?? 'Account'}</span>
                    <span className="font-semibold">
                      {Number(l.debit) > 0
                        ? `Dr ৳${Number(l.debit).toLocaleString()}`
                        : `Cr ৳${Number(l.credit).toLocaleString()}`}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))
        )}
      </div>

      <div className="hidden overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm md:block">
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
            {filteredJournals.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                  No matching ledger entries found.
                </td>
              </tr>
            ) : (
              filteredJournals.map((j) => (
                <tr key={j.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-bold tabular-nums text-[#E2136E]">
                    {j.entryNumber}
                  </td>
                  <td className="px-4 py-3 tabular-nums text-slate-600">
                    {new Date(j.entryDate).toLocaleDateString()}
                  </td>
                  <td className="px-4 py-3 font-medium text-slate-900">
                    {cleanLedgerDescription(j.description)}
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
                      {humanizeStatusLabel(j.status)}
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
  scheduledPayDate?: string;
  status: string;
  totalNetPay: string;
  items: Array<{
    id: string;
    basicSalary: string;
    performanceAllowance: string;
    advanceDeduction: string;
    netPayable: string;
    policySnapshot?: Record<string, unknown>;
    employee?: {
      id?: string;
      fullName: string;
      employeeCode: string;
      position?: string | null;
      branchId?: string | null;
      branch?: { id?: string; name?: string; code?: string; address?: string } | null;
    } | null;
  }>;
}

interface PayrollScheduleConfig {
  payDayOfMonth: number;
  payTiming: 'NEXT_MONTH' | 'SAME_MONTH';
  cycleStartDay: number;
  proRataEnabled: boolean;
  autoAttendanceSummary: boolean;
  customNote: string;
  currentMonth?: string;
  nextScheduledPayDate?: string;
}

interface BenefitClaimRow {
  id: string;
  periodStart: string;
  periodEnd: string;
  claimedAmount: string;
  status: string;
  notes?: string | null;
  employee?: {
    id: string;
    employeeCode: string;
    fullName: string;
    employmentLevel: string;
    claimCycleDays: number;
  } | null;
}

export function PayrollGeneratorPanel({
  onNotice,
  onError,
}: {
  onNotice: (m: string) => void;
  onError: (m: string) => void;
}) {
  const [runs, setRuns] = useState<PayrollRunRow[]>([]);
  const [benefits, setBenefits] = useState<BenefitClaimRow[]>([]);
  const [periodMonth, setPeriodMonth] = useState(() =>
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(new Date()).slice(0, 7),
  );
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
  const [payoutTarget, setPayoutTarget] = useState<{
    periodMonth: string;
    runStatus: string;
    item: PayrollRunRow['items'][number];
  } | null>(null);
  const [payoutMethod, setPayoutMethod] = useState('BANK_TRANSFER');
  const [payoutDate, setPayoutDate] = useState(() =>
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(new Date()),
  );
  const [payoutRef, setPayoutRef] = useState('');
  const [payoutRemarks, setPayoutRemarks] = useState('');
  const [payingOut, setPayingOut] = useState(false);
  const [staffSearch, setStaffSearch] = useState('');
  const [payoutFilter, setPayoutFilter] = useState<'ALL' | 'PAID' | 'PENDING'>('ALL');
  const [branchFilter, setBranchFilter] = useState('ALL');
  const [branches, setBranches] = useState<Array<{ id: string; code: string; name: string }>>([]);
  const [calendarYear, setCalendarYear] = useState(() => new Date().getFullYear());
  const [selectedMonthFilter, setSelectedMonthFilter] = useState<string>('ALL');
  const [scheduleCfg, setScheduleCfg] = useState<PayrollScheduleConfig>({
    payDayOfMonth: 5,
    payTiming: 'NEXT_MONTH',
    cycleStartDay: 1,
    proRataEnabled: true,
    autoAttendanceSummary: true,
    customNote: '',
  });
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [savingSchedule, setSavingSchedule] = useState(false);

  const toCorporateSlip = (entry: {
    periodMonth: string;
    runStatus: string;
    item: PayrollRunRow['items'][number];
  }): CorporatePayslipData => {
    const snap = ((entry.item as unknown as { policySnapshot?: Record<string, unknown> }).policySnapshot ?? {}) as Record<string, unknown>;
    const isPaid = snap.payoutStatus === 'PAID';
    const empBranch = (
      entry.item.employee as unknown as {
        branch?: { name?: string; code?: string; address?: string; phone?: string } | null;
      }
    )?.branch;
    return {
      itemId: entry.item.id,
      periodMonth: entry.periodMonth,
      employeeName: entry.item.employee?.fullName ?? 'Employee',
      employeeCode: entry.item.employee?.employeeCode ?? 'STAFF',
      position: entry.item.employee?.position ?? 'Staff',
      branchName: empBranch?.name ?? 'Head Office',
      branchCode: empBranch?.code ?? 'HQ',
      branchAddress: empBranch?.address ?? null,
      branchPhone: empBranch?.phone ?? null,
      basicSalary: Number(entry.item.basicSalary ?? 0),
      performanceAllowance: Number(entry.item.performanceAllowance ?? 0),
      advanceDeduction: Number(entry.item.advanceDeduction ?? 0),
      customBonus: Number(snap.customBonus ?? 0),
      customBonusTitle: typeof snap.customBonusTitle === 'string' ? snap.customBonusTitle : null,
      customDeduction: Number(snap.customDeduction ?? 0),
      customDeductionTitle: typeof snap.customDeductionTitle === 'string' ? snap.customDeductionTitle : null,
      netPayable: Number(entry.item.netPayable ?? 0),
      status: isPaid ? 'PAID' : entry.runStatus,
      paymentMethod: typeof snap.paymentMethod === 'string' ? snap.paymentMethod : null,
      referenceNo: typeof snap.referenceNo === 'string' ? snap.referenceNo : null,
      paidAt: typeof snap.paidAt === 'string' ? snap.paidAt : null,
      paidBy: typeof snap.paidBy === 'string' ? snap.paidBy : null,
    };
  };

  const confirmSalaryPayout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payoutTarget) return;
    setPayingOut(true);
    try {
      const res = await fetch(`${API_BASE}/finance/payroll/items/${payoutTarget.item.id}/payout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          paymentMethod: payoutMethod,
          paidDate: payoutDate || undefined,
          referenceNo: payoutRef.trim() || undefined,
          remarks: payoutRemarks.trim() || undefined,
        }),
      });
      if (res.ok) {
        const updatedItem = await res.json();
        onNotice(
          `Salary paid to ${payoutTarget.item.employee?.fullName ?? 'Employee'} & posted to Double-Entry GL.`,
        );
        const paidEntry = {
          periodMonth: payoutTarget.periodMonth,
          runStatus: 'PAID',
          item: { ...payoutTarget.item, ...updatedItem },
        };
        setPayoutTarget(null);
        setPayoutRef('');
        setPayoutRemarks('');
        setPrintSlipItem(paidEntry);
        await loadRuns();
      } else {
        const err = await res.json().catch(() => null);
        onError(err?.message ?? 'Failed to disburse salary.');
      }
    } finally {
      setPayingOut(false);
    }
  };

  const loadRuns = useCallback(async () => {
    const [runsRes, benRes, schRes, brRes] = await Promise.all([
      fetch(`${API_BASE}/finance/payroll`, { credentials: 'include' }),
      fetch(`${API_BASE}/finance/benefits`, { credentials: 'include' }),
      fetch(`${API_BASE}/finance/payroll/schedule`, { credentials: 'include' }),
      fetch(`${API_BASE}/organization/branches`, { credentials: 'include' }),
    ]);
    if (runsRes.ok) setRuns(await runsRes.json());
    if (benRes.ok) setBenefits(await benRes.json());
    if (schRes.ok) setScheduleCfg(await schRes.json());
    if (brRes.ok) {
      const list = await brRes.json();
      setBranches(
        Array.isArray(list)
          ? list.filter((b: { isActive?: boolean }) => b.isActive !== false)
          : [],
      );
    }
  }, []);

  const saveScheduleConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSchedule(true);
    try {
      const res = await fetch(`${API_BASE}/finance/payroll/schedule`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(scheduleCfg),
      });
      if (res.ok) {
        setScheduleCfg(await res.json());
        setScheduleOpen(false);
        onNotice('Monthly Salary Schedule & Pay Day rule saved.');
        await loadRuns();
      } else {
        const err = await res.json().catch(() => null);
        onError(err?.message ?? 'Could not save salary schedule.');
      }
    } finally {
      setSavingSchedule(false);
    }
  };

  const updateBenefitStatus = async (claimId: string, status: 'APPROVED' | 'PAID' | 'REJECTED') => {
    const res = await fetch(`${API_BASE}/finance/benefits/${claimId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      onNotice(`15-Day benefit claim marked as ${humanizeStatusLabel(status)}.`);
      await loadRuns();
    } else {
      const err = await res.json().catch(() => null);
      onError(err?.message ?? 'Could not update benefit claim status.');
    }
  };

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
    } else {
      const err = await res.json().catch(() => null);
      onError(err?.message ?? 'Failed to approve payroll run.');
    }
  };

  const payrollStats = useMemo(() => {
    let totalNet = 0;
    let totalPaidAmt = 0;
    let paidCount = 0;
    let totalItems = 0;
    for (const r of runs) {
      for (const it of r.items) {
        totalItems += 1;
        const net = Number(it.netPayable ?? 0);
        totalNet += net;
        const snap = ((it as unknown as { policySnapshot?: Record<string, unknown> }).policySnapshot ?? {}) as Record<string, unknown>;
        if (snap.payoutStatus === 'PAID') {
          totalPaidAmt += net;
          paidCount += 1;
        }
      }
    }
    const pendingClaims = benefits.filter((b) => b.status === 'PENDING' || b.status === 'APPROVED').length;
    return {
      totalNet,
      totalPaidAmt,
      pendingAmt: Math.max(0, totalNet - totalPaidAmt),
      paidCount,
      totalItems,
      pendingClaims,
    };
  }, [runs, benefits]);

  return (
    <div className="space-y-5">
      {/* Payroll & Benefits KPI Summary Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Total Payroll Net
          </div>
          <div className="mt-1 text-xl font-extrabold tabular-nums text-slate-900">
            ৳{payrollStats.totalNet.toLocaleString()}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            {runs.length} payroll run(s)
          </div>
        </div>
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4 shadow-sm">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
            Salaries Disbursed
          </div>
          <div className="mt-1 text-xl font-extrabold tabular-nums text-emerald-700">
            ৳{payrollStats.totalPaidAmt.toLocaleString()}
          </div>
          <div className="mt-0.5 text-[11px] text-emerald-700/80">
            {payrollStats.paidCount} of {payrollStats.totalItems} staff paid
          </div>
        </div>
        <div className="rounded-2xl border border-rose-200 bg-rose-50/40 p-4 shadow-sm">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-rose-700">
            Pending Salary Balance
          </div>
          <div className="mt-1 text-xl font-extrabold tabular-nums text-[#E2136E]">
            ৳{payrollStats.pendingAmt.toLocaleString()}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            {Math.max(0, payrollStats.totalItems - payrollStats.paidCount)} staff unpaid
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            15-Day Benefit Claims
          </div>
          <div className="mt-1 text-xl font-extrabold tabular-nums text-slate-900">
            {benefits.length}
          </div>
          <div className="mt-0.5 text-[11px] text-amber-700 font-semibold">
            {payrollStats.pendingClaims} awaiting settlement
          </div>
        </div>
      </div>
      {/* Salary Pay Day Schedule & 12-Month Tracker Matrix */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm text-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Calendar className="h-4 w-4 text-[#E2136E]" />
              Salary Schedule &amp; 12-Month Payout Tracker ({calendarYear})
            </div>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Pay Day: <strong>Day {scheduleCfg.payDayOfMonth}</strong> of{' '}
              <strong>{scheduleCfg.payTiming === 'NEXT_MONTH' ? 'Next Month' : 'Same Month'}</strong>
              {scheduleCfg.nextScheduledPayDate ? (
                <>
                  {' '}• Current Month ({scheduleCfg.currentMonth}) Pay Date:{' '}
                  <strong className="text-[#E2136E]">
                    {new Date(scheduleCfg.nextScheduledPayDate).toLocaleDateString('en-GB', {
                      day: '2-digit',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </strong>
                </>
              ) : null}
              {' '}• Pro-Rata Joining: <strong>{scheduleCfg.proRataEnabled ? 'ON' : 'OFF'}</strong>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Select Salary Tracker Year"
              value={calendarYear}
              onChange={(e) => {
                setCalendarYear(Number(e.target.value));
                setSelectedMonthFilter('ALL');
              }}
              className="h-8 rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs font-bold"
            >
              {[calendarYear - 1, calendarYear, calendarYear + 1].map((yr) => (
                <option key={yr} value={yr}>
                  {yr}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setScheduleOpen((v) => !v)}
              className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 hover:border-[#E2136E] hover:text-[#E2136E]"
            >
              <Settings2 className="h-3.5 w-3.5" />
              {scheduleOpen ? 'Close Schedule Setup' : 'Configure Pay Day'}
            </button>
          </div>
        </div>

        {scheduleOpen && (
          <form
            onSubmit={saveScheduleConfig}
            className="grid grid-cols-1 gap-3 rounded-xl border border-[#E2136E]/25 bg-pink-50/30 p-4 sm:grid-cols-4"
          >
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-700">
                Salary Pay Day (1–31)
              </label>
              <input
                type="number"
                min={1}
                max={31}
                value={scheduleCfg.payDayOfMonth}
                onChange={(e) =>
                  setScheduleCfg((prev) => ({
                    ...prev,
                    payDayOfMonth: Math.min(31, Math.max(1, Number(e.target.value || 1))),
                  }))
                }
                className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 font-bold"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-700">
                Pay Timing Rule
              </label>
              <select
                value={scheduleCfg.payTiming}
                onChange={(e) =>
                  setScheduleCfg((prev) => ({
                    ...prev,
                    payTiming: e.target.value as 'NEXT_MONTH' | 'SAME_MONTH',
                  }))
                }
                className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 font-semibold"
              >
                <option value="NEXT_MONTH">Next Month (e.g. Dec paid on Jan 5)</option>
                <option value="SAME_MONTH">Same Month (e.g. Dec paid on Dec 28)</option>
              </select>
            </div>
            <div className="flex flex-col justify-center gap-1.5">
              <label className="inline-flex cursor-pointer items-center gap-1.5 font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={scheduleCfg.proRataEnabled}
                  onChange={(e) =>
                    setScheduleCfg((prev) => ({ ...prev, proRataEnabled: e.target.checked }))
                  }
                  className="accent-[#E2136E]"
                />
                Pro-Rata Joining Month
              </label>
              <label className="inline-flex cursor-pointer items-center gap-1.5 font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={scheduleCfg.autoAttendanceSummary}
                  onChange={(e) =>
                    setScheduleCfg((prev) => ({
                      ...prev,
                      autoAttendanceSummary: e.target.checked,
                    }))
                  }
                  className="accent-[#E2136E]"
                />
                Sync Attendance Summary
              </label>
            </div>
            <div className="flex items-end">
              <button
                type="submit"
                disabled={savingSchedule}
                className="h-9 w-full rounded-xl bg-[#E2136E] font-bold text-white hover:bg-[#c8105f] disabled:opacity-50"
              >
                {savingSchedule ? 'Saving...' : 'Save Salary Schedule'}
              </button>
            </div>
          </form>
        )}

        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6 lg:grid-cols-12">
          {Array.from({ length: 12 }, (_, mIdx) => {
            const ym = `${calendarYear}-${String(mIdx + 1).padStart(2, '0')}`;
            const label = new Date(calendarYear, mIdx, 1).toLocaleDateString('en-US', {
              month: 'short',
            });
            const found = runs.find((r) => r.periodMonth === ym);
            const paidCnt = found
              ? found.items.filter(
                  (it) => it.policySnapshot?.payoutStatus === 'PAID',
                ).length
              : 0;
            const totalCnt = found?.items.length ?? 0;
            const allPaid = found && totalCnt > 0 && paidCnt === totalCnt;
            const isSelected = selectedMonthFilter === ym;

            return (
              <button
                key={ym}
                type="button"
                onClick={() => {
                  setPeriodMonth(ym);
                  if (found) {
                    setSelectedMonthFilter((prev) => (prev === ym ? 'ALL' : ym));
                  }
                }}
                className={`rounded-xl border p-2 text-center transition ${
                  isSelected
                    ? 'border-[#E2136E] ring-2 ring-[#E2136E]/20 bg-pink-50/40'
                    : allPaid
                      ? 'border-emerald-200 bg-emerald-50/70 hover:border-emerald-300'
                      : found?.status === 'APPROVED'
                        ? 'border-sky-200 bg-sky-50/70 hover:border-sky-300'
                        : found
                          ? 'border-amber-200 bg-amber-50/70 hover:border-amber-300'
                          : 'border-slate-200 bg-slate-50/60 hover:border-slate-300'
                }`}
              >
                <div className="text-[11px] font-extrabold text-slate-900">{label}</div>
                <div
                  className={`mt-0.5 text-[9.5px] font-bold ${
                    allPaid
                      ? 'text-emerald-700'
                      : found?.status === 'APPROVED'
                        ? 'text-sky-700'
                        : found
                          ? 'text-amber-700'
                          : 'text-slate-400'
                  }`}
                >
                  {allPaid
                    ? 'All Paid'
                    : found
                      ? `${paidCnt}/${totalCnt} Paid`
                      : 'No Sheet'}
                </div>
              </button>
            );
          })}
        </div>
      </div>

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

      {runs.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm text-xs">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={staffSearch}
              onChange={(e) => setStaffSearch(e.target.value)}
              placeholder="Search employee by name or code (e.g. FF-EMP-2026)..."
              className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 pl-8 pr-3 text-xs outline-none focus:border-[#E2136E]"
            />
          </div>
          {branches.length > 0 && (
            <select
              aria-label="Filter Payroll Staff by Branch"
              value={branchFilter}
              onChange={(e) => setBranchFilter(e.target.value)}
              className="h-9 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold"
            >
              <option value="ALL">All Branches</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.code})
                </option>
              ))}
            </select>
          )}
          {selectedMonthFilter !== 'ALL' && (
            <button
              type="button"
              onClick={() => setSelectedMonthFilter('ALL')}
              className="h-9 rounded-xl border border-pink-200 bg-pink-50 px-3 text-xs font-bold text-[#E2136E]"
            >
              Month: {selectedMonthFilter} ×
            </button>
          )}
          <select
            aria-label="Filter Payroll Staff by Status"
            value={payoutFilter}
            onChange={(e) => setPayoutFilter(e.target.value as 'ALL' | 'PAID' | 'PENDING')}
            className="h-9 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold"
          >
            <option value="ALL">All Staff</option>
            <option value="PENDING">Unpaid Only</option>
            <option value="PAID">Paid Only</option>
          </select>
        </div>
      )}

      {runs.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-400">
          No payroll runs generated yet. Select a month above and click Generate Payroll Sheet.
        </div>
      ) : (
        runs
          .filter((r) => selectedMonthFilter === 'ALL' || r.periodMonth === selectedMonthFilter)
          .map((run) => {
          const q = staffSearch.trim().toLowerCase();
          const filteredItems = run.items.filter((it) => {
            const snap = (it.policySnapshot ?? {}) as Record<string, unknown>;
            const isPaid = snap.payoutStatus === 'PAID';
            if (payoutFilter === 'PAID' && !isPaid) return false;
            if (payoutFilter === 'PENDING' && isPaid) return false;
            if (branchFilter !== 'ALL' && it.employee?.branchId !== branchFilter) return false;
            if (!q) return true;
            const name = (it.employee?.fullName ?? '').toLowerCase();
            const code = (it.employee?.employeeCode ?? '').toLowerCase();
            return name.includes(q) || code.includes(q);
          });
          const runPaidCount = run.items.filter(
            (it) => ((it as unknown as { policySnapshot?: Record<string, unknown> }).policySnapshot?.payoutStatus === 'PAID'),
          ).length;
          return (
          <div
            key={run.id}
            className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/70 px-5 py-3.5">
              <div className="flex items-center gap-3">
                <span className="text-sm font-extrabold text-slate-900">
                  Month: {run.periodMonth}
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                    run.status === 'APPROVED'
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {humanizeStatusLabel(run.status)}
                </span>
                <span className="text-[11px] font-semibold text-slate-500">
                  ({runPaidCount}/{run.items.length} paid)
                </span>
                {run.scheduledPayDate && (
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10.5px] font-semibold text-slate-600">
                    Pay Date: {new Date(run.scheduledPayDate).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-3">
                <span className="text-xs font-bold tabular-nums text-slate-900">
                  {filteredItems.length === (run.items ?? []).length
                    ? `Total Net Payable: ৳${Number(run.totalNetPay).toLocaleString()}`
                    : `Filtered Net Payable: ৳${filteredItems
                        .reduce((s, it) => s + Number(it.netPayable ?? 0), 0)
                        .toLocaleString()}`}{' '}
                  ({filteredItems.length} shown)
                </span>
                {run.status === 'DRAFT' && (
                  <button
                    type="button"
                    onClick={() => approveRun(run.id)}
                    className="rounded-lg bg-emerald-600 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    Approve
                  </button>
                )}
              </div>
            </div>
            <div className="max-h-96 divide-y divide-slate-100 overflow-y-auto md:hidden">
              {filteredItems.map((it) => {
                const isPaid = ((it as unknown as { policySnapshot?: Record<string, unknown> }).policySnapshot?.payoutStatus === 'PAID');
                return (
                <div key={`mob-pr-${it.id}`} className="p-4 text-xs space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-semibold text-slate-900">
                      {it.employee?.fullName ?? 'Employee'}{' '}
                      <span className="text-[10.5px] text-slate-400">
                        ({it.employee?.employeeCode})
                      </span>
                    </div>
                    <span className="font-extrabold tabular-nums text-[#E2136E]">
                      ৳{Number(it.netPayable).toLocaleString()}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-[11px] text-slate-600 tabular-nums">
                    <div>Basic: ৳{Number(it.basicSalary).toLocaleString()}</div>
                    <div className="text-emerald-700">+৳{Number(it.performanceAllowance).toLocaleString()}</div>
                    <div className="text-rose-600">-৳{Number(it.advanceDeduction).toLocaleString()}</div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {isPaid ? (
                      <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700">
                        <CheckCircle2 className="h-3 w-3" /> Paid
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={run.status === 'DRAFT'}
                        title={run.status === 'DRAFT' ? 'Approve payroll run first' : 'Pay Salary'}
                        onClick={() =>
                          setPayoutTarget({
                            periodMonth: run.periodMonth,
                            runStatus: run.status,
                            item: it,
                          })
                        }
                        className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#E2136E] px-3 text-[11px] font-bold text-white hover:bg-[#c8105f] disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <Wallet className="h-3 w-3" /> Pay Salary
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setPrintSlipItem({
                          periodMonth: run.periodMonth,
                          runStatus: run.status,
                          item: it,
                        })
                      }
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-3 text-[11px] font-semibold text-slate-700 hover:border-[#E2136E] hover:text-[#E2136E]"
                    >
                      <Printer className="h-3 w-3" /> Salary Slip
                    </button>
                  </div>
                </div>
                );
              })}
            </div>

            <div className="hidden max-h-96 overflow-auto md:block">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 border-b border-slate-100 bg-white text-slate-500">
                  <tr>
                    <th className="px-4 py-2 font-semibold">Employee</th>
                    <th className="px-4 py-2 text-right font-semibold">Basic</th>
                    <th className="px-4 py-2 text-right font-semibold">Allowances &amp; Bonus</th>
                    <th className="px-4 py-2 text-right font-semibold">Deduction</th>
                    <th className="px-4 py-2 text-right font-semibold">Net Payable</th>
                    <th className="px-4 py-2 text-right font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {filteredItems.map((it) => {
                    const snap = (it.policySnapshot ?? {}) as Record<string, unknown>;
                    const att = snap.attendanceSummary as
                      | { present?: number; late?: number; absent?: number }
                      | undefined;
                    return (
                    <tr key={it.id}>
                      <td className="px-4 py-2 font-semibold text-slate-900">
                        <div>
                          {it.employee?.fullName ?? 'Employee'}{' '}
                          <span className="text-[10.5px] text-slate-400">
                            ({it.employee?.employeeCode})
                          </span>
                          {snap.isProRata === true && (
                            <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-[9.5px] font-bold text-amber-800">
                              Pro-Rata ({String(snap.workedDays ?? '')}/{String(snap.daysInMonth ?? '')}d)
                            </span>
                          )}
                        </div>
                        {(it.employee?.branch?.code || att) && (
                          <div className="mt-0.5 text-[10px] font-normal text-slate-500">
                            {it.employee?.branch?.code ? `${it.employee.branch.code}` : ''}
                            {att && (att.present || att.late || att.absent)
                              ? ` • P:${att.present ?? 0} L:${att.late ?? 0} A:${att.absent ?? 0}`
                              : ''}
                          </div>
                        )}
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
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {((it as unknown as { policySnapshot?: Record<string, unknown> }).policySnapshot?.payoutStatus === 'PAID') ? (
                            <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2 py-1 text-[10.5px] font-bold text-emerald-700">
                              <CheckCircle2 className="h-3 w-3" /> Paid
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={run.status === 'DRAFT'}
                              title={run.status === 'DRAFT' ? 'Approve payroll run first' : 'Pay Salary'}
                              onClick={() =>
                                setPayoutTarget({
                                  periodMonth: run.periodMonth,
                                  runStatus: run.status,
                                  item: it,
                                })
                              }
                              className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg bg-[#E2136E] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#c8105f] disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              <Wallet className="h-3 w-3" /> Pay Salary
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              setPrintSlipItem({
                                periodMonth: run.periodMonth,
                                runStatus: run.status,
                                item: it,
                              })
                            }
                            className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:border-[#E2136E] hover:text-[#E2136E]"
                          >
                            <Printer className="h-3 w-3" /> Payslip PDF
                          </button>
                        </div>
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
          );
        })
      )}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/70 px-5 py-3.5">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Coins className="h-4 w-4 text-[#E2136E]" />
            15-Day Bi-Weekly Benefit &amp; Allowance Claims ({benefits.length})
          </div>
          <span className="text-[11px] font-medium text-slate-500">
            Conveyance, mobile &amp; TADA claims across active staff
          </span>
        </div>
        {benefits.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-400">
            No 15-day benefit claims submitted yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50/60 text-slate-500">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Employee</th>
                  <th className="px-4 py-2.5 font-semibold">Cycle Period</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Claimed (৳)</th>
                  <th className="px-4 py-2.5 font-semibold">Status</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Settlement</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {benefits.map((b) => (
                  <tr key={b.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-2.5 font-semibold text-slate-900">
                      {b.employee?.fullName ?? 'Employee'}{' '}
                      <span className="text-[10.5px] text-slate-400">
                        ({b.employee?.employeeCode ?? 'EMP'})
                      </span>
                    </td>
                    <td className="px-4 py-2.5 tabular-nums text-slate-600">
                      {new Date(b.periodStart).toLocaleDateString('en-GB')} –{' '}
                      {new Date(b.periodEnd).toLocaleDateString('en-GB')}
                    </td>
                    <td className="px-4 py-2.5 text-right font-bold tabular-nums text-slate-900">
                      ৳{Number(b.claimedAmount).toLocaleString()}
                    </td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          b.status === 'PAID'
                            ? 'bg-emerald-100 text-emerald-800'
                            : b.status === 'APPROVED'
                              ? 'bg-sky-100 text-sky-800'
                              : b.status === 'REJECTED'
                                ? 'bg-rose-100 text-rose-700'
                                : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {humanizeStatusLabel(b.status)}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {b.status === 'PENDING' && (
                          <>
                            <button
                              type="button"
                              onClick={() => updateBenefitStatus(b.id, 'APPROVED')}
                              className="rounded-lg bg-sky-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-sky-700"
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={() => updateBenefitStatus(b.id, 'REJECTED')}
                              className="rounded-lg border border-rose-200 px-2.5 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-50"
                            >
                              Reject
                            </button>
                          </>
                        )}
                        {(b.status === 'PENDING' || b.status === 'APPROVED') && (
                          <button
                            type="button"
                            onClick={() => updateBenefitStatus(b.id, 'PAID')}
                            className="rounded-lg bg-[#E2136E] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#c8105f]"
                          >
                            Mark Paid
                          </button>
                        )}
                        {b.status === 'PAID' && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600">
                            <CheckCircle2 className="h-3.5 w-3.5" /> Settled
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {payoutTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-xs">
      <form
            onSubmit={confirmSalaryPayout}
            className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl text-xs"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  Disburse Salary &amp; Generate Payslip PDF
                </h3>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  {payoutTarget.item.employee?.fullName} • Salary For:{' '}
                  <strong className="text-slate-800">{payoutTarget.periodMonth}</strong> • Net:{' '}
                  <strong className="text-[#E2136E]">
                    ৳{Number(payoutTarget.item.netPayable).toLocaleString()}
                  </strong>
                </p>
              </div>
              <button type="button" onClick={() => setPayoutTarget(null)}>
                <X className="h-4 w-4 text-slate-500" />
              </button>
            </div>
            <div className="space-y-2.5">
              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-600">
                  Payment Method
                </label>
                <select
                  value={payoutMethod}
                  onChange={(e) => setPayoutMethod(e.target.value)}
                  className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold"
                >
                  <option value="BANK_TRANSFER">Bank Transfer</option>
                  <option value="BKASH">bKash</option>
                  <option value="NAGAD">Nagad</option>
                  <option value="CASH">Cash Handover</option>
                  <option value="CHEQUE">Bank Cheque</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-600">
                  Actual Payment Date (Salary For {payoutTarget.periodMonth})
                </label>
                <input
                  type="date"
                  value={payoutDate}
                  onChange={(e) => setPayoutDate(e.target.value)}
                  className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-600">
                  Transaction / Bank Reference #
                </label>
                <input
                  value={payoutRef}
                  onChange={(e) => setPayoutRef(e.target.value)}
                  placeholder="Optional — auto-generated if empty"
                  className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-600">
                  Remarks (Optional)
                </label>
                <input
                  value={payoutRemarks}
                  onChange={(e) => setPayoutRemarks(e.target.value)}
                  placeholder="e.g. Monthly salary cleared via City Bank"
                  className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs"
                />
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPayoutTarget(null)}
                className="h-9 rounded-xl border border-slate-200 px-4 font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={payingOut}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#E2136E] px-5 font-bold text-white hover:bg-[#c8105f] disabled:opacity-50"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {payingOut ? 'Processing...' : 'Confirm Payout & Open PDF'}
              </button>
            </div>
          </form>
        </div>
      )}

      {printSlipItem && (
        <CorporatePayslipModal
          slip={toCorporateSlip(printSlipItem)}
          onClose={() => setPrintSlipItem(null)}
        />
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
  const [confirmSettle, setConfirmSettle] = useState<CommissionRow | null>(null);
  const [commMethod, setCommMethod] = useState('CASH');
  const [commSearch, setCommSearch] = useState('');
  const [commFilter, setCommFilter] = useState<'ALL' | 'APPROVED' | 'SETTLED'>('ALL');

  const loadCommissions = useCallback(async () => {
    const res = await fetch(`${API_BASE}/finance/commissions`, {
      credentials: 'include',
    });
    if (res.ok) setCommissions(await res.json());
  }, []);

  useEffect(() => {
    loadCommissions();
  }, [loadCommissions]);

  const settleOne = async (c: CommissionRow, paymentMethod = 'CASH') => {
    const res = await fetch(`${API_BASE}/finance/commissions/${c.id}/settle`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ paymentMethod }),
    });
    if (res.ok) {
      onNotice(
        `Settled ৳${Number(c.commissionAmt).toLocaleString()} commission for ${c.employee?.fullName ?? 'Employee'} (${paymentMethod}).`,
      );
      await loadCommissions();
    } else {
      const err = await res.json().catch(() => null);
      onError(err?.message ?? 'Could not settle commission.');
    }
  };

  const filteredCommissions = useMemo(() => {
    const q = commSearch.trim().toLowerCase();
    return commissions.filter((c) => {
      if (commFilter === 'APPROVED' && c.status !== 'APPROVED' && c.status !== 'PENDING') return false;
      if (commFilter === 'SETTLED' && c.status !== 'SETTLED') return false;
      if (!q) return true;
      return (
        (c.employee?.fullName ?? '').toLowerCase().includes(q) ||
        (c.employee?.employeeCode ?? '').toLowerCase().includes(q) ||
        (c.serviceCase?.caseCode ?? '').toLowerCase().includes(q)
      );
    });
  }, [commissions, commSearch, commFilter]);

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
            Employee Commissions &amp; Instant Payout Settlement ({filteredCommissions.length})
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={commSearch}
                onChange={(e) => setCommSearch(e.target.value)}
                placeholder="Search staff or FF-APP..."
                className="h-8 rounded-xl border border-slate-200 bg-slate-50 pl-7 pr-3 text-xs font-normal outline-none focus:border-[#E2136E]"
              />
            </div>
            <select
              aria-label="Filter Commissions by Status"
              value={commFilter}
              onChange={(e) => setCommFilter(e.target.value as 'ALL' | 'APPROVED' | 'SETTLED')}
              className="h-8 rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold"
            >
              <option value="ALL">All Status</option>
              <option value="APPROVED">Unpaid (Approved)</option>
              <option value="SETTLED">Settled Only</option>
            </select>
            <button
              type="button"
              onClick={() => setPrintOpen(true)}
              className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:border-[#E2136E] hover:text-[#E2136E]"
            >
              <Printer className="h-3.5 w-3.5" /> Print Commission Statement
            </button>
          </div>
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
            {filteredCommissions.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                  No matching commissions found.
                </td>
              </tr>
            ) : (
              filteredCommissions.map((c) => (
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
                      • {humanizeStatusLabel(c.serviceCase?.category)}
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
                      {humanizeStatusLabel(c.status)}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    {c.status === 'SETTLED' ? (
                      <span className="inline-flex items-center gap-1 whitespace-nowrap text-[11px] font-semibold text-emerald-600">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Paid Out
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmSettle(c)}
                        className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg bg-[#E2136E] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#c8105f]"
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
                    <td className="px-3 py-2">{humanizeStatusLabel(c.status)}</td>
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

      {confirmSettle && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <h4 className="text-sm font-bold text-slate-900">Confirm Commission Payout</h4>
            <p className="mt-2 text-xs text-slate-600">
              Mark <strong>৳{Number(confirmSettle.commissionAmt).toLocaleString()}</strong> commission for{' '}
              <strong>{confirmSettle.employee?.fullName ?? 'Employee'}</strong> (
              {confirmSettle.serviceCase?.caseCode ?? 'Service File'}) as Paid Out &amp; Settled?
            </p>
            <div className="mt-3">
              <label className="mb-1 block text-[11px] font-bold text-slate-600">
                Payout Method
              </label>
              <select
                value={commMethod}
                onChange={(e) => setCommMethod(e.target.value)}
                className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold"
              >
                <option value="CASH">Cash</option>
                <option value="BKASH">bKash</option>
                <option value="NAGAD">Nagad</option>
                <option value="BANK_TRANSFER">Bank Transfer</option>
              </select>
            </div>
            <div className="mt-5 flex justify-end gap-2 text-xs">
              <button
                type="button"
                onClick={() => setConfirmSettle(null)}
                className="h-9 rounded-xl border border-slate-200 px-4 font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const target = confirmSettle;
                  const method = commMethod;
                  setConfirmSettle(null);
                  await settleOne(target, method);
                }}
                className="h-9 rounded-xl bg-[#E2136E] px-4 font-semibold text-white hover:bg-[#c8105f]"
              >
                Confirm Payout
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
    glSalaryExpenses?: number;
    totalCommissions: number;
    totalRefunds: number;
    netProfit: number;
  };
  cashAndBank: {
    cashCollection: number;
    bankCollection: number;
    mobileBankingCollection: number;
    cardCollection: number;
    otherCollection?: number;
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
              <span className="text-slate-600">Office &amp; Custom Expenses (GL)</span>
              <strong className="tabular-nums text-rose-600">-৳{pl.glOperatingExpenses.toLocaleString()}</strong>
            </div>
            {(pl.glSalaryExpenses ?? 0) > 0 && (
              <div className="flex justify-between">
                <span className="text-slate-600">Staff Salary Payout (GL)</span>
                <strong className="tabular-nums text-rose-600">-৳{(pl.glSalaryExpenses ?? 0).toLocaleString()}</strong>
              </div>
            )}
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
            {(cb.otherCollection ?? 0) > 0 && (
              <div className="flex justify-between">
                <span className="text-slate-600">Advance &amp; Direct Invoice Collections</span>
                <strong className="tabular-nums">৳{(cb.otherCollection ?? 0).toLocaleString()}</strong>
              </div>
            )}
            <div className="flex justify-between border-t border-slate-100 pt-2">
              <span className="font-bold text-slate-900">Total Confirmed Collected</span>
              <strong className="tabular-nums text-emerald-700">৳{cb.totalCollected.toLocaleString()}</strong>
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
