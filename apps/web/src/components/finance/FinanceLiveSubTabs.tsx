'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BadgePercent,
  Banknote,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Coins,
  CreditCard,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  Landmark,
  Lock,
  Paperclip,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  Settings2,
  Smartphone,
  Trash2,
  TrendingDown,
  TrendingUp,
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
import { useCompanySettings } from '@/lib/company-settings';
import { downloadCommissionSlipPdf } from '@/lib/commission-slip-pdf';
import { InteractiveDonutCard } from '@/components/ui/interactive-donut-card';

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

function formatLedgerBdt(val: number): string {
  const abs = Math.abs(Math.round(val)).toLocaleString();
  return val < 0 ? `-${abs}` : `${abs}`;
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

interface JournalReceiptMeta {
  id: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  url: string;
}

interface JournalRow {
  id: string;
  entryNumber: string;
  entryDate: string;
  description: string;
  status: string;
  lines: JournalLineItem[];
  receipt?: JournalReceiptMeta | null;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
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
  const [receiptDataUrl, setReceiptDataUrl] = useState('');
  const [receiptFileName, setReceiptFileName] = useState('');
  const [receiptMimeType, setReceiptMimeType] = useState('');
  const [receiptSize, setReceiptSize] = useState(0);
  const [viewingReceipt, setViewingReceipt] = useState<{
    entryNumber: string;
    description: string;
    entryDate: string;
    receipt: JournalReceiptMeta;
  } | null>(null);
  const [receiptBlobUrl, setReceiptBlobUrl] = useState<string | null>(null);
  const [receiptLoading, setReceiptLoading] = useState(false);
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
    (ctx!.isOwnership || canAny(['accounting'], PermissionAction.VIEW));

  const selectedFilterBranchId = useMemo(() => {
    if (ledgerBranchFilter === 'ALL') return null;
    const found = branches.find((b) => b.code === ledgerBranchFilter);
    return found?.id ?? null;
  }, [branches, ledgerBranchFilter]);

  const loadData = useCallback(async () => {
    if (permsLoading || !ctx) return;
    const branchQs = selectedFilterBranchId
      ? `?branchId=${encodeURIComponent(selectedFilterBranchId)}`
      : '';
    const [jRes, catRes, brRes, stRes] = await Promise.all([
      fetch(`${API_BASE}/finance/journals${branchQs}`, { credentials: 'include' }),
      fetch(`${API_BASE}/finance/ledger-categories`, { credentials: 'include' }),
      fetch(`${API_BASE}/organization/branches`, { credentials: 'include' }),
      canViewStatements
        ? fetch(`${API_BASE}/finance/statements${branchQs}`, { credentials: 'include' })
        : Promise.resolve(null),
    ]);
    if (jRes.ok) {
      setJournals(await jRes.json());
    } else {
      const err = await jRes.json().catch(() => null);
      onError(err?.message ?? `Unable to load cash flow ledger (HTTP ${jRes.status}).`);
    }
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
  }, [permsLoading, ctx, canViewStatements, selectedFilterBranchId, onError]);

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
          receiptDataUrl: receiptDataUrl || undefined,
          receiptFileName: receiptFileName || undefined,
        }),
      });
      if (res.ok) {
        onNotice(
          `Posted ${kind.toLowerCase()} entry: ${resolvedCat} (${Number(amount).toLocaleString()}).`,
        );
        setAmount('');
        setDescription('');
        setReceiptDataUrl('');
        setReceiptFileName('');
        setReceiptMimeType('');
        setReceiptSize(0);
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

  const handleReceiptSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const allowed = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'application/pdf'];
    if (!allowed.includes(file.type.toLowerCase())) {
      onError('Please upload a JPG, PNG, WEBP image or PDF bill/receipt.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      onError('Receipt file must be 10 MB or smaller.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setReceiptDataUrl(reader.result);
        setReceiptFileName(file.name);
        setReceiptMimeType(file.type);
        setReceiptSize(file.size);
      }
    };
    reader.readAsDataURL(file);
  };

  const clearReceipt = () => {
    setReceiptDataUrl('');
    setReceiptFileName('');
    setReceiptMimeType('');
    setReceiptSize(0);
  };

  const openReceiptPreview = async (j: JournalRow) => {
    if (!j.receipt) return;
    setViewingReceipt({
      entryNumber: j.entryNumber,
      description: cleanLedgerDescription(j.description),
      entryDate: j.entryDate,
      receipt: j.receipt,
    });
    setReceiptLoading(true);
    setReceiptBlobUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    try {
      const res = await fetch(`${API_BASE}/finance/journals/${j.id}/receipt`, {
        credentials: 'include',
      });
      if (!res.ok) {
        onError('Could not load receipt file.');
        setViewingReceipt(null);
        return;
      }
      const blob = await res.blob();
      setReceiptBlobUrl(URL.createObjectURL(blob));
    } catch {
      onError('Failed to open receipt file.');
      setViewingReceipt(null);
    } finally {
      setReceiptLoading(false);
    }
  };

  const closeReceiptPreview = () => {
    setReceiptBlobUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setViewingReceipt(null);
  };

  const {
    totalIncome,
    totalExpense,
    officeExpense,
    salaryExpense,
    commissionExpense,
    refundExpense,
    expenseBreakdown,
  } = useMemo(() => {
    let inc = 0;
    let exp = 0;
    let sal = 0;
    let comm = 0;
    let ref = 0;
    const byCat = new Map<string, number>();
    for (const j of journals) {
      const isNonCashCreditNote =
        String(j.description || '').trim().toUpperCase().startsWith('[CREDIT_NOTE]') ||
        String(j.description || '').trim().toUpperCase().startsWith('[ADJUSTMENT]') ||
        (j.lines ?? []).some(
          (x) =>
            x.account?.code === '1020-AR' &&
            (Number(x.credit || 0) > 0 || Number(x.debit || 0) > 0),
        );
      for (const l of j.lines ?? []) {
        const code = l.account?.code || '';
        // Treat 4900-REFUNDS as contra-revenue regardless of legacy DB account type.
        // Only count actual cash refunds here; non-cash credit note adjustments reduce AR, not cash.
        if (code === '4900-REFUNDS') {
          if (!isNonCashCreditNote) {
            ref += Number(l.debit || 0) - Number(l.credit || 0);
          }
          continue;
        }
        if (l.account?.type === 'REVENUE') {
          inc += Number(l.credit || 0) - Number(l.debit || 0);
        }
        if (l.account?.type === 'EXPENSE') {
          const val = Number(l.debit || 0) - Number(l.credit || 0);
          exp += val;
          if (code === '5000-SALARY') sal += val;
          if (code === '5000-COMMISSION') comm += val;
          const label = l.account?.name || 'Other Expense';
          byCat.set(label, (byCat.get(label) ?? 0) + val);
        }
      }
    }
    const off = Math.max(0, exp - sal - comm);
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
      commissionExpense: comm,
      refundExpense: ref,
      expenseBreakdown:
        breakdown.length > 0 ? breakdown : [{ label: 'No Expenses Yet', value: 0, color: '#94a3b8' }],
    };
  }, [journals]);

  // invoiceCollected comes from cashAndBank.totalCollected (already net of refunds),
  // so refunds are shown for visibility without double-deducting from income or expenses.
  const combinedIncome = invoiceCollected + totalIncome;
  const netCashPosition = combinedIncome - totalExpense;

  const filteredJournals = useMemo(() => {
    const q = ledgerSearch.trim().toLowerCase();
    return journals.filter((j) => {
      const desc = cleanLedgerDescription(j.description);
      const hasExpenseLine = (j.lines ?? []).some(
        (l) => l.account?.type === 'EXPENSE' && l.account?.code !== '4900-REFUNDS',
      );
      const hasRevenueLine = (j.lines ?? []).some(
        (l) => l.account?.type === 'REVENUE' && l.account?.code !== '4900-REFUNDS',
      );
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
              Total Income
            </div>
            <div className="mt-1 text-2xl font-extrabold tabular-nums text-emerald-600">
              {combinedIncome.toLocaleString()}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              Invoice Collections (net): <strong>{invoiceCollected.toLocaleString()}</strong> • Other Income:{' '}
              <strong>{totalIncome.toLocaleString()}</strong>
              {refundExpense > 0 ? (
                <>
                  {' '}• Refunded: <strong>{refundExpense.toLocaleString()}</strong>
                </>
              ) : null}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Total Expenses
            </div>
            <div className="mt-1 text-2xl font-extrabold tabular-nums text-rose-600">
              {totalExpense.toLocaleString()}
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              Office/Custom: <strong>{officeExpense.toLocaleString()}</strong> • Payroll:{' '}
              <strong>{salaryExpense.toLocaleString()}</strong>
              {commissionExpense > 0 ? (
                <>
                  {' '}• Commission: <strong>{commissionExpense.toLocaleString()}</strong>
                </>
              ) : null}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Net Balance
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
            valuePrefix=""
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
            View-only mode: you can view and search company expenses.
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
            Add Daily Income / Expense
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
                  {k === 'EXPENSE' ? 'Expense' : 'Income'}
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
            placeholder="Amount"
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

        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Purpose / Note (where spent, voucher or receipt no.)..."
              className="h-10 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3"
            />
            <label className="inline-flex h-10 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3.5 text-xs font-semibold text-slate-700 transition hover:border-[#E2136E] hover:bg-pink-50/40 hover:text-[#E2136E]">
              <Paperclip className="h-3.5 w-3.5" />
              <span>{receiptFileName ? 'Change Bill' : 'Attach Bill'}</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf"
                onChange={handleReceiptSelect}
                className="sr-only"
              />
            </label>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#E2136E] px-5 font-bold text-white shadow-sm hover:bg-[#c8105f] disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              {saving ? 'Posting...' : `Post ${kind === 'EXPENSE' ? 'Expense' : 'Income'} Entry`}
            </button>
          </div>

          {receiptDataUrl && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/60 px-3 py-2">
              <div className="flex min-w-0 items-center gap-2.5">
                {receiptMimeType.startsWith('image/') ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={receiptDataUrl}
                    alt="Receipt preview"
                    className="h-10 w-10 shrink-0 rounded-lg border border-emerald-200 object-cover"
                  />
                ) : (
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white text-rose-600 shadow-sm">
                    <FileText className="h-5 w-5" />
                  </div>
                )}
                <div className="min-w-0">
                  <div className="truncate text-xs font-bold text-slate-900">
                    {receiptFileName}
                  </div>
                  <div className="text-[11px] text-emerald-700">
                    {formatFileSize(receiptSize)} • Ready to attach
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={clearReceipt}
                title="Remove receipt"
                className="rounded-lg p-1.5 text-slate-500 transition hover:bg-white hover:text-rose-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}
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
              <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                <span>{new Date(j.entryDate).toLocaleDateString()}</span>
                {j.receipt && (
                  <button
                    type="button"
                    onClick={() => void openReceiptPreview(j)}
                    className="inline-flex items-center gap-1 rounded-full border border-pink-200 bg-pink-50 px-2.5 py-0.5 text-[11px] font-bold text-[#E2136E] hover:bg-pink-100"
                  >
                    <Eye className="h-3 w-3" />
                    View Bill
                  </button>
                )}
              </div>
              <div className="space-y-1 border-t border-slate-100 pt-2 text-[11px] text-slate-600">
                {(j.lines ?? []).map((l) => (
                  <div key={l.id} className="flex justify-between tabular-nums">
                    <span>{l.account?.name ?? 'Account'}</span>
                    <span className="font-semibold">
                      {(Number(l.debit) > 0
                        ? Number(l.debit)
                        : Number(l.credit)
                      ).toLocaleString()}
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
              <th className="px-4 py-3 font-semibold">Accounts &amp; Amounts</th>
              <th className="px-4 py-3 font-semibold">Bill / Receipt</th>
              <th className="px-4 py-3 font-semibold">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredJournals.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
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
                        {(Number(l.debit) > 0
                          ? Number(l.debit)
                          : Number(l.credit)
                        ).toLocaleString()}
                      </div>
                    ))}
                  </td>
                  <td className="px-4 py-3">
                    {j.receipt ? (
                      <button
                        type="button"
                        onClick={() => void openReceiptPreview(j)}
                        className="inline-flex items-center gap-1 rounded-full border border-pink-200 bg-pink-50 px-2.5 py-1 text-[11px] font-bold text-[#E2136E] transition hover:bg-pink-100"
                      >
                        <Eye className="h-3 w-3" />
                        View Bill
                      </button>
                    ) : (
                      <span className="text-[11px] text-slate-300">—</span>
                    )}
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

      {/* Receipt / Bill Preview Modal */}
      {viewingReceipt && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
          onClick={closeReceiptPreview}
        >
          <div
            className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-pink-50 px-2.5 py-0.5 text-[11px] font-bold text-[#E2136E]">
                    {viewingReceipt.entryNumber}
                  </span>
                  <span className="text-[11px] text-slate-500">
                    {new Date(viewingReceipt.entryDate).toLocaleDateString()}
                  </span>
                </div>
                <div className="mt-1 truncate text-sm font-bold text-slate-900">
                  {viewingReceipt.description}
                </div>
                <div className="truncate text-[11px] text-slate-500">
                  {viewingReceipt.receipt.fileName} • {formatFileSize(viewingReceipt.receipt.fileSizeBytes)}
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {receiptBlobUrl && (
                  <a
                    href={receiptBlobUrl}
                    download={viewingReceipt.receipt.fileName}
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 hover:border-[#E2136E] hover:text-[#E2136E]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download
                  </a>
                )}
                <button
                  type="button"
                  onClick={closeReceiptPreview}
                  className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="flex flex-1 items-center justify-center overflow-auto bg-slate-50 p-4">
              {receiptLoading ? (
                <div className="py-16 text-xs font-semibold text-slate-500">
                  Loading receipt...
                </div>
              ) : receiptBlobUrl ? (
                viewingReceipt.receipt.mimeType.startsWith('image/') ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={receiptBlobUrl}
                    alt={viewingReceipt.receipt.fileName}
                    className="max-h-[68vh] w-auto rounded-xl border border-slate-200 bg-white object-contain shadow-sm"
                  />
                ) : (
                  <iframe
                    src={receiptBlobUrl}
                    title={viewingReceipt.receipt.fileName}
                    className="h-[68vh] w-full rounded-xl border border-slate-200 bg-white"
                  />
                )
              ) : null}
            </div>
          </div>
        </div>
      )}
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
      isActive?: boolean;
      isDeleted?: boolean;
      contractStatus?: string | null;
      branch?: { id?: string; name?: string; code?: string; address?: string; phone?: string | null; email?: string | null } | null;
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
  const [payoutAmount, setPayoutAmount] = useState('');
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
  const [activeMonth, setActiveMonth] = useState(() =>
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka' }).format(new Date()).slice(0, 7),
  );
  const activeMonthInitializedRef = React.useRef(false);
  const [generateOpen, setGenerateOpen] = useState(false);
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

  const shiftMonth = (ym: string, delta: number) => {
    const [y, m] = ym.split('-').map(Number);
    const d = new Date(y, (m || 1) - 1 + delta, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  };

  const formatMonthLabel = (ym: string) => {
    const [y, m] = ym.split('-').map(Number);
    if (!y || !m) return ym;
    return new Date(y, m - 1, 1).toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
  };

  const toCorporateSlip = (entry: {
    periodMonth: string;
    runStatus: string;
    item: PayrollRunRow['items'][number];
  }): CorporatePayslipData => {
    const snap = ((entry.item as unknown as { policySnapshot?: Record<string, unknown> }).policySnapshot ?? {}) as Record<string, unknown>;
    const isPaid = snap.payoutStatus === 'PAID';
    const empBranch = (
      entry.item.employee as unknown as {
        branch?: { name?: string; code?: string; address?: string; phone?: string | null; email?: string | null } | null;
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
      branchEmail: empBranch?.email ?? null,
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
    const trimmedAmt = payoutAmount.trim();
    const parsedAmt = Number(trimmedAmt);
    if (!trimmedAmt || !Number.isFinite(parsedAmt) || parsedAmt <= 0) {
      onError('Please enter a valid salary payout amount greater than zero.');
      return;
    }
    setPayingOut(true);
    try {
      const res = await fetch(`${API_BASE}/finance/payroll/items/${payoutTarget.item.id}/payout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          paymentMethod: payoutMethod,
          payoutAmount: parsedAmt,
          paidDate: payoutDate || undefined,
          referenceNo: payoutRef.trim() || undefined,
          remarks: payoutRemarks.trim() || undefined,
        }),
      });
      if (res.ok) {
        const updatedItem = await res.json();
        onNotice(
          `Salary (${parsedAmt.toLocaleString()}) paid to ${payoutTarget.item.employee?.fullName ?? 'Employee'} and updated everywhere.`,
        );
        const paidEntry = {
          periodMonth: payoutTarget.periodMonth,
          runStatus: 'PAID',
          item: { ...payoutTarget.item, ...updatedItem },
        };
        setPayoutTarget(null);
        setPayoutAmount('');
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
    const [runsRes, schRes, brRes] = await Promise.all([
      fetch(`${API_BASE}/finance/payroll`, { credentials: 'include' }),
      fetch(`${API_BASE}/finance/payroll/schedule`, { credentials: 'include' }),
      fetch(`${API_BASE}/organization/branches`, { credentials: 'include' }),
    ]);
    if (runsRes.ok) {
      const data: PayrollRunRow[] = await runsRes.json();
      setRuns(data);
      if (!activeMonthInitializedRef.current && data.length > 0) {
        const sorted = [...data].sort((a, b) => b.periodMonth.localeCompare(a.periodMonth));
        setActiveMonth((cur) => (data.some((r) => r.periodMonth === cur) ? cur : sorted[0].periodMonth));
        activeMonthInitializedRef.current = true;
      }
    } else {
      const err = await runsRes.json().catch(() => null);
      onError(err?.message ?? `Unable to load payroll runs (HTTP ${runsRes.status}).`);
    }
    if (schRes.ok) setScheduleCfg(await schRes.json());
    if (brRes.ok) {
      const list = await brRes.json();
      setBranches(
        Array.isArray(list)
          ? list.filter((b: { isActive?: boolean }) => b.isActive !== false)
          : [],
      );
    }
  }, [onError]);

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
        const data = await res.json().catch(() => null);
        const added = typeof data?.addedCount === 'number' ? data.addedCount : 0;
        if (data?.alreadyApproved) {
          onNotice(
            added > 0
              ? `Added ${added} new employee(s) to the ${periodMonth} payroll sheet.`
              : `No new employees to add. ${periodMonth} payroll is already ${data.status}.`,
          );
        } else {
          onNotice(`Generated payroll sheet for ${periodMonth}.`);
        }
        setActiveMonth(periodMonth);
        setGenerateOpen(false);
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

  const activeRun = useMemo(
    () => runs.find((r) => r.periodMonth === activeMonth) ?? null,
    [runs, activeMonth],
  );

  const payrollStats = useMemo(() => {
    let totalNet = 0;
    let totalPaidAmt = 0;
    let paidCount = 0;
    let totalItems = 0;
    if (activeRun) {
      for (const it of activeRun.items) {
        if (branchFilter !== 'ALL' && it.employee?.branchId !== branchFilter) continue;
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
    return {
      totalNet,
      totalPaidAmt,
      pendingAmt: Math.max(0, totalNet - totalPaidAmt),
      paidCount,
      totalItems,
    };
  }, [activeRun, branchFilter]);

  return (
    <div className="space-y-4">
      {/* Apple-Model Top Control Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-50 p-0.5">
            <button
              type="button"
              aria-label="Previous month"
              onClick={() => setActiveMonth((m) => shiftMonth(m, -1))}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 transition hover:bg-white hover:text-slate-900"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <input
              type="month"
              aria-label="Select Payroll Month"
              value={activeMonth}
              onChange={(e) => {
                if (e.target.value) setActiveMonth(e.target.value);
              }}
              className="h-8 bg-transparent px-2 text-xs font-extrabold text-slate-900 outline-none"
            />
            <button
              type="button"
              aria-label="Next month"
              onClick={() => setActiveMonth((m) => shiftMonth(m, 1))}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 transition hover:bg-white hover:text-slate-900"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          {activeRun?.scheduledPayDate ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-[11px] font-semibold text-slate-600">
              <Calendar className="h-3 w-3 text-[#E2136E]" />
              Pay Date:{' '}
              {new Date(activeRun.scheduledPayDate).toLocaleDateString('en-GB', {
                day: '2-digit',
                month: 'short',
                year: 'numeric',
              })}
            </span>
          ) : scheduleCfg.nextScheduledPayDate ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-[11px] font-semibold text-slate-600">
              <Calendar className="h-3 w-3 text-[#E2136E]" />
              Pay Day: {scheduleCfg.payDayOfMonth} ({scheduleCfg.payTiming === 'NEXT_MONTH' ? 'Next Month' : 'Same Month'})
            </span>
          ) : null}
          {runs.length > 0 && (
            <div className="hidden items-center gap-1 sm:flex">
              {[...runs]
                .sort((a, b) => b.periodMonth.localeCompare(a.periodMonth))
                .slice(0, 3)
                .map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setActiveMonth(r.periodMonth)}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition ${
                      activeMonth === r.periodMonth
                        ? 'bg-pink-50 text-[#E2136E] ring-1 ring-pink-200'
                        : 'text-slate-500 hover:bg-slate-100'
                    }`}
                  >
                    {formatMonthLabel(r.periodMonth)}
                  </button>
                ))}
            </div>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setScheduleOpen(true)}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 transition hover:border-[#E2136E] hover:text-[#E2136E]"
          >
            <Settings2 className="h-3.5 w-3.5" />
            Pay Day
          </button>
          <button
            type="button"
            onClick={() => {
              setPeriodMonth(activeMonth);
              setGenerateOpen(true);
            }}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#E2136E] px-4 text-xs font-bold text-white shadow-sm transition hover:bg-[#c8105f]"
          >
            <Plus className="h-3.5 w-3.5" />
            Generate Sheet
          </button>
        </div>
      </div>

      {/* Selected Month KPI Strip (Accurate — never sums duplicate months) */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Total Salary
          </div>
          <div className="mt-1 text-xl font-extrabold tabular-nums text-slate-900">
            {payrollStats.totalNet.toLocaleString()}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            {activeRun ? `${formatMonthLabel(activeMonth)} • ${payrollStats.totalItems} staff` : 'No sheet yet'}
          </div>
        </div>
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4 shadow-sm">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
            Paid
          </div>
          <div className="mt-1 text-xl font-extrabold tabular-nums text-emerald-700">
            {payrollStats.totalPaidAmt.toLocaleString()}
          </div>
          <div className="mt-0.5 text-[11px] text-emerald-700/80">
            {payrollStats.paidCount} / {payrollStats.totalItems} staff paid
          </div>
        </div>
        <div className="rounded-2xl border border-rose-200 bg-rose-50/40 p-4 shadow-sm">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-rose-700">
            Unpaid
          </div>
          <div className="mt-1 text-xl font-extrabold tabular-nums text-[#E2136E]">
            {payrollStats.pendingAmt.toLocaleString()}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            {Math.max(0, payrollStats.totalItems - payrollStats.paidCount)} staff unpaid
          </div>
        </div>
      </div>

      {/* Pay Day Settings Modal */}
      {scheduleOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
          onClick={() => setScheduleOpen(false)}
        >
          <form
            onSubmit={saveScheduleConfig}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl text-xs"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">Pay Day Settings</h3>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Set your monthly salary payment date rule.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setScheduleOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-700">
                  Pay Day (1–31)
                </label>
                <input
                  type="number"
                  min={1}
                  max={31}
                  value={scheduleCfg.payDayOfMonth}
                  placeholder="e.g. 5"
                  onChange={(e) =>
                    setScheduleCfg((prev) => ({
                      ...prev,
                      payDayOfMonth: Math.min(31, Math.max(1, Number(e.target.value || 1))),
                    }))
                  }
                  className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 font-bold"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold text-slate-700">
                  Pay Timing
                </label>
                <select
                  value={scheduleCfg.payTiming}
                  onChange={(e) =>
                    setScheduleCfg((prev) => ({
                      ...prev,
                      payTiming: e.target.value as 'NEXT_MONTH' | 'SAME_MONTH',
                    }))
                  }
                  className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 font-semibold"
                >
                  <option value="NEXT_MONTH">Next Month</option>
                  <option value="SAME_MONTH">Same Month</option>
                </select>
              </div>
            </div>
            <div className="space-y-2 rounded-xl bg-slate-50 p-3">
              <label className="flex cursor-pointer items-center gap-2 font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={scheduleCfg.proRataEnabled}
                  onChange={(e) =>
                    setScheduleCfg((prev) => ({ ...prev, proRataEnabled: e.target.checked }))
                  }
                  className="accent-[#E2136E]"
                />
                Partial month pay for new joiners
              </label>
              <label className="flex cursor-pointer items-center gap-2 font-semibold text-slate-700">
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
                Sync attendance summary
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setScheduleOpen(false)}
                className="h-9 rounded-xl border border-slate-200 px-4 font-semibold text-slate-600 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingSchedule}
                className="h-9 rounded-xl bg-[#E2136E] px-5 font-bold text-white hover:bg-[#c8105f] disabled:opacity-50"
              >
                {savingSchedule ? 'Saving...' : 'Save Settings'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Generate Monthly Payroll Sheet Modal */}
      {generateOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
          onClick={() => setGenerateOpen(false)}
        >
          <form
            onSubmit={handleGenerate}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl text-xs"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">Generate Payroll Sheet</h3>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Create monthly salary sheet for all active employees.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setGenerateOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-bold text-slate-700">
                Payroll Month
              </label>
              <input
                type="month"
                required
                value={periodMonth}
                onChange={(e) => setPeriodMonth(e.target.value)}
                className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 font-semibold"
              />
            </div>
            <label className="flex cursor-pointer items-center gap-2 rounded-xl bg-slate-50 p-3 font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={autoApprove}
                onChange={(e) => setAutoApprove(e.target.checked)}
                className="accent-[#E2136E]"
              />
              Approve immediately after generating
            </label>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setGenerateOpen(false)}
                className="h-9 rounded-xl border border-slate-200 px-4 font-semibold text-slate-600 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={generating}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#E2136E] px-5 font-bold text-white hover:bg-[#c8105f] disabled:opacity-50"
              >
                <Wallet className="h-3.5 w-3.5" />
                {generating ? 'Generating...' : 'Generate Sheet'}
              </button>
            </div>
          </form>
        </div>
      )}

      {activeRun && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm text-xs">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={staffSearch}
              onChange={(e) => setStaffSearch(e.target.value)}
              placeholder="Search employee by name or code..."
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

      {!activeRun ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-pink-50 text-[#E2136E]">
            <Calendar className="h-5 w-5" />
          </div>
          <div>
            <div className="text-sm font-bold text-slate-900">
              No payroll sheet for {formatMonthLabel(activeMonth)}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Generate a sheet for this month to start paying salaries.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setPeriodMonth(activeMonth);
              setGenerateOpen(true);
            }}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#E2136E] px-4 text-xs font-bold text-white shadow-sm hover:bg-[#c8105f]"
          >
            <Plus className="h-3.5 w-3.5" />
            Generate {formatMonthLabel(activeMonth)} Sheet
          </button>
        </div>
      ) : (
        [activeRun].map((run) => {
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
                    ? `Total Net Payable: ${(run.items ?? [])
                        .reduce((s, it) => s + Number(it.netPayable ?? 0), 0)
                        .toLocaleString()}`
                    : `Filtered Net Payable: ${filteredItems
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
                      {(it.employee?.isDeleted || it.employee?.isActive === false) && (
                        <span className="ml-1.5 rounded bg-slate-200 px-1.5 py-0.5 text-[9.5px] font-bold text-slate-600">
                          {it.employee?.isDeleted ? 'Deleted Account' : 'Former Staff'}
                        </span>
                      )}
                    </div>
                    <span className="font-extrabold tabular-nums text-[#E2136E]">
                      {Number(it.netPayable).toLocaleString()}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-600 tabular-nums">
                    Basic Salary: {Number(it.basicSalary).toLocaleString()}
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
                        onClick={() => {
                          setPayoutAmount(String(Number(it.netPayable ?? 0)));
                          setPayoutTarget({
                            periodMonth: run.periodMonth,
                            runStatus: run.status,
                            item: it,
                          });
                        }}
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
                          {(it.employee?.isDeleted || it.employee?.isActive === false) && (
                            <span className="ml-1.5 rounded bg-slate-200 px-1.5 py-0.5 text-[9.5px] font-bold text-slate-600">
                              {it.employee?.isDeleted ? 'Deleted Account' : 'Former Staff'}
                            </span>
                          )}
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
                        {Number(it.basicSalary).toLocaleString()}
                      </td>
                      <td className="px-4 py-2 text-right font-bold tabular-nums text-slate-900">
                        {Number(it.netPayable).toLocaleString()}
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
                              onClick={() => {
                                setPayoutAmount(String(Number(it.netPayable ?? 0)));
                                setPayoutTarget({
                                  periodMonth: run.periodMonth,
                                  runStatus: run.status,
                                  item: it,
                                });
                              }}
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
                    {(Number(payoutAmount) > 0
                      ? Number(payoutAmount)
                      : Number(payoutTarget.item.netPayable)
                    ).toLocaleString()}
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
                  Salary Amount to Pay (Editable)
                </label>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  required
                  value={payoutAmount}
                  onChange={(e) => setPayoutAmount(e.target.value)}
                  placeholder="Enter exact salary amount"
                  className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-bold tabular-nums text-slate-900 outline-none focus:border-[#E2136E]"
                />
                {(() => {
                  const orig = Number(payoutTarget.item.netPayable ?? 0);
                  const next = Number(payoutAmount);
                  if (!Number.isFinite(next) || next <= 0 || next === orig) return null;
                  const diff = next - orig;
                  return (
                    <p className="mt-1 text-[10.5px] font-semibold text-amber-700">
                      Original: {orig.toLocaleString()} → New: {next.toLocaleString()} (
                      {diff > 0 ? `+${diff.toLocaleString()}` : diff.toLocaleString()}) • Will
                      update Total Salary, Ledger, Reports &amp; Payslip PDF.
                    </p>
                  );
                })()}
              </div>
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
  ruleType?: string | null;
  rateOrAmount?: string | null;
  status: string;
  createdAt: string;
  employee?: {
    id: string;
    fullName: string;
    employeeCode: string;
    position?: string | null;
  } | null;
  serviceCase?: {
    caseCode: string;
    category: string;
    destination?: string | null;
    customer?: { fullName: string; customerCode: string } | null;
  } | null;
  branch?: {
    id: string;
    name: string;
    code: string;
    address?: string | null;
    city?: string | null;
    country?: string | null;
    phone?: string | null;
    email?: string | null;
  } | null;
}

export function CommissionEnginePanel({
  onNotice,
  onError,
}: {
  onNotice: (m: string) => void;
  onError: (m: string) => void;
}) {
  const { settings: company } = useCompanySettings();
  const [commissions, setCommissions] = useState<CommissionRow[]>([]);
  const [printOpen, setPrintOpen] = useState(false);
  const [slipTarget, setSlipTarget] = useState<CommissionRow | null>(null);
  const [downloadingSlip, setDownloadingSlip] = useState(false);
  const [confirmSettle, setConfirmSettle] = useState<CommissionRow | null>(null);
  const [commMethod, setCommMethod] = useState('CASH');
  const [commSearch, setCommSearch] = useState('');
  const [commFilter, setCommFilter] = useState<'ALL' | 'APPROVED' | 'SETTLED'>('ALL');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSlipTarget(null);
        setPrintOpen(false);
        setConfirmSettle(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const buildSlipNumber = (c: CommissionRow) =>
    `FF-COM-${c.id.slice(0, 8).toUpperCase()}`;

  const handleDownloadSlipPdf = async (c: CommissionRow) => {
    setDownloadingSlip(true);
    try {
      const slipNumber = buildSlipNumber(c);
      const baseAmt = Number(c.baseAmount || 0);
      const commAmt = Number(c.commissionAmt || 0);
      const computedPct = baseAmt > 0 ? ((commAmt / baseAmt) * 100).toFixed(1) : null;
      const ruleLabel = c.ruleType
        ? `${humanizeStatusLabel(c.ruleType)}${c.rateOrAmount ? ` (${c.rateOrAmount})` : ''}`
        : computedPct
          ? `${computedPct}%`
          : 'Standard';
      await downloadCommissionSlipPdf({
        slipNumber,
        employeeName: c.employee?.fullName ?? 'Employee',
        employeeCode: c.employee?.employeeCode ?? '—',
        position: c.employee?.position ?? 'Staff',
        caseCode: c.serviceCase?.caseCode ?? '—',
        serviceCategory: humanizeStatusLabel(c.serviceCase?.category),
        customerName: c.serviceCase?.customer?.fullName ?? null,
        customerCode: c.serviceCase?.customer?.customerCode ?? null,
        baseAmount: baseAmt,
        commissionAmount: commAmt,
        ruleLabel,
        status: c.status,
        issuedAt: new Date(c.createdAt).toLocaleDateString('en-GB', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
        }),
        branchName: c.branch?.name ?? null,
        branchCode: c.branch?.code ?? null,
        branchAddress: c.branch?.address ?? null,
        branchCity: c.branch?.city ?? null,
        branchPhone: c.branch?.phone ?? null,
        branchEmail: c.branch?.email ?? null,
      });
    } finally {
      setDownloadingSlip(false);
    }
  };

  const loadCommissions = useCallback(async () => {
    const res = await fetch(`${API_BASE}/finance/commissions`, {
      credentials: 'include',
    });
    if (res.ok) {
      setCommissions(await res.json());
    } else {
      const err = await res.json().catch(() => null);
      onError(err?.message ?? `Unable to load commissions (HTTP ${res.status}).`);
    }
  }, [onError]);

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
        `Settled ${Number(c.commissionAmt).toLocaleString()} commission for ${c.employee?.fullName ?? 'Employee'} (${paymentMethod}).`,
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
            {(unpaidTotal + settledTotal).toLocaleString()}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Available (Unpaid Wallet)
          </div>
          <div className="mt-1 text-2xl font-extrabold tabular-nums text-[#E2136E]">
            {unpaidTotal.toLocaleString()}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Settled (Paid Out)
          </div>
          <div className="mt-1 text-2xl font-extrabold tabular-nums text-emerald-600">
            {settledTotal.toLocaleString()}
          </div>
        </div>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5 text-sm font-bold text-slate-900">
          <span className="flex items-center gap-2">
            <BadgePercent className="h-4 w-4 text-[#E2136E]" />
            Staff Commissions ({filteredCommissions.length})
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
        {/* Mobile Commission Cards */}
        <div className="divide-y divide-slate-100 md:hidden">
          {filteredCommissions.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-slate-400">
              No matching commissions found.
            </div>
          ) : (
            filteredCommissions.map((c) => (
              <div key={`mob-comm-${c.id}`} className="space-y-2 p-4 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-bold text-slate-900">
                      {c.employee?.fullName ?? 'Employee'}
                    </div>
                    <div className="text-[10.5px] text-slate-500">
                      {c.employee?.employeeCode} •{' '}
                      <span className="font-semibold text-[#E2136E]">
                        {c.serviceCase?.caseCode ?? '—'}
                      </span>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                      c.status === 'SETTLED'
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-pink-50 text-[#E2136E]'
                    }`}
                  >
                    {humanizeStatusLabel(c.status)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px] tabular-nums">
                  <span className="text-slate-500">
                    Base: {Number(c.baseAmount).toLocaleString()}
                  </span>
                  <span className="font-extrabold text-emerald-700">
                    Comm: {Number(c.commissionAmt).toLocaleString()}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setSlipTarget(c)}
                    className="inline-flex h-8 flex-1 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-[11px] font-semibold text-slate-700 hover:border-[#E2136E] hover:text-[#E2136E]"
                  >
                    <FileText className="h-3.5 w-3.5" /> Slip Details
                  </button>
                  {c.status === 'SETTLED' ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Paid Out
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmSettle(c)}
                      className="inline-flex h-8 flex-1 items-center justify-center gap-1 rounded-lg bg-[#E2136E] px-3 text-[11px] font-semibold text-white hover:bg-[#c8105f]"
                    >
                      <Coins className="h-3.5 w-3.5" /> Settle / Pay Out
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
        <table className="hidden w-full text-left text-xs md:table">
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
                    {Number(c.baseAmount).toLocaleString()}
                  </td>
                  <td className="px-4 py-3 text-right font-extrabold tabular-nums text-emerald-700">
                    {Number(c.commissionAmt).toLocaleString()}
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
                    <div className="inline-flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSlipTarget(c)}
                        className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:border-[#E2136E] hover:text-[#E2136E]"
                      >
                        <FileText className="h-3 w-3" /> Commission Slip
                      </button>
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
                    </div>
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
                  {company.companyName || 'Fly Foreign'} • Commission Statement
                </div>
                <h3 className="text-lg font-extrabold text-slate-900">
                  Earned: {(unpaidTotal + settledTotal).toLocaleString()} • Settled: 
                  {settledTotal.toLocaleString()} • Due: {unpaidTotal.toLocaleString()}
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
                      {Number(c.commissionAmt).toLocaleString()}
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

      {/* Commission Slip Details Modal with Download PDF */}
      {slipTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          onClick={() => setSlipTarget(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl text-xs"
          >
            <div className="h-1.5 w-full bg-[#E2136E]" />
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-6 py-4">
              <div>
                <div className="text-[10.5px] font-extrabold uppercase tracking-wider text-[#E2136E]">
                  {company.companyName || 'Fly Foreign'} • Commission Slip Details
                </div>
                <h3 className="mt-0.5 text-base font-extrabold text-slate-900">
                  {buildSlipNumber(slipTarget)}
                </h3>
                <p className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-500">
                  <Building2 className="h-3.5 w-3.5 text-[#E2136E]" />
                  {slipTarget.branch
                    ? `${slipTarget.branch.name} (${slipTarget.branch.code})${
                        slipTarget.branch.address ? ` — ${slipTarget.branch.address}` : ''
                      }`
                    : 'Branch Not Assigned'}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setSlipTarget(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 p-6">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#E2136E]">
                    Employee / Beneficiary
                  </div>
                  <div className="mt-1 text-sm font-extrabold text-slate-900">
                    {slipTarget.employee?.fullName ?? 'Employee'}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-600">
                    ID: <span className="font-mono font-semibold">{slipTarget.employee?.employeeCode ?? '—'}</span>
                    {slipTarget.employee?.position ? ` • ${slipTarget.employee.position}` : ''}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#E2136E]">
                    Service File &amp; Client
                  </div>
                  <div className="mt-1 font-mono text-sm font-extrabold text-slate-900">
                    {slipTarget.serviceCase?.caseCode ?? '—'}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-600">
                    {humanizeStatusLabel(slipTarget.serviceCase?.category)}
                    {slipTarget.serviceCase?.customer?.fullName
                      ? ` • ${slipTarget.serviceCase.customer.fullName}`
                      : ''}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 rounded-xl border border-slate-200 bg-white p-4">
                <div>
                  <div className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
                    Base Amount
                  </div>
                  <div className="mt-1 text-base font-extrabold tabular-nums text-slate-800">
                    {Number(slipTarget.baseAmount || 0).toLocaleString()}
                  </div>
                </div>
                <div>
                  <div className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
                    Commission
                  </div>
                  <div className="mt-1 text-base font-extrabold tabular-nums text-emerald-600">
                    {Number(slipTarget.commissionAmt || 0).toLocaleString()}
                  </div>
                </div>
                <div>
                  <div className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
                    Status
                  </div>
                  <div className="mt-1">
                    <span
                      className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        slipTarget.status === 'SETTLED'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-pink-50 text-[#E2136E]'
                      }`}
                    >
                      {humanizeStatusLabel(slipTarget.status)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4">
                <span className="text-[11px] text-slate-400">
                  Recorded:{' '}
                  {new Date(slipTarget.createdAt).toLocaleDateString('en-GB', {
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric',
                  })}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSlipTarget(null)}
                    className="h-9 rounded-xl border border-slate-200 px-4 font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Close
                  </button>
                  <button
                    type="button"
                    disabled={downloadingSlip}
                    onClick={() => handleDownloadSlipPdf(slipTarget)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#E2136E] px-4 font-semibold text-white shadow-xs transition hover:bg-[#c8105f] disabled:opacity-60"
                  >
                    <Download className="h-3.5 w-3.5" />
                    {downloadingSlip ? 'Generating PDF...' : 'Download PDF'}
                  </button>
                </div>
              </div>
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
              Mark <strong>{Number(confirmSettle.commissionAmt).toLocaleString()}</strong> commission for{' '}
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

export { ProfitLossPanel as FinancialStatementsPanel } from './ProfitLossPanel';
