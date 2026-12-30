'use client';

import React, { useEffect, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  CircleDashed,
  ExternalLink,
  FileCheck2,
  ShieldCheck,
  X,
} from 'lucide-react';

export interface PassportCustodySummary {
  id?: string;
  applicantId?: string | null;
  applicantName?: string;
  passportNumber?: string | null;
  barcodeCode?: string;
  officeHoldsPassport?: boolean;
  officeHoldsDocs?: boolean;
  heldCategories?: string[] | null;
  submittedByName?: string | null;
  receivedByName?: string | null;
  receivedDate?: string | null;
  receivedPhotoUrl?: string | null;
  deliveredDate?: string | null;
  deliveryMethod?: string | null;
  deliveryAddress?: string | null;
  deliveryPhotoUrl?: string | null;
  receiverName?: string | null;
  receiverPhone?: string | null;
  internalRemarks?: string | null;
}

export type CustodyState =
  | 'PASSPORT_IN_OFFICE'
  | 'DOCS_IN_OFFICE'
  | 'DELIVERED'
  | 'NOT_IN_OFFICE';

export function getCustodyState(
  custody?: PassportCustodySummary | null,
): CustodyState {
  if (!custody) return 'NOT_IN_OFFICE';
  if (custody.deliveredDate) return 'DELIVERED';
  if (custody.officeHoldsPassport) return 'PASSPORT_IN_OFFICE';
  if (custody.officeHoldsDocs) return 'DOCS_IN_OFFICE';
  return 'NOT_IN_OFFICE';
}

export function resolveCustodyPhotoUrl(
  deliveryPhotoUrl?: string | null,
): string | null {
  if (!deliveryPhotoUrl) return null;
  if (/^https?:\/\//i.test(deliveryPhotoUrl) || deliveryPhotoUrl.startsWith('data:')) {
    return deliveryPhotoUrl;
  }
  const apiBase =
    process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';
  const origin = apiBase.replace(/\/api\/v1\/?$/i, '');
  return `${origin}${deliveryPhotoUrl.startsWith('/') ? '' : '/'}${deliveryPhotoUrl}`;
}

export function CustodyStatusBadge({
  custody,
  compact = false,
  onClick,
}: {
  custody?: PassportCustodySummary | null;
  compact?: boolean;
  onClick?: () => void;
}) {
  const state = getCustodyState(custody);
  const hasPhoto = Boolean(custody?.deliveryPhotoUrl || custody?.receivedPhotoUrl);

  const config: Record<
    CustodyState,
    {
      label: string;
      shortLabel: string;
      classes: string;
      icon: React.ReactNode;
    }
  > = {
    PASSPORT_IN_OFFICE: {
      label: 'Passport In Office',
      shortLabel: 'Passport Held',
      classes:
        'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100/80',
      icon: <ShieldCheck className="h-3 w-3 shrink-0" />,
    },
    DOCS_IN_OFFICE: {
      label: 'Docs In Office',
      shortLabel: 'Docs Held',
      classes:
        'border-sky-200 bg-sky-50 text-sky-700 hover:bg-sky-100/80',
      icon: <FileCheck2 className="h-3 w-3 shrink-0" />,
    },
    DELIVERED: {
      label: 'Passport Delivered',
      shortLabel: 'Delivered',
      classes:
        'border-violet-200 bg-violet-50 text-violet-700 hover:bg-violet-100/80',
      icon: <CheckCircle2 className="h-3 w-3 shrink-0" />,
    },
    NOT_IN_OFFICE: {
      label: 'Not With Office',
      shortLabel: 'No Passport',
      classes:
        'border-slate-200 bg-slate-50 text-slate-500 hover:bg-slate-100',
      icon: <CircleDashed className="h-3 w-3 shrink-0" />,
    },
  };

  const c = config[state];
  const deliveryTag =
    custody?.deliveryMethod && custody.deliveryMethod !== 'OFFICE_PICKUP'
      ? custody.deliveryMethod === 'BY_HAND'
        ? 'By Hand'
        : custody.deliveryMethod === 'COURIER'
          ? 'Courier'
          : custody.deliveryMethod.replace(/_/g, ' ')
      : null;

  const heldList = Array.isArray(custody?.heldCategories)
    ? custody.heldCategories.filter(Boolean)
    : [];
  const titleParts = [
    c.label,
    heldList.length > 0 ? `Held by Fly Foreign: ${heldList.join(', ')}` : null,
    custody?.submittedByName ? `Submitted By: ${custody.submittedByName}` : null,
    custody?.receivedByName ? `Received By: ${custody.receivedByName}` : null,
    deliveryTag ? `Delivery: ${deliveryTag}` : null,
    custody?.barcodeCode ? `Barcode: ${custody.barcodeCode}` : null,
    custody?.passportNumber ? `Passport: ${custody.passportNumber}` : null,
    hasPhoto ? 'Delivery/Custody photo attached' : null,
  ].filter(Boolean);

  const inner = (
    <>
      {c.icon}
      <span>
        {compact ? c.shortLabel : c.label}
        {deliveryTag ? ` • ${deliveryTag}` : ''}
      </span>
      {hasPhoto && <Camera className="h-2.5 w-2.5 shrink-0 opacity-75" />}
    </>
  );

  const cls = `inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-bold transition ${c.classes}`;

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        title={titleParts.join(' • ')}
        className={cls}
      >
        {inner}
      </button>
    );
  }

  return (
    <span title={titleParts.join(' • ')} className={cls}>
      {inner}
    </span>
  );
}

