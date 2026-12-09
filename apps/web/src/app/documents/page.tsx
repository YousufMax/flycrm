'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import {
  BellRing,
  CalendarClock,
  ExternalLink,
  FolderLock,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

interface DocItem {
  id: string;
  fileName: string;
  documentType: string;
  ownerType: string;
  fileSizeBytes: number;
  expiresAt?: string | null;
  createdAt: string;
}

export default function DocumentsPage() {
  const [activeDocs, setActiveDocs] = useState<DocItem[]>([]);
  const [trashedDocs, setTrashedDocs] = useState<DocItem[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [notifications, setNotifications] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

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
            onChange={(e) => setSearch(e.target.value)}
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
          <h2 className="mb-4 text-sm font-bold text-slate-900">
            Active Documents ({filteredActive.length})
          </h2>
          {loading ? (
            <p className="text-xs text-slate-400">Loading documents...</p>
          ) : filteredActive.length === 0 ? (
            <p className="text-xs text-slate-400">No active documents found.</p>
          ) : (
            <div className="max-h-[60vh] space-y-2.5 overflow-y-auto pr-1">
              {filteredActive.map((d) => (
                <div
                  key={d.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3"
                >
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold text-slate-900">
                      {d.fileName}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                      <span>{d.documentType}</span>
                      <span>• {d.ownerType}</span>
                      {d.expiresAt && (
                        <span className="inline-flex items-center gap-1 text-amber-600">
                          <CalendarClock className="h-3 w-3" />
                          Expires: {new Date(d.expiresAt).toLocaleDateString()}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <a
                      href={`${API_BASE}/documents/${d.id}/file`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:border-[#E2136E] hover:text-[#E2136E]"
                    >
                      <ExternalLink className="h-3 w-3" />
                      View
                    </a>
                    <button
                      type="button"
                      onClick={() => moveToTrash(d)}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Trash
                    </button>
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
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3"
                >
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold text-slate-700">
                      {d.fileName}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {d.documentType} • {d.ownerType}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => restoreDoc(d)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Restore
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
