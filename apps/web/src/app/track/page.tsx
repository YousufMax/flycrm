'use client';

import React, { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useCompanySettings } from '@/lib/company-settings';
import { useSearchParams } from 'next/navigation';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  FileText,
  Plane,
  QrCode,
  Search,
  ShieldCheck,
} from 'lucide-react';

function resolveTrackApiBase(): string {
  const configured = process.env.NEXT_PUBLIC_API_URL?.trim();
  if (typeof window !== 'undefined') {
    const isLocalHost =
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1';
    if (!isLocalHost) {
      if (configured && !configured.includes('localhost') && !configured.includes('127.0.0.1')) {
        return configured.replace(/\/+$/, '');
      }
      return `${window.location.origin}/api/v1`;
    }
  }
  return (configured || 'http://localhost:4000/api/v1').replace(/\/+$/, '');
}

const STAGE_PROGRESS_MAP: Record<string, number> = {
  NEW: 12,
  NEW_APPLICATION: 12,
  DRAFT: 10,
  PENDING: 15,
  DOCUMENTS_PENDING: 22,
  DOCUMENTS_COLLECTED: 32,
  UNDER_REVIEW: 42,
  DOCUMENTS_SUBMITTED: 52,
  IN_PROCESS: 62,
  BIOMETRICS_SCHEDULED: 68,
  EMBASSY_SUBMITTED: 74,
  EMBASSY_PROCESSING: 78,
  ON_HOLD: 55,
  PASSPORT_READY: 88,
  PASSPORT_READY_FOR_DELIVERY: 90,
  APPROVED: 94,
  COMPLETED: 100,
  DELIVERED: 100,
  REJECTED: 100,
  CANCELLED: 100,
  REFUNDED: 100,
};

function computeStageProgress(stage: string): number {
  const norm = normalizeStage(stage);
  if (norm in STAGE_PROGRESS_MAP) return STAGE_PROGRESS_MAP[norm];
  if (norm.includes('DELIVER') || norm.includes('COMPLET')) return 100;
  if (norm.includes('APPROV') || norm.includes('READY')) return 90;
  if (norm.includes('EMBASSY') || norm.includes('PROCESS')) return 68;
  if (norm.includes('SUBMIT') || norm.includes('REVIEW')) return 48;
  if (norm.includes('DOC')) return 28;
  return 20;
}

function normalizeStage(stage: string): string {
  return stage.trim().toUpperCase().replace(/\s+/g, '_');
}