export function CustodyPhotoPreview({
  savedPhotoUrl,
  pendingDataUrl,
  label = 'Custody / Delivery Photo',
  onRemove,
}: {
  savedPhotoUrl?: string | null;
  pendingDataUrl?: string | null;
  label?: string;
  onRemove?: () => void;
}) {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [loadErr, setLoadErr] = useState(false);
  const [zoomed, setZoomed] = useState(false);

  const resolvedSaved = resolveCustodyPhotoUrl(savedPhotoUrl);

  useEffect(() => {
    if (pendingDataUrl || !resolvedSaved) {
      setBlobUrl(null);
      setLoadErr(false);
      return;
    }
    let active = true;
    let objectUrl: string | null = null;
    setLoadErr(false);
    fetch(resolvedSaved, { credentials: 'include' })
      .then((res) => {
        if (!res.ok) throw new Error('Failed to load photo');
        return res.blob();
      })
      .then((blob) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setBlobUrl(objectUrl);
      })
      .catch(() => {
        if (active) setLoadErr(true);
      });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [resolvedSaved, pendingDataUrl]);

  const displaySrc = pendingDataUrl || blobUrl;
  if (!pendingDataUrl && !resolvedSaved) return null;

  return (
    <>
      <div className="mt-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5">
        <div className="mb-1.5 flex items-center justify-between">
          <span className="text-[10.5px] font-bold uppercase tracking-wider text-slate-600">
            {pendingDataUrl ? `New Photo Selected (${label})` : `Saved ${label}`}
          </span>
          <div className="flex items-center gap-2">
            {displaySrc && (
              <button
                type="button"
                onClick={() => setZoomed(true)}
                className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-[#E2136E] hover:underline"
              >
                <ExternalLink className="h-3 w-3" /> View Full Photo
              </button>
            )}
            {onRemove && (
              <button
                type="button"
                onClick={onRemove}
                className="inline-flex items-center gap-0.5 rounded-md border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[10px] font-semibold text-rose-600 hover:bg-rose-100"
              >
                <X className="h-2.5 w-2.5" /> Remove
              </button>
            )}
          </div>
        </div>
        {loadErr ? (
          <div className="rounded-lg bg-rose-50 px-2.5 py-2 text-[11px] text-rose-600">
            Could not load saved photo preview.
          </div>
        ) : displaySrc ? (
          <button
            type="button"
            onClick={() => setZoomed(true)}
            className="block w-full overflow-hidden rounded-lg border border-slate-200 bg-white"
          >
            <img
              src={displaySrc}
              alt={label}
              className="mx-auto max-h-36 w-auto object-contain"
            />
          </button>
        ) : (
          <div className="py-4 text-center text-[11px] text-slate-400">
            Loading saved photo...
          </div>
        )}
      </div>

      {zoomed && displaySrc && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/80 p-4"
          onClick={() => setZoomed(false)}
        >
          <div
            className="relative max-h-[90vh] max-w-3xl overflow-hidden rounded-2xl bg-white p-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-2 flex items-center justify-between px-1">
              <span className="text-xs font-bold text-slate-800">{label}</span>
              <button
                type="button"
                onClick={() => setZoomed(false)}
                className="rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <img
              src={displaySrc}
              alt={label}
              className="max-h-[78vh] w-auto rounded-xl object-contain"
            />
          </div>
        </div>
      )}
    </>
  );
}
