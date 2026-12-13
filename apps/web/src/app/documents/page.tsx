'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { PermissionAction } from '@fly-foreign/shared';
import { AppShell } from '@/components/AppShell';
import { usePermissions } from '@/lib/permissions';
import {
  BellRing,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Eye,
  FolderLock,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

function humanizeDocEnum(val: string | null | undefined): string {
  const s = String(val || '').trim();
  if (!s) return '—';
  return s
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

interface DocItem {
  id: string;
  fileName: string;
  documentType: string;
  ownerType: string;
  mimeType?: string;
  fileSizeBytes: number;
  expiresAt?: string | null;
  createdAt: string;
}

const PAGE_SIZE = 20;

export default function DocumentsPage() {
  const { ctx, loading: permsLoading, can } = usePermissions();
  const canDeleteDoc =
    !permsLoading && Boolean(ctx) && (ctx!.isOwnership || can('documents', PermissionAction.DELETE));
  const canManageDoc =
    !permsLoading && Boolean(ctx) && (ctx!.isOwnership || can('documents', PermissionAction.MANAGE));
  const [activeDocs, setActiveDocs] = useState<DocItem[]>([]);
  const [trashedDocs, setTrashedDocs] = useState<DocItem[]>([]);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [notifications, setNotifications] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [previewDoc, setPreviewDoc] = useState<{
    id: string;
    fileName: string;
    mimeType?: string;
    isTrashed?: boolean;
  } | null>(null);

  const loadDocs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [activeRes, trashRes] = await Promise.all([
        fetch(`${API_BASE}/documents`, { credentials: 'include' }),
        fetch(`${API_BASE}/documents/trash`, { credentials: 'include' }),
      ]);
      if (activeRes.ok) {
        setActiveDocs(await activeRes.json());
      } else {
        setError('Sign in required to view Document Vault.');
      }
      if (trashRes.ok) {
        setTrashedDocs(await trashRes.json());
      }
    } catch {
      setError('Failed to connect to Document Vault API.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDocs();
  }, [loadDocs]);

  const moveToTrash = async (doc: DocItem) => {
    const res = await fetch(`${API_BASE}/documents/${doc.id}`, {
      method: 'DELETE',
      credentials: 'include',
    });
    if (res.ok) {
      setNotifications((prev) => [
        `Moved "${doc.fileName}" to Trash File at ${new Date().toLocaleTimeString()}.`,
        ...prev,
      ]);
      await loadDocs();
    } else {
      setError('Failed to move document to trash.');
    }
  };

  const restoreDoc = async (doc: DocItem) => {
    const res = await fetch(`${API_BASE}/documents/${doc.id}/restore`, {
      method: 'POST',
      credentials: 'include',
    });
    if (res.ok) {
      setNotifications((prev) => [
        `Restored "${doc.fileName}" from Trash File.`,
        ...prev,
      ]);
      await loadDocs();
    } else {
      setError('Failed to restore document.');
    }
  };

  const deletePermanently = async (doc: DocItem) => {
    if (!window.confirm(`Permanently delete "${doc.fileName}" from Trash? This cannot be undone.`)) {
      return;
    }
    const res = await fetch(`${API_BASE}/documents/${doc.id}/permanent`, {
      method: 'DELETE',
      credentials: 'include',
    });
    if (res.ok) {
      setNotifications((prev) => [
        `Permanently deleted "${doc.fileName}".`,
        ...prev,
      ]);
      await loadDocs();
    } else {
      setError('Failed to permanently delete document.');
    }
  };

  const filteredActive = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return activeDocs;
    return activeDocs.filter(
      (d) =>
        d.fileName.toLowerCase().includes(q) ||
        d.documentType.toLowerCase().includes(q) ||
        d.ownerType.toLowerCase().includes(q),
    );
  }, [activeDocs, search]);

  const totalPages = Math.max(1, Math.ceil(filteredActive.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedActive = filteredActive.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE,
  );

  return (
    <AppShell title="Documents & Trash">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-extrabold tracking-tight text-slate-900">
            <FolderLock className="h-6 w-6 text-[#E2136E]" />
            Document Vault &amp; Trash File
          </h1>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search filename or type..."
            className="h-9 w-full rounded-xl border border-slate-200 bg-white pl-8 pr-3 text-xs text-slate-800 shadow-sm outline-none focus:border-[#E2136E]"
          />
        </div>
      </div>

      {error && (
        <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-800">
          {error}
        </div>
      )}

      {notifications.length > 0 && (
        <div className="mb-6 rounded-2xl border border-amber-200 bg-amber-50 p-4">
          <div className="flex items-center gap-2 text-xs font-bold text-amber-800">
            <BellRing className="h-4 w-4" />
            Document Activity Alerts
          </div>
          <ul className="mt-2 space-y-1 text-xs text-amber-700">
            {notifications.map((n, i) => (
              <li key={i}>{n}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">
              Active Documents ({filteredActive.length})
            </h2>
            {totalPages > 1 && (
              <div className="flex items-center gap-1.5 text-xs">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="rounded-lg border border-slate-200 p-1 text-slate-600 disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <span className="tabular-nums font-semibold text-slate-600">
                  {safePage} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="rounded-lg border border-slate-200 p-1 text-slate-600 disabled:opacity-40"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>
          {loading ? (
            <p className="text-xs text-slate-400">Loading documents...</p>
          ) : filteredActive.length === 0 ? (
            <p className="text-xs text-slate-400">No active documents found.</p>
          ) : (
            <div className="max-h-[60vh] space-y-2.5 overflow-y-auto pr-1">
              {pagedActive.map((d) => (
                <div
                  key={d.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-semibold text-slate-900">
                      {d.fileName}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                      <span>{humanizeDocEnum(d.documentType)}</span>
                      <span>• {humanizeDocEnum(d.ownerType)}</span>
                      {d.expiresAt && (
                        <span className="inline-flex items-center gap-1 text-amber-600">
                          <CalendarClock className="h-3 w-3" />
                          Expires: {new Date(d.expiresAt).toLocaleDateString()}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewDoc({
                          id: d.id,
                          fileName: d.fileName,
                          mimeType: d.mimeType,
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:border-[#E2136E] hover:text-[#E2136E]"
                    >
                      <Eye className="h-3 w-3" />
                      Preview
                    </button>
                    <a
                      href={`${API_BASE}/documents/${d.id}/file?download=1`}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:border-[#E2136E] hover:text-[#E2136E]"
                    >
                      <Download className="h-3 w-3" />
                      Download
                    </a>
                    {canDeleteDoc && (
                      <button
                        type="button"
                        onClick={() => moveToTrash(d)}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Trash
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="mb-4 text-sm font-bold text-[#E2136E]">
            Trash File (Recycle Bin • {trashedDocs.length})
          </h2>
          {trashedDocs.length === 0 ? (
            <p className="text-xs text-slate-400">Trash is empty.</p>
          ) : (
            <div className="max-h-[60vh] space-y-2.5 overflow-y-auto pr-1">
              {trashedDocs.map((d) => (
                <div
                  key={d.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-semibold text-slate-700">
                      {d.fileName}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {humanizeDocEnum(d.documentType)} • {humanizeDocEnum(d.ownerType)}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewDoc({
                          id: d.id,
                          fileName: d.fileName,
                          mimeType: d.mimeType,
                          isTrashed: true,
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:border-[#E2136E]"
                    >
                      <Eye className="h-3 w-3" />
                      Preview
                    </button>
                    {canManageDoc && (
                      <>
                        <button
                          type="button"
                          onClick={() => restoreDoc(d)}
                          className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Restore
                        </button>
                        <button
                          type="button"
                          onClick={() => deletePermanently(d)}
                          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-100"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Purge
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {previewDoc && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <div className="truncate text-sm font-bold text-slate-900">
                {previewDoc.fileName}
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={`${API_BASE}/documents/${previewDoc.id}/file?download=1${previewDoc.isTrashed ? '&includeTrashed=1' : ''}`}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#E2136E] px-3 py-1.5 text-xs font-semibold text-white"
                >
                  <Download className="h-3.5 w-3.5" /> Download
                </a>
                <a
                  href={`${API_BASE}/documents/${previewDoc.id}/file${previewDoc.isTrashed ? '?includeTrashed=1' : ''}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700"
                >
                  <ExternalLink className="h-3.5 w-3.5" /> New Tab
                </a>
                <button
                  type="button"
                  aria-label="Close preview"
                  onClick={() => setPreviewDoc(null)}
                  className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-auto bg-slate-100 p-4">
              {previewDoc.fileName.match(/\.(jpg|jpeg|png|gif|webp)$/i) ||
              previewDoc.mimeType?.startsWith('image/') ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={`${API_BASE}/documents/${previewDoc.id}/file${previewDoc.isTrashed ? '?includeTrashed=1' : ''}`}
                  alt={previewDoc.fileName}
                  className="mx-auto max-h-[72vh] rounded-xl object-contain shadow"
                />
              ) : (
                <iframe
                  src={`${API_BASE}/documents/${previewDoc.id}/file${previewDoc.isTrashed ? '?includeTrashed=1' : ''}`}
                  title={previewDoc.fileName}
                  className="h-[72vh] w-full rounded-xl border border-slate-200 bg-white"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
