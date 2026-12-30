'use client';

import React, { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { CheckCircle2, RotateCcw, ShieldAlert, ShieldCheck } from 'lucide-react';
import { QrCodeImage } from '@/components/ui/QrCodeImage';
import { useCompanySettings } from '@/lib/company-settings';

function formatVerifyLabel(val: string | null | undefined): string {
  const s = String(val || '').trim();
  if (!s) return '—';
  if (s === s.toUpperCase() && /^[A-Z0-9_\s-]+$/.test(s)) {
    return s
      .replace(/[_-]+/g, ' ')
      .toLowerCase()
      .replace(/\b\w/g, (ch) => ch.toUpperCase());
  }
  return s;
}

function resolveVerifyApiBase(): string {
  const configured = process.env.NEXT_PUBLIC_API_URL?.trim();
  if (typeof window !== 'undefined') {
    const isLocalHost =
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1';
    // On any hosted domain (Vercel / custom domain), automatically verify via the hosted domain's /api/v1 proxy
    if (!isLocalHost) {
      if (configured && !configured.includes('localhost') && !configured.includes('127.0.0.1')) {
        return configured.replace(/\/+$/, '');
      }
      return `${window.location.origin}/api/v1`;
    }
  }
  return (configured || 'http://localhost:4000/api/v1').replace(/\/+$/, '');
}

interface VerifyPayload {
  authenticityStatus: 'VALID' | 'CANCELLED' | 'REFUNDED';
  invoiceNumber: string;
  invoiceType: string;
  status: string;
  isCancelled: boolean;
  issuedAt: string | null;
  branchName: string;
  customerCode: string | null;
  maskedCustomerName: string;
  serviceCategory: string | null;
  paymentCategory?: string | null;
  applicationCode: string | null;
  currency: string;
  totalAmount: string;
  paidAmount: string;
  dueAmount: string;
  verifiedAt: string;
}

export default function PublicVerifyPage() {
  const { settings: company } = useCompanySettings();
  const params = useParams<{ token: string }>();
  const token = params?.token ?? '';
  const [data, setData] = useState<VerifyPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!token) return;
    setLoading(true);
    const apiBase = resolveVerifyApiBase();
    fetch(`${apiBase}/finance/verify/${encodeURIComponent(token)}`)
      .then(async (res) => {
        if (!res.ok) {
          throw new Error('This verification link is invalid or expired.');
        }
        return res.json();
      })
      .then((payload: VerifyPayload) => {
        setData(payload);
        setError(null);
      })
      .catch((err: Error) => {
        setError(err.message);
        setData(null);
      })
      .finally(() => setLoading(false));
  }, [token]);

  return (
    <div className="min-h-screen bg-[#f8fafc] px-4 py-10 text-slate-900">
      <div className="mx-auto max-w-xl rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="mb-6 flex items-center justify-between border-b border-slate-100 pb-5">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[#E2136E]">
              {company.companyName} Official Verification
            </p>
            <h1 className="text-xl font-extrabold tracking-tight text-slate-900">
              Document &amp; Invoice Authenticity
            </h1>
            <p className="mt-1 text-[11px] text-slate-500">
              {[company.address, company.phone].filter(Boolean).join(' · ')}
            </p>
          </div>
          <ShieldCheck className="h-9 w-9 text-[#E2136E]" />
        </div>

        {loading && (
          <div className="py-12 text-center text-sm text-slate-500">
            Verifying {company.companyName} QR record...
          </div>
        )}

        {!loading && error && (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-center">
            <ShieldAlert className="mx-auto mb-2 h-8 w-8 text-rose-600" />
            <p className="text-sm font-bold text-rose-800">Verification Failed</p>
            <p className="mt-1 text-xs text-rose-600">{error}</p>
          </div>
        )}

        {!loading && data && (
          <div className="space-y-5">
            <div
              className={`flex items-center justify-between gap-3 rounded-2xl border p-4 ${
                data.authenticityStatus === 'VALID'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : data.authenticityStatus === 'REFUNDED'
                    ? 'border-amber-200 bg-amber-50 text-amber-900'
                    : 'border-rose-200 bg-rose-50 text-rose-900'
              }`}
            >
              <div className="flex items-center gap-3">
                {data.authenticityStatus === 'VALID' ? (
                  <CheckCircle2 className="h-6 w-6 shrink-0 text-emerald-600" />
                ) : data.authenticityStatus === 'REFUNDED' ? (
                  <RotateCcw className="h-6 w-6 shrink-0 text-amber-600" />
                ) : (
                  <ShieldAlert className="h-6 w-6 shrink-0 text-rose-600" />
                )}
                <div>
                  <p className="text-sm font-extrabold">
                    Status: {formatVerifyLabel(data.authenticityStatus)}
                  </p>
                  <p className="text-xs opacity-80">
                    Invoice {data.invoiceNumber} verified on{' '}
                    {new Date(data.verifiedAt).toLocaleString()}
                  </p>
                </div>
              </div>
              {typeof window !== 'undefined' && token && (
                <div className="hidden shrink-0 rounded-xl border border-white/80 bg-white p-1.5 shadow-2xs sm:block">
                  <QrCodeImage
                    value={`${window.location.origin}/verify/${token}`}
                    size={54}
                    alt="Invoice Verification QR"
                  />
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-xs">
              <div>
                <p className="text-slate-400">Client Name</p>
                <p className="font-bold text-slate-900">
                  {data.maskedCustomerName}
                </p>
              </div>
              <div>
                <p className="text-slate-400">Customer ID</p>
                <p className="font-mono font-bold text-slate-900">
                  {data.customerCode ?? 'N/A'}
                </p>
              </div>
              <div>
                <p className="text-slate-400">Branch</p>
                <p className="font-semibold text-slate-800">{data.branchName}</p>
              </div>
              <div>
                <p className="text-slate-400">Service Category</p>
                <p className="font-semibold text-slate-800">
                  {formatVerifyLabel(data.serviceCategory) !== '—'
                    ? formatVerifyLabel(data.serviceCategory)
                    : data.paymentCategory || 'Travel & Visa Service'}
                </p>
              </div>
              <div>
                <p className="text-slate-400">Application Code</p>
                <p className="font-mono font-semibold text-slate-800">
                  {data.applicationCode ?? 'N/A'}
                </p>
              </div>
              <div>
                <p className="text-slate-400">Invoice Status</p>
                <p className="font-semibold text-slate-800">{formatVerifyLabel(data.status)}</p>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="rounded-2xl border border-slate-200 bg-white p-3">
                <p className="text-[11px] text-slate-400">Total Amount</p>
                <p className="mt-1 text-sm font-extrabold text-slate-900">
                  {data.currency} {data.totalAmount}
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-3">
                <p className="text-[11px] text-slate-400">Paid Amount</p>
                <p className="mt-1 text-sm font-extrabold text-emerald-600">
                  {data.currency} {data.paidAmount}
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-3">
                <p className="text-[11px] text-slate-400">Due Amount</p>
                <p className="mt-1 text-sm font-extrabold text-[#E2136E]">
                  {data.currency} {data.dueAmount}
                </p>
              </div>
            </div>

            <p className="text-center text-[11px] text-slate-400">
              Personal details are partially hidden for privacy.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
