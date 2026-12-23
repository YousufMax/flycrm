'use client';

import React, { useEffect, useState } from 'react';
import { Download, FileText, X } from 'lucide-react';

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

export function formatDocLabel(docType: string): string {
  const map: Record<string, string> = {
    PERSONAL_PHOTO: 'Personal Photo',
    FAMILY_PHOTO: 'Family Photo',
    NID_FRONT: 'National ID (Front)',
    NID_BACK: 'National ID (Back)',
    NOMINEE_PHOTO: 'Nominee Photo',
    NOMINEE_NID_FRONT: 'Nominee National ID',
    NOMINEE_NID_BACK: 'Nominee ID (Back)',
  };
  if (map[docType]) return map[docType];
  if (docType.startsWith('EDU_')) {
    return `${docType.replace(/^EDU_/, '').replace(/_/g, ' ')} Certificate`;
  }
  return docType.replace(/_/g, ' ');
}

export function AuthDocumentImage({
  docId,
  alt,
  className,
  fallback,
}: {
  docId?: string | null;
  alt: string;
  className?: string;
  fallback: React.ReactNode;
}) {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!docId) {
      setBlobUrl(null);
      return;
    }
    let active = true;
    let createdUrl: string | null = null;
    setFailed(false);

    fetch(`${API_BASE}/documents/${docId}/file`, { credentials: 'include' })
      .then((res) => {
        if (!res.ok) throw new Error('Failed');
        return res.blob();
      })
      .then((blob) => {
        if (!active) return;
        createdUrl = URL.createObjectURL(blob);
        setBlobUrl(createdUrl);
      })
      .catch(() => {
        if (active) setFailed(true);
      });

    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [docId]);

  if (!docId || failed || !blobUrl) {
    return <>{fallback}</>;
  }

  return (
    <img
      src={blobUrl}
      alt={alt}
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

export async function openAuthenticatedDocument(docId: string, fileName: string, download = false) {
  const res = await fetch(`${API_BASE}/documents/${docId}/file`, { credentials: 'include' });
  if (!res.ok) return null;
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  if (download) {
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return url;
}

export function DocumentLightboxModal({
  doc,
  onClose,
}: {
  doc: { id: string; documentType: string; fileName: string; fileSizeBytes: number } | null;
  onClose: () => void;
}) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewMime, setPreviewMime] = useState<string>('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!doc) {
      setPreviewUrl(null);
      setPreviewMime('');
      return;
    }
    let active = true;
    let url: string | null = null;
    setLoading(true);
    fetch(`${API_BASE}/documents/${doc.id}/file`, { credentials: 'include' })
      .then((r) => (r.ok ? r.blob() : null))
      .then((blob) => {
        if (!active || !blob) return;
        url = URL.createObjectURL(blob);
        setPreviewMime(blob.type || '');
        setPreviewUrl(url);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [doc]);

  if (!doc) return null;

  const isPdf =
    previewMime.toLowerCase().includes('pdf') || /\.pdf$/i.test(doc.fileName);

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-md"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`relative flex max-h-[90vh] w-full flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl ${
          isPdf ? 'max-w-4xl' : 'max-w-2xl'
        }`}
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              {formatDocLabel(doc.documentType)}
            </h3>
            <p className="text-[11px] text-slate-500">
              {doc.fileName} • {Math.max(1, Math.round(doc.fileSizeBytes / 1024))} KB
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => openAuthenticatedDocument(doc.id, doc.fileName, true)}
              className="btn-zoom inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" />
              Download
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close document preview"
              className="rounded-full border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
        <div className="flex flex-1 items-center justify-center overflow-auto bg-slate-50 p-4 sm:p-6">
          {loading ? (
            <p className="text-xs text-slate-500">Loading document preview...</p>
          ) : previewUrl ? (
            isPdf ? (
              <iframe
                src={previewUrl}
                title={doc.fileName}
                className="h-[68vh] w-full rounded-2xl border border-slate-200 bg-white shadow-md"
              />
            ) : (
              <img
                src={previewUrl}
                alt={doc.fileName}
                className="max-h-[64vh] w-auto rounded-2xl border border-slate-200 bg-white object-contain shadow-md"
              />
            )
          ) : (
            <div className="text-center text-xs text-slate-500">
              <FileText className="mx-auto mb-2 h-8 w-8 text-slate-400" />
              Preview unavailable. Use Download to open this file.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
