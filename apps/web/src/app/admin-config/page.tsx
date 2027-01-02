'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { PermissionAction } from '@fly-foreign/shared';
import { AppShell } from '@/components/AppShell';
import { BackupRecoveryPanel } from '@/components/admin/AdminConfigExtrasTabs';
import { AirTicketPricePanel } from '@/components/admin/AirTicketPricePanel';
import { CompanySettingsPanel } from '@/components/admin/CompanySettingsPanel';
import { usePermissions } from '@/lib/permissions';
import {
  Building2,
  Check,
  CheckCircle2,
  Edit3,
  FileText,
  HardDrive,
  Layers,
  Plus,
  RefreshCw,
  Settings,
  Trash2,
  X,
} from 'lucide-react';

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

const MB_OPTIONS = [1, 2, 5, 10, 15, 20, 50];

interface DocumentTemplateDef {
  id: string;
  sectionName?: string | null;
  country?: string | null;
  name: string;
  instructions?: string | null;
  isRequired: boolean;
  allowedFormats: string;
  maxSizeMb: number;
  hasExpiry: boolean;
  printInReport: boolean;
  isEnabled: boolean;
}

interface BusinessCategory {
  id: string;
  code: string;
  name: string;
  description?: string | null;
  sortOrder: number;
  isEnabled: boolean;
  allowCustomerPaymentUpload: boolean;
  documentTemplates: DocumentTemplateDef[];
}

