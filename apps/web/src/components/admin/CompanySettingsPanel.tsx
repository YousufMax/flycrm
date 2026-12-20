'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  FileText,
  Globe,
  Loader2,
  Mail,
  MapPin,
  Phone,
  Save,
  Trash2,
  Upload,
  AlertCircle,
} from 'lucide-react';
import { PermissionAction } from '@fly-foreign/shared';
import { useCompanySettings } from '@/lib/company-settings';
import { usePermissions } from '@/lib/permissions';

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

const FOOTER_LIMIT = 500;
const TERMS_LIMIT = 3000;
const MAX_LOGO_BYTES = 500 * 1024;

function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

export function CompanySettingsPanel() {
  const { settings, setLocalSettings } = useCompanySettings();
  const { ctx, can } = usePermissions();
  const canManage =
    Boolean(ctx?.isOwnership) || can('organization', PermissionAction.MANAGE);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const [companyName, setCompanyName] = useState(settings.companyName);
  const [email, setEmail] = useState(settings.email);
  const [phone, setPhone] = useState(settings.phone);
  const [website, setWebsite] = useState(settings.website);
  const [address, setAddress] = useState(settings.address);
  const [logoUrl, setLogoUrl] = useState<string | null>(settings.logoUrl);
  const [footerText, setFooterText] = useState(settings.footerText);
  const [termsEnabled, setTermsEnabled] = useState(settings.termsEnabled);
  const [termsText, setTermsText] = useState(settings.termsText);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const res = await fetch(`${API_BASE}/config-center/company-settings`, {
          credentials: 'include',
          cache: 'no-store',
        });
        if (!res.ok) return;
        const data = await res.json();
        if (!active || !data) return;
        setCompanyName(data.companyName ?? '');
        setEmail(data.email ?? '');
        setPhone(data.phone ?? '');
        setWebsite(data.website ?? '');
        setAddress(data.address ?? '');
        setLogoUrl(data.logoUrl ?? null);
        setFooterText(data.footerText ?? '');
        setTermsEnabled(data.termsEnabled !== false);
        setTermsText(data.termsText ?? '');
      } catch {
        if (active) setError('Could not load saved company settings.');
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, []);

  const handleLogoFile = async (file?: File) => {
    if (!file || !canManage) return;
    setError(null);
    setNotice(null);

    if (!['image/png', 'image/jpeg', 'image/jpg', 'image/webp'].includes(file.type.toLowerCase())) {
      setError('Only PNG, JPEG, or WEBP logo images are allowed.');
      return;
    }
    if (file.size > MAX_LOGO_BYTES) {
      setError('Logo file must be 500 KB or smaller.');
      return;
    }

    setUploadingLogo(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch(`${API_BASE}/config-center/company-settings/logo`, {
        method: 'POST',
        credentials: 'include',
        body: fd,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.message ?? 'Failed to upload company logo.');
        return;
      }
      setLogoUrl(data.logoUrl ?? null);
      setLocalSettings(data);
      setNotice('Company logo updated and applied across the CRM.');
    } catch {
      setError('Network error while uploading logo.');
    } finally {
      setUploadingLogo(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleRemoveLogo = async () => {
    if (!canManage) return;
    setError(null);
    setNotice(null);
    setUploadingLogo(true);
    try {
      const res = await fetch(`${API_BASE}/config-center/company-settings/logo`, {
        method: 'DELETE',
        credentials: 'include',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.message ?? 'Failed to remove logo.');
        return;
      }
      setLogoUrl(null);
      setLocalSettings(data);
      setNotice('Company logo removed.');
    } catch {
      setError('Network error while removing logo.');
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    setError(null);
    setNotice(null);

    if (!companyName.trim()) {
      setError('Company Name is required.');
      return;
    }
    if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Please enter a valid Company Email address.');
      return;
    }
    if (footerText.length > FOOTER_LIMIT) {
      setError(`Footer Information cannot exceed ${FOOTER_LIMIT} characters.`);
      return;
    }
    if (termsText.length > TERMS_LIMIT) {
      setError(`Terms & Conditions cannot exceed ${TERMS_LIMIT} characters.`);
      return;
    }

    setSaving(true);
    try {
      const res = await fetch(`${API_BASE}/config-center/company-settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          companyName: companyName.trim(),
          email: email.trim(),
          phone: phone.trim(),
          website: website.trim(),
          address: address.trim(),
          footerText: footerText.trim(),
          termsEnabled,
          termsText: termsText.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(
          typeof data?.message === 'string'
            ? data.message
            : 'Could not save company settings.',
        );
        return;
      }
      setLocalSettings(data);
      setNotice('Company Settings saved and updated across the CRM.');
    } catch {
      setError('Network error while saving company settings.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white p-12 text-xs text-slate-500">
        <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#E2136E]" />
        Loading Company Settings...
      </div>
    );
  }

  return (
    <form onSubmit={handleSave} className="space-y-5">
      {notice && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}
      {!canManage && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-800">
          You have read-only access. Only authorized administrators can update Company Settings.
        </div>
      )}

      {/* A. Company Information */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="mb-5 flex items-center gap-2.5 border-b border-slate-100 pb-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#E2136E]/10 text-[#E2136E]">
            <Building2 className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900">Company Information</h2>
            <p className="text-[11px] text-slate-500">
              Automatically reflected in the Header, Sidebar, Favicon, Dashboard, Invoices, Receipts &amp; PDFs.
            </p>
          </div>
        </div>

        {/* Logo Upload & Preview */}
        <div className="mb-6 flex flex-col gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:flex-row sm:items-center">
          <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <img
              src={logoUrl || '/assets/logo.jpg'}
              alt={companyName || 'Company Logo'}
              className="h-full w-full object-contain p-1"
            />
          </div>
          <div className="min-w-0 flex-1 space-y-2">
            <div>
              <div className="text-xs font-bold text-slate-800">Company Logo</div>
              <p className="text-[11px] text-slate-500">
                PNG, JPEG, or WEBP • Max 500 KB • Used as sidebar logo, document logo &amp; browser favicon.
              </p>
            </div>
            {canManage && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={uploadingLogo}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#E2136E] px-3 text-xs font-semibold text-white hover:bg-[#c8105f] disabled:opacity-60"
                >
                  {uploadingLogo ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Upload className="h-3.5 w-3.5" />
                  )}
                  {logoUrl ? 'Change Logo' : 'Upload Logo'}
                </button>
                {logoUrl && (
                  <button
                    type="button"
                    disabled={uploadingLogo}
                    onClick={handleRemoveLogo}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 text-xs font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-60"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Remove
                  </button>
                )}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => handleLogoFile(e.target.files?.[0])}
                />
              </div>
            )}
          </div>
        </div>

        {/* Fields Grid */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="cs-name" className="block text-xs font-semibold text-slate-700">
              Company Name <span className="text-[#E2136E]">*</span>
            </label>
            <input
              id="cs-name"
              required
              disabled={!canManage}
              maxLength={150}
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              placeholder="e.g. Fly Foreign"
              className="h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#E2136E] focus:outline-none focus:ring-2 focus:ring-[#E2136E]/20 disabled:bg-slate-50"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="cs-email" className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <Mail className="h-3.5 w-3.5 text-slate-400" />
              Company Email
            </label>
            <input
              id="cs-email"
              type="email"
              disabled={!canManage}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="info@company.com"
              className="h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#E2136E] focus:outline-none focus:ring-2 focus:ring-[#E2136E]/20 disabled:bg-slate-50"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="cs-phone" className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <Phone className="h-3.5 w-3.5 text-slate-400" />
              Phone Number
            </label>
            <input
              id="cs-phone"
              disabled={!canManage}
              maxLength={40}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="e.g. 09696-709431"
              className="h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#E2136E] focus:outline-none focus:ring-2 focus:ring-[#E2136E]/20 disabled:bg-slate-50"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="cs-website" className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <Globe className="h-3.5 w-3.5 text-slate-400" />
              Website
            </label>
            <input
              id="cs-website"
              disabled={!canManage}
              maxLength={200}
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
              placeholder="e.g. www.flyforeign.info"
              className="h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#E2136E] focus:outline-none focus:ring-2 focus:ring-[#E2136E]/20 disabled:bg-slate-50"
            />
          </div>

          <div className="space-y-1.5 sm:col-span-2">
            <label htmlFor="cs-address" className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <MapPin className="h-3.5 w-3.5 text-slate-400" />
              Company Address
            </label>
            <input
              id="cs-address"
              disabled={!canManage}
              maxLength={400}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Full office address"
              className="h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-[#E2136E] focus:outline-none focus:ring-2 focus:ring-[#E2136E]/20 disabled:bg-slate-50"
            />
          </div>
        </div>
      </div>

      {/* B. Document Information */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="mb-5 flex items-center gap-2.5 border-b border-slate-100 pb-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#E2136E]/10 text-[#E2136E]">
            <FileText className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900">Document Information</h2>
            <p className="text-[11px] text-slate-500">
              Appears automatically on invoices, receipts, statements, and printed documents.
            </p>
          </div>
        </div>

        <div className="space-y-5">
          {/* Footer Information */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="cs-footer" className="text-xs font-semibold text-slate-700">
                Footer Information
              </label>
              <span className="text-[11px] tabular-nums text-slate-400">
                {countWords(footerText)} words • {footerText.length}/{FOOTER_LIMIT} chars
              </span>
            </div>
            <textarea
              id="cs-footer"
              rows={2}
              disabled={!canManage}
              maxLength={FOOTER_LIMIT}
              value={footerText}
              onChange={(e) => setFooterText(e.target.value)}
              placeholder="Optional footer text shown at the bottom of invoices and PDF documents..."
              className="w-full rounded-xl border border-slate-300 bg-white p-3 text-sm text-slate-900 focus:border-[#E2136E] focus:outline-none focus:ring-2 focus:ring-[#E2136E]/20 disabled:bg-slate-50"
            />
          </div>

          {/* Terms & Conditions */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="cs-terms" className="text-xs font-semibold text-slate-700">
                Terms &amp; Conditions
              </label>
              <div className="flex items-center gap-4">
                <span className="text-[11px] tabular-nums text-slate-400">
                  {countWords(termsText)} words • {termsText.length}/{TERMS_LIMIT} chars
                </span>
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    disabled={!canManage}
                    checked={termsEnabled}
                    onChange={(e) => setTermsEnabled(e.target.checked)}
                    className="h-4 w-4 accent-[#E2136E]"
                  />
                  Show on documents
                </label>
              </div>
            </div>
            <textarea
              id="cs-terms"
              rows={5}
              disabled={!canManage || !termsEnabled}
              maxLength={TERMS_LIMIT}
              value={termsText}
              onChange={(e) => setTermsText(e.target.value)}
              placeholder="Enter terms & conditions to display on applicable invoices and documents..."
              className="w-full rounded-xl border border-slate-300 bg-white p-3 text-sm text-slate-900 focus:border-[#E2136E] focus:outline-none focus:ring-2 focus:ring-[#E2136E]/20 disabled:bg-slate-50 disabled:text-slate-400"
            />
          </div>
        </div>
      </div>

      {/* Save Action */}
      {canManage && (
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#E2136E] px-6 text-xs font-semibold text-white shadow-sm shadow-[#E2136E]/25 hover:bg-[#c8105f] disabled:opacity-60"
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      )}
    </form>
  );
}
