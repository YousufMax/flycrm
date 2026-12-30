'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { LocaleCode, PermissionAction } from '@fly-foreign/shared';
import { AppShell } from '@/components/AppShell';
import { useI18n } from '@/lib/i18n';
import { usePermissions } from '@/lib/permissions';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  ExternalLink,
  Eye,
  FileImage,
  FileText,
  FolderLock,
  History,
  RotateCcw,
  Search,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

const PAGE_SIZE = 20;

type TabKey = 'all' | 'clients' | 'staff' | 'finance' | 'trash';

interface DocItem {
  id: string;
  fileName: string;
  documentType: string;
  ownerType: string;
  ownerId?: string;
  mimeType?: string;
  fileSizeBytes: number;
  reviewStatus?: string;
  version?: number;
  createdAt: string;
  trashedAt?: string | null;
}

interface DocVersion {
  id: string;
  fileName: string;
  version: number;
  reviewStatus?: string;
  changeReason?: string | null;
  createdAt: string;
  isCurrent?: boolean;
  isCurrentVersion?: boolean;
}

function humanize(val: string | null | undefined): string {
  const s = String(val || '').trim();
  if (!s) return '—';
  return s
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(dateStr?: string | null): string {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function getCategory(ownerType: string): Exclude<TabKey, 'all' | 'trash'> {
  const t = (ownerType || '').toUpperCase();
  if (['EMPLOYEE', 'ONBOARDING', 'STAFF', 'PAYROLL'].includes(t)) return 'staff';
  if (['JOURNAL_ENTRY', 'INVOICE', 'PAYMENT', 'EXPENSE', 'FINANCE', 'PAYSLIP'].includes(t))
    return 'finance';
  return 'clients';
}

function getCategoryLabel(ownerType: string): string {
  const cat = getCategory(ownerType);
  if (cat === 'staff') return 'Staff';
  if (cat === 'finance') return 'Finance';
  return 'Client';
}

function getStatusBadge(status?: string) {
  const s = (status || 'UPLOADED').toUpperCase();
  switch (s) {
    case 'VERIFIED':
      return {
        label: 'Verified',
        cls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      };
    case 'REJECTED':
      return {
        label: 'Rejected',
        cls: 'bg-rose-50 text-rose-700 border-rose-200',
      };
    case 'UNDER_REVIEW':
      return {
        label: 'In Review',
        cls: 'bg-amber-50 text-amber-700 border-amber-200',
      };
    case 'REUPLOAD_REQUIRED':
      return {
        label: 'Reupload',
        cls: 'bg-orange-50 text-orange-700 border-orange-200',
      };
    default:
      return {
        label: 'Uploaded',
        cls: 'bg-slate-100 text-slate-600 border-slate-200',
      };
  }
}

function isImageDoc(doc: { fileName: string; mimeType?: string }): boolean {
  return (
    Boolean(doc.mimeType?.startsWith('image/')) ||
    /\.(jpg|jpeg|png|gif|webp)$/i.test(doc.fileName || '')
  );
}

export default function DocumentsPage() {
  const { locale } = useI18n();
  const bn = locale === LocaleCode.BN;
  const { ctx, loading: permsLoading, can } = usePermissions();
  const canEditDoc =
    !permsLoading &&
    Boolean(ctx) &&
    (ctx!.isOwnership || can('documents', PermissionAction.EDIT));
  const canDeleteDoc =
    !permsLoading &&
    Boolean(ctx) &&
    (ctx!.isOwnership || can('documents', PermissionAction.DELETE));
  const canManageDoc =
    !permsLoading &&
    Boolean(ctx) &&
    (ctx!.isOwnership || can('documents', PermissionAction.MANAGE));

  const [activeDocs, setActiveDocs] = useState<DocItem[]>([]);
  const [trashedDocs, setTrashedDocs] = useState<DocItem[]>([]);
  const [tab, setTab] = useState<TabKey>('all');
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [previewDoc, setPreviewDoc] = useState<(DocItem & { isTrashed?: boolean }) | null>(null);
  const [previewBlobUrl, setPreviewBlobUrl] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [drawerMode, setDrawerMode] = useState<'preview' | 'versions'>('preview');
  const [versions, setVersions] = useState<DocVersion[]>([]);
  const [versionsLoading, setVersionsLoading] = useState(false);
  const [reviewNote, setReviewNote] = useState('');
  const [reviewSaving, setReviewSaving] = useState(false);

  const showNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => {
      setNotice((prev) => (prev === msg ? null : prev));
    }, 3500);
  };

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
        const err = await activeRes.json().catch(() => null);
        setError(
          activeRes.status === 401
            ? 'Please sign in to view documents.'
            : (err?.message ?? `Unable to load documents (HTTP ${activeRes.status}).`),
        );
      }
      if (trashRes.ok) {
        setTrashedDocs(await trashRes.json());
      } else if (trashRes.status !== 401) {
        const err = await trashRes.json().catch(() => null);
        setError((prev) => prev ?? (err?.message ?? `Unable to load trash (HTTP ${trashRes.status}).`));
      }
    } catch {
      setError('Could not load documents.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDocs();
  }, [loadDocs]);

  const counts = useMemo(() => {
    let clients = 0;
    let staff = 0;
    let finance = 0;
    for (const d of activeDocs) {
      const cat = getCategory(d.ownerType);
      if (cat === 'clients') clients++;
      else if (cat === 'staff') staff++;
      else if (cat === 'finance') finance++;
    }
    return {
      all: activeDocs.length,
      clients,
      staff,
      finance,
      trash: trashedDocs.length,
    };
  }, [activeDocs, trashedDocs]);

  const currentTabDocs = useMemo(() => {
    if (tab === 'trash') return trashedDocs;
    if (tab === 'all') return activeDocs;
    return activeDocs.filter((d) => getCategory(d.ownerType) === tab);
  }, [activeDocs, trashedDocs, tab]);

  const availableTypes = useMemo(() => {
    const set = new Set<string>();
    for (const d of currentTabDocs) {
      if (d.documentType) set.add(d.documentType);
    }
    return Array.from(set).sort();
  }, [currentTabDocs]);

  const filteredDocs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return currentTabDocs.filter((d) => {
      if (typeFilter !== 'ALL' && d.documentType !== typeFilter) return false;
      if (
        tab !== 'trash' &&
        statusFilter !== 'ALL' &&
        (d.reviewStatus || 'UPLOADED').toUpperCase() !== statusFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        d.fileName.toLowerCase().includes(q) ||
        d.documentType.toLowerCase().includes(q) ||
        d.ownerType.toLowerCase().includes(q)
      );
    });
  }, [currentTabDocs, search, typeFilter, statusFilter, tab]);

  const totalPages = Math.max(1, Math.ceil(filteredDocs.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedDocs = filteredDocs.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE,
  );
  const startIdx = filteredDocs.length === 0 ? 0 : (safePage - 1) * PAGE_SIZE + 1;
  const endIdx = Math.min(safePage * PAGE_SIZE, filteredDocs.length);

  const changeTab = (next: TabKey) => {
    setTab(next);
    setTypeFilter('ALL');
    setStatusFilter('ALL');
    setPage(1);
  };

  const openDrawer = (doc: DocItem, isTrashed = false) => {
    setPreviewDoc({ ...doc, isTrashed });
    setPreviewError(null);
    setDrawerMode('preview');
    setVersions([]);
    setReviewNote('');
  };

  useEffect(() => {
    if (!previewDoc) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPreviewDoc(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [previewDoc]);

  useEffect(() => {
    if (!previewDoc || drawerMode !== 'preview') {
      setPreviewBlobUrl(null);
      setPreviewError(null);
      return;
    }
    let active = true;
    let createdUrl: string | null = null;
    setPreviewLoading(true);
    setPreviewError(null);
    setPreviewBlobUrl(null);
    const url = `${API_BASE}/documents/${previewDoc.id}/file${previewDoc.isTrashed ? '?includeTrashed=1' : ''}`;
    fetch(url, { credentials: 'include' })
      .then(async (res) => {
        if (!res.ok) {
          const j = await res.json().catch(() => ({}));
          throw new Error(
            typeof j?.message === 'string'
              ? j.message
              : res.status === 404
                ? 'Stored document file is missing on the server.'
                : 'Unable to load document preview.',
          );
        }
        return res.blob();
      })
      .then((blob) => {
        if (!active) return;
        createdUrl = URL.createObjectURL(blob);
        setPreviewBlobUrl(createdUrl);
      })
      .catch((err) => {
        if (!active) return;
        setPreviewError(
          err instanceof Error ? err.message : 'Unable to load document preview.',
        );
      })
      .finally(() => {
        if (active) setPreviewLoading(false);
      });
    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [previewDoc, drawerMode]);

  const loadVersions = async (docId: string) => {
    setDrawerMode('versions');
    setVersionsLoading(true);
    try {
      const res = await fetch(`${API_BASE}/documents/${docId}/versions`, {
        credentials: 'include',
      });
      if (res.ok) {
        const data = await res.json();
        setVersions(Array.isArray(data) ? data : []);
      } else {
        setVersions([]);
      }
    } catch {
      setVersions([]);
    } finally {
      setVersionsLoading(false);
    }
  };

  const updateStatus = async (doc: DocItem, nextStatus: string) => {
    setReviewSaving(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/documents/${doc.id}/review-status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          reviewStatus: nextStatus,
          changeReason: reviewNote.trim() || undefined,
        }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        setError(j.message ?? 'Could not update document status.');
        return;
      }
      setReviewNote('');
      setPreviewDoc((prev) =>
        prev && prev.id === doc.id ? { ...prev, reviewStatus: nextStatus } : prev,
      );
      showNotice(`Status updated to ${getStatusBadge(nextStatus).label}.`);
      await loadDocs();
    } catch {
      setError('Could not update document status.');
    } finally {
      setReviewSaving(false);
    }
  };

  const moveToTrash = async (doc: DocItem) => {
    const res = await fetch(`${API_BASE}/documents/${doc.id}`, {
      method: 'DELETE',
      credentials: 'include',
    });
    if (res.ok) {
      if (previewDoc?.id === doc.id) setPreviewDoc(null);
      showNotice(`Moved "${doc.fileName}" to Trash.`);
      await loadDocs();
    } else {
      setError('Failed to move document to Trash.');
    }
  };

  const restoreDoc = async (doc: DocItem) => {
    const res = await fetch(`${API_BASE}/documents/${doc.id}/restore`, {
      method: 'POST',
      credentials: 'include',
    });
    if (res.ok) {
      if (previewDoc?.id === doc.id) setPreviewDoc(null);
      showNotice(`Restored "${doc.fileName}".`);
      await loadDocs();
    } else {
      setError('Failed to restore document.');
    }
  };

  const deletePermanently = async (doc: DocItem) => {
    if (
      !window.confirm(
        `Permanently delete "${doc.fileName}"? This cannot be undone.`,
      )
    ) {
      return;
    }
    const res = await fetch(`${API_BASE}/documents/${doc.id}/permanent`, {
      method: 'DELETE',
      credentials: 'include',
    });
    if (res.ok) {
      if (previewDoc?.id === doc.id) setPreviewDoc(null);
      showNotice(`Permanently deleted "${doc.fileName}".`);
      await loadDocs();
    } else {
      setError('Failed to permanently delete document.');
    }
  };

  const restoreOlderVersion = async (versionId: string) => {
    const res = await fetch(`${API_BASE}/documents/${versionId}/restore-version`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ reason: 'Restored from Documents view' }),
    });
    if (res.ok) {
      showNotice('Previous version restored.');
      await loadDocs();
      if (previewDoc) {
        await loadVersions(previewDoc.id);
      }
    } else {
      setError('Failed to restore version.');
    }
  };

  const hasFilters = typeFilter !== 'ALL' || statusFilter !== 'ALL' || search.trim() !== '';

  const tabs: Array<{ key: TabKey; label: string; count: number }> = [
    { key: 'all', label: bn ? 'সকল' : 'All', count: counts.all },
    { key: 'clients', label: bn ? 'ক্লায়েন্ট' : 'Clients', count: counts.clients },
    { key: 'staff', label: bn ? 'কর্মী' : 'Staff', count: counts.staff },
    { key: 'finance', label: bn ? 'অর্থ ও হিসাব' : 'Finance', count: counts.finance },
    { key: 'trash', label: bn ? 'ট্র্যাশ' : 'Trash', count: counts.trash },
  ];

  return (
    <AppShell title="Documents">
      {/* Header */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-pink-50 text-[#E2136E]">
            <FolderLock className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold tracking-tight text-slate-900">
              {bn ? 'ডকুমেন্টস' : 'Documents'}
            </h1>
            <p className="text-xs text-slate-500">
              {bn
                ? `${counts.all}টি সক্রিয় ফাইল${counts.trash > 0 ? ` • ${counts.trash}টি ট্র্যাশে` : ''}`
                : `${counts.all} active files${counts.trash > 0 ? ` • ${counts.trash} in Trash` : ''}`}
            </p>
          </div>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search file name or type..."
            className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-xs text-slate-800 shadow-sm outline-none transition focus:border-[#E2136E] focus:ring-2 focus:ring-[#E2136E]/10"
          />
        </div>
      </div>

      {/* Transient Feedback */}
      {error && (
        <div className="mb-4 flex items-center justify-between rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-700">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="rounded p-0.5 hover:bg-rose-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
      {notice && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-700">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Main Clean Card */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        {/* Tabs + Compact Filters */}
        <div className="flex flex-col gap-3 border-b border-slate-200 px-4 pt-3 sm:px-5 lg:flex-row lg:items-center lg:justify-between lg:pb-0">
          <div className="flex items-center gap-1 overflow-x-auto pb-2 lg:pb-0">
            {tabs.map((t) => {
              const active = tab === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => changeTab(t.key)}
                  className={`inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2.5 text-xs font-semibold transition ${
                    active
                      ? 'border-[#E2136E] text-[#E2136E]'
                      : 'border-transparent text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <span>{t.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                      active
                        ? 'bg-pink-50 text-[#E2136E]'
                        : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {t.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2 pb-3 lg:pb-2.5">
            <select
              aria-label="Filter by document type"
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value);
                setPage(1);
              }}
              className="h-8 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-700 outline-none focus:border-[#E2136E] focus:bg-white"
            >
              <option value="ALL">{bn ? 'ধরন: সকল' : 'Type: All'}</option>
              {availableTypes.map((t) => (
                <option key={t} value={t}>
                  {humanize(t)}
                </option>
              ))}
            </select>

            {tab !== 'trash' && (
              <select
                aria-label="Filter by review status"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                className="h-8 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-700 outline-none focus:border-[#E2136E] focus:bg-white"
              >
                <option value="ALL">{bn ? 'স্ট্যাটাস: সকল' : 'Status: All'}</option>
                <option value="UPLOADED">{bn ? 'আপলোডকৃত' : 'Uploaded'}</option>
                <option value="UNDER_REVIEW">{bn ? 'যাচাই চলছে' : 'In Review'}</option>
                <option value="VERIFIED">{bn ? 'যাচাইকৃত' : 'Verified'}</option>
                <option value="REJECTED">{bn ? 'প্রত্যাখ্যাত' : 'Rejected'}</option>
                <option value="REUPLOAD_REQUIRED">{bn ? 'পুনরায় আপলোড' : 'Reupload'}</option>
              </select>
            )}

            {hasFilters && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setTypeFilter('ALL');
                  setStatusFilter('ALL');
                  setPage(1);
                }}
                className="h-8 rounded-lg px-2 text-xs font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-800"
              >
                {bn ? 'রিসেট' : 'Clear'}
              </button>
            )}
          </div>
        </div>

        {/* Content */}
        {loading ? (
          <div className="px-6 py-16 text-center text-xs text-slate-400">
            Loading documents...
          </div>
        ) : filteredDocs.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <p className="text-sm font-semibold text-slate-700">
              {tab === 'trash' ? 'Trash is empty' : 'No documents found'}
            </p>
            <p className="mt-1 text-xs text-slate-400">
              {tab === 'trash'
                ? 'Deleted files will appear here for safe recovery.'
                : 'Try changing the tab, search text, or filter.'}
            </p>
          </div>
        ) : (
          <>
            {/* Desktop & Tablet Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    <th className="px-4 py-3">{bn ? 'ফাইলের নাম' : 'File Name'}</th>
                    <th className="px-3 py-3">{bn ? 'ধরন' : 'Type'}</th>
                    <th className="hidden px-3 py-3 xl:table-cell">{bn ? 'বিভাগ' : 'Category'}</th>
                    {tab !== 'trash' && <th className="px-3 py-3">{bn ? 'স্ট্যাটাস' : 'Status'}</th>}
                    <th className="hidden px-3 py-3 xl:table-cell">{bn ? 'সাইজ' : 'Size'}</th>
                    <th className="px-3 py-3">{bn ? 'তারিখ' : 'Date'}</th>
                    <th className="px-4 py-3 text-right">{bn ? 'অ্যাকশন' : 'Actions'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pagedDocs.map((d) => {
                    const badge = getStatusBadge(d.reviewStatus);
                    const img = isImageDoc(d);
                    return (
                      <tr
                        key={d.id}
                        className="transition hover:bg-slate-50/80"
                      >
                        <td className="max-w-[210px] px-4 py-3 xl:max-w-[260px]">
                          <button
                            type="button"
                            onClick={() => openDrawer(d, tab === 'trash')}
                            className="flex max-w-full items-center gap-2 text-left font-semibold text-slate-900 hover:text-[#E2136E]"
                          >
                            {img ? (
                              <FileImage className="h-4 w-4 shrink-0 text-sky-500" />
                            ) : (
                              <FileText className="h-4 w-4 shrink-0 text-[#E2136E]" />
                            )}
                            <span className="truncate">{d.fileName}</span>
                          </button>
                        </td>
                        <td className="max-w-[140px] truncate px-3 py-3 text-slate-600">
                          {humanize(d.documentType)}
                        </td>
                        <td className="hidden whitespace-nowrap px-3 py-3 text-slate-500 xl:table-cell">
                          {getCategoryLabel(d.ownerType)}
                        </td>
                        {tab !== 'trash' && (
                          <td className="whitespace-nowrap px-3 py-3">
                            <span
                              className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold ${badge.cls}`}
                            >
                              {badge.label}
                            </span>
                          </td>
                        )}
                        <td className="hidden whitespace-nowrap px-3 py-3 tabular-nums text-slate-500 xl:table-cell">
                          {formatBytes(d.fileSizeBytes)}
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 tabular-nums text-slate-500">
                          {formatDate(tab === 'trash' ? d.trashedAt || d.createdAt : d.createdAt)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openDrawer(d, tab === 'trash')}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:border-[#E2136E] hover:text-[#E2136E]"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              View
                            </button>
                            {tab !== 'trash' ? (
                              <>
                                <a
                                  href={`${API_BASE}/documents/${d.id}/file?download=1`}
                                  title="Download"
                                  className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:border-[#E2136E] hover:text-[#E2136E]"
                                >
                                  <Download className="h-3.5 w-3.5" />
                                </a>
                                {canDeleteDoc && (
                                  <button
                                    type="button"
                                    title="Move to Trash"
                                    onClick={() => moveToTrash(d)}
                                    className="inline-flex items-center justify-center rounded-lg border border-rose-200 bg-rose-50 p-1.5 text-rose-600 hover:bg-rose-100"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </>
                            ) : (
                              canManageDoc && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => restoreDoc(d)}
                                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
                                  >
                                    <RotateCcw className="h-3.5 w-3.5" />
                                    Restore
                                  </button>
                                  <button
                                    type="button"
                                    title="Delete Forever"
                                    onClick={() => deletePermanently(d)}
                                    className="inline-flex items-center justify-center rounded-lg border border-rose-200 bg-rose-50 p-1.5 text-rose-600 hover:bg-rose-100"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </>
                              )
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Compact Cards */}
            <div className="divide-y divide-slate-100 md:hidden">
              {pagedDocs.map((d) => {
                const badge = getStatusBadge(d.reviewStatus);
                const img = isImageDoc(d);
                return (
                  <div key={d.id} className="space-y-2.5 px-4 py-3.5">
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => openDrawer(d, tab === 'trash')}
                        className="flex min-w-0 items-center gap-2 text-left text-xs font-semibold text-slate-900"
                      >
                        {img ? (
                          <FileImage className="h-4 w-4 shrink-0 text-sky-500" />
                        ) : (
                          <FileText className="h-4 w-4 shrink-0 text-[#E2136E]" />
                        )}
                        <span className="truncate">{d.fileName}</span>
                      </button>
                      {tab !== 'trash' && (
                        <span
                          className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${badge.cls}`}
                        >
                          {badge.label}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500">
                      <span>{humanize(d.documentType)}</span>
                      <span>• {getCategoryLabel(d.ownerType)}</span>
                      <span>• {formatBytes(d.fileSizeBytes)}</span>
                      <span>
                        • {formatDate(tab === 'trash' ? d.trashedAt || d.createdAt : d.createdAt)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openDrawer(d, tab === 'trash')}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        View
                      </button>
                      {tab !== 'trash' ? (
                        <>
                          <a
                            href={`${API_BASE}/documents/${d.id}/file?download=1`}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700"
                          >
                            <Download className="h-3.5 w-3.5" />
                            Download
                          </a>
                          {canDeleteDoc && (
                            <button
                              type="button"
                              onClick={() => moveToTrash(d)}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-semibold text-rose-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Trash
                            </button>
                          )}
                        </>
                      ) : (
                        canManageDoc && (
                          <>
                            <button
                              type="button"
                              onClick={() => restoreDoc(d)}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-700"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              Restore
                            </button>
                            <button
                              type="button"
                              onClick={() => deletePermanently(d)}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-semibold text-rose-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Delete
                            </button>
                          </>
                        )
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Pagination Footer */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-5 py-3 text-xs text-slate-500">
              <span>
                Showing <strong className="text-slate-700">{startIdx}–{endIdx}</strong> of{' '}
                <strong className="text-slate-700">{filteredDocs.length}</strong>
              </span>
              {totalPages > 1 && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </button>
                  <span className="px-2 font-semibold tabular-nums text-slate-700">
                    {safePage} / {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {/* Right-Side Slide-Over Preview Drawer */}
      {previewDoc && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-slate-900/50 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          onClick={() => setPreviewDoc(null)}
        >
          <div
            className="flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Drawer Header */}
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
              <div className="min-w-0">
                <h2 className="truncate text-sm font-bold text-slate-900">
                  {previewDoc.fileName}
                </h2>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  {humanize(previewDoc.documentType)} • {getCategoryLabel(previewDoc.ownerType)} •{' '}
                  {formatBytes(previewDoc.fileSizeBytes)}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <a
                  href={`${API_BASE}/documents/${previewDoc.id}/file?download=1${previewDoc.isTrashed ? '&includeTrashed=1' : ''}`}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#E2136E] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#c8105f]"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Download</span>
                </a>
                <a
                  href={`${API_BASE}/documents/${previewDoc.id}/file${previewDoc.isTrashed ? '?includeTrashed=1' : ''}`}
                  target="_blank"
                  rel="noreferrer"
                  title="Open in new tab"
                  className="inline-flex items-center justify-center rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
                <button
                  type="button"
                  aria-label="Close drawer"
                  onClick={() => setPreviewDoc(null)}
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Sub-tabs (Preview vs Versions) */}
            {!previewDoc.isTrashed && (
              <div className="flex items-center gap-4 border-b border-slate-100 px-5 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setDrawerMode('preview')}
                  className={`inline-flex items-center gap-1.5 border-b-2 py-2.5 ${
                    drawerMode === 'preview'
                      ? 'border-[#E2136E] text-[#E2136E]'
                      : 'border-transparent text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <Eye className="h-3.5 w-3.5" /> Preview
                </button>
                <button
                  type="button"
                  onClick={() => loadVersions(previewDoc.id)}
                  className={`inline-flex items-center gap-1.5 border-b-2 py-2.5 ${
                    drawerMode === 'versions'
                      ? 'border-[#E2136E] text-[#E2136E]'
                      : 'border-transparent text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <History className="h-3.5 w-3.5" /> Versions
                </button>
              </div>
            )}

            {/* Drawer Body */}
            <div className="flex-1 overflow-auto bg-slate-50 p-4">
              {drawerMode === 'versions' && !previewDoc.isTrashed ? (
                versionsLoading ? (
                  <p className="py-8 text-center text-xs text-slate-400">
                    Loading version history...
                  </p>
                ) : versions.length === 0 ? (
                  <p className="py-8 text-center text-xs text-slate-400">
                    No previous versions recorded.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {versions.map((v) => {
                      const isCur = Boolean(v.isCurrentVersion ?? v.isCurrent);
                      return (
                      <div
                        key={v.id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                            <span>v{v.version}</span>
                            <span className="truncate font-semibold text-slate-600">
                              {v.fileName}
                            </span>
                            {isCur && (
                              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                                Current
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-[11px] text-slate-500">
                            {formatDate(v.createdAt)}
                            {v.changeReason ? ` • ${v.changeReason}` : ''}
                          </p>
                        </div>
                        {!isCur && canEditDoc && (
                          <button
                            type="button"
                            onClick={() => restoreOlderVersion(v.id)}
                            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:border-[#E2136E] hover:text-[#E2136E]"
                          >
                            <RotateCcw className="h-3 w-3" /> Restore
                          </button>
                        )}
                      </div>
                      );
                    })}
                  </div>
                )
              ) : previewLoading ? (
                <div className="flex h-[50vh] items-center justify-center text-xs font-semibold text-slate-500">
                  Loading document preview...
                </div>
              ) : previewError ? (
                <div className="flex h-[50vh] flex-col items-center justify-center rounded-2xl border border-dashed border-rose-200 bg-rose-50/70 p-8 text-center">
                  <FileText className="mb-3 h-10 w-10 text-rose-400" />
                  <p className="text-sm font-bold text-rose-900">
                    {bn ? 'ফাইল প্রিভিউ পাওয়া যায়নি' : 'Preview Unavailable'}
                  </p>
                  <p className="mt-1 max-w-sm text-xs text-rose-700">{previewError}</p>
                </div>
              ) : previewBlobUrl ? (
                isImageDoc(previewDoc) ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={previewBlobUrl}
                    alt={previewDoc.fileName}
                    className="mx-auto max-h-[68vh] rounded-xl bg-white object-contain shadow-sm"
                  />
                ) : (
                  <iframe
                    src={previewBlobUrl}
                    title={previewDoc.fileName}
                    className="h-[68vh] w-full rounded-xl border border-slate-200 bg-white"
                  />
                )
              ) : null}
            </div>

            {/* Review Status Footer */}
            {!previewDoc.isTrashed && canEditDoc && (
              <div className="space-y-2.5 border-t border-slate-200 bg-white px-5 py-3.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-600">
                    Review Status
                  </span>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                      getStatusBadge(previewDoc.reviewStatus).cls
                    }`}
                  >
                    {getStatusBadge(previewDoc.reviewStatus).label}
                  </span>
                </div>
                <input
                  type="text"
                  value={reviewNote}
                  onChange={(e) => setReviewNote(e.target.value)}
                  placeholder="Optional note / reason..."
                  className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs outline-none focus:border-[#E2136E] focus:bg-white"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={reviewSaving}
                    onClick={() => updateStatus(previewDoc, 'VERIFIED')}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" /> Verify
                  </button>
                  <button
                    type="button"
                    disabled={reviewSaving}
                    onClick={() => updateStatus(previewDoc, 'UNDER_REVIEW')}
                    className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-600 disabled:opacity-60"
                  >
                    <Clock className="h-3.5 w-3.5" /> In Review
                  </button>
                  <button
                    type="button"
                    disabled={reviewSaving}
                    onClick={() => updateStatus(previewDoc, 'REJECTED')}
                    className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
                  >
                    <XCircle className="h-3.5 w-3.5" /> Reject
                  </button>
                  {canDeleteDoc && (
                    <button
                      type="button"
                      onClick={() => moveToTrash(previewDoc)}
                      className="ml-auto inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Move to Trash
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </AppShell>
  );
}