export default function AdminConfigPage() {
  const { ctx, can } = usePermissions();
  const canManageSettings = Boolean(ctx?.isOwnership) || can('settings', PermissionAction.MANAGE);
  const canManageDocs = Boolean(ctx?.isOwnership) || can('documents', PermissionAction.MANAGE);
  const canManageBackup = Boolean(ctx?.isOwnership) || can('system_config', PermissionAction.MANAGE);

  const [categories, setCategories] = useState<BusinessCategory[]>([]);
  const [selectedCatId, setSelectedCatId] = useState<string>('');
  const [tab, setTab] = useState<'company' | 'categories' | 'templates' | 'backup'>('company');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyDocId, setBusyDocId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Add Service Category form
  const [catCode, setCatCode] = useState('');
  const [catName, setCatName] = useState('');
  const [catDesc, setCatDesc] = useState('');

  // Clean Add Document form
  const [tplName, setTplName] = useState('');
  const [tplMaxMb, setTplMaxMb] = useState<number>(5);
  const [tplRequired, setTplRequired] = useState<boolean>(true);

  // Inline Edit Document state
  const [editingDocId, setEditingDocId] = useState<string | null>(null);
  const [editingDocName, setEditingDocName] = useState('');

  const loadCategories = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/config-center/categories`, {
        credentials: 'include',
      });
      if (res.ok) {
        const data: BusinessCategory[] = await res.json();
        setCategories(data);
        if (data.length > 0) {
          setSelectedCatId((prev) => prev || data[0].id);
        }
      } else {
        const d = await res.json().catch(() => ({}));
        setError(d?.message ?? `Failed to load service categories (HTTP ${res.status}).`);
      }
    } catch {
      setError('Network error while loading service categories.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCategories();
  }, [loadCategories]);

  const selectedCategory =
    categories.find((c) => c.id === selectedCatId) ?? categories[0] ?? null;

  const createCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const resolvedName = catName.trim();
    const resolvedCode = (catCode.trim() || resolvedName)
      .toUpperCase()
      .replace(/[^A-Z0-9_]+/g, '_')
      .replace(/^_+|_+$/g, '');
    if (!resolvedName || !resolvedCode) {
      setError('Please enter Service Name.');
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`${API_BASE}/config-center/categories`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          code: resolvedCode,
          name: resolvedName,
          description: catDesc.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setCatCode('');
        setCatName('');
        setCatDesc('');
        setNotice(`Service "${resolvedName}" added.`);
        await loadCategories();
        window.dispatchEvent(new CustomEvent('ff:categories-updated'));
      } else {
        setError(data?.message ?? 'Failed to add service.');
      }
    } catch {
      setError('Network error while adding service.');
    } finally {
      setSaving(false);
    }
  };

  const toggleCategory = async (cat: BusinessCategory) => {
    setError(null);
    try {
      const res = await fetch(
        `${API_BASE}/config-center/categories/${cat.id}/toggle`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ isEnabled: !cat.isEnabled }),
        },
      );
      if (res.ok) {
        setNotice(`"${cat.name}" ${!cat.isEnabled ? 'enabled' : 'disabled'}.`);
        await loadCategories();
        window.dispatchEvent(new CustomEvent('ff:categories-updated'));
      } else {
        const d = await res.json().catch(() => ({}));
        setError(d?.message ?? 'Failed to update status.');
      }
    } catch {
      setError('Network error while updating status.');
    }
  };

  const togglePaymentUpload = async (cat: BusinessCategory) => {
    setError(null);
    try {
      const res = await fetch(
        `${API_BASE}/config-center/categories/${cat.id}/payment-upload`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            allowCustomerPaymentUpload: !cat.allowCustomerPaymentUpload,
          }),
        },
      );
      if (res.ok) {
        setNotice(
          `Payment Slip Upload for ${cat.name}: ${!cat.allowCustomerPaymentUpload ? 'ON' : 'OFF'}.`,
        );
        await loadCategories();
      } else {
        const d = await res.json().catch(() => ({}));
        setError(d?.message ?? 'Failed to update payment upload.');
      }
    } catch {
      setError('Network error.');
    }
  };

  const addDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = tplName.trim();
    if (!selectedCategory || !clean) {
      setError('Enter document name.');
      return;
    }
    setError(null);
    setBusyDocId('adding');
    try {
      const res = await fetch(
        `${API_BASE}/config-center/categories/${selectedCategory.id}/documents`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            name: clean,
            isRequired: tplRequired,
            maxSizeMb: tplMaxMb,
          }),
        },
      );
      if (res.ok) {
        setTplName('');
        setNotice(`"${clean}" (${tplMaxMb} MB) added.`);
        await loadCategories();
      } else {
        const d = await res.json().catch(() => ({}));
        setError(d?.message ?? 'Failed to add document.');
      }
    } catch {
      setError('Network error while adding document.');
    } finally {
      setBusyDocId(null);
    }
  };

  const patchDocument = async (
    doc: DocumentTemplateDef,
    payload: { name?: string; isRequired?: boolean; maxSizeMb?: number },
    successMsg?: string,
  ) => {
    setError(null);
    setBusyDocId(doc.id);
    try {
      const res = await fetch(`${API_BASE}/config-center/documents/${doc.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        if (successMsg) setNotice(successMsg);
        await loadCategories();
        return true;
      } else {
        const d = await res.json().catch(() => ({}));
        setError(d?.message ?? 'Failed to update document.');
        return false;
      }
    } catch {
      setError('Network error while updating document.');
      return false;
    } finally {
      setBusyDocId(null);
    }
  };

  const saveDocumentRename = async (doc: DocumentTemplateDef) => {
    const clean = editingDocName.trim();
    if (!clean) {
      setError('Document name cannot be empty.');
      return;
    }
    if (clean === doc.name) {
      setEditingDocId(null);
      return;
    }
    const ok = await patchDocument(doc, { name: clean }, `Updated to "${clean}".`);
    if (ok) {
      setEditingDocId(null);
      setEditingDocName('');
    }
  };

  const deleteDocument = async (doc: DocumentTemplateDef) => {
    setError(null);
    setBusyDocId(doc.id);
    try {
      const res = await fetch(`${API_BASE}/config-center/documents/${doc.id}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      if (res.ok) {
        if (editingDocId === doc.id) {
          setEditingDocId(null);
          setEditingDocName('');
        }
        setNotice(`"${doc.name}" deleted.`);
        await loadCategories();
      } else {
        const d = await res.json().catch(() => ({}));
        setError(d?.message ?? 'Failed to delete document.');
      }
    } catch {
      setError('Network error while deleting document.');
    } finally {
      setBusyDocId(null);
    }
  };

  return (
    <AppShell title="System Settings">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <h1 className="flex items-center gap-2 text-2xl font-extrabold tracking-tight text-slate-900">
          <Settings className="h-6 w-6 text-[#E2136E]" />
          System Settings
        </h1>
        <button
          type="button"
          onClick={loadCategories}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:border-[#E2136E]/40"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </button>
      </div>

      {notice && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div className="mb-4 flex items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-800">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="font-bold">
            ×
          </button>
        </div>
      )}

      <div className="mb-6 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setTab('company')}
          className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition ${
            tab === 'company'
              ? 'bg-[#E2136E] text-white shadow-sm'
              : 'border border-slate-200 bg-white text-slate-600 hover:border-[#E2136E]/40'
          }`}
        >
          <Building2 className="h-3.5 w-3.5" />
          Company Settings
        </button>
        <button
          type="button"
          onClick={() => setTab('categories')}
          className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition ${
            tab === 'categories'
              ? 'bg-[#E2136E] text-white shadow-sm'
              : 'border border-slate-200 bg-white text-slate-600 hover:border-[#E2136E]/40'
          }`}
        >
          <Layers className="h-3.5 w-3.5" />
          Service Types ({categories.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('templates')}
          className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition ${
            tab === 'templates'
              ? 'bg-[#E2136E] text-white shadow-sm'
              : 'border border-slate-200 bg-white text-slate-600 hover:border-[#E2136E]/40'
          }`}
        >
          <FileText className="h-3.5 w-3.5" />
          Documents
        </button>
        {canManageBackup && (
          <button
            type="button"
            onClick={() => setTab('backup')}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition ${
              tab === 'backup'
                ? 'bg-[#E2136E] text-white shadow-sm'
                : 'border border-slate-200 bg-white text-slate-600 hover:border-[#E2136E]/40'
            }`}
          >
            Backup &amp; Recovery
          </button>
        )}
      </div>

      {tab === 'company' && <CompanySettingsPanel />}

      {tab === 'backup' && canManageBackup && <BackupRecoveryPanel onNotice={setNotice} />}

      {tab === 'categories' && (
        <div className="space-y-6">
          {canManageSettings && (
            <form
              onSubmit={createCategory}
              className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-4"
            >
              <input
                value={catName}
                onChange={(e) => setCatName(e.target.value)}
                placeholder="Service Name (e.g. Ads Service)"
                className="h-9 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 focus:border-[#E2136E] focus:bg-white focus:outline-none"
              />
              <input
                value={catCode}
                onChange={(e) => setCatCode(e.target.value)}
                placeholder="Code (optional)"
                className="h-9 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 focus:border-[#E2136E] focus:bg-white focus:outline-none"
              />
              <input
                value={catDesc}
                onChange={(e) => setCatDesc(e.target.value)}
                placeholder="Note (optional)"
                className="h-9 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 focus:border-[#E2136E] focus:bg-white focus:outline-none"
              />
              <button
                type="submit"
                disabled={saving}
                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-[#E2136E] px-4 text-xs font-semibold text-white hover:bg-[#c8105f] disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Plus className="h-3.5 w-3.5" />
                {saving ? 'Adding...' : 'Add Service'}
              </button>
            </form>
          )}

          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Service Name</th>
                  <th className="px-4 py-3 font-semibold">Documents</th>
                  <th className="px-4 py-3 font-semibold">Payment Slip</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 text-right font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                      Loading...
                    </td>
                  </tr>
                ) : (
                  categories.map((cat) => (
                    <tr key={cat.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-semibold text-slate-900">
                        {cat.name}
                      </td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedCatId(cat.id);
                            setTab('templates');
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:border-[#E2136E] hover:text-[#E2136E]"
                        >
                          <FileText className="h-3 w-3" />
                          {cat.documentTemplates.length}
                        </button>
                      </td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          disabled={!canManageSettings}
                          onClick={() => togglePaymentUpload(cat)}
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold disabled:cursor-not-allowed disabled:opacity-60 ${
                            cat.allowCustomerPaymentUpload
                              ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                              : 'bg-rose-50 text-rose-700 hover:bg-rose-100'
                          }`}
                        >
                          {cat.allowCustomerPaymentUpload ? 'ON' : 'OFF'}
                        </button>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            cat.isEnabled
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {cat.isEnabled ? 'Enabled' : 'Disabled'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {cat.code === 'AIR_TICKET' && (
                            <a
                              href="#air-ticket-pricing"
                              className="rounded-lg border border-pink-200 bg-pink-50 px-2.5 py-1 text-[11px] font-bold text-[#E2136E] hover:bg-pink-100"
                            >
                              Ticket Prices
                            </a>
                          )}
                          {canManageSettings && (
                            <button
                              type="button"
                              onClick={() => toggleCategory(cat)}
                              className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:border-[#E2136E] hover:text-[#E2136E]"
                            >
                              {cat.isEnabled ? 'Disable' : 'Enable'}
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

          {categories.some((c) => c.code === 'AIR_TICKET') && (
            <div id="air-ticket-pricing">
              <AirTicketPricePanel
                onNotice={(msg) => {
                  setError(null);
                  setNotice(msg);
                }}
                onError={(msg) => {
                  setNotice(null);
                  setError(msg);
                }}
              />
            </div>
          )}
        </div>
      )}

      {tab === 'templates' && (
        <div className="space-y-4">
          {/* Service Tabs */}
          <div className="flex flex-wrap gap-2 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
            {categories.map((c) => {
              const active = selectedCategory?.id === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setSelectedCatId(c.id);
                    setEditingDocId(null);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                    active
                      ? 'bg-[#E2136E] text-white shadow-sm'
                      : 'border border-slate-200 bg-slate-50 text-slate-700 hover:border-[#E2136E]/40 hover:bg-white'
                  }`}
                >
                  <span>{c.name}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                      active
                        ? 'bg-white/20 text-white'
                        : 'bg-slate-200/80 text-slate-600'
                    }`}
                  >
                    {c.documentTemplates.length}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Clean Add Bar + Document List */}
          {selectedCategory && (
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/60 px-5 py-4">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-pink-50 text-[#E2136E]">
                    <FileText className="h-4 w-4" />
                  </div>
                  <div>
                    <h2 className="text-sm font-extrabold text-slate-900">
                      {selectedCategory.name}
                    </h2>
                    <span className="text-[11px] font-semibold text-slate-500">
                      {selectedCategory.documentTemplates.length}{' '}
                      {selectedCategory.documentTemplates.length === 1
                        ? 'Document'
                        : 'Documents'}
                    </span>
                  </div>
                </div>

                {canManageDocs && (
                <form
                  onSubmit={addDocument}
                  className="flex flex-wrap items-center gap-2"
                >
                  <input
                    value={tplName}
                    onChange={(e) => setTplName(e.target.value)}
                    placeholder="Document name..."
                    className="h-9 w-56 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-900 shadow-xs focus:border-[#E2136E] focus:outline-none sm:w-64"
                  />

                  <div className="relative inline-flex items-center">
                    <HardDrive className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-slate-400" />
                    <select
                      value={tplMaxMb}
                      onChange={(e) => setTplMaxMb(Number(e.target.value))}
                      className="h-9 rounded-xl border border-slate-200 bg-white pl-8 pr-3 text-xs font-semibold text-slate-700 shadow-xs focus:border-[#E2136E] focus:outline-none"
                      title="Max file size (MB)"
                    >
                      {MB_OPTIONS.map((mb) => (
                        <option key={mb} value={mb}>
                          Max {mb} MB
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    type="button"
                    onClick={() => setTplRequired((v) => !v)}
                    className={`h-9 rounded-xl border px-3.5 text-xs font-semibold transition ${
                      tplRequired
                        ? 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {tplRequired ? 'Required' : 'Optional'}
                  </button>

                  <button
                    type="submit"
                    disabled={busyDocId !== null}
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#E2136E] px-4 text-xs font-semibold text-white shadow-xs transition hover:bg-[#c8105f] disabled:opacity-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add
                  </button>
                </form>
                )}
              </div>

              {selectedCategory.documentTemplates.length === 0 ? (
                <div className="py-12 text-center text-xs font-medium text-slate-400">
                  No documents added yet.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {selectedCategory.documentTemplates.map((tpl, index) => {
                    const isEditing = editingDocId === tpl.id;
                    const isBusy = busyDocId === tpl.id;
                    const currentMb = MB_OPTIONS.includes(tpl.maxSizeMb)
                      ? tpl.maxSizeMb
                      : 2;

                    return (
                      <div
                        key={tpl.id}
                        className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 transition hover:bg-slate-50/70"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-3">
                          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-[11px] font-bold text-slate-500">
                            {index + 1}
                          </span>
                          {isEditing ? (
                            <div className="flex flex-wrap items-center gap-2">
                              <input
                                value={editingDocName}
                                placeholder="Enter document name"
                                onChange={(e) => setEditingDocName(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    saveDocumentRename(tpl);
                                  } else if (e.key === 'Escape') {
                                    setEditingDocId(null);
                                  }
                                }}
                                autoFocus
                                className="h-8 w-60 rounded-lg border border-[#E2136E] bg-white px-3 text-xs font-semibold text-slate-900 focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => saveDocumentRename(tpl)}
                                disabled={isBusy}
                                className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#E2136E] px-3 text-[11px] font-semibold text-white hover:bg-[#c8105f]"
                              >
                                <Check className="h-3.5 w-3.5" />
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingDocId(null)}
                                className="inline-flex h-8 items-center rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ) : (
                            <span className="truncate text-xs font-bold text-slate-900">
                              {tpl.name}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          <select
                            value={currentMb}
                            disabled={isBusy || !canManageDocs}
                            onChange={(e) => {
                              const nextMb = Number(e.target.value);
                              patchDocument(
                                tpl,
                                { maxSizeMb: nextMb },
                                `"${tpl.name}" limit set to ${nextMb} MB.`,
                              );
                            }}
                            className="h-7 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-[11px] font-semibold text-slate-700 transition hover:border-[#E2136E]/40 focus:border-[#E2136E] focus:bg-white focus:outline-none disabled:opacity-50"
                            title="Change max file size"
                          >
                            {MB_OPTIONS.map((mb) => (
                              <option key={mb} value={mb}>
                                {mb} MB
                              </option>
                            ))}
                          </select>

                          <button
                            type="button"
                            disabled={isBusy || !canManageDocs}
                            onClick={() =>
                              patchDocument(
                                tpl,
                                { isRequired: !tpl.isRequired },
                                `"${tpl.name}" set to ${!tpl.isRequired ? 'Required' : 'Optional'}.`,
                              )
                            }
                            className={`h-7 rounded-lg px-2.5 text-[11px] font-semibold transition disabled:opacity-50 ${
                              tpl.isRequired
                                ? 'bg-rose-50 text-rose-700 hover:bg-rose-100'
                                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                            }`}
                          >
                            {tpl.isRequired ? 'Required' : 'Optional'}
                          </button>

                          {canManageDocs && !isEditing && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingDocId(tpl.id);
                                setEditingDocName(tpl.name);
                              }}
                              className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-600 transition hover:border-[#E2136E] hover:text-[#E2136E]"
                            >
                              <Edit3 className="h-3 w-3" />
                              Edit
                            </button>
                          )}

                          {canManageDocs && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => deleteDocument(tpl)}
                              className="inline-flex h-7 items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 text-[11px] font-semibold text-rose-600 transition hover:bg-rose-50 disabled:opacity-50"
                            >
                              <Trash2 className="h-3 w-3" />
                              Delete
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </AppShell>
  );
}