function labelStage(stage: string): string {
  return stage
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

interface TrackResult {
  caseCode: string;
  orderCode?: string | null;
  category: string;
  destination?: string | null;
  status: string;
  applicationType: string;
  clientName: string;
  customerCode: string | null;
  requiresPhoneVerification?: boolean;
  updatedAt: string;
  timeline: Array<{
    id: string;
    status: string;
    note?: string | null;
    at: string;
  }>;
  billing?: {
    invoiceNumber?: string | null;
    totalAmount: number;
    paidAmount: number;
    dueAmount: number;
    status: string;
    qrVerifyToken?: string | null;
  } | null;
  passportCustody?: {
    state: 'PASSPORT_IN_OFFICE' | 'DOCS_IN_OFFICE' | 'DELIVERED' | 'NOT_IN_OFFICE';
    barcodeCode: string;
    officeHoldsPassport: boolean;
    officeHoldsDocs: boolean;
    heldCategories?: string[];
    receivedDate?: string | null;
    deliveredDate?: string | null;
    deliveryMethod?: string | null;
  } | null;
}

function PublicTrackerInner() {
  const { settings: company } = useCompanySettings();
  const searchParams = useSearchParams();
  const initialCode = searchParams?.get('code') ?? '';
  const [code, setCode] = useState(initialCode);
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<TrackResult | null>(null);

  const performLookup = useCallback(
    async (lookupCode: string, lookupPhone?: string) => {
      if (!lookupCode.trim()) return;
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({ code: lookupCode.trim() });
        if (lookupPhone?.trim()) params.set('phone', lookupPhone.trim());
        const res = await fetch(
          `${resolveTrackApiBase()}/operations/public-track?${params.toString()}`,
        );
        const body = await res.json().catch(() => null);
        if (!res.ok) {
          setResult(null);
          setError(
            body?.message ||
              'Application or Order code not found. Please check your ID.',
          );
        } else {
          setResult(body);
        }
      } catch {
        setError('Unable to reach server. Please try again.');
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (initialCode) {
      performLookup(initialCode);
    }
  }, [initialCode, performLookup]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    performLookup(code, phone);
  };

  const normalizedStatus = result ? normalizeStage(result.status) : '';
  const isNegativeStatus = ['REJECTED', 'CANCELLED', 'REFUNDED'].includes(normalizedStatus);
  const isHoldStatus = normalizedStatus === 'ON_HOLD';
  const progressPct = result ? computeStageProgress(result.status) : 0;

  return (
    <div className="min-h-[100dvh] bg-[#F5F5F7] text-slate-900">
      {/* Clean Top Bar */}
      <header className="border-b border-slate-200/80 bg-white/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-3.5">
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={company.logoUrl || '/assets/fly-foreign-logo.png'}
              alt={company.companyName}
              className="h-9 w-auto object-contain"
            />
            <span className="hidden rounded-full border border-[#E2136E]/20 bg-pink-50 px-2.5 py-0.5 text-[11px] font-bold text-[#E2136E] sm:inline-block">
              Live Application Tracker
            </span>
          </div>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-[#E2136E]/40 hover:text-[#E2136E]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Dashboard
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-6 px-4 py-8">
        {/* Search Card */}
        <section className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-sm sm:p-8">
          <div className="mb-5 text-center">
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
              Track Your Visa &amp; Travel File
            </h1>
            <p className="mt-1.5 text-xs text-slate-500">
              Enter your Application ID (<span className="font-mono font-semibold">FF-APP-...</span>), Order ID (<span className="font-mono font-semibold">FF-ORD-...</span>), Custody Barcode (<span className="font-mono font-semibold">FF-DOC-...</span>), or Customer ID.
            </p>
          </div>

          <form
            onSubmit={handleSubmit}
            className="mx-auto grid max-w-2xl grid-cols-1 gap-2.5 sm:grid-cols-[1fr_170px_auto]"
          >
            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-slate-400" />
              <input
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="FF-APP-..., FF-ORD-..., or FF-DOC-..."
                className="h-11 w-full rounded-2xl border border-slate-200 bg-slate-50 pl-10 pr-3 text-sm font-semibold outline-none focus:border-[#E2136E] focus:bg-white"
              />
            </div>
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              maxLength={15}
              placeholder="Last 4 digits of phone"
              aria-label="Last 4 digits of phone for privacy verification"
              className="h-11 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 text-sm outline-none focus:border-[#E2136E] focus:bg-white"
            />
            <button
              type="submit"
              disabled={loading}
              className="h-11 rounded-2xl bg-[#E2136E] px-6 text-sm font-bold text-white shadow-sm hover:bg-[#c8105f] disabled:opacity-50"
            >
              {loading ? 'Searching...' : 'Track Status'}
            </button>
          </form>

          {error && (
            <div className="mx-auto mt-4 max-w-2xl rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">
              {error}
            </div>
          )}
        </section>

        {/* Live Result Card */}
        {result && (
          <section className="space-y-5">
            <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
                <div>
                  <div className="flex items-center gap-2 text-xs font-bold text-[#E2136E]">
                    <Plane className="h-4 w-4" />
                    {labelStage(result.category)}
                    {result.destination ? ` • ${result.destination}` : ''}
                  </div>
                  <h2 className="mt-1 text-xl font-extrabold text-slate-900">
                    {result.clientName}
                  </h2>
                  <div className="mt-0.5 font-mono text-xs text-slate-500">
                    App: {result.caseCode}
                    {result.orderCode ? ` • Order: ${result.orderCode}` : ''}
                    {result.customerCode ? ` • ${result.customerCode}` : ''}
                  </div>
                </div>
                <div className="text-right">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-extrabold ${
                      isNegativeStatus
                        ? 'border-rose-200 bg-rose-50 text-rose-700'
                        : isHoldStatus
                          ? 'border-amber-200 bg-amber-50 text-amber-700'
                          : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                    }`}
                  >
                    {isNegativeStatus ? (
                      <AlertCircle className="h-3.5 w-3.5" />
                    ) : isHoldStatus ? (
                      <Clock className="h-3.5 w-3.5" />
                    ) : (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    )}
                    {labelStage(result.status)}
                  </span>
                  <div className="mt-1 text-[11px] text-slate-400">
                    Updated {new Date(result.updatedAt).toLocaleDateString('en-GB')}
                  </div>
                </div>
              </div>

              {/* Milestone Progress Bar */}
              <div className="mt-5">
                <div className="mb-2 flex items-center justify-between text-xs font-semibold text-slate-600">
                  <span>Application Progress</span>
                  <span className="tabular-nums text-[#E2136E]">{progressPct}%</span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#E2136E] to-emerald-500 transition-all duration-500"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>

              {result.passportCustody && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-slate-50 px-4 py-3 text-xs">
                  <div className="flex items-center gap-2.5">
                    <ShieldCheck className="h-4 w-4 text-[#E2136E]" />
                    <div>
                      <div className="font-bold text-slate-800">
                        Passport Custody:{' '}
                        <span className="text-[#E2136E]">
                          {result.passportCustody.state === 'DELIVERED'
                            ? 'Passport Delivered'
                            : result.passportCustody.state === 'PASSPORT_IN_OFFICE'
                              ? 'Passport Held Safely In Office'
                              : result.passportCustody.state === 'DOCS_IN_OFFICE'
                                ? 'Original Documents Held In Office'
                                : 'Not Held In Office'}
                        </span>
                      </div>
                      <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                        Barcode: {result.passportCustody.barcodeCode}
                        {result.passportCustody.deliveryMethod &&
                        result.passportCustody.state === 'DELIVERED'
                          ? ` • ${labelStage(result.passportCustody.deliveryMethod)}`
                          : ''}
                      </div>
                      {result.passportCustody.heldCategories &&
                        result.passportCustody.heldCategories.length > 0 && (
                          <div className="mt-1 flex flex-wrap gap-1">
                            {result.passportCustody.heldCategories.map((cat) => (
                              <span
                                key={cat}
                                className="rounded-full border border-pink-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-[#E2136E]"
                              >
                                {cat}
                              </span>
                            ))}
                          </div>
                        )}
                    </div>
                  </div>
                  {result.passportCustody.deliveredDate ? (
                    <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700">
                      Delivered{' '}
                      {new Date(
                        result.passportCustody.deliveredDate,
                      ).toLocaleDateString('en-GB')}
                    </span>
                  ) : result.passportCustody.receivedDate ? (
                    <span className="rounded-full border border-sky-200 bg-sky-50 px-2.5 py-1 text-[11px] font-bold text-sky-700">
                      Received{' '}
                      {new Date(
                        result.passportCustody.receivedDate,
                      ).toLocaleDateString('en-GB')}
                    </span>
                  ) : null}
                </div>
              )}
            </div>

            <div className="grid gap-5 md:grid-cols-2">
              {/* Timeline Card */}
              <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
                <h3 className="mb-4 flex items-center gap-2 text-sm font-extrabold text-slate-900">
                  <Clock className="h-4 w-4 text-[#E2136E]" />
                  Live Status Timeline
                </h3>
                <div className="space-y-3">
                  {result.timeline.length === 0 ? (
                    <div className="text-xs text-slate-400">
                      Initial file registered on{' '}
                      {new Date(result.updatedAt).toLocaleDateString('en-GB')}.
                    </div>
                  ) : (
                    result.timeline.map((h, i) => (
                      <div
                        key={h.id || `${h.at}-${i}`}
                        className="flex gap-3 rounded-2xl border border-slate-100 bg-slate-50/70 p-3 text-xs"
                      >
                        <div className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-[#E2136E]" />
                        <div>
                          <div className="font-bold text-slate-900">
                            {labelStage(h.status)}
                          </div>
                          {h.note && (
                            <div className="mt-0.5 text-slate-600">{h.note}</div>
                          )}
                          <div className="mt-1 text-[10.5px] text-slate-400">
                            {new Date(h.at).toLocaleString('en-GB')}
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Billing & QR Verification Card */}
              <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
                <h3 className="mb-4 flex items-center gap-2 text-sm font-extrabold text-slate-900">
                  <FileText className="h-4 w-4 text-[#E2136E]" />
                  Billing &amp; Verification
                </h3>
                {result.requiresPhoneVerification ? (
                  <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 text-xs text-amber-900">
                    <div className="flex items-center gap-2 font-bold">
                      <ShieldCheck className="h-4 w-4 text-amber-600" />
                      Privacy Protected — Phone Verification Required
                    </div>
                    <p className="mt-1.5 text-[11.5px] text-amber-800">
                      Enter the last 4 digits of your phone number above and click <strong>Track Status</strong> to view full details.
                    </p>
                  </div>
                ) : result.billing && (result.billing.invoiceNumber || result.billing.totalAmount > 0) ? (
                  <div className="space-y-3 text-xs">
                    {result.billing.invoiceNumber && (
                      <div className="flex justify-between rounded-xl bg-slate-50 px-3.5 py-2.5">
                        <span className="text-slate-500">Invoice No.</span>
                        <span className="font-mono font-bold text-slate-900">
                          {result.billing.invoiceNumber}
                        </span>
                      </div>
                    )}
                    <div className="grid grid-cols-3 gap-2">
                      <div className="rounded-xl border border-slate-100 p-3">
                        <div className="text-[10.5px] text-slate-400">Total</div>
                        <div className="mt-0.5 font-extrabold tabular-nums text-slate-900">
                          {result.billing.totalAmount.toLocaleString()}
                        </div>
                      </div>
                      <div className="rounded-xl border border-emerald-100 bg-emerald-50/60 p-3">
                        <div className="text-[10.5px] text-emerald-700">Paid</div>
                        <div className="mt-0.5 font-extrabold tabular-nums text-emerald-800">
                          {result.billing.paidAmount.toLocaleString()}
                        </div>
                      </div>
                      <div className="rounded-xl border border-rose-100 bg-rose-50/60 p-3">
                        <div className="text-[10.5px] text-rose-700">Due</div>
                        <div className="mt-0.5 font-extrabold tabular-nums text-rose-800">
                          {result.billing.dueAmount.toLocaleString()}
                        </div>
                      </div>
                    </div>
                    {result.billing.qrVerifyToken && (
                      <Link
                        href={`/verify/${result.billing.qrVerifyToken}`}
                        className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-slate-900 py-2.5 text-xs font-bold text-white hover:bg-slate-800"
                      >
                        <QrCode className="h-4 w-4" />
                        Verify Official Invoice Certificate
                      </Link>
                    )}
                  </div>
                ) : (
                  <div className="rounded-2xl border border-slate-100 bg-slate-50 p-4 text-xs text-slate-500">
                    <ShieldCheck className="mb-1.5 h-5 w-5 text-emerald-600" />
                    Your file is registered. Official invoice will appear once billing is finalized.
                  </div>
                )}
              </div>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}

export default function PublicTrackPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[100dvh] items-center justify-center bg-[#F5F5F7] text-xs font-semibold text-slate-500">
          Loading tracker...
        </div>
      }
    >
      <PublicTrackerInner />
    </Suspense>
  );
}
