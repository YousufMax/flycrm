'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { AppShell } from '@/components/AppShell';
import {
  CommissionEnginePanel,
  DoubleEntryGlPanel,
  FinancialStatementsPanel,
  PayrollGeneratorPanel,
} from '@/components/finance/FinanceLiveSubTabs';
import { ContourLineChart } from '@/components/ui/contour-line-chart';
import { InteractiveDonutCard } from '@/components/ui/interactive-donut-card';
import { amountToWords } from '@/lib/number-to-words';
import {
  BadgePercent,
  CheckCircle2,
  CreditCard,
  Download,
  FileSpreadsheet,
  Lock,
  MoreHorizontal,
  Plus,
  Printer,
  QrCode,
  RotateCcw,
  Upload,
  X,
} from 'lucide-react';

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

function formatFinEnum(val?: string | null): string {
  return (val ?? '')
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

interface InvoiceRow {
  id: string;
  companyId: string;
  invoiceNumber: string;
  invoiceType: string;
  subtotal: string;
  discount: string;
  taxAmount: string;
  totalAmount: string;
  paidAmount: string;
  currency: string;
  status: string;
  consultantName?: string | null;
  ceoName?: string | null;
  officeAdminName?: string | null;
  paymentSlipUrl?: string | null;
  qrVerifyToken: string;
  issuedAt?: string | null;
  createdAt: string;
  serviceCase: {
    id: string;
    caseCode: string;
    orderCode?: string | null;
    category: string;
    destination?: string | null;
    customer: {
      id: string;
      customerCode: string;
      barcodeCode?: string | null;
      customerType: string;
      title?: string | null;
      fullName: string;
      countryCode?: string | null;
      phone: string;
      whatsappNumber?: string | null;
      email?: string | null;
      presentAddress?: string | null;
      city?: string | null;
      country?: string | null;
    };
  };
}

interface CaseOption {
  id: string;
  companyId: string;
  branchId: string;
  caseCode: string;
  orderCode?: string | null;
  category: string;
  destination?: string | null;
  regularPrice?: string;
  discount?: string;
  sellingPrice: string;
  advancePayment?: string;
  customer: { fullName: string; customerCode: string };
}

interface CategorySetting {
  code: string;
  name: string;
  allowCustomerPaymentUpload: boolean;
}

export default function FinancePage() {
  const [tab, setTab] = useState<'invoices' | 'accounting' | 'statements' | 'payroll' | 'commissions'>('invoices');
  const [invoices, setInvoices] = useState<InvoiceRow[]>([]);
  const [cases, setCases] = useState<CaseOption[]>([]);
  const [catSettings, setCatSettings] = useState<CategorySetting[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Create Invoice Modal
  const [showCreate, setShowCreate] = useState(false);
  const [selectedCaseId, setSelectedCaseId] = useState('');
  const [invoiceType, setInvoiceType] = useState('MAIN');
  const [regularPrice, setRegularPrice] = useState('0');
  const [discount, setDiscount] = useState('0');
  const [advancePaid, setAdvancePaid] = useState('0');
  const [consultantName, setConsultantName] = useState('Fly Foreign Consultant');
  const [ceoName, setCeoName] = useState('CEO — Fly Foreign');
  const [officeAdminName, setOfficeAdminName] = useState('Office Admin / Authority');

  // Record Payment Modal
  const [payInv, setPayInv] = useState<InvoiceRow | null>(null);
  const [payAmount, setPayAmount] = useState('0');
  const [payMethod, setPayMethod] = useState('CASH');
  const [payRef, setPayRef] = useState('');

  // Print / Download 2-Copy Invoice Modal
  const [printInv, setPrintInv] = useState<InvoiceRow | null>(null);

  // Refund / Credit Note Modal
  const [refundInv, setRefundInv] = useState<InvoiceRow | null>(null);
  const [refundKind, setRefundKind] = useState<'REFUND' | 'CREDIT_NOTE'>('REFUND');
  const [refundMethod, setRefundMethod] = useState('CASH');
  const [refundAmount, setRefundAmount] = useState('0');
  const [refundReason, setRefundReason] = useState('');

  const submitRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refundInv) return;
    setError(null);
    const res = await fetch(`${API_BASE}/finance/invoices/${refundInv.id}/refund`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        kind: refundKind,
        method: refundMethod,
        amount: refundAmount,
        reason: refundReason,
      }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(body?.message || 'Refund / Credit Note failed.');
      return;
    }
    setNotice(
      `Issued ${body.creditNote?.creditNoteNumber ?? refundKind} on ${refundInv.invoiceNumber}.`,
    );
    setRefundInv(null);
    setRefundReason('');
    await loadAll();
  };

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [invRes, caseRes, catRes] = await Promise.all([
        fetch(`${API_BASE}/finance/invoices`, { credentials: 'include' }),
        fetch(`${API_BASE}/operations/cases`, { credentials: 'include' }),
        fetch(`${API_BASE}/config-center/categories`, { credentials: 'include' }),
      ]);
      if (invRes.ok) setInvoices(await invRes.json());
      if (caseRes.ok) {
        const cs: CaseOption[] = await caseRes.json();
        setCases(cs);
        if (cs.length > 0 && !selectedCaseId) {
          setSelectedCaseId(cs[0].id);
          setRegularPrice(String(Number(cs[0].regularPrice ?? cs[0].sellingPrice) || 0));
          setDiscount(String(Number(cs[0].discount ?? 0) || 0));
          setAdvancePaid(String(Number(cs[0].advancePayment ?? 0) || 0));
        }
      }
      if (catRes.ok) setCatSettings(await catRes.json());
    } finally {
      setLoading(false);
    }
  }, [selectedCaseId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSelectCase = (id: string) => {
    setSelectedCaseId(id);
    const sc = cases.find((c) => c.id === id);
    if (sc) {
      setRegularPrice(String(Number(sc.regularPrice ?? sc.sellingPrice) || 0));
      setDiscount(String(Number(sc.discount ?? 0) || 0));
      setAdvancePaid(String(Number(sc.advancePayment ?? 0) || 0));
    }
  };

  const createInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!selectedCaseId) return;
    const res = await fetch(`${API_BASE}/finance/invoices`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        serviceCaseId: selectedCaseId,
        invoiceType,
        subtotal: regularPrice || '0',
        discount: discount || '0',
        paidAmount: advancePaid || '0',
        currency: 'BDT',
        consultantName,
        ceoName,
        officeAdminName,
      }),
    });
    if (res.ok) {
      const created = await res.json();
      setShowCreate(false);
      setNotice(`Invoice ${created.invoiceNumber} issued.`);
      await loadAll();
    } else {
      const data = await res.json();
      setError(data?.message ?? 'Failed to issue invoice.');
    }
  };

  const submitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payInv) return;
    setError(null);
    const res = await fetch(`${API_BASE}/finance/payments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        companyId: payInv.companyId,
        invoiceId: payInv.id,
        idempotencyKey: `PAY-${payInv.id}-${Date.now()}`,
        method: payMethod,
        amount: payAmount,
        referenceNo: payRef.trim() || undefined,
      }),
    });
    if (res.ok) {
      setNotice(`Payment of ৳${payAmount} recorded for ${payInv.invoiceNumber}.`);
      setPayInv(null);
      setPayRef('');
      await loadAll();
    } else {
      const data = await res.json();
      setError(data?.message ?? 'Payment failed.');
    }
  };

  const uploadPaymentSlip = async (inv: InvoiceRow, file: File | undefined) => {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setError('Payment slip must be 2 MB or smaller.');
      return;
    }
    setError(null);
    const reader = new FileReader();
    reader.onload = async () => {
      const res = await fetch(`${API_BASE}/finance/invoices/${inv.id}/payment-slip`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ dataUrl: String(reader.result) }),
      });
      if (res.ok) {
        setNotice(`Payment slip uploaded for ${inv.invoiceNumber}.`);
        await loadAll();
      } else {
        const data = await res.json();
        setError(data?.message ?? 'Upload blocked by sector settings.');
      }
    };
    reader.readAsDataURL(file);
  };

  const getTermsText = (category: string) => {
    if (category === 'AIR_TICKET') {
      return 'ফ্লাইট ডিলে, ক্যান্সেল বা শিডিউল সংক্রান্ত কোনো সমস্যার জন্য সংশ্লিষ্ট এয়ারলাইন্স কোম্পানির সাথে যোগাযোগ করতে হবে; ফ্লাই ফরেন এর দায়ভার নেবে না। (For any flight delay, cancellation, or schedule issue, contact the respective airline; Fly Foreign assumes no liability.)';
    }
    return 'কোনো ধরনের ভিসা রিফিউজ বা রিজেক্ট অ্যাম্বাসির সিদ্ধান্তের ওপর নির্ভরশীল; ফ্লাই ফরেন এর জন্য দায়ী নয়। (Any visa refusal or rejection depends on the Embassy; Fly Foreign is not responsible.)';
  };

  return (
    <AppShell title="Finance & Invoicing">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4 print:hidden">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-extrabold tracking-tight text-slate-900">
            <FileSpreadsheet className="h-6 w-6 text-[#E2136E]" />
            Invoices, Payments, Accounting &amp; Commissions
          </h1>
        </div>

        {tab === 'invoices' && (
          <button
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#E2136E] px-4 text-xs font-semibold text-white hover:bg-[#c8105f]"
          >
            <Plus className="h-3.5 w-3.5" /> Issue New Invoice
          </button>
        )}
      </div>

      <div className="mb-6 flex gap-2 overflow-x-auto pb-1 md:flex-wrap print:hidden">
        {[
          { id: 'invoices', label: `Invoices & Payments (${invoices.length})` },
          { id: 'accounting', label: 'Double-Entry GL (আয়-ব্যয়)' },
          { id: 'statements', label: 'P&L & Branch Reports' },
          { id: 'payroll', label: 'Payroll & Bi-Weekly Benefits' },
          { id: 'commissions', label: 'Commission Engine' },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id as typeof tab)}
            className={`shrink-0 rounded-xl px-4 py-2 text-xs font-semibold transition ${
              tab === item.id
                ? 'bg-[#E2136E] text-white shadow-sm'
                : 'border border-slate-200 bg-white text-slate-600 hover:border-[#E2136E]/40'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {notice && (
        <div className="mb-4 flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800 print:hidden">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4" />
            {notice}
          </span>
          <button type="button" onClick={() => setNotice(null)}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
      {error && (
        <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-800 print:hidden">
          {error}
        </div>
      )}

      {tab === 'invoices' && (
        <div className="space-y-6 print:hidden">
          {invoices.length > 0 && (
            <>
              <ContourLineChart
                title="Latest 12 Invoices vs Collected Payments"
                subtitle="Most recent 12 invoices — billed crest vs collected cash/bKash ribbon"
                topLabel="Total Invoiced (Top 12)"
                baseLabel="Collected Paid"
                spreadLabel="Outstanding Due"
                data={invoices.slice(0, 12).map((inv) => ({
                  id: inv.id,
                  label: inv.invoiceNumber.replace('FF-INV-', 'INV-'),
                  subtitle: inv.serviceCase?.customer?.fullName ?? inv.status,
                  top: Math.max(0, Number(inv.totalAmount || 0)),
                  base: Math.max(0, Number(inv.paidAmount || 0)),
                }))}
              />
              <div className="grid gap-4 lg:grid-cols-3">
              <InteractiveDonutCard
                title="Billing & Collection Breakdown"
                totalLabel="Total Invoiced"
                size={180}
                strokeWidth={22}
                data={[
                  {
                    label: 'Collected (Paid)',
                    value: invoices.reduce((s, i) => s + Number(i.paidAmount || 0), 0),
                    color: '#10b981',
                  },
                  {
                    label: 'Outstanding Due',
                    value: invoices.reduce(
                      (s, i) =>
                        s + Math.max(0, Number(i.totalAmount || 0) - Number(i.paidAmount || 0)),
                      0,
                    ),
                    color: '#E2136E',
                  },
                  {
                    label: 'Discount Given',
                    value: invoices.reduce((s, i) => s + Number(i.discount || 0), 0),
                    color: '#f59e0b',
                  },
                ]}
              />
              <div className="grid grid-cols-2 gap-3 lg:col-span-2">
                <div className="flex flex-col justify-center rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Total Invoices
                  </div>
                  <div className="mt-1 text-2xl font-extrabold tabular-nums text-slate-900">
                    {invoices.length}
                  </div>
                </div>
                <div className="flex flex-col justify-center rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Collected Payments
                  </div>
                  <div className="mt-1 text-2xl font-extrabold tabular-nums text-emerald-600">
                    ৳
                    {invoices
                      .reduce((s, i) => s + Number(i.paidAmount || 0), 0)
                      .toLocaleString()}
                  </div>
                </div>
                <div className="flex flex-col justify-center rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Total Due Receivable
                  </div>
                  <div className="mt-1 text-2xl font-extrabold tabular-nums text-[#E2136E]">
                    ৳
                    {invoices
                      .reduce(
                        (s, i) =>
                          s + Math.max(0, Number(i.totalAmount || 0) - Number(i.paidAmount || 0)),
                        0,
                      )
                      .toLocaleString()}
                  </div>
                </div>
                <div className="flex flex-col justify-center rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Fully Paid Bills
                  </div>
                  <div className="mt-1 text-2xl font-extrabold tabular-nums text-slate-900">
                    {invoices.filter((i) => i.status === 'PAID').length}
                  </div>
                </div>
              </div>
            </div>
            </>
          )}

          {showCreate && (
            <form
              onSubmit={createInvoice}
              className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <h2 className="text-sm font-bold text-slate-900">
                Issue Invoice (Single / Multiple / Separate Billing)
              </h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <select
                  value={selectedCaseId}
                  onChange={(e) => handleSelectCase(e.target.value)}
                  className="h-9 rounded-xl border border-slate-200 px-3 text-xs"
                >
                  {cases.map((sc) => (
                    <option key={sc.id} value={sc.id}>
                      {sc.orderCode ?? sc.caseCode} — {sc.customer.fullName} ({sc.category})
                    </option>
                  ))}
                </select>
                <select
                  value={invoiceType}
                  onChange={(e) => setInvoiceType(e.target.value)}
                  className="h-9 rounded-xl border border-slate-200 px-3 text-xs"
                >
                  <option value="MAIN">Main Invoice</option>
                  <option value="APPLICANT_SPECIFIC">Separate Applicant Billing</option>
                  <option value="PASSPORT_RECEIVE">Passport &amp; Docs Receive Billing</option>
                  <option value="SERVICE_SPECIFIC">Service Specific</option>
                  <option value="GROUP">Group Billing</option>
                </select>
                <input
                  value={consultantName}
                  onChange={(e) => setConsultantName(e.target.value)}
                  placeholder="Consultant Name"
                  className="h-9 rounded-xl border border-slate-200 px-3 text-xs"
                />
                <input
                  type="number"
                  value={regularPrice}
                  onChange={(e) => setRegularPrice(e.target.value)}
                  placeholder="Regular Price"
                  className="h-9 rounded-xl border border-slate-200 px-3 text-xs"
                />
                <input
                  type="number"
                  value={discount}
                  onChange={(e) => setDiscount(e.target.value)}
                  placeholder="Customised Discount"
                  className="h-9 rounded-xl border border-slate-200 px-3 text-xs"
                />
                <input
                  type="number"
                  value={advancePaid}
                  onChange={(e) => setAdvancePaid(e.target.value)}
                  placeholder="Advance Payment"
                  className="h-9 rounded-xl border border-slate-200 px-3 text-xs"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span>
                  Net Payable:{' '}
                  <strong>
                    ৳{Math.max(0, (Number(regularPrice) || 0) - (Number(discount) || 0)).toLocaleString()}
                  </strong>{' '}
                  ({amountToWords((Number(regularPrice) || 0) - (Number(discount) || 0), 'BDT')})
                </span>
                <button
                  type="submit"
                  className="h-9 rounded-xl bg-[#E2136E] px-5 font-semibold text-white"
                >
                  Issue Invoice
                </button>
              </div>
            </form>
          )}

          {/* Mobile Invoice Cards */}
          <div className="space-y-3 md:hidden">
            {loading ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-400">
                Loading invoices...
              </div>
            ) : invoices.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-400">
                No invoices issued yet.
              </div>
            ) : (
              invoices.map((inv) => {
                const total = Number(inv.totalAmount);
                const paid = Number(inv.paidAmount);
                const due = Math.max(0, total - paid);
                return (
                  <div
                    key={`mob-${inv.id}`}
                    className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-mono text-xs font-bold text-[#E2136E]">
                          {inv.invoiceNumber}
                        </div>
                        <div className="text-[10px] font-semibold text-slate-500">
                          {formatFinEnum(inv.invoiceType)}
                        </div>
                      </div>
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-bold text-slate-700">
                        {formatFinEnum(inv.status)}
                      </span>
                    </div>
                    <div className="mt-2 text-sm font-bold text-slate-900">
                      {inv.serviceCase?.customer?.fullName}
                    </div>
                    <div className="text-xs text-slate-500">
                      {formatFinEnum(inv.serviceCase?.category)} •{' '}
                      {inv.serviceCase?.destination ?? 'Global'}
                    </div>
                    <div className="mt-2.5 flex items-center justify-between border-t border-slate-100 pt-2.5 text-xs">
                      <span className="font-bold text-slate-900">
                        ৳{total.toLocaleString()}
                      </span>
                      <span className="text-[11px] font-semibold text-emerald-700">
                        Paid ৳{paid.toLocaleString()} •{' '}
                        <span className="text-rose-600">Due ৳{due.toLocaleString()}</span>
                      </span>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setPayInv(inv);
                          setPayAmount(String(due));
                        }}
                        className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700"
                      >
                        Pay
                      </button>
                      <button
                        type="button"
                        onClick={() => setPrintInv(inv)}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-800 hover:border-[#E2136E] hover:text-[#E2136E]"
                      >
                        PDF / 2-Copy
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRefundInv(inv);
                          setRefundKind(paid > 0 ? 'REFUND' : 'CREDIT_NOTE');
                          setRefundAmount(String(paid > 0 ? paid : total));
                        }}
                        className="rounded-lg border border-rose-200 bg-rose-50/70 px-2.5 py-1 text-[11px] font-semibold text-rose-700"
                      >
                        Refund
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="hidden overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm md:block">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Invoice &amp; Type</th>
                  <th className="px-4 py-3 font-semibold">Customer &amp; Order</th>
                  <th className="px-4 py-3 font-semibold">Sector &amp; Country</th>
                  <th className="px-4 py-3 font-semibold">Total / Paid / Due</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                      Loading invoices...
                    </td>
                  </tr>
                ) : invoices.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                      No invoices issued yet.
                    </td>
                  </tr>
                ) : (
                  invoices.map((inv) => {
                    const total = Number(inv.totalAmount);
                    const paid = Number(inv.paidAmount);
                    const due = Math.max(0, total - paid);
                    const catCfg = catSettings.find(
                      (c) => c.code === inv.serviceCase?.category,
                    );
                    const uploadAllowed = catCfg
                      ? catCfg.allowCustomerPaymentUpload
                      : true;

                    return (
                      <tr key={inv.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <div className="font-mono font-bold text-[#E2136E]">
                            {inv.invoiceNumber}
                          </div>
                          <div className="text-[10px] font-semibold text-slate-500">
                            {formatFinEnum(inv.invoiceType)}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-bold text-slate-900">
                            {inv.serviceCase?.customer?.fullName}
                          </div>
                          <div className="font-mono text-[10px] text-slate-500">
                            {inv.serviceCase?.customer?.customerCode} •{' '}
                            {inv.serviceCase?.orderCode ?? inv.serviceCase?.caseCode}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-semibold">
                            {formatFinEnum(inv.serviceCase?.category)}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {inv.serviceCase?.destination ?? 'Global'}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-bold text-slate-900">
                            ৳{total.toLocaleString()}
                          </div>
                          <div className="text-[11px] text-emerald-700">
                            Paid: ৳{paid.toLocaleString()} •{' '}
                            <span className="text-rose-600">
                              Due: ৳{due.toLocaleString()}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span className="whitespace-nowrap rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-700">
                            {formatFinEnum(inv.status)}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex flex-wrap justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setPayInv(inv);
                                setPayAmount(String(due));
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:border-[#E2136E] hover:text-[#E2136E]"
                            >
                              <CreditCard className="h-3 w-3" /> Pay
                            </button>
                            {uploadAllowed && (
                              <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:border-[#E2136E]">
                                <Upload className="h-3 w-3" />
                                {inv.paymentSlipUrl ? 'Slip OK' : 'Slip'}
                                <input
                                  type="file"
                                  accept=".pdf,.jpg,.jpeg,.png"
                                  className="hidden"
                                  onChange={(e) =>
                                    uploadPaymentSlip(inv, e.target.files?.[0])
                                  }
                                />
                              </label>
                            )}
                            <button
                              type="button"
                              onClick={() => setPrintInv(inv)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-800 shadow-2xs hover:border-[#E2136E] hover:text-[#E2136E]"
                            >
                              <Download className="h-3 w-3" /> PDF
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRefundInv(inv);
                                setRefundKind(paid > 0 ? 'REFUND' : 'CREDIT_NOTE');
                                setRefundAmount(String(paid > 0 ? paid : total));
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50/70 px-2 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                            >
                              <RotateCcw className="h-3 w-3" /> Refund
                            </button>
                            <Link
                              href={`/verify/${inv.qrVerifyToken}`}
                              prefetch={false}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:border-[#E2136E]"
                            >
                              <QrCode className="h-3 w-3" /> Verify
                            </Link>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'accounting' && (
        <DoubleEntryGlPanel onNotice={setNotice} onError={setError} />
      )}

      {tab === 'statements' && <FinancialStatementsPanel />}

      {tab === 'payroll' && (
        <PayrollGeneratorPanel onNotice={setNotice} onError={setError} />
      )}

      {tab === 'commissions' && (
        <CommissionEnginePanel onNotice={setNotice} onError={setError} />
      )}

      {/* Record Payment Modal */}
      {payInv && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 print:hidden">
          <form
            onSubmit={submitPayment}
            className="w-full max-w-md space-y-3 rounded-2xl bg-white p-6 shadow-xl text-xs"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold">
                Record Payment — {payInv.invoiceNumber}
              </h3>
              <button type="button" onClick={() => setPayInv(null)}>
                <X className="h-4 w-4 text-slate-500" />
              </button>
            </div>
            <input
              type="number"
              value={payAmount}
              onChange={(e) => setPayAmount(e.target.value)}
              placeholder="Amount"
              className="h-9 w-full rounded-xl border border-slate-200 px-3"
            />
            <select
              value={payMethod}
              onChange={(e) => setPayMethod(e.target.value)}
              className="h-9 w-full rounded-xl border border-slate-200 px-3"
            >
              <option value="CASH">Cash</option>
              <option value="BANK">Bank Transfer</option>
              <option value="CARD">Card</option>
              <option value="MOBILE_BANKING">Mobile Banking</option>
            </select>
            <input
              value={payRef}
              onChange={(e) => setPayRef(e.target.value)}
              placeholder="Transaction / Receipt Ref"
              className="h-9 w-full rounded-xl border border-slate-200 px-3"
            />
            <button
              type="submit"
              className="h-9 w-full rounded-xl bg-[#E2136E] font-semibold text-white"
            >
              Confirm Payment
            </button>
          </form>
        </div>
      )}

      {/* Refund / Credit Note Modal */}
      {refundInv && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 print:hidden">
          <form
            onSubmit={submitRefund}
            className="w-full max-w-md space-y-3 rounded-2xl bg-white p-6 shadow-xl text-xs"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-slate-900">
                Refund / Credit Note — {refundInv.invoiceNumber}
              </h3>
              <button type="button" onClick={() => setRefundInv(null)}>
                <X className="h-4 w-4 text-slate-500" />
              </button>
            </div>
            <select
              value={refundKind}
              onChange={(e) => setRefundKind(e.target.value as 'REFUND' | 'CREDIT_NOTE')}
              className="h-9 w-full rounded-xl border border-slate-200 px-3 font-semibold"
            >
              <option value="REFUND">Refund Confirmed Payment</option>
              <option value="CREDIT_NOTE">Credit Note / Charge Adjustment</option>
            </select>
            <select
              value={refundMethod}
              onChange={(e) => setRefundMethod(e.target.value)}
              className="h-9 w-full rounded-xl border border-slate-200 px-3"
            >
              <option value="CASH">Cash</option>
              <option value="BANK">Bank Transfer</option>
              <option value="MOBILE_BANKING">Mobile Banking</option>
            </select>
            <input
              type="number"
              min="1"
              required
              value={refundAmount}
              onChange={(e) => setRefundAmount(e.target.value)}
              placeholder="Amount (৳)"
              className="h-9 w-full rounded-xl border border-slate-200 px-3 font-bold"
            />
            <textarea
              required
              rows={2}
              value={refundReason}
              onChange={(e) => setRefundReason(e.target.value)}
              placeholder="Mandatory audit reason for refund or credit note..."
              className="w-full rounded-xl border border-slate-200 p-2.5"
            />
            <button
              type="submit"
              className="h-9 w-full rounded-xl bg-rose-600 font-semibold text-white hover:bg-rose-700"
            >
              Confirm &amp; Post Reversal Journal
            </button>
          </form>
        </div>
      )}

      {/* Photo-Free Standard Invoice: 2-Copy Print & Download PDF */}
      {printInv && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 p-4 print:static print:bg-white print:p-0">
          <div className="mx-auto max-w-3xl space-y-6 rounded-2xl bg-white p-6 shadow-2xl print:space-y-0 print:p-0 print:shadow-none">
            <div className="flex justify-end gap-2 print:hidden">
              <button
                type="button"
                onClick={() => setPrintInv(null)}
                className="h-9 rounded-xl border border-slate-200 px-4 text-xs font-semibold"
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
                      entityType: 'Invoice',
                      entityId: printInv.id,
                      documentNumber: printInv.invoiceNumber,
                      copyLabel: 'OFFICE_AND_CLIENT_2_COPY',
                    }),
                  }).catch(() => {});
                  window.print();
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#E2136E] px-4 text-xs font-semibold text-white"
              >
                <Printer className="h-3.5 w-3.5" /> Download PDF / Print 2 Copies
              </button>
            </div>

            {['OFFICE COPY (1 of 2)', 'CLIENT COPY (2 of 2)'].map((copyLabel, idx) => {
              const total = Number(printInv.totalAmount);
              const paid = Number(printInv.paidAmount);
              const due = Math.max(0, total - paid);
              const cust = printInv.serviceCase.customer;
              return (
                <div
                  key={copyLabel}
                  className={`rounded-xl border border-slate-300 p-6 text-xs ${idx === 1 ? 'print:break-before-page' : ''}`}
                >
                  <div className="mb-4 flex items-start justify-between border-b border-slate-200 pb-3">
                    <div>
                      <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#E2136E]">
                        Fly Foreign International • {copyLabel}
                      </div>
                      <h2 className="text-lg font-extrabold text-slate-900">
                        OFFICIAL INVOICE — {printInv.invoiceNumber}
                      </h2>
                      <div className="font-mono text-[11px] text-slate-600">
                        Order: {printInv.serviceCase.orderCode ?? printInv.serviceCase.caseCode} •{' '}
                        Issued: {new Date(printInv.issuedAt ?? printInv.createdAt).toLocaleDateString()}
                      </div>
                    </div>
                    <div className="text-right font-mono text-[11px]">
                      <div className="font-bold text-slate-900">{cust.customerCode}</div>
                      <div>{cust.barcodeCode ?? cust.customerCode}</div>
                      <div className="text-[10px] text-slate-500">
                        Verify: /verify/{printInv.qrVerifyToken.slice(0, 8)}...
                      </div>
                    </div>
                  </div>

                  {/* Full Customer Details (NO customer photo on standard invoice) */}
                  <div className="mb-4 grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3">
                    <div>
                      <div>
                        <strong>Customer:</strong> {cust.title} {cust.fullName} ({cust.customerType})
                      </div>
                      <div>
                        <strong>Phone:</strong> {cust.countryCode} {cust.phone}
                      </div>
                      <div>
                        <strong>WhatsApp:</strong> {cust.whatsappNumber ?? cust.phone}
                      </div>
                    </div>
                    <div>
                      <div>
                        <strong>Application Category:</strong> {printInv.serviceCase.category}
                      </div>
                      <div>
                        <strong>Application Country:</strong> {printInv.serviceCase.destination ?? 'Global'}
                      </div>
                      <div>
                        <strong>Address:</strong> {[cust.presentAddress, cust.city, cust.country].filter(Boolean).join(', ') || '—'}
                      </div>
                    </div>
                  </div>

                  {/* Pricing Breakdown */}
                  <div className="mb-4 grid grid-cols-5 gap-2 rounded-xl border border-slate-200 p-3 text-center">
                    <div>
                      <div className="text-[10px] text-slate-500">Regular Price</div>
                      <div className="font-bold">৳{Number(printInv.subtotal).toLocaleString()}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500">Discount</div>
                      <div className="font-bold text-amber-700">-৳{Number(printInv.discount).toLocaleString()}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500">Total Payable</div>
                      <div className="font-extrabold text-slate-900">৳{total.toLocaleString()}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500">Advance / Paid</div>
                      <div className="font-bold text-emerald-700">৳{paid.toLocaleString()}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500">Due Balance</div>
                      <div className="font-extrabold text-[#E2136E]">৳{due.toLocaleString()}</div>
                    </div>
                  </div>

                  <div className="mb-4 text-[11px]">
                    <strong>Total Amount (In Words):</strong>{' '}
                    {amountToWords(total, printInv.currency)}
                  </div>

                  {/* Terms & Conditions */}
                  <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50/60 p-3 text-[11px] text-slate-700">
                    <strong>Terms &amp; Conditions:</strong>{' '}
                    {getTermsText(printInv.serviceCase.category)}
                  </div>

                  {/* 3 Signatures */}
                  <div className="mt-8 grid grid-cols-3 gap-6 pt-4 text-center text-[11px]">
                    <div className="border-t border-slate-400 pt-1.5">
                      <div className="font-bold text-slate-900">
                        {printInv.consultantName ?? 'Consultant Name'}
                      </div>
                      <div className="text-slate-500">Consultant Signature</div>
                    </div>
                    <div className="border-t border-slate-400 pt-1.5">
                      <div className="font-bold text-slate-900">
                        {printInv.ceoName ?? 'CEO — Fly Foreign'}
                      </div>
                      <div className="text-slate-500">CEO Signature</div>
                    </div>
                    <div className="border-t border-slate-400 pt-1.5">
                      <div className="font-bold text-slate-900">
                        {printInv.officeAdminName ?? 'Office Admin / Authority'}
                      </div>
                      <div className="text-slate-500">Office Admin / Authorities</div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </AppShell>
  );
}
