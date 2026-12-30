'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Database,
  Download,
  Edit3,
  Handshake,
  Plus,
  Settings2,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

interface PartnerItem {
  id: string;
  name: string;
  companyName?: string | null;
  contactPerson?: string | null;
  country?: string | null;
  phone?: string | null;
  email?: string | null;
  partnerCategory: string;
  commissionAgreement?: string | null;
  serviceAgreement?: string | null;
  isActive: boolean;
}

export function PartnersManagementPanel({
  onNotice,
}: {
  onNotice: (msg: string) => void;
}) {
  const [partners, setPartners] = useState<PartnerItem[]>([]);
  const [editingPartnerId, setEditingPartnerId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [country, setCountry] = useState('');
  const [phone, setPhone] = useState('');
  const [category, setCategory] = useState('B2B_AGENCY');
  const [customCategory, setCustomCategory] = useState('');
  const [commissionAgreement, setCommissionAgreement] = useState('');

  const loadPartners = useCallback(async () => {
    const res = await fetch(`${API_BASE}/config-center/partners`, {
      credentials: 'include',
    });
    if (res.ok) setPartners(await res.json());
  }, []);

  useEffect(() => {
    loadPartners();
  }, [loadPartners]);

  const savePartner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const resolvedCat =
      category === '__CUSTOM__'
        ? customCategory.trim() || 'CUSTOM_PARTNER'
        : category;
    const url = editingPartnerId
      ? `${API_BASE}/config-center/partners/${editingPartnerId}`
      : `${API_BASE}/config-center/partners`;
    const res = await fetch(url, {
      method: editingPartnerId ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        name: name.trim(),
        companyName: companyName.trim() || undefined,
        country: country.trim() || undefined,
        phone: phone.trim() || undefined,
        partnerCategory: resolvedCat,
        commissionAgreement: commissionAgreement.trim() || undefined,
      }),
    });
    if (res.ok) {
      setEditingPartnerId(null);
      setName('');
      setCompanyName('');
      setCountry('');
      setPhone('');
      setCustomCategory('');
      setCommissionAgreement('');
      onNotice(editingPartnerId ? 'Partner agreement updated.' : 'Partner agreement saved.');
      await loadPartners();
    }
  };

  const deletePartner = async (p: PartnerItem) => {
    if (!window.confirm(`Remove partner "${p.name}"?`)) return;
    const res = await fetch(`${API_BASE}/config-center/partners/${p.id}`, {
      method: 'DELETE',
      credentials: 'include',
    });
    if (res.ok) {
      onNotice(`Removed partner "${p.name}".`);
      await loadPartners();
    }
  };

  const togglePartner = async (p: PartnerItem) => {
    const res = await fetch(`${API_BASE}/config-center/partners/${p.id}/toggle`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ isActive: !p.isActive }),
    });
    if (res.ok) await loadPartners();
  };

  return (
    <div className="space-y-5 text-xs">
      <form
        onSubmit={savePartner}
        className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-6"
      >
        <input
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Partner Name *"
          className="h-9 rounded-xl border border-slate-200 bg-slate-50 px-3"
        />
        <input
          value={companyName}
          onChange={(e) => setCompanyName(e.target.value)}
          placeholder="Company / University"
          className="h-9 rounded-xl border border-slate-200 bg-slate-50 px-3"
        />
        <input
          value={country}
          onChange={(e) => setCountry(e.target.value)}
          placeholder="Country (e.g. Malaysia / UAE)"
          className="h-9 rounded-xl border border-slate-200 bg-slate-50 px-3"
        />
        <input
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="Phone / Contact"
          className="h-9 rounded-xl border border-slate-200 bg-slate-50 px-3"
        />
        <input
          value={commissionAgreement}
          onChange={(e) => setCommissionAgreement(e.target.value)}
          placeholder="Commission Agreement"
          className="h-9 rounded-xl border border-slate-200 bg-slate-50 px-3"
        />
        <div className="flex gap-1.5">
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="h-9 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-2 py-0 leading-9"
          >
            <option value="B2B_AGENCY">B2B Agency</option>
            <option value="UNIVERSITY">University</option>
            <option value="MEDICAL_HOSPITAL">Hospital</option>
            <option value="AIRLINE_DMC">Airline / DMC</option>
            <option value="__CUSTOM__">+ Custom Partner...</option>
          </select>
          <button
            type="submit"
            className="inline-flex h-9 items-center gap-1 rounded-xl bg-[#E2136E] px-3 font-semibold text-white"
          >
            <Plus className="h-3.5 w-3.5" /> {editingPartnerId ? 'Save' : 'Add'}
          </button>
          {editingPartnerId && (
            <button
              type="button"
              onClick={() => {
                setEditingPartnerId(null);
                setName('');
                setCompanyName('');
                setCountry('');
                setPhone('');
                setCustomCategory('');
                setCommissionAgreement('');
              }}
              className="inline-flex h-9 items-center rounded-xl border border-slate-200 px-2 text-slate-500"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        {category === '__CUSTOM__' && (
          <input
            required
            value={customCategory}
            onChange={(e) => setCustomCategory(e.target.value)}
            placeholder="Type custom partner category (e.g. Insurance, Embassy VFS, Transport)..."
            className="h-9 rounded-xl border border-[#E2136E]/60 bg-white px-3 sm:col-span-2"
          />
        )}
      </form>

      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center gap-2 border-b border-slate-100 px-4 py-3 text-sm font-bold text-slate-900">
          <Handshake className="h-4 w-4 text-[#E2136E]" />
          Configured Partners ({partners.length})
        </div>
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
            <tr>
              <th className="px-4 py-2.5">Partner</th>
              <th className="px-4 py-2.5">Category</th>
              <th className="px-4 py-2.5">Country</th>
              <th className="px-4 py-2.5">Commission Agreement</th>
              <th className="px-4 py-2.5">Status</th>
              <th className="px-4 py-2.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {partners.map((p) => (
              <tr key={p.id}>
                <td className="px-4 py-2.5 font-bold text-slate-900">
                  {p.name}
                  {p.companyName ? ` (${p.companyName})` : ''}
                  {p.phone && <div className="text-[11px] font-normal text-slate-500">{p.phone}</div>}
                </td>
                <td className="px-4 py-2.5">
                  {p.partnerCategory.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())}
                </td>
                <td className="px-4 py-2.5">{p.country ?? 'Global'}</td>
                <td className="px-4 py-2.5 text-slate-600">{p.commissionAgreement ?? '—'}</td>
                <td className="px-4 py-2.5">
                  <button
                    type="button"
                    onClick={() => togglePartner(p)}
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                      p.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {p.isActive ? 'Active' : 'Inactive'}
                  </button>
                </td>
                <td className="px-4 py-2.5 text-right">
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingPartnerId(p.id);
                        setName(p.name);
                        setCompanyName(p.companyName ?? '');
                        setCountry(p.country ?? '');
                        setPhone(p.phone ?? '');
                        setCategory(p.partnerCategory);
                        setCommissionAgreement(p.commissionAgreement ?? '');
                      }}
                      className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:border-[#E2136E] hover:text-[#E2136E]"
                      title="Edit partner"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => deletePartner(p)}
                      className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50"
                      title="Delete partner"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {partners.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-slate-400">
                  No B2B / University / Hospital partners registered yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function SystemSettingsPanel({
  onNotice,
}: {
  onNotice: (msg: string) => void;
}) {
  const [countriesText, setCountriesText] = useState('');
  const [statusesText, setStatusesText] = useState('');
  const [methodsText, setMethodsText] = useState('');
  const [currenciesText, setCurrenciesText] = useState('');
  const [invoiceTerms, setInvoiceTerms] = useState('');
  const [ceoTitle, setCeoTitle] = useState('CEO — Fly Foreign');
  const [adminTitle, setAdminTitle] = useState('Office Admin / Authorized Signatory');

  useEffect(() => {
    fetch(`${API_BASE}/config-center/settings`, { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((s) => {
        if (!s) return;
        if (Array.isArray(s.COUNTRIES)) setCountriesText(s.COUNTRIES.join(', '));
        if (Array.isArray(s.APPLICATION_STATUSES))
          setStatusesText(s.APPLICATION_STATUSES.join('\n'));
        if (Array.isArray(s.PAYMENT_METHODS))
          setMethodsText(s.PAYMENT_METHODS.join(', '));
        if (Array.isArray(s.CURRENCIES)) setCurrenciesText(s.CURRENCIES.join(', '));
        if (typeof s.INVOICE_TERMS === 'string') setInvoiceTerms(s.INVOICE_TERMS);
        if (s.SIGNATURES) {
          setCeoTitle(s.SIGNATURES.ceoTitle ?? 'CEO — Fly Foreign');
          setAdminTitle(
            s.SIGNATURES.officeAdminTitle ?? 'Office Admin / Authorized Signatory',
          );
        }
      })
      .catch(() => {});
  }, []);

  const saveKey = async (key: string, value: unknown, label: string) => {
    const res = await fetch(`${API_BASE}/config-center/settings/${key}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ value }),
    });
    if (res.ok) onNotice(`${label} saved cleanly.`);
  };

  return (
    <div className="grid gap-4 lg:grid-cols-2 text-xs">
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
          <Settings2 className="h-4 w-4 text-[#E2136E]" />
          Configurable Countries, Methods &amp; Currencies
        </div>
        <div>
          <label className="mb-1 block font-semibold text-slate-600">
            Supported Application Countries (comma-separated)
          </label>
          <textarea
            rows={2}
            value={countriesText}
            placeholder="e.g. Bangladesh, Malaysia, United Arab Emirates, Saudi Arabia"
            onChange={(e) => setCountriesText(e.target.value)}
            className="w-full rounded-xl border border-slate-200 p-2.5"
          />
          <button
            type="button"
            onClick={() =>
              saveKey(
                'COUNTRIES',
                countriesText.split(',').map((s) => s.trim()).filter(Boolean),
                'Countries list',
              )
            }
            className="mt-1.5 rounded-lg bg-[#E2136E] px-3 py-1 font-semibold text-white"
          >
            Save Countries
          </button>
        </div>

        <div>
          <label className="mb-1 block font-semibold text-slate-600">
            Payment Methods &amp; Currencies
          </label>
          <div className="grid grid-cols-2 gap-2">
            <input
              value={methodsText}
              onChange={(e) => setMethodsText(e.target.value)}
              placeholder="CASH, BANK, CARD..."
              className="h-9 rounded-xl border border-slate-200 px-3"
            />
            <input
              value={currenciesText}
              onChange={(e) => setCurrenciesText(e.target.value)}
              placeholder="BDT, USD, MYR..."
              className="h-9 rounded-xl border border-slate-200 px-3"
            />
          </div>
          <div className="mt-1.5 flex gap-2">
            <button
              type="button"
              onClick={() =>
                saveKey(
                  'PAYMENT_METHODS',
                  methodsText.split(',').map((s) => s.trim()).filter(Boolean),
                  'Payment methods',
                )
              }
              className="rounded-lg border border-slate-200 px-3 py-1 font-semibold"
            >
              Save Methods
            </button>
            <button
              type="button"
              onClick={() =>
                saveKey(
                  'CURRENCIES',
                  currenciesText.split(',').map((s) => s.trim()).filter(Boolean),
                  'Currencies',
                )
              }
              className="rounded-lg border border-slate-200 px-3 py-1 font-semibold"
            >
              Save Currencies
            </button>
          </div>
        </div>
      </div>

      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="text-sm font-extrabold text-slate-900">
          Application Workflow Statuses, Terms &amp; Signatures
        </div>
        <div>
          <label className="mb-1 block font-semibold text-slate-600">
            Custom Application Statuses (one per line)
          </label>
          <textarea
            rows={4}
            value={statusesText}
            placeholder="Enter one status per line (e.g. Documents Received, Under Review, Approved)"
            onChange={(e) => setStatusesText(e.target.value)}
            className="w-full rounded-xl border border-slate-200 p-2.5 font-mono text-[11px]"
          />
          <button
            type="button"
            onClick={() =>
              saveKey(
                'APPLICATION_STATUSES',
                statusesText.split('\n').map((s) => s.trim()).filter(Boolean),
                'Application statuses',
              )
            }
            className="mt-1.5 rounded-lg bg-slate-900 px-3 py-1 font-semibold text-white"
          >
            Save Statuses
          </button>
        </div>

        <div>
          <label className="mb-1 block font-semibold text-slate-600">
            Invoice Terms &amp; Signature Titles
          </label>
          <textarea
            rows={2}
            value={invoiceTerms}
            placeholder="Enter invoice terms and conditions"
            onChange={(e) => setInvoiceTerms(e.target.value)}
            className="w-full rounded-xl border border-slate-200 p-2"
          />
          <div className="mt-2 grid grid-cols-2 gap-2">
            <input
              value={ceoTitle}
              placeholder="CEO signature title"
              onChange={(e) => setCeoTitle(e.target.value)}
              className="h-8 rounded-lg border border-slate-200 px-2.5"
            />
            <input
              value={adminTitle}
              placeholder="Admin signature title"
              onChange={(e) => setAdminTitle(e.target.value)}
              className="h-8 rounded-lg border border-slate-200 px-2.5"
            />
          </div>
          <button
            type="button"
            onClick={async () => {
              await saveKey('INVOICE_TERMS', invoiceTerms, 'Invoice terms');
              await saveKey(
                'SIGNATURES',
                { ceoTitle, officeAdminTitle: adminTitle },
                'Signatures',
              );
            }}
            className="mt-2 rounded-lg bg-[#E2136E] px-3 py-1 font-semibold text-white"
          >
            Save Invoice Terms &amp; Signatures
          </button>
        </div>
      </div>
    </div>
  );
}

export function BackupRecoveryPanel({
  onNotice,
}: {
  onNotice: (msg: string) => void;
}) {
  const [snapshotInfo, setSnapshotInfo] = useState<{
    checksumSha256: string;
    exportedAt: string;
    counts: Record<string, number>;
  } | null>(null);
  const [verifyResult, setVerifyResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const exportAndDownloadBackup = async () => {
    setBusy(true);
    setBackupError(null);
    try {
      const res = await fetch(`${API_BASE}/config-center/backup/export`, {
        credentials: 'include',
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setBackupError(d?.message || `Backup export failed (HTTP ${res.status}).`);
        return;
      }
      const snap = await res.json();
      setSnapshotInfo({
        checksumSha256: snap.checksumSha256,
        exportedAt: snap.exportedAt,
        counts: snap.counts,
      });

      const blob = new Blob([JSON.stringify(snap, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `fly-foreign-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      onNotice('Backup file downloaded.');
    } catch {
      setBackupError('Network error while exporting backup.');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyUpload = async (file?: File) => {
    if (!file) return;
    setVerifyResult(null);
    let parsed: unknown;
    try {
      const text = await file.text();
      parsed = JSON.parse(text);
    } catch {
      setVerifyResult({
        ok: false,
        message: 'Invalid JSON file. Please upload an unmodified Fly Foreign backup file.',
      });
      return;
    }
    try {
      const res = await fetch(`${API_BASE}/config-center/backup/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(parsed),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok && body.checksumValid) {
        setVerifyResult({
          ok: true,
          message: `Backup file is valid (${Object.values((body.verifiedCounts ?? {}) as Record<string, number>).reduce((a, b) => a + b, 0)} records ready to restore).`,
        });
        onNotice('Backup file check passed.');
      } else {
        setVerifyResult({
          ok: false,
          message: body?.message || 'Backup file check failed.',
        });
      }
    } catch {
      setVerifyResult({
        ok: false,
        message: 'Network error while verifying backup file.',
      });
    }
  };

  return (
    <div className="grid gap-4 sm:grid-cols-2 text-xs">
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
          <Database className="h-4 w-4 text-[#E2136E]" />
          Download Full Backup
        </div>
        <p className="text-slate-600">
          Saves a complete copy of all clients, files, invoices, staff, and settings.
        </p>
        <button
          type="button"
          disabled={busy}
          onClick={exportAndDownloadBackup}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#E2136E] px-4 font-semibold text-white hover:bg-[#c8105f] disabled:opacity-50"
        >
          <Download className="h-3.5 w-3.5" />
          {busy ? 'Preparing Backup...' : 'Download Backup File'}
        </button>

        {backupError && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-[11px] font-semibold text-rose-700">
            {backupError}
          </div>
        )}
        {snapshotInfo && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-[11px] text-emerald-900">
            <div className="flex items-center gap-1.5 font-bold">
              <CheckCircle2 className="h-3.5 w-3.5" /> Backup Ready ({snapshotInfo.exportedAt})
            </div>
          </div>
        )}
      </div>

      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
          <ShieldCheck className="h-4 w-4 text-emerald-600" />
          Check a Backup File
        </div>
        <p className="text-slate-600">
          Upload a Fly Foreign backup file to verify it is valid and safe to restore.
        </p>
        <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-4 font-semibold text-slate-800 hover:border-[#E2136E]">
          <Upload className="h-3.5 w-3.5 text-[#E2136E]" />
          Check Backup File
          <input
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              void handleVerifyUpload(f);
            }}
          />
        </label>

        {verifyResult && (
          <div
            className={`rounded-xl border p-3 font-semibold ${
              verifyResult.ok
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-rose-200 bg-rose-50 text-rose-700'
            }`}
          >
            {verifyResult.message}
          </div>
        )}
      </div>
    </div>
  );
}
