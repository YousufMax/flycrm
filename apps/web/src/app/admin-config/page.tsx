'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import {
  BackupRecoveryPanel,
  PartnersManagementPanel,
  SystemSettingsPanel,
} from '@/components/admin/AdminConfigExtrasTabs';
import {
  CheckCircle2,
  Edit3,
  FileText,
  Layers,
  Plus,
  RefreshCw,
  Settings,
  Sliders,
  Trash2,
} from 'lucide-react';

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

interface CustomFieldDef {
  id: string;
  fieldKey: string;
  label: string;
  fieldType: string;
  isRequired: boolean;
  employeeVisible: boolean;
  customerVisible: boolean;
  invoiceVisible: boolean;
  isEnabled: boolean;
}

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
  customFields: CustomFieldDef[];
  documentTemplates: DocumentTemplateDef[];
}

export default function AdminConfigPage() {
  const [categories, setCategories] = useState<BusinessCategory[]>([]);
  const [selectedCatId, setSelectedCatId] = useState<string>('');
  const [tab, setTab] = useState<
    'categories' | 'fields' | 'templates' | 'partners' | 'settings' | 'backup'
  >('categories');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Add Category form
  const [catCode, setCatCode] = useState('');
  const [catName, setCatName] = useState('');
  const [catDesc, setCatDesc] = useState('');

  // Add Custom Field form
  const [editingFieldId, setEditingFieldId] = useState<string | null>(null);
  const [fieldKey, setFieldKey] = useState('');
  const [fieldLabel, setFieldLabel] = useState('');
  const [fieldType, setFieldType] = useState('TEXT');
  const [fieldRequired, setFieldRequired] = useState(false);
  const [fieldInvoiceVisible, setFieldInvoiceVisible] = useState(false);

  // Add Document Template form
  const [tplSection, setTplSection] = useState('Bangladesh Documents');
  const [tplCountry, setTplCountry] = useState('');
  const [tplName, setTplName] = useState('');
  const [tplInstructions, setTplInstructions] = useState('');
  const [tplFormats, setTplFormats] = useState('PDF,JPG,JPEG,PNG');
  const [tplMaxMb, setTplMaxMb] = useState(2);
  const [tplHasExpiry, setTplHasExpiry] = useState(false);

  const loadCategories = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/config-center/categories`, {
        credentials: 'include',
      });
      if (res.ok) {
        const data: BusinessCategory[] = await res.json();
        setCategories(data);
        if (data.length > 0 && !selectedCatId) {
          setSelectedCatId(data[0].id);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [selectedCatId]);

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
      setError('Please enter Display Name (and Category Code).');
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
        setNotice(`Business category "${resolvedName}" saved.`);
        await loadCategories();
        window.dispatchEvent(new CustomEvent('ff:categories-updated'));
      } else {
        setError(data?.message ?? 'Failed to add business category.');
      }
    } catch {
      setError('Network error while adding category.');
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
        setNotice(`Category "${cat.name}" ${!cat.isEnabled ? 'enabled' : 'disabled'}.`);
        await loadCategories();
        window.dispatchEvent(new CustomEvent('ff:categories-updated'));
      } else {
        const d = await res.json().catch(() => ({}));
        setError(d?.message ?? 'Failed to update category status.');
      }
    } catch {
      setError('Network error while updating category.');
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
          `Customer Payment Upload for ${cat.name} turned ${!cat.allowCustomerPaymentUpload ? 'ON' : 'OFF'}.`,
        );
        await loadCategories();
      } else {
        const d = await res.json().catch(() => ({}));
        setError(d?.message ?? 'Failed to toggle payment upload.');
      }
    } catch {
      setError('Network error while toggling payment upload.');
    }
  };

  const addCustomField = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!selectedCategory || !fieldLabel.trim() || (!editingFieldId && !fieldKey.trim())) {
      setError('Please enter Field Key and Label.');
      return;
    }
    const url = editingFieldId
      ? `${API_BASE}/config-center/fields/${editingFieldId}`
      : `${API_BASE}/config-center/categories/${selectedCategory.id}/fields`;
    try {
      const res = await fetch(url, {
        method: editingFieldId ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(
          editingFieldId
            ? {
                label: fieldLabel.trim(),
                fieldType,
                isRequired: fieldRequired,
              }
            : {
                fieldKey: fieldKey.trim().toLowerCase().replace(/\s+/g, '_'),
                label: fieldLabel.trim(),
                fieldType,
                isRequired: fieldRequired,
                invoiceVisible: fieldInvoiceVisible,
              },
        ),
      });
      if (res.ok) {
        setEditingFieldId(null);
        setFieldKey('');
        setFieldLabel('');
        setNotice(editingFieldId ? 'Custom field updated.' : 'Custom field added to category.');
        await loadCategories();
      } else {
        const d = await res.json().catch(() => ({}));
        setError(d?.message ?? 'Failed to save custom field.');
      }
    } catch {
      setError('Network error while saving custom field.');
    }
  };

  const deleteCustomField = async (fieldId: string, label: string) => {
    if (!window.confirm(`Delete custom field "${label}"?`)) return;
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/config-center/fields/${fieldId}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      if (res.ok) {
        setNotice(`Deleted custom field "${label}".`);
        await loadCategories();
      } else {
        const d = await res.json().catch(() => ({}));
        setError(d?.message ?? 'Failed to delete custom field.');
      }
    } catch {
      setError('Network error while deleting custom field.');
    }
  };

  const addTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!selectedCategory || !tplName.trim()) {
      setError('Please enter Document Template Name.');
      return;
    }
    try {
      const res = await fetch(
        `${API_BASE}/config-center/categories/${selectedCategory.id}/documents`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            sectionName: tplSection.trim() || undefined,
            country: tplCountry.trim() || undefined,
            name: tplName.trim(),
            instructions: tplInstructions.trim() || undefined,
            allowedFormats: tplFormats.trim() || 'PDF,JPG,JPEG,PNG',
            maxSizeMb: Number(tplMaxMb) || 2,
            hasExpiry: tplHasExpiry,
          }),
        },
      );
      if (res.ok) {
        setTplName('');
        setTplInstructions('');
        setNotice('Document template added.');
        await loadCategories();
      } else {
        const d = await res.json().catch(() => ({}));
        setError(d?.message ?? 'Failed to add document template.');
      }
    } catch {
      setError('Network error while adding document template.');
    }
  };

  return (
    <AppShell title="Admin Config Center">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-extrabold tracking-tight text-slate-900">
            <Settings className="h-6 w-6 text-[#E2136E]" />
            Admin Configuration Center
          </h1>
        </div>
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
          onClick={() => setTab('categories')}
          className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold ${
            tab === 'categories'
              ? 'bg-[#E2136E] text-white shadow-sm'
              : 'border border-slate-200 bg-white text-slate-600'
          }`}
        >
          <Layers className="h-3.5 w-3.5" />
          Business Categories ({categories.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('fields')}
          className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold ${
            tab === 'fields'
              ? 'bg-[#E2136E] text-white shadow-sm'
              : 'border border-slate-200 bg-white text-slate-600'
          }`}
        >
          <Sliders className="h-3.5 w-3.5" />
          Custom Field Builder
        </button>
        <button
          type="button"
          onClick={() => setTab('templates')}
          className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold ${
            tab === 'templates'
              ? 'bg-[#E2136E] text-white shadow-sm'
              : 'border border-slate-200 bg-white text-slate-600'
          }`}
        >
          <FileText className="h-3.5 w-3.5" />
          Document Checklists
        </button>
        <button
          type="button"
          onClick={() => setTab('partners')}
          className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold ${
            tab === 'partners'
              ? 'bg-[#E2136E] text-white shadow-sm'
              : 'border border-slate-200 bg-white text-slate-600'
          }`}
        >
          Partners &amp; Agencies
        </button>
        <button
          type="button"
          onClick={() => setTab('settings')}
          className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold ${
            tab === 'settings'
              ? 'bg-[#E2136E] text-white shadow-sm'
              : 'border border-slate-200 bg-white text-slate-600'
          }`}
        >
          Countries, Statuses &amp; Rules
        </button>
        <button
          type="button"
          onClick={() => setTab('backup')}
          className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold ${
            tab === 'backup'
              ? 'bg-[#E2136E] text-white shadow-sm'
              : 'border border-slate-200 bg-white text-slate-600'
          }`}
        >
          Backup &amp; Recovery
        </button>
      </div>

      {tab === 'partners' && <PartnersManagementPanel onNotice={setNotice} />}
      {tab === 'settings' && <SystemSettingsPanel onNotice={setNotice} />}
      {tab === 'backup' && <BackupRecoveryPanel onNotice={setNotice} />}

      {tab === 'categories' && (
        <div className="space-y-6">
          <form
            onSubmit={createCategory}
            className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-4"
          >
            <input
              value={catCode}
              onChange={(e) => setCatCode(e.target.value)}
              placeholder="Category Code (e.g. MEDICAL_ASSIST)"
              className="h-9 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 focus:border-[#E2136E] focus:bg-white focus:outline-none"
            />
            <input
              value={catName}
              onChange={(e) => setCatName(e.target.value)}
              placeholder="Display Name"
              className="h-9 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 focus:border-[#E2136E] focus:bg-white focus:outline-none"
            />
            <input
              value={catDesc}
              onChange={(e) => setCatDesc(e.target.value)}
              placeholder="Description (optional)"
              className="h-9 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900 focus:border-[#E2136E] focus:bg-white focus:outline-none"
            />
            <button
              type="submit"
              disabled={saving}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-[#E2136E] px-4 text-xs font-semibold text-white hover:bg-[#c8105f] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Plus className="h-3.5 w-3.5" />
              {saving ? 'Adding...' : 'Add Category'}
            </button>
          </form>

          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Code</th>
                  <th className="px-4 py-3 font-semibold">Category Name</th>
                  <th className="px-4 py-3 font-semibold">Custom Fields</th>
                  <th className="px-4 py-3 font-semibold">Doc Templates</th>
                  <th className="px-4 py-3 font-semibold">Payment Slip Upload</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                      Loading categories...
                    </td>
                  </tr>
                ) : (
                  categories.map((cat) => (
                    <tr key={cat.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-mono font-semibold text-slate-700">
                        {cat.code}
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-900">
                        {cat.name}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {cat.customFields.length}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {cat.documentTemplates.length}
                      </td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => togglePaymentUpload(cat)}
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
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
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => toggleCategory(cat)}
                          className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:border-[#E2136E] hover:text-[#E2136E]"
                        >
                          {cat.isEnabled ? 'Disable' : 'Enable'}
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {(tab === 'fields' || tab === 'templates') && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <label className="text-xs font-semibold text-slate-700">
              Select Category:
            </label>
            <select
              value={selectedCategory?.id ?? ''}
              onChange={(e) => setSelectedCatId(e.target.value)}
              className="h-9 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-900 focus:border-[#E2136E] focus:outline-none"
            >
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.code})
                </option>
              ))}
            </select>
          </div>

          {tab === 'fields' && selectedCategory && (
            <>
              <form
                onSubmit={addCustomField}
                className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-5"
              >
                <input
                  value={fieldKey}
                  onChange={(e) => setFieldKey(e.target.value)}
                  placeholder="Field Key (e.g. university_name)"
                  className="h-9 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900"
                />
                <input
                  value={fieldLabel}
                  onChange={(e) => setFieldLabel(e.target.value)}
                  placeholder="Field Label"
                  className="h-9 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900"
                />
                <select
                  value={fieldType}
                  onChange={(e) => setFieldType(e.target.value)}
                  className="h-9 rounded-xl border border-slate-200 bg-slate-50 px-3 py-0 text-xs text-slate-900 leading-9"
                >
                  <option value="TEXT">Text</option>
                  <option value="TEXTAREA">Long Text</option>
                  <option value="NUMBER">Number</option>
                  <option value="CURRENCY">Currency</option>
                  <option value="DATE">Date</option>
                  <option value="DROPDOWN">Dropdown</option>
                  <option value="YES_NO">Yes / No</option>
                  <option value="FILE">File Upload</option>
                </select>
                <div className="flex items-center gap-3 text-xs text-slate-700">
                  <label className="inline-flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={fieldRequired}
                      onChange={(e) => setFieldRequired(e.target.checked)}
                    />
                    Required
                  </label>
                  <label className="inline-flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={fieldInvoiceVisible}
                      onChange={(e) => setFieldInvoiceVisible(e.target.checked)}
                    />
                    Invoice
                  </label>
                </div>
                <button
                  type="submit"
                  className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-[#E2136E] px-4 text-xs font-semibold text-white hover:bg-[#c8105f]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {editingFieldId ? 'Update Field' : 'Add Field'}
                </button>
              </form>

              <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Key</th>
                      <th className="px-4 py-3 font-semibold">Label</th>
                      <th className="px-4 py-3 font-semibold">Type</th>
                      <th className="px-4 py-3 font-semibold">Required</th>
                      <th className="px-4 py-3 font-semibold">Invoice</th>
                      <th className="px-4 py-3 text-right font-semibold">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {selectedCategory.customFields.length === 0 ? (
                      <tr>
                        <td
                          colSpan={6}
                          className="px-4 py-8 text-center text-slate-400"
                        >
                          No custom fields configured for {selectedCategory.name} yet.
                        </td>
                      </tr>
                    ) : (
                      selectedCategory.customFields.map((f) => (
                        <tr key={f.id}>
                          <td className="px-4 py-3 font-mono text-slate-700">
                            {f.fieldKey}
                          </td>
                          <td className="px-4 py-3 font-semibold text-slate-900">
                            {f.label}
                          </td>
                          <td className="px-4 py-3 text-slate-600">{f.fieldType}</td>
                          <td className="px-4 py-3">
                            {f.isRequired ? 'Yes' : 'No'}
                          </td>
                          <td className="px-4 py-3">
                            {f.invoiceVisible ? 'Shown' : 'Hidden'}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingFieldId(f.id);
                                  setFieldKey(f.fieldKey);
                                  setFieldLabel(f.label);
                                  setFieldType(f.fieldType);
                                  setFieldRequired(f.isRequired);
                                  setFieldInvoiceVisible(f.invoiceVisible);
                                }}
                                className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:border-[#E2136E] hover:text-[#E2136E]"
                                title="Edit field"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteCustomField(f.id, f.label)}
                                className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50"
                                title="Delete field"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {tab === 'templates' && selectedCategory && (
            <>
              <form
                onSubmit={addTemplate}
                className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-6"
              >
                <input
                  value={tplSection}
                  onChange={(e) => setTplSection(e.target.value)}
                  placeholder="Section (e.g. EMGS)"
                  className="h-9 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900"
                />
                <input
                  value={tplCountry}
                  onChange={(e) => setTplCountry(e.target.value)}
                  placeholder="Country (optional)"
                  className="h-9 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900"
                />
                <input
                  value={tplName}
                  onChange={(e) => setTplName(e.target.value)}
                  placeholder="Document Name"
                  className="h-9 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900"
                />
                <input
                  value={tplFormats}
                  onChange={(e) => setTplFormats(e.target.value)}
                  placeholder="Formats (PDF,JPG)"
                  className="h-9 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs text-slate-900"
                />
                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-700">
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={tplMaxMb}
                    onChange={(e) => setTplMaxMb(Number(e.target.value))}
                    className="h-9 w-16 rounded-xl border border-slate-200 bg-slate-50 px-2 text-xs"
                  />
                  <span className="font-semibold text-slate-600">MB Max</span>
                  <label className="inline-flex items-center gap-1.5 font-medium">
                    <input
                      type="checkbox"
                      checked={tplHasExpiry}
                      onChange={(e) => setTplHasExpiry(e.target.checked)}
                    />
                    Track Expiry
                  </label>
                </div>
                <button
                  type="submit"
                  className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-[#E2136E] px-4 text-xs font-semibold text-white hover:bg-[#c8105f]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Template
                </button>
              </form>

              <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Section</th>
                      <th className="px-4 py-3 font-semibold">Document Name</th>
                      <th className="px-4 py-3 font-semibold">Country</th>
                      <th className="px-4 py-3 font-semibold">Formats / Max</th>
                      <th className="px-4 py-3 font-semibold">Expiry</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {selectedCategory.documentTemplates.map((tpl) => (
                      <tr key={tpl.id}>
                        <td className="px-4 py-3 text-slate-600">
                          {tpl.sectionName ?? 'General'}
                        </td>
                        <td className="px-4 py-3 font-semibold text-slate-900">
                          {tpl.name}
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {tpl.country ?? 'All Countries'}
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {tpl.allowedFormats} ({tpl.maxSizeMb} MB)
                        </td>
                        <td className="px-4 py-3">
                          {tpl.hasExpiry ? 'Tracked' : 'No'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}
    </AppShell>
  );
}
