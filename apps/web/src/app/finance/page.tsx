'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  PermissionAction,
  findCurrencyByCode,
  formatCurrencyAmountUi,
} from '@fly-foreign/shared';
import { AppShell } from '@/components/AppShell';
import {
  AdditionalCurrencyDisplaySection,
  DEFAULT_ADDITIONAL_CURRENCY,
  toEditableAdditionalCurrency,
  validateAdditionalCurrencyClient,
  type AdditionalCurrencyValue,
} from '@/components/crm/AdditionalCurrencyDisplaySection';
import { useI18n } from '@/lib/i18n';
import { useCompanySettings } from '@/lib/company-settings';
import { usePermissions } from '@/lib/permissions';
import {
  CommissionEnginePanel,
  DoubleEntryGlPanel,
  FinancialStatementsPanel,
  PayrollGeneratorPanel,
} from '@/components/finance/FinanceLiveSubTabs';
import { BarcodeSvg } from '@/components/crm/BarcodeSvg';
import { QrCodeImage } from '@/components/ui/QrCodeImage';
import { downloadCorporateInvoicePdf } from '@/lib/invoice-pdf';
import { ContourLineChart } from '@/components/ui/contour-line-chart';
import { InteractiveDonutCard } from '@/components/ui/interactive-donut-card';
import { amountToWords } from '@/lib/number-to-words';
import { formatDisplayPhone } from '@/lib/whatsapp';
import {
  BadgePercent,
  CheckCircle2,
  CreditCard,
  Download,
  Eye,
  FileSpreadsheet,
  Lock,
  MoreHorizontal,
  Pencil,
  Plus,
  Printer,
  QrCode,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

function resolveApiFileUrl(url?: string | null): string | null {
  if (!url) return null;
  if (/^https?:\/\//i.test(url)) return url;
  const originMatch = /^(https?:\/\/[^/]+)/i.exec(API_BASE);
  if (originMatch) {
    return `${originMatch[1]}${url.startsWith('/') ? '' : '/'}${url}`;
  }
  return url;
}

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
  showBdt?: boolean;
  showAdditionalCurrency?: boolean;
  additionalCurrencyCode?: string | null;
  additionalCurrencyAmount?: string | number | null;
  status: string;
  consultantName?: string | null;
  ceoName?: string | null;
  officeAdminName?: string | null;
  paymentSlipUrl?: string | null;
  qrVerifyToken: string;
  issuedAt?: string | null;
  createdAt: string;
  isCancelled?: boolean;
  payments?: Array<{
    id: string;
    method: string;
    amount: string;
    referenceNo?: string | null;
    receivedAt: string;
  }>;
  serviceCase: {
    id: string;
    caseCode: string;
    orderCode?: string | null;
    category: string;
    subCategory?: string | null;
    details?: {
      paymentCategory?: string;
      paymentCategories?: Record<string, string>;
    } | null;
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
      whatsappCountryCode?: string | null;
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
  const { t } = useI18n();
  const { settings: company } = useCompanySettings();
  const { ctx, loading: permsLoading, canAny } = usePermissions();
  const [tab, setTab] = useState<'invoices' | 'accounting' | 'statements' | 'payroll' | 'commissions'>('invoices');

  const canViewInvoices = permsLoading || !ctx ? false : (ctx.isOwnership || canAny(['invoices'], PermissionAction.VIEW));
  const canViewExpenses = permsLoading || !ctx ? false : (ctx.isOwnership || canAny(['income_expenses'], PermissionAction.VIEW));
  const canViewStatements = permsLoading || !ctx ? false : (ctx.isOwnership || canAny(['accounting'], PermissionAction.VIEW));
  const canViewPayroll = permsLoading || !ctx ? false : (ctx.isOwnership || canAny(['payroll'], PermissionAction.VIEW));
  const canViewCommissions = permsLoading || !ctx ? false : (ctx.isOwnership || canAny(['commissions'], PermissionAction.VIEW));
  const canCreateInvoice = permsLoading || !ctx ? false : (ctx.isOwnership || canAny(['invoices'], PermissionAction.CREATE));
  const canPostLedger = permsLoading || !ctx ? false : (ctx.isOwnership || canAny(['accounting'], PermissionAction.CREATE));

  const visibleFinanceTabs = [
    ...(canViewInvoices ? [{ id: 'invoices' as const, label: t.financeTabs.invoices }] : []),
    ...(canViewExpenses ? [{ id: 'accounting' as const, label: t.financeTabs.accounting }] : []),
    ...(canViewStatements ? [{ id: 'statements' as const, label: t.financeTabs.statements }] : []),
    ...(canViewPayroll ? [{ id: 'payroll' as const, label: t.financeTabs.payroll }] : []),
    ...(canViewCommissions ? [{ id: 'commissions' as const, label: t.financeTabs.commissions }] : []),
  ];

  useEffect(() => {
    if (permsLoading || !ctx || visibleFinanceTabs.length === 0) return;
    if (!visibleFinanceTabs.some((t) => t.id === tab)) {
      setTab(visibleFinanceTabs[0].id);
    }
  }, [permsLoading, ctx, tab, canViewInvoices, canViewExpenses, canViewStatements, canViewPayroll, canViewCommissions]);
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
  const [customInvoiceType, setCustomInvoiceType] = useState('');
  const [regularPrice, setRegularPrice] = useState('0');
  const [discount, setDiscount] = useState('0');
  const [advancePaid, setAdvancePaid] = useState('0');
  const [consultantName, setConsultantName] = useState('Fly Foreign Consultant');
  const [ceoName, setCeoName] = useState('CEO — Fly Foreign');
  const [officeAdminName, setOfficeAdminName] = useState('Office Admin / Authority');
  const [createCurrencyDisplay, setCreateCurrencyDisplay] =
    useState<AdditionalCurrencyValue>(DEFAULT_ADDITIONAL_CURRENCY);

  // Record Payment Modal
  const [payInv, setPayInv] = useState<InvoiceRow | null>(null);
  const [payAmount, setPayAmount] = useState('0');
  const [payMethod, setPayMethod] = useState('CASH');
  const [payCustomMethod, setPayCustomMethod] = useState('');
  const [payCategory, setPayCategory] = useState('');
  const [payRef, setPayRef] = useState('');
  const [payIdempotencyKey, setPayIdempotencyKey] = useState('');
  const [submittingAction, setSubmittingAction] = useState(false);

  const openPayModal = (inv: InvoiceRow, due: number) => {
    setPayInv(inv);
    setPayAmount(String(due));
    setPayCategory(
      inv.serviceCase.details?.paymentCategory ||
        inv.serviceCase.subCategory ||
        '',
    );
    const nonce =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    setPayIdempotencyKey(`PAY-${inv.id}-${nonce}`);
  };

  // Print / Download 2-Copy Invoice Modal
  const [printInv, setPrintInv] = useState<InvoiceRow | null>(null);

  // Refund / Credit Note Modal
  const [refundInv, setRefundInv] = useState<InvoiceRow | null>(null);
  const [refundKind, setRefundKind] = useState<'REFUND' | 'CREDIT_NOTE'>('REFUND');
  const [refundMethod, setRefundMethod] = useState('CASH');
  const [refundCustomMethod, setRefundCustomMethod] = useState('');
  const [refundAmount, setRefundAmount] = useState('0');
  const [refundReason, setRefundReason] = useState('');

  // Edit Invoice & Correct Payment Modal
  const [editInv, setEditInv] = useState<InvoiceRow | null>(null);
  const [editSubtotal, setEditSubtotal] = useState('0');
  const [editDiscount, setEditDiscount] = useState('0');
  const [editTax, setEditTax] = useState('0');
  const [editPaid, setEditPaid] = useState('0');
  const [editConsultant, setEditConsultant] = useState('');
  const [editCancelled, setEditCancelled] = useState(false);
  const [editCurrencyDisplay, setEditCurrencyDisplay] =
    useState<AdditionalCurrencyValue>(DEFAULT_ADDITIONAL_CURRENCY);
  const [savingEditInv, setSavingEditInv] = useState(false);
  const [editingPayId, setEditingPayId] = useState<string | null>(null);
  const [editingPayAmt, setEditingPayAmt] = useState('');
  const [editingPayMethod, setEditingPayMethod] = useState('CASH');
  const [editingPayRef, setEditingPayRef] = useState('');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPayInv(null);
        setRefundInv(null);
        setEditInv(null);
        setPrintInv(null);
        setShowCreate(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const openEditInvoice = (inv: InvoiceRow) => {
    setEditInv(inv);
    setEditSubtotal(String(Number(inv.subtotal) || 0));
    setEditDiscount(String(Number(inv.discount) || 0));
    setEditTax(String(Number(inv.taxAmount) || 0));
    setEditPaid(String(Number(inv.paidAmount) || 0));
    setEditConsultant(inv.consultantName ?? '');
    setEditCancelled(Boolean(inv.isCancelled || inv.status === 'CANCELLED'));
    setEditCurrencyDisplay(toEditableAdditionalCurrency(inv));
    setEditingPayId(null);
  };

  const submitEditInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editInv) return;
    const currencyErr = validateAdditionalCurrencyClient(editCurrencyDisplay);
    if (currencyErr) {
      setError(currencyErr);
      return;
    }
    setSavingEditInv(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/finance/invoices/${editInv.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          subtotal: editSubtotal,
          discount: editDiscount,
          taxAmount: editTax,
          paidAmount: editPaid,
          consultantName: editConsultant.trim() || undefined,
          isCancelled: editCancelled,
          showBdt: editCurrencyDisplay.showBdt,
          showAdditionalCurrency: editCurrencyDisplay.showAdditionalCurrency,
          additionalCurrencyCode: editCurrencyDisplay.additionalCurrencyCode || null,
          additionalCurrencyAmount: editCurrencyDisplay.additionalCurrencyAmount || null,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(body?.message || 'Failed to update invoice.');
        return;
      }
      setNotice(`Invoice ${editInv.invoiceNumber} updated.`);
      setEditInv(null);
      await loadAll();
    } finally {
      setSavingEditInv(false);
    }
  };

  const saveCorrectedPayment = async (paymentId: string) => {
    if (submittingAction) return;
    setError(null);
    setSubmittingAction(true);
    try {
      const res = await fetch(`${API_BASE}/finance/payments/${paymentId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          amount: editingPayAmt,
          method: editingPayMethod,
          referenceNo: editingPayRef.trim() || null,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(body?.message || 'Failed to update payment.');
        return;
      }
      setNotice('Payment corrected & invoice due recalculated.');
      setEditingPayId(null);
      setEditInv(null);
      await loadAll();
    } catch {
      setError('Network error while updating payment.');
    } finally {
      setSubmittingAction(false);
    }
  };

  const deleteMistakenPayment = async (paymentId: string) => {
    if (submittingAction) return;
    setError(null);
    setSubmittingAction(true);
    try {
      const res = await fetch(`${API_BASE}/finance/payments/${paymentId}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      if (!res.ok) {
        setError('Failed to remove payment.');
        return;
      }
      setNotice('Payment removed & invoice due recalculated.');
      setEditInv(null);
      await loadAll();
    } catch {
      setError('Network error while deleting payment.');
    } finally {
      setSubmittingAction(false);
    }
  };

  const submitRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refundInv || submittingAction) return;
    setError(null);
    setSubmittingAction(true);
    const resolvedRefundMethod =
      refundMethod === '__CUSTOM__'
        ? refundCustomMethod.trim() || 'OTHER'
        : refundMethod;
    try {
      const res = await fetch(`${API_BASE}/finance/invoices/${refundInv.id}/refund`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          kind: refundKind,
          method: resolvedRefundMethod,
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
    } catch {
      setError('Network error while processing refund.');
    } finally {
      setSubmittingAction(false);
    }
  };

  const loadAll = useCallback(async () => {
    if (permsLoading || !ctx) return;
    setLoading(true);
    try {
      const allowInv = ctx.isOwnership || canAny(['invoices'], PermissionAction.VIEW);
      const [invRes, caseRes, catRes] = await Promise.all([
        allowInv ? fetch(`${API_BASE}/finance/invoices`, { credentials: 'include' }) : Promise.resolve(null),
        fetch(`${API_BASE}/operations/cases`, { credentials: 'include' }),
        fetch(`${API_BASE}/config-center/categories`, { credentials: 'include' }),
      ]);
      if (invRes) {
        if (invRes.ok) {
          setInvoices(await invRes.json());
        } else {
          const errData = await invRes.json().catch(() => null);
          setError(errData?.message ?? `Unable to load invoices (HTTP ${invRes.status}).`);
        }
      }
      if (caseRes.ok) {
        const cs: CaseOption[] = await caseRes.json();
        setCases(cs);
        if (cs.length > 0) {
          setSelectedCaseId((prev) => {
            if (prev) return prev;
            setRegularPrice(String(Number(cs[0].regularPrice ?? cs[0].sellingPrice) || 0));
            setDiscount(String(Number(cs[0].discount ?? 0) || 0));
            setAdvancePaid(String(Number(cs[0].advancePayment ?? 0) || 0));
            return cs[0].id;
          });
        }
      }
      if (catRes.ok) setCatSettings(await catRes.json());
    } finally {
      setLoading(false);
    }
  }, [permsLoading, ctx, canAny]);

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
    if (!selectedCaseId || submittingAction) return;
    const currencyErr = validateAdditionalCurrencyClient(createCurrencyDisplay);
    if (currencyErr) {
      setError(currencyErr);
      return;
    }
    setError(null);
    setSubmittingAction(true);
    const resolvedInvType =
      invoiceType === '__CUSTOM__'
        ? customInvoiceType.trim() || 'SERVICE_SPECIFIC'
        : invoiceType;
    try {
      const res = await fetch(`${API_BASE}/finance/invoices`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          serviceCaseId: selectedCaseId,
          invoiceType: resolvedInvType,
          subtotal: regularPrice || '0',
          discount: discount || '0',
          paidAmount: advancePaid || '0',
          currency: 'BDT',
          showBdt: createCurrencyDisplay.showBdt,
          showAdditionalCurrency: createCurrencyDisplay.showAdditionalCurrency,
          additionalCurrencyCode: createCurrencyDisplay.additionalCurrencyCode || null,
          additionalCurrencyAmount: createCurrencyDisplay.additionalCurrencyAmount || null,
          consultantName,
          ceoName,
          officeAdminName,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setShowCreate(false);
        setCreateCurrencyDisplay(DEFAULT_ADDITIONAL_CURRENCY);
        setNotice(`Invoice ${data.invoiceNumber} issued.`);
        await loadAll();
      } else {
        setError(data?.message ?? 'Failed to issue invoice.');
      }
    } catch {
      setError('Network error while issuing invoice.');
    } finally {
      setSubmittingAction(false);
    }
  };

  const submitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payInv || submittingAction) return;
    setError(null);
    setSubmittingAction(true);
    const resolvedPayMethod =
      payMethod === '__CUSTOM__'
        ? payCustomMethod.trim() || 'OTHER'
        : payMethod;
    try {
      const res = await fetch(`${API_BASE}/finance/payments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          companyId: payInv.companyId,
          invoiceId: payInv.id,
          idempotencyKey: payIdempotencyKey || `PAY-${payInv.id}-${Date.now()}`,
          method: resolvedPayMethod,
          amount: payAmount,
          paymentCategory: payCategory.trim() || undefined,
          referenceNo: payRef.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setNotice(`Payment of ${payAmount} recorded for ${payInv.invoiceNumber}.`);
        setPayInv(null);
        setPayCustomMethod('');
        setPayCategory('');
        setPayRef('');
        await loadAll();
      } else {
        setError(data?.message ?? 'Payment failed.');
      }
    } catch {
      setError('Network error while recording payment.');
    } finally {
      setSubmittingAction(false);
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
            Finance &amp; Billing
          </h1>
        </div>

        {tab === 'invoices' && canCreateInvoice && (
          <button
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#E2136E] px-4 text-xs font-semibold text-white hover:bg-[#c8105f]"
          >
            <Plus className="h-3.5 w-3.5" /> Issue New Invoice
          </button>
        )}
      </div>

      <div className="mb-6 flex gap-2 overflow-x-auto pb-1.5 sm:flex-wrap print:hidden">
        {visibleFinanceTabs.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`shrink-0 rounded-xl px-4 py-2 text-xs font-semibold ${
              tab === item.id
                ? 'bg-[#E2136E] text-white shadow-sm'
                : 'border border-slate-200 bg-white text-slate-700 hover:border-[#E2136E]/40 hover:text-slate-900'
            }`}
          >
            {item.id === 'invoices' ? `${item.label} (${invoices.length})` : item.label}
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
                title="Recent Invoices (Billed vs Paid)"
                subtitle="Billed vs. paid for the last 12 invoices"
                topLabel="Billed"
                baseLabel="Paid"
                spreadLabel="Due"
                metricLabel="Collection Rate"
                countUnit="Invoices"
                topEntityLabel="Invoice"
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
                title="Payment Summary"
                totalLabel="Total Billed"
                size={180}
                strokeWidth={22}
                data={[
                  {
                    label: 'Paid',
                    value: invoices
                      .filter((i) => !i.isCancelled && i.status !== 'CANCELLED' && i.status !== 'REFUNDED')
                      .reduce((s, i) => s + Number(i.paidAmount || 0), 0),
                    color: '#10b981',
                  },
                  {
                    label: 'Due',
                    value: invoices
                      .filter((i) => !i.isCancelled && i.status !== 'CANCELLED' && i.status !== 'REFUNDED')
                      .reduce(
                        (s, i) =>
                          s + Math.max(0, Number(i.totalAmount || 0) - Number(i.paidAmount || 0)),
                        0,
                      ),
                    color: '#E2136E',
                  },
                ]}
              />
              <div className="grid grid-cols-2 gap-3 lg:col-span-2">
                <div className="flex flex-col justify-center rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Active Invoices
                  </div>
                  <div className="mt-1 text-2xl font-extrabold tabular-nums text-slate-900">
                    {invoices.filter((i) => !i.isCancelled && i.status !== 'CANCELLED' && i.status !== 'REFUNDED').length}
                  </div>
                  {(invoices.some((i) => i.status === 'REFUNDED') || invoices.some((i) => i.isCancelled || i.status === 'CANCELLED')) && (
                    <div className="mt-0.5 text-[11px] font-medium text-slate-400">
                      {[
                        invoices.filter((i) => i.status === 'REFUNDED').length > 0
                          ? `+ ${invoices.filter((i) => i.status === 'REFUNDED').length} Refunded`
                          : null,
                        invoices.filter((i) => i.isCancelled || i.status === 'CANCELLED').length > 0
                          ? `+ ${invoices.filter((i) => i.isCancelled || i.status === 'CANCELLED').length} Cancelled`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(' • ')}
                    </div>
                  )}
                </div>
                <div className="flex flex-col justify-center rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Collected Payments
                  </div>
                  <div className="mt-1 text-2xl font-extrabold tabular-nums text-emerald-600">
                    
                    {invoices
                      .filter((i) => !i.isCancelled && i.status !== 'CANCELLED' && i.status !== 'REFUNDED')
                      .reduce((s, i) => s + Number(i.paidAmount || 0), 0)
                      .toLocaleString()}
                  </div>
                </div>
                <div className="flex flex-col justify-center rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Total Unpaid Due
                  </div>
                  <div className="mt-1 text-2xl font-extrabold tabular-nums text-[#E2136E]">
                    
                    {invoices
                      .filter((i) => !i.isCancelled && i.status !== 'CANCELLED' && i.status !== 'REFUNDED')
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
                    {invoices.filter((i) => !i.isCancelled && i.status === 'PAID').length}
                  </div>
                </div>
              </div>
            </div>
            </>
          )}

          {showCreate && (
            <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/50 p-4 backdrop-blur-xs print:hidden">
              <form
                onSubmit={createInvoice}
                className="my-6 w-full max-w-2xl space-y-5 rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl"
              >
                <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
                  <div>
                    <h2 className="text-base font-extrabold text-slate-900">
                      New Invoice
                    </h2>
                  </div>
                  <button
                    type="button"
                    aria-label="Close"
                    onClick={() => setShowCreate(false)}
                    className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                  <div className="space-y-1 sm:col-span-2">
                    <label className="block text-[11px] font-bold text-slate-600">
                      Client &amp; Service File *
                    </label>
                    <select
                      value={selectedCaseId}
                      onChange={(e) => handleSelectCase(e.target.value)}
                      className="block h-10 w-full truncate rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-900"
                    >
                      {cases.map((sc) => (
                        <option key={sc.id} value={sc.id}>
                          {sc.orderCode ?? sc.caseCode} — {sc.customer.fullName} ({sc.category})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[11px] font-bold text-slate-600">
                      Billing Type
                    </label>
                    <select
                      value={invoiceType}
                      onChange={(e) => setInvoiceType(e.target.value)}
                      className="block h-10 w-full truncate rounded-xl border border-slate-200 bg-white px-3 py-0 text-xs font-semibold"
                    >
                      <option value="MAIN">Main Invoice</option>
                      <option value="APPLICANT_SPECIFIC">Separate Applicant Billing</option>
                      <option value="PASSPORT_RECEIVE">Passport &amp; Docs Receive Billing</option>
                      <option value="SERVICE_SPECIFIC">Service Specific</option>
                      <option value="GROUP">Group Billing</option>
                      <option value="__CUSTOM__">+ Custom Billing Type...</option>
                    </select>
                    {invoiceType === '__CUSTOM__' && (
                      <input
                        required
                        value={customInvoiceType}
                        onChange={(e) => setCustomInvoiceType(e.target.value)}
                        placeholder="Type custom billing label..."
                        className="mt-1.5 h-9 w-full rounded-xl border border-[#E2136E]/60 bg-pink-50/20 px-3 text-xs font-semibold"
                      />
                    )}
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[11px] font-bold text-slate-600">
                      Consultant Name
                    </label>
                    <input
                      value={consultantName}
                      onChange={(e) => setConsultantName(e.target.value)}
                      placeholder="Consultant Name"
                      className="h-10 w-full rounded-xl border border-slate-200 px-3 text-xs"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[11px] font-bold text-slate-600">
                      Regular Price
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={regularPrice}
                      onChange={(e) => setRegularPrice(e.target.value)}
                      placeholder="Regular Price"
                      className="h-10 w-full rounded-xl border border-slate-200 px-3 text-xs font-bold"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[11px] font-bold text-slate-600">
                      Discount
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={discount}
                      onChange={(e) => setDiscount(e.target.value)}
                      placeholder="Customised Discount"
                      className="h-10 w-full rounded-xl border border-slate-200 px-3 text-xs"
                    />
                  </div>

                  <div className="space-y-1 sm:col-span-2">
                    <label className="block text-[11px] font-bold text-slate-600">
                      Advance Payment Received
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={advancePaid}
                      onChange={(e) => setAdvancePaid(e.target.value)}
                      placeholder="Advance Payment"
                      className="h-10 w-full rounded-xl border border-slate-200 px-3 text-xs font-semibold"
                    />
                  </div>
                </div>

                <AdditionalCurrencyDisplaySection
                  compact
                  value={createCurrencyDisplay}
                  onChange={setCreateCurrencyDisplay}
                  bdtPreviewAmount={Math.max(0, (Number(regularPrice) || 0) - (Number(discount) || 0))}
                />

                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-100 bg-slate-50 px-4 py-3 text-xs">
                  <div>
                    <div className="text-[11px] text-slate-500">Net Payable Amount</div>
                    <div className="text-base font-extrabold text-slate-900">
                      {Math.max(0, (Number(regularPrice) || 0) - (Number(discount) || 0)).toLocaleString()}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {amountToWords(Math.max(0, (Number(regularPrice) || 0) - (Number(discount) || 0)), 'BDT')}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowCreate(false)}
                      className="h-9 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={submittingAction}
                      className="h-9 rounded-xl bg-[#E2136E] px-5 text-xs font-bold text-white shadow-sm hover:bg-[#c8105f] disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {submittingAction ? 'Issuing...' : 'Issue Invoice'}
                    </button>
                  </div>
                </div>
              </form>
            </div>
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
                const isRefunded = inv.status === 'REFUNDED';
                const due = isRefunded ? 0 : Math.max(0, total - paid);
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
                        {total.toLocaleString()}
                      </span>
                      <span className="text-[11px] font-semibold text-emerald-700">
                        Paid {paid.toLocaleString()} •{' '}
                        <span className="text-rose-600">Due {due.toLocaleString()}</span>
                      </span>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => openPayModal(inv, due)}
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
                    const isRefunded = inv.status === 'REFUNDED';
                    const due = isRefunded ? 0 : Math.max(0, total - paid);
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
                            {total.toLocaleString()}
                          </div>
                          {isRefunded ? (
                            <div className="text-[11px] font-semibold text-slate-500">
                              Refunded • Due: 0
                            </div>
                          ) : (
                            <div className="text-[11px] text-emerald-700">
                              Paid: {paid.toLocaleString()} •{' '}
                              <span className="text-rose-600">
                                Due: {due.toLocaleString()}
                              </span>
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                              inv.status === 'PAID'
                                ? 'bg-emerald-50 text-emerald-700'
                                : isRefunded
                                  ? 'bg-slate-200 text-slate-700'
                                  : inv.status === 'PARTIALLY_PAID'
                                    ? 'bg-amber-50 text-amber-700'
                                    : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {formatFinEnum(inv.status)}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex flex-wrap justify-end gap-1.5">
                            <button
                              type="button"
                              disabled={isRefunded || Boolean(inv.isCancelled) || inv.status === 'CANCELLED' || due <= 0}
                              onClick={() => openPayModal(inv, due)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:border-[#E2136E] hover:text-[#E2136E] disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              <CreditCard className="h-3 w-3" /> Pay
                            </button>
                            {inv.paymentSlipUrl && (
                              <a
                                href={resolveApiFileUrl(inv.paymentSlipUrl) ?? '#'}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 hover:border-emerald-400"
                              >
                                <Eye className="h-3 w-3" /> View Slip
                              </a>
                            )}
                            {uploadAllowed && (
                              <label
                                title={inv.paymentSlipUrl ? 'Replace payment slip' : 'Upload payment slip'}
                                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:border-[#E2136E]"
                              >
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
                              disabled={isRefunded}
                              onClick={() => openEditInvoice(inv)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:border-[#E2136E] hover:text-[#E2136E] disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              <Pencil className="h-3 w-3" /> Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => setPrintInv(inv)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-800 shadow-2xs hover:border-[#E2136E] hover:text-[#E2136E]"
                            >
                              <Download className="h-3 w-3" /> PDF
                            </button>
                            <button
                              type="button"
                              disabled={isRefunded || Boolean(inv.isCancelled) || inv.status === 'CANCELLED'}
                              onClick={() => {
                                setRefundInv(inv);
                                setRefundKind(paid > 0 ? 'REFUND' : 'CREDIT_NOTE');
                                setRefundAmount(String(paid > 0 ? paid : total));
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50/70 px-2 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-40"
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
        <DoubleEntryGlPanel
          onNotice={setNotice}
          onError={setError}
          readOnly={!canPostLedger}
        />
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
        <div
          onKeyDown={(e) => {
            if (e.key === 'Escape') setPayInv(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 print:hidden"
        >
          <form
            onSubmit={submitPayment}
            className="w-full max-w-md space-y-3 rounded-2xl bg-white p-6 shadow-xl text-xs"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold">
                Record Payment — {payInv.invoiceNumber}
              </h3>
              <button type="button" aria-label="Close" onClick={() => setPayInv(null)}>
                <X className="h-4 w-4 text-slate-500" />
              </button>
            </div>
            <div className="space-y-1">
              <label className="block text-[11px] font-semibold text-slate-600">
                Payment Amount *
              </label>
              <input
                type="number"
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                placeholder="Enter payment amount"
                className="h-9 w-full rounded-xl border border-slate-200 px-3"
              />
            </div>
            <select
              value={payMethod}
              onChange={(e) => setPayMethod(e.target.value)}
              className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 py-0"
            >
              <option value="CASH">Cash</option>
              <option value="BANK">Bank Transfer</option>
              <option value="CARD">Card</option>
              <option value="MOBILE_BANKING">Mobile Banking (bKash / Nagad)</option>
              <option value="__CUSTOM__">+ Custom Payment Method...</option>
            </select>
            {payMethod === '__CUSTOM__' && (
              <input
                required
                value={payCustomMethod}
                onChange={(e) => setPayCustomMethod(e.target.value)}
                placeholder="Type custom payment method (e.g. Rocket, Cheque)..."
                className="h-9 w-full rounded-xl border border-[#E2136E]/60 bg-white px-3"
              />
            )}
            <div>
              <label className="mb-1 block text-[10.5px] font-bold text-slate-600">
                Payment Category
              </label>
              <input
                value={payCategory}
                onChange={(e) => setPayCategory(e.target.value)}
                maxLength={200}
                placeholder="e.g. Air Ticket, Student Visa, Tour & Tourist, International Student, Other Service"
                className="h-9 w-full rounded-xl border border-slate-200 px-3"
              />
            </div>
            <div>
              <label className="mb-1 block text-[10.5px] font-bold text-slate-600">
                Transaction / Receipt Ref{' '}
                <span className="font-normal text-slate-400">(optional)</span>
              </label>
              <input
                value={payRef}
                onChange={(e) => setPayRef(e.target.value)}
                maxLength={100}
                placeholder="e.g. Receipt no., bKash TrxID, cheque no."
                className="h-9 w-full rounded-xl border border-slate-200 px-3"
              />
              <p className="mt-1 text-[10.5px] text-slate-500">
                Your own record number for this payment. You can leave it empty.
              </p>
            </div>
            <button
              type="submit"
              disabled={submittingAction}
              className="h-9 w-full rounded-xl bg-[#E2136E] font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submittingAction ? 'Recording...' : 'Confirm Payment'}
            </button>
          </form>
        </div>
      )}

      {/* Edit Invoice & Correct Payment Modal */}
      {editInv && (
        <div
          onKeyDown={(e) => {
            if (e.key === 'Escape') setEditInv(null);
          }}
          className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/50 p-4 print:hidden"
        >
          <div className="my-6 w-full max-w-xl rounded-2xl bg-white p-6 text-xs shadow-xl">
            <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  Edit Invoice &amp; Adjust Due — {editInv.invoiceNumber}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {editInv.serviceCase.customer.fullName} ({editInv.serviceCase.customer.customerCode})
                </p>
              </div>
              <button type="button" aria-label="Close" onClick={() => setEditInv(null)}>
                <X className="h-4 w-4 text-slate-500" />
              </button>
            </div>

            <form onSubmit={submitEditInvoice} className="space-y-3">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div>
                  <label className="mb-1 block text-[10.5px] font-bold text-slate-600">
                    Regular Price
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={editSubtotal}
                    placeholder="0.00"
                    onChange={(e) => setEditSubtotal(e.target.value)}
                    className="h-9 w-full rounded-xl border border-slate-200 px-3"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[10.5px] font-bold text-slate-600">
                    Discount
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={editDiscount}
                    placeholder="0.00"
                    onChange={(e) => setEditDiscount(e.target.value)}
                    className="h-9 w-full rounded-xl border border-slate-200 px-3"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[10.5px] font-bold text-slate-600">
                    Tax / Extra Fee
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={editTax}
                    placeholder="0.00"
                    onChange={(e) => setEditTax(e.target.value)}
                    className="h-9 w-full rounded-xl border border-slate-200 px-3"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[10.5px] font-bold text-slate-600">
                    Paid Amount
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={editPaid}
                    placeholder="0.00"
                    onChange={(e) => setEditPaid(e.target.value)}
                    className="h-9 w-full rounded-xl border border-slate-200 px-3"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3.5 py-2.5">
                <div>
                  <span className="text-slate-500">New Total Payable: </span>
                  <strong className="text-slate-900">
                    {Math.max(0, Number(editSubtotal || 0) - Number(editDiscount || 0) + Number(editTax || 0)).toLocaleString()}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500">Remaining Due: </span>
                  <strong className="text-rose-600">
                    {Math.max(0, Number(editSubtotal || 0) - Number(editDiscount || 0) + Number(editTax || 0) - Number(editPaid || 0)).toLocaleString()}
                  </strong>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[10.5px] font-bold text-slate-600">
                    Consultant Name
                  </label>
                  <input
                    value={editConsultant}
                    onChange={(e) => setEditConsultant(e.target.value)}
                    placeholder="Consultant Name"
                    className="h-9 w-full rounded-xl border border-slate-200 px-3"
                  />
                </div>
                <label className="flex items-center gap-2 self-end rounded-xl border border-slate-200 px-3 py-2 font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={editCancelled}
                    onChange={(e) => setEditCancelled(e.target.checked)}
                  />
                  Mark Invoice as Cancelled
                </label>
              </div>

              <AdditionalCurrencyDisplaySection
                compact
                value={editCurrencyDisplay}
                onChange={setEditCurrencyDisplay}
                bdtPreviewAmount={Math.max(0, Number(editSubtotal || 0) - Number(editDiscount || 0) + Number(editTax || 0))}
              />

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setEditInv(null)}
                  className="h-9 rounded-xl border border-slate-200 px-4 font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEditInv}
                  className="h-9 rounded-xl bg-[#E2136E] px-5 font-bold text-white hover:bg-[#c8105f] disabled:opacity-50"
                >
                  {savingEditInv ? 'Saving...' : 'Save Invoice Changes'}
                </button>
              </div>
            </form>

            {/* Recorded Payments History (Edit / Correct / Remove) */}
            {(editInv.payments?.length ?? 0) > 0 && (
              <div className="mt-5 border-t border-slate-200 pt-4">
                <div className="mb-2 text-[10.5px] font-extrabold uppercase tracking-wider text-slate-500">
                  Recorded Payments ({editInv.payments?.length}) — Correct or Remove Mistakes
                </div>
                <div className="space-y-2">
                  {editInv.payments?.map((p) => (
                    <div
                      key={p.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5"
                    >
                      {editingPayId === p.id ? (
                        <div className="flex w-full flex-wrap items-center gap-2">
                          <input
                            type="number"
                            value={editingPayAmt}
                            placeholder="Amount"
                            onChange={(e) => setEditingPayAmt(e.target.value)}
                            className="h-8 w-24 rounded-lg border border-slate-300 bg-white px-2"
                          />
                          <input
                            value={editingPayMethod}
                            onChange={(e) => setEditingPayMethod(e.target.value)}
                            placeholder="Method"
                            className="h-8 w-28 rounded-lg border border-slate-300 bg-white px-2"
                          />
                          <input
                            value={editingPayRef}
                            onChange={(e) => setEditingPayRef(e.target.value)}
                            placeholder="Ref No"
                            className="h-8 flex-1 rounded-lg border border-slate-300 bg-white px-2"
                          />
                          <button
                            type="button"
                            onClick={() => saveCorrectedPayment(p.id)}
                            className="h-8 rounded-lg bg-emerald-600 px-3 font-bold text-white"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingPayId(null)}
                            className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-slate-600"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <>
                          <div>
                            <span className="font-bold text-emerald-700">
                              {Number(p.amount).toLocaleString()}
                            </span>{' '}
                            <span className="font-semibold text-slate-700">• {p.method}</span>
                            {p.referenceNo && (
                              <span className="ml-1 font-mono text-[10px] text-slate-500">
                                ({p.referenceNo})
                              </span>
                            )}
                            <div className="text-[10px] text-slate-400">
                              {new Date(p.receivedAt).toLocaleString('en-GB')}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingPayId(p.id);
                                setEditingPayAmt(String(Number(p.amount)));
                                setEditingPayMethod(p.method);
                                setEditingPayRef(p.referenceNo ?? '');
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10.5px] font-semibold text-slate-700 hover:border-[#E2136E]"
                            >
                              <Pencil className="h-3 w-3" /> Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteMistakenPayment(p.id)}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2 py-1 text-[10.5px] font-semibold text-rose-700 hover:bg-rose-100"
                            >
                              <Trash2 className="h-3 w-3" /> Remove
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Refund / Credit Note Modal */}
      {refundInv && (
        <div
          onKeyDown={(e) => {
            if (e.key === 'Escape') setRefundInv(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 print:hidden"
        >
          <form
            onSubmit={submitRefund}
            className="w-full max-w-md space-y-3 rounded-2xl bg-white p-6 shadow-xl text-xs"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-slate-900">
                Refund / Adjustment — {refundInv.invoiceNumber}
              </h3>
              <button type="button" aria-label="Close" onClick={() => setRefundInv(null)}>
                <X className="h-4 w-4 text-slate-500" />
              </button>
            </div>
            <select
              value={refundKind}
              onChange={(e) => setRefundKind(e.target.value as 'REFUND' | 'CREDIT_NOTE')}
              className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 py-0 font-semibold"
            >
              <option value="REFUND">Refund Paid Amount</option>
              <option value="CREDIT_NOTE">Charge Adjustment</option>
            </select>
            <select
              value={refundMethod}
              onChange={(e) => setRefundMethod(e.target.value)}
              className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 py-0"
            >
              <option value="CASH">Cash</option>
              <option value="BANK">Bank Transfer</option>
              <option value="MOBILE_BANKING">Mobile Banking (bKash / Nagad)</option>
              <option value="__CUSTOM__">+ Custom Refund Method...</option>
            </select>
            {refundMethod === '__CUSTOM__' && (
              <input
                required
                value={refundCustomMethod}
                onChange={(e) => setRefundCustomMethod(e.target.value)}
                placeholder="Type custom refund method..."
                className="h-9 w-full rounded-xl border border-[#E2136E]/60 bg-white px-3"
              />
            )}
            <input
              type="number"
              min="1"
              required
              value={refundAmount}
              onChange={(e) => setRefundAmount(e.target.value)}
              placeholder="Amount"
              className="h-9 w-full rounded-xl border border-slate-200 px-3 font-bold"
            />
            <textarea
              required
              rows={2}
              value={refundReason}
              onChange={(e) => setRefundReason(e.target.value)}
              placeholder="Reason for refund..."
              className="w-full rounded-xl border border-slate-200 p-2.5"
            />
            <button
              type="submit"
              disabled={submittingAction}
              className="h-9 w-full rounded-xl bg-rose-600 font-semibold text-white hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submittingAction ? 'Processing...' : 'Confirm Refund'}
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
                  const subtotal = Number(printInv.subtotal);
                  const total = Number(printInv.totalAmount);
                  const storedDisc = Number(printInv.discount);
                  const displayDisc =
                    storedDisc > 0 ? storedDisc : subtotal > total ? subtotal - total : 0;
                  const paid = Number(printInv.paidAmount);
                  const due = Math.max(0, total - paid);
                  const cust = printInv.serviceCase.customer as typeof printInv.serviceCase.customer & {
                    branch?: { name?: string; code?: string; address?: string; phone?: string | null; email?: string | null } | null;
                  };
                  const invBranch =
                    (printInv as unknown as { branch?: { name?: string; code?: string; address?: string; phone?: string | null; email?: string | null } | null }).branch ??
                    cust.branch;
                  await fetch(`${API_BASE}/finance/print-log`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    credentials: 'include',
                    body: JSON.stringify({
                      entityType: 'Invoice',
                      entityId: printInv.id,
                      documentNumber: printInv.invoiceNumber,
                      copyLabel: 'CORPORATE_PDF_DOWNLOAD',
                    }),
                  }).catch(() => {});
                  await downloadCorporateInvoicePdf({
                    invoiceNumber: printInv.invoiceNumber,
                    issuedAt: new Date(printInv.issuedAt ?? printInv.createdAt).toLocaleDateString('en-GB', {
                      day: '2-digit',
                      month: 'short',
                      year: 'numeric',
                    }),
                    qrVerifyToken: printInv.qrVerifyToken,
                    verifyUrl:
                      typeof window !== 'undefined'
                        ? `${window.location.origin}/verify/${printInv.qrVerifyToken}`
                        : `/verify/${printInv.qrVerifyToken}`,
                    subtotal,
                    discount: displayDisc,
                    taxAmount: Number(printInv.taxAmount ?? 0),
                    invoiceStatus: printInv.isCancelled ? 'CANCELLED' : printInv.status,
                    totalAmount: total,
                    paidAmount: paid,
                    dueAmount: due,
                    customerCode: cust.customerCode,
                    barcodeCode: cust.barcodeCode ?? printInv.invoiceNumber,
                    customerName: `${cust.title ? `${cust.title} ` : ''}${cust.fullName}`,
                    customerPhone: formatDisplayPhone(cust.phone, cust.countryCode),
                    customerWhatsapp: formatDisplayPhone(
                      cust.whatsappNumber ?? cust.phone,
                      cust.whatsappCountryCode ?? cust.countryCode,
                    ),
                    customerAddress: [cust.presentAddress, cust.city, cust.country].filter(Boolean).join(', ') || '—',
                    orderCode: printInv.serviceCase.orderCode ?? printInv.serviceCase.caseCode,
                    categoryLabel: formatFinEnum(printInv.serviceCase.category),
                    paymentCategory:
                      printInv.serviceCase.details?.paymentCategory ||
                      printInv.serviceCase.subCategory ||
                      null,
                    destination: printInv.serviceCase.destination ?? 'Global',
                    branchName: invBranch?.name || 'Head Office',
                    branchCode: invBranch?.code || 'HQ',
                    branchAddress: invBranch?.address || company.address || '',
                    branchPhone: invBranch?.phone || company.phone || '',
                    branchEmail: invBranch?.email || company.email || '',
                    showBdt: printInv.showBdt !== undefined ? Boolean(printInv.showBdt) : true,
                    showAdditionalCurrency: Boolean(printInv.showAdditionalCurrency),
                    additionalCurrencyCode: printInv.additionalCurrencyCode ?? null,
                    additionalCurrencyAmount:
                      printInv.additionalCurrencyAmount !== undefined &&
                      printInv.additionalCurrencyAmount !== null
                        ? Number(printInv.additionalCurrencyAmount)
                        : null,
                  });
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#E2136E] px-4 text-xs font-semibold text-white hover:bg-[#c8105f]"
              >
                <Download className="h-3.5 w-3.5" /> Download Corporate PDF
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
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Printer className="h-3.5 w-3.5" /> Print 2 Copies
              </button>
            </div>

            {[0, 1].map((idx) => {
              const subtotal = Number(printInv.subtotal);
              const total = Number(printInv.totalAmount);
              const storedDisc = Number(printInv.discount);
              const displayDisc =
                storedDisc > 0 ? storedDisc : subtotal > total ? subtotal - total : 0;
              const paid = Number(printInv.paidAmount);
              const due = Math.max(0, total - paid);
              const cust = printInv.serviceCase.customer as typeof printInv.serviceCase.customer & {
                branch?: { name?: string; code?: string; address?: string; phone?: string | null; email?: string | null } | null;
              };
              const invBranch =
                (printInv as unknown as { branch?: { name?: string; code?: string; address?: string; phone?: string | null; email?: string | null } | null }).branch ??
                cust.branch;
              const verifyUrl =
                typeof window !== 'undefined'
                  ? `${window.location.origin}/verify/${printInv.qrVerifyToken}`
                  : `/verify/${printInv.qrVerifyToken}`;
              const addMeta = printInv.additionalCurrencyCode
                ? findCurrencyByCode(printInv.additionalCurrencyCode)
                : null;
              const addAmt =
                printInv.additionalCurrencyAmount !== undefined &&
                printInv.additionalCurrencyAmount !== null
                  ? Number(printInv.additionalCurrencyAmount)
                  : NaN;
              const showAddCurrency = Boolean(
                printInv.showAdditionalCurrency && addMeta && Number.isFinite(addAmt) && addAmt > 0,
              );
              const showBdtAmount =
                printInv.showBdt !== undefined && printInv.showBdt !== null
                  ? Boolean(printInv.showBdt) || !showAddCurrency
                  : true;
              const formattedAddUi =
                showAddCurrency && addMeta
                  ? formatCurrencyAmountUi(addAmt, addMeta.code)
                  : '';
              return (
                <div
                  key={idx}
                  className={`relative overflow-hidden rounded-xl border border-slate-300 bg-white p-6 text-xs ${idx === 1 ? 'print:break-before-page' : ''}`}
                >
                  {/* Top Brand Accent Bar */}
                  <div className="mb-4 -mx-6 -mt-6 h-1.5 bg-gradient-to-r from-[#E2136E] via-[#c8105f] to-[#0f172a]" />

                  {/* Large Corporate Image Watermark */}
                  <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center">
                    <img
                      src={company.logoUrl || '/fly-foreign-logo.png'}
                      alt={`${company.companyName} Watermark`}
                      className="w-[340px] max-w-[78%] select-none opacity-[0.11] sm:w-[400px]"
                    />
                    <span className="mt-1 select-none text-[10px] font-extrabold tracking-[0.22em] text-[#E2136E]/[0.16]">
                      OFFICIAL CORPORATE INVOICE
                    </span>
                  </div>

                  {/* Header: Logo + Branch Info on Left | Barcode on Right */}
                  <div className="relative mb-5 flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
                    <div>
                      <img
                        src={company.logoUrl || '/fly-foreign-logo.png'}
                        alt={company.companyName}
                        className="mb-2 h-14 w-auto object-contain"
                      />
                      <div className="text-[11px] font-bold text-slate-800">
                        {invBranch?.name || company.companyName || 'Head Office'}
                        {invBranch?.code ? ` (${invBranch.code})` : ''}
                      </div>
                      <div className="text-[10.5px] text-slate-500">
                        {invBranch?.address || company.address || ''}
                        {invBranch?.phone || company.phone
                          ? ` • Tel: ${invBranch?.phone || company.phone}`
                          : ''}
                        {invBranch?.email || company.email
                          ? ` • ${invBranch?.email || company.email}`
                          : ''}
                      </div>
                    </div>
                    <div className="flex flex-col items-end text-right">
                      <BarcodeSvg
                        value={cust.barcodeCode ?? printInv.invoiceNumber}
                        height={34}
                        showText={false}
                        className="max-w-[165px]"
                      />
                      <div className="mt-1 font-mono text-[10px] font-bold tracking-wider text-slate-700">
                        {printInv.invoiceNumber}
                      </div>
                    </div>
                  </div>

                  {/* Title Row + Status Pill */}
                  <div className="relative mb-5 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-lg font-extrabold tracking-tight text-slate-900">
                        Official Service Invoice — {printInv.invoiceNumber}
                      </h2>
                      <div className="mt-0.5 text-[11px] text-slate-500">
                        Official Invoice • Issued{' '}
                        {new Date(printInv.issuedAt ?? printInv.createdAt).toLocaleDateString('en-GB', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </div>
                    </div>
                    <span
                      className={`rounded-full px-3.5 py-1 text-[10.5px] font-extrabold uppercase tracking-wider ring-1 ${
                        printInv.status === 'REFUNDED' || printInv.isCancelled || printInv.status === 'CANCELLED'
                          ? 'bg-slate-200 text-slate-700 ring-slate-300'
                          : due <= 0
                            ? 'bg-emerald-50 text-emerald-700 ring-emerald-200'
                            : paid > 0
                              ? 'bg-amber-50 text-amber-700 ring-amber-200'
                              : 'bg-rose-50 text-rose-700 ring-rose-200'
                      }`}
                    >
                      {printInv.status === 'REFUNDED'
                        ? 'REFUNDED'
                        : printInv.isCancelled || printInv.status === 'CANCELLED'
                          ? 'CANCELLED'
                          : due <= 0
                            ? 'PAID'
                            : paid > 0
                              ? 'PARTIAL'
                              : 'UNPAID'}
                    </span>
                  </div>

                  {/* 2-Column Rounded Metadata Cards */}
                  <div className="relative mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="rounded-2xl border border-slate-200/80 bg-slate-50/80 p-4">
                      <div className="mb-2 text-[9.5px] font-extrabold uppercase tracking-wider text-slate-400">
                        Billed To / Recipient
                      </div>
                      <div className="text-sm font-extrabold text-slate-900">
                        {cust.title} {cust.fullName}
                      </div>
                      <div className="mt-1.5 space-y-0.5 text-[11px] text-slate-600">
                        <div>
                          Phone: <span className="font-semibold text-slate-800">{formatDisplayPhone(cust.phone, cust.countryCode)}</span>
                        </div>
                        <div>
                          WhatsApp: <span className="font-semibold text-slate-800">{formatDisplayPhone(cust.whatsappNumber ?? cust.phone, cust.whatsappCountryCode ?? cust.countryCode)}</span>
                        </div>
                        <div>
                          Address: {[cust.presentAddress, cust.city, cust.country].filter(Boolean).join(', ') || '—'}
                        </div>
                      </div>
                    </div>
                    <div className="rounded-2xl border border-slate-200/80 bg-slate-50/80 p-4">
                      <div className="mb-2 text-[9.5px] font-extrabold uppercase tracking-wider text-slate-400">
                        Document &amp; Verification
                      </div>
                      <div className="space-y-1 text-[11px] text-slate-600">
                        <div className="flex justify-between gap-2">
                          <span>Document ID:</span>
                          <span className="font-mono font-bold text-slate-900">{printInv.invoiceNumber}</span>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span>Order / Case Ref:</span>
                          <span className="font-mono font-bold text-[#E2136E]">
                            {printInv.serviceCase.orderCode ?? printInv.serviceCase.caseCode}
                          </span>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span>Customer ID:</span>
                          <span className="font-mono font-semibold text-slate-800">{cust.customerCode}</span>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span>Verification Token:</span>
                          <span className="font-mono text-[10px] font-semibold text-indigo-700">
                            {printInv.qrVerifyToken.slice(0, 14).toUpperCase()}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Clean Apple-Style Line-Item Table */}
                  <div className="relative mb-5 overflow-hidden rounded-2xl border border-slate-200">
                    <table className="w-full text-left text-[11px]">
                      <thead className="bg-slate-50 text-[9.5px] font-extrabold uppercase tracking-wider text-slate-500">
                        <tr>
                          <th className="px-4 py-2.5">Description of Services</th>
                          <th className="px-4 py-2.5">Destination</th>
                          <th className="px-4 py-2.5">Status</th>
                          <th className="px-4 py-2.5 text-right">
                            {showBdtAmount && showAddCurrency
                              ? 'Amount'
                              : !showBdtAmount && showAddCurrency && addMeta
                                ? `Amount (${addMeta.code})`
                                : 'Amount (BDT)'}
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 bg-white">
                        <tr>
                          <td className="px-4 py-3">
                            {printInv.serviceCase.details?.paymentCategory ||
                            printInv.serviceCase.subCategory ? (
                              <>
                                <div className="font-bold text-slate-900">
                                  {printInv.serviceCase.details?.paymentCategory ||
                                    printInv.serviceCase.subCategory}
                                </div>
                                <div className="text-[10px] font-medium text-slate-600">
                                  Payment Category • Service: {formatFinEnum(printInv.serviceCase.category)}
                                </div>
                              </>
                            ) : (
                              <div className="font-bold text-slate-900">
                                {formatFinEnum(printInv.serviceCase.category)}
                              </div>
                            )}
                            <div className="text-[10px] text-slate-500">
                              Order Ref: {printInv.serviceCase.orderCode ?? printInv.serviceCase.caseCode}
                            </div>
                          </td>
                          <td className="px-4 py-3 font-semibold text-slate-700">
                            {printInv.serviceCase.destination ?? 'Global'}
                          </td>
                          <td className="px-4 py-3 font-semibold text-slate-700">
                            {due <= 0 && total > 0 ? 'Completed' : 'In Progress'}
                          </td>
                          <td className="px-4 py-3 text-right font-extrabold tabular-nums text-slate-900">
                            {showBdtAmount && (
                              <div>৳{subtotal.toLocaleString()}</div>
                            )}
                            {showAddCurrency && addMeta && (
                              <div className={showBdtAmount ? 'text-[10.5px] font-bold text-[#E2136E]' : 'text-slate-900'}>
                                {showBdtAmount ? `${addMeta.code}: ${formattedAddUi}` : formattedAddUi}
                              </div>
                            )}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  {/* Bottom Split: Official Notice + Financial Summary Card */}
                  <div className="relative mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="flex flex-col justify-between">
                      <div>
                        <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-800">
                          Official Corporate Document
                        </div>
                        <p className="mt-1 text-[10.5px] leading-relaxed text-slate-500">
                          This document is digitally registered by {company.companyName || 'Fly Foreign'}. Scan the QR code below to verify authenticity and real-time payment status.
                        </p>
                      </div>
                      <Link
                        href={`/verify/${printInv.qrVerifyToken}`}
                        target="_blank"
                        className="mt-3 inline-flex w-fit flex-col items-center rounded-2xl border border-slate-200 bg-slate-50/80 p-2.5 shadow-xs transition hover:border-[#E2136E] hover:bg-pink-50/40"
                      >
                        <QrCodeImage value={verifyUrl} size={68} alt="Invoice Verify QR" />
                        <span className="mt-1.5 text-[8.5px] font-extrabold uppercase tracking-widest text-slate-700">
                          Scan to Verify
                        </span>
                      </Link>
                    </div>

                    <div className="flex flex-col justify-between">
                      <div className="rounded-2xl border border-slate-200/80 bg-slate-50/80 p-4 text-[11px]">
                        {!showBdtAmount && showAddCurrency && addMeta ? (
                          <div>
                            <div className="border-b border-slate-200 pb-2 text-[9.5px] font-extrabold uppercase tracking-wider text-slate-400">
                              Invoice Total
                            </div>
                            <div className="mt-2.5 flex items-center justify-between text-sm font-extrabold">
                              <span className="text-slate-800">{addMeta.code}:</span>
                              <span className="tabular-nums text-[#E2136E]">{formattedAddUi}</span>
                            </div>
                          </div>
                        ) : (
                          <>
                            <div className="flex justify-between py-1 text-slate-600">
                              <span>Regular Amount</span>
                              <span className="font-bold tabular-nums text-slate-900">৳{subtotal.toLocaleString()}</span>
                            </div>
                            {displayDisc > 0 && (
                              <div className="flex justify-between py-1 text-amber-700">
                                <span>Corporate Discount</span>
                                <span className="font-bold tabular-nums">-৳{displayDisc.toLocaleString()}</span>
                              </div>
                            )}
                            {Number(printInv.taxAmount ?? 0) > 0 && (
                              <div className="flex justify-between py-1 text-slate-600">
                                <span>Tax / Extra Fee</span>
                                <span className="font-bold tabular-nums text-slate-900">
                                  +৳{Number(printInv.taxAmount ?? 0).toLocaleString()}
                                </span>
                              </div>
                            )}
                            <div className="flex justify-between py-1 text-slate-700">
                              <span className="font-semibold">Total Payable (BDT)</span>
                              <span className="font-extrabold tabular-nums text-slate-900">৳{total.toLocaleString()}</span>
                            </div>
                            {showAddCurrency && addMeta && (
                              <div className="flex justify-between py-1 text-xs font-extrabold">
                                <span className="text-slate-800">{addMeta.code} ({addMeta.name})</span>
                                <span className="tabular-nums text-[#E2136E]">{formattedAddUi}</span>
                              </div>
                            )}
                            <div
                              className={`flex justify-between py-1 text-emerald-700 ${
                                due <= 0 ? 'mt-2 border-t border-slate-200 pt-2 text-xs font-extrabold' : ''
                              }`}
                            >
                              <span>Paid Amount</span>
                              <span className="font-bold tabular-nums">৳{paid.toLocaleString()}</span>
                            </div>
                            {due > 0 && (
                              <div className="mt-2 flex justify-between border-t border-slate-200 pt-2 text-xs font-extrabold text-rose-600">
                                <span>Remaining Balance</span>
                                <span className="tabular-nums">৳{due.toLocaleString()}</span>
                              </div>
                            )}
                          </>
                        )}
                      </div>
                      <div className="mt-6 text-right">
                        <div className="ml-auto w-48 border-t border-slate-400 pt-2 text-[10px] font-bold tracking-wide text-slate-800">
                          Authorized Corporate Signatory
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Pricing Breakdown (hidden when BDT display is disabled on client invoice) */}
                  {showBdtAmount && (
                    <div className="mb-4 grid grid-cols-5 gap-2 rounded-xl border border-slate-200 p-3 text-center">
                      <div>
                        <div className="text-[10px] text-slate-500">Regular Price</div>
                        <div className="font-bold">৳{subtotal.toLocaleString()}</div>
                      </div>
                      <div>
                        <div className="text-[10px] text-slate-500">Discount</div>
                        <div className="font-bold text-amber-700">-৳{displayDisc.toLocaleString()}</div>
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
                  )}

                  <div className="mb-4 space-y-1 text-[11px]">
                    {showBdtAmount && (
                      <div>
                        <strong>
                          {showAddCurrency ? 'Total Amount (BDT In Words):' : 'Total Amount (In Words):'}
                        </strong>{' '}
                        {amountToWords(total, printInv.currency)}
                      </div>
                    )}
                    {showAddCurrency && addMeta && (
                      <div>
                        <strong>
                          {showBdtAmount ? `${addMeta.code} Amount (In Words):` : 'Total Amount (In Words):'}
                        </strong>{' '}
                        {amountToWords(addAmt, addMeta.code)}
                      </div>
                    )}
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
                        {printInv.ceoName ?? `CEO — ${company.companyName || 'Fly Foreign'}`}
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
