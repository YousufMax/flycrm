'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { PermissionAction } from '@fly-foreign/shared';
import { AppShell } from '@/components/AppShell';
import { BarcodeSvg } from '@/components/crm/BarcodeSvg';
import { CustomerPhotoCapture } from '@/components/crm/CustomerPhotoCapture';
import type { RelationshipOptionItem } from '@/components/crm/CustomerRegistrationModal';
import { usePermissions } from '@/lib/permissions';
import {
  ArrowLeft,
  CreditCard,
  Edit3,
  FileText,
  FolderLock,
  History,
  Plane,
  Plus,
  Printer,
  Trash2,
  Users,
  X,
} from 'lucide-react';

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

interface WorkspaceApplicant {
  id: string;
  applicantCode: string;
  title?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  fullName: string;
  relationship: string;
  gender?: string | null;
  nationality?: string | null;
  passportNumber?: string | null;
  phone?: string | null;
  email?: string | null;
  _count?: { applications: number };
}

interface WorkspaceCase {
  id: string;
  caseCode: string;
  orderCode?: string | null;
  category: string;
  applicationType: string;
  destination?: string | null;
  status: string;
  sellingPrice: string;
  createdAt: string;
  invoices?: Array<{
    id: string;
    invoiceNumber: string;
    totalAmount: string;
    dueAmount: string;
    status: string;
  }>;
  statusHistory?: Array<{
    id: string;
    newStatus: string;
    description?: string | null;
    createdAt: string;
  }>;
}

interface CustomerProfile {
  id: string;
  customerCode: string;
  barcodeCode?: string | null;
  customerType: string;
  status: string;
  title?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  fullName: string;
  gender?: string | null;
  dateOfBirth?: string | null;
  nationality?: string | null;
  country?: string | null;
  city?: string | null;
  countryCode?: string | null;
  phone: string;
  whatsappSameAsMobile?: boolean;
  whatsappCountryCode?: string | null;
  whatsappNumber?: string | null;
  email?: string | null;
  passportNumber?: string | null;
  emergencyContactName?: string | null;
  emergencyContactPerson?: string | null;
  emergencyCountryCode?: string | null;
  emergencyContactPhone?: string | null;
  emergencyContactRelation?: string | null;
  presentAddress?: string | null;
  permanentAddress?: string | null;
  photoUrl?: string | null;
  assignedEmployeeName?: string | null;
  createdAt: string;
  applicants: WorkspaceApplicant[];
  serviceCases: WorkspaceCase[];
}

export default function CustomerProfilePage() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const customerId = params?.id;
  const { ctx, can } = usePermissions();
  const isStaff = ctx?.category !== 'CUSTOMER';
  const canEdit = can('crm', PermissionAction.EDIT);
  const canDelete = can('crm', PermissionAction.DELETE);
  const canPrint = can('crm', PermissionAction.PRINT) || isStaff;

  const [profile, setProfile] = useState<CustomerProfile | null>(null);
  const [relationships, setRelationships] = useState<RelationshipOptionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Add/Edit Applicant State
  const [showAddApp, setShowAddApp] = useState(false);
  const [editingApp, setEditingApp] = useState<WorkspaceApplicant | null>(null);
  const [appFirst, setAppFirst] = useState('');
  const [appLast, setAppLast] = useState('');
  const [appRel, setAppRel] = useState('Father');
  const [appPassport, setAppPassport] = useState('');
  const [appPhone, setAppPhone] = useState('');

  // Photo-enabled print mode
  const [photoPrintOpen, setPhotoPrintOpen] = useState(
    searchParams?.get('print') === 'photo',
  );

  const loadProfile = useCallback(async () => {
    if (!customerId) return;
    setLoading(true);
    try {
      const [wsRes, relRes] = await Promise.all([
        fetch(`${API_BASE}/operations/customers/${customerId}`, {
          credentials: 'include',
        }),
        fetch(`${API_BASE}/operations/relationships`, {
          credentials: 'include',
        }),
      ]);
      if (wsRes.ok) {
        setProfile(await wsRes.json());
      }
      if (relRes.ok) {
        setRelationships(await relRes.json());
      }
    } finally {
      setLoading(false);
    }
  }, [customerId]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  const handlePhotoUpload = async (dataUrl: string | null) => {
    if (!profile || !dataUrl) return;
    setError(null);
    const res = await fetch(
      `${API_BASE}/operations/customers/${profile.id}/photo`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ dataUrl }),
      },
    );
    if (res.ok) {
      setNotice('Customer photo updated securely (staff-only access).');
      await loadProfile();
    } else {
      setError('Failed to upload customer photo.');
    }
  };

  const handleSaveApplicant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setError(null);
    const fullName = `${appFirst.trim()} ${appLast.trim()}`.trim();
    if (!fullName) {
      setError('Applicant name is required.');
      return;
    }

    const url = editingApp
      ? `${API_BASE}/operations/customers/${profile.id}/applicants/${editingApp.id}`
      : `${API_BASE}/operations/customers/${profile.id}/applicants`;
    const method = editingApp ? 'PATCH' : 'POST';

    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        firstName: appFirst.trim(),
        lastName: appLast.trim(),
        fullName,
        relationship: appRel,
        passportNumber: appPassport.trim() || undefined,
        phone: appPhone.trim() || undefined,
      }),
    });

    if (res.ok) {
      setShowAddApp(false);
      setEditingApp(null);
      setAppFirst('');
      setAppLast('');
      setAppPassport('');
      setAppPhone('');
      setNotice(editingApp ? 'Applicant updated.' : 'Applicant added.');
      await loadProfile();
    } else {
      const data = await res.json();
      setError(data?.message ?? 'Could not save applicant.');
    }
  };

  const handleDeleteApplicant = async (ap: WorkspaceApplicant) => {
    if (!profile) return;
    if (!window.confirm(`Remove applicant ${ap.fullName} (${ap.applicantCode})?`)) {
      return;
    }
    setError(null);
    const res = await fetch(
      `${API_BASE}/operations/customers/${profile.id}/applicants/${ap.id}`,
      { method: 'DELETE', credentials: 'include' },
    );
    if (res.ok) {
      setNotice(`Removed applicant ${ap.fullName}.`);
      await loadProfile();
    } else {
      const data = await res.json();
      setError(data?.message ?? 'Cannot remove applicant.');
    }
  };

  if (loading) {
    return (
      <AppShell title="Customer Profile">
        <div className="p-8 text-center text-sm text-slate-500">
          Loading customer profile...
        </div>
      </AppShell>
    );
  }

  if (!profile) {
    return (
      <AppShell title="Customer Not Found">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center">
          <p className="text-sm font-semibold text-slate-700">
            Customer record not found.
          </p>
          <Link
            href="/crm"
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#E2136E] px-4 py-2 text-xs font-semibold text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Customers
          </Link>
        </div>
      </AppShell>
    );
  }

  const resolvedPhotoUrl =
    isStaff && profile.photoUrl
      ? `${API_BASE.replace('/api/v1', '')}${profile.photoUrl}?t=${Date.now()}`
      : null;

  const relOptions =
    relationships.length > 0
      ? relationships.filter((r) => r.isActive).map((r) => r.name)
      : [
          'Self',
          'Father',
          'Mother',
          'Husband',
          'Wife',
          'Son',
          'Daughter',
          'Brother',
          'Sister',
          'Other',
        ];

  return (
    <AppShell title={`Customer • ${profile.customerCode}`}>
      {/* Top Bar */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="flex items-center gap-3">
          <Link
            href="/crm"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Customers
          </Link>
          <div>
            <h1 className="text-xl font-extrabold text-slate-900">
              {profile.title ? `${profile.title} ` : ''}
              {profile.fullName}
            </h1>
            <p className="font-mono text-xs font-semibold text-[#E2136E]">
              {profile.customerCode} • {profile.customerType} • {profile.status}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/travel-ops"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Plane className="h-3.5 w-3.5" /> Applications
          </Link>
          <Link
            href="/documents"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <FolderLock className="h-3.5 w-3.5" /> Documents
          </Link>
          <Link
            href="/finance"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <CreditCard className="h-3.5 w-3.5" /> Invoices &amp; Payments
          </Link>
          {canPrint && (
            <button
              type="button"
              onClick={() => setPhotoPrintOpen(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 text-xs font-semibold text-white hover:bg-slate-800"
            >
              <Printer className="h-3.5 w-3.5" /> Photo-Enabled Print
            </button>
          )}
        </div>
      </div>

      {notice && (
        <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800 print:hidden">
          {notice}
        </div>
      )}
      {error && (
        <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-800 print:hidden">
          {error}
        </div>
      )}

      {/* 10 Profile Sections */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3 print:hidden">
        {/* Section 1, 5, 8, 9, 10: Overview, Photo, IDs & Barcode */}
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="mb-3 text-xs font-extrabold uppercase tracking-wider text-slate-500">
              Customer Overview &amp; Staff-Only Photo
            </h2>
            {isStaff ? (
              <CustomerPhotoCapture
                currentPhotoUrl={resolvedPhotoUrl}
                onPhotoChange={handlePhotoUpload}
                canEdit={canEdit}
                size="lg"
              />
            ) : (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-500">
                Customer photo is restricted to authorized office staff.
              </div>
            )}

            <div className="mt-4 space-y-1.5 border-t border-slate-100 pt-3 text-xs">
              <div>
                <span className="font-semibold text-slate-500">Customer ID:</span>{' '}
                <span className="font-mono font-bold text-[#E2136E]">
                  {profile.customerCode}
                </span>
              </div>
              <div>
                <span className="font-semibold text-slate-500">Order IDs:</span>{' '}
                <span className="font-mono font-semibold text-slate-800">
                  {profile.serviceCases
                    .map((s) => s.orderCode ?? s.caseCode)
                    .join(', ') || 'No orders yet'}
                </span>
              </div>
              <div>
                <span className="font-semibold text-slate-500">Assigned Staff:</span>{' '}
                {profile.assignedEmployeeName ?? 'Unassigned'}
              </div>
              <div>
                <span className="font-semibold text-slate-500">Registered:</span>{' '}
                {new Date(profile.createdAt).toLocaleString()}
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 text-center shadow-sm">
            <h2 className="mb-3 text-left text-xs font-extrabold uppercase tracking-wider text-slate-500">
              Unique Scannable Barcode
            </h2>
            <BarcodeSvg
              value={profile.barcodeCode ?? profile.customerCode}
              height={56}
            />
            <p className="mt-2 text-[11px] text-slate-400">
              Scannable identifier linked to {profile.customerCode} (no confidential PII encoded).
            </p>
          </div>
        </div>

        {/* Sections 2, 3, 4: Personal, Contact, Emergency */}
        <div className="space-y-4 lg:col-span-2">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="mb-3 text-xs font-extrabold uppercase tracking-wider text-slate-500">
                Personal Information
              </h2>
              <dl className="space-y-2 text-xs">
                <div className="flex justify-between">
                  <dt className="text-slate-500">Title / Name</dt>
                  <dd className="font-bold text-slate-900">
                    {profile.title} {profile.fullName}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Gender</dt>
                  <dd className="font-semibold">{profile.gender ?? '—'}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Nationality</dt>
                  <dd className="font-semibold">{profile.nationality ?? '—'}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Passport No.</dt>
                  <dd className="font-mono font-semibold">
                    {profile.passportNumber ?? '—'}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="mb-3 text-xs font-extrabold uppercase tracking-wider text-slate-500">
                Contact &amp; Address
              </h2>
              <dl className="space-y-2 text-xs">
                <div className="flex justify-between">
                  <dt className="text-slate-500">Phone</dt>
                  <dd className="font-bold text-slate-900">
                    {profile.countryCode} {profile.phone}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">WhatsApp</dt>
                  <dd className="font-semibold text-emerald-700">
                    {profile.whatsappCountryCode ?? profile.countryCode}{' '}
                    {profile.whatsappNumber ?? profile.phone}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Email</dt>
                  <dd className="font-semibold">{profile.email ?? '—'}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Location</dt>
                  <dd className="font-semibold">
                    {[profile.city, profile.country].filter(Boolean).join(', ') ||
                      '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Address</dt>
                  <dd className="mt-0.5 font-medium text-slate-800">
                    {profile.presentAddress ?? '—'}
                  </dd>
                </div>
              </dl>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="mb-3 text-xs font-extrabold uppercase tracking-wider text-slate-500">
              Emergency Contact
            </h2>
            <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-4">
              <div>
                <div className="text-slate-500">Name</div>
                <div className="font-bold text-slate-900">
                  {profile.emergencyContactName ?? '—'}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Contact Person</div>
                <div className="font-semibold">
                  {profile.emergencyContactPerson ?? '—'}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Phone</div>
                <div className="font-semibold">
                  {profile.emergencyContactPhone
                    ? `${profile.emergencyCountryCode ?? ''} ${profile.emergencyContactPhone}`
                    : '—'}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Relationship</div>
                <div className="font-semibold">
                  {profile.emergencyContactRelation ?? '—'}
                </div>
              </div>
            </div>
          </div>

          {/* Sections 6 & 7: Applicants & Relationships */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-500">
                <Users className="h-4 w-4 text-[#E2136E]" />
                Applicants &amp; Relationships ({profile.applicants.length})
              </h2>
              {canEdit && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingApp(null);
                    setAppFirst('');
                    setAppLast('');
                    setAppRel('Father');
                    setAppPassport('');
                    setAppPhone('');
                    setShowAddApp(true);
                  }}
                  className="inline-flex h-8 items-center gap-1 rounded-xl bg-[#E2136E] px-3 text-xs font-semibold text-white"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Applicant
                </button>
              )}
            </div>

            {showAddApp && (
              <form
                onSubmit={handleSaveApplicant}
                className="mb-4 grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-5"
              >
                <input
                  value={appFirst}
                  onChange={(e) => setAppFirst(e.target.value)}
                  placeholder="First Name *"
                  className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                />
                <input
                  value={appLast}
                  onChange={(e) => setAppLast(e.target.value)}
                  placeholder="Last Name *"
                  className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                />
                <select
                  value={appRel}
                  onChange={(e) => setAppRel(e.target.value)}
                  className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold"
                >
                  {relOptions.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
                <input
                  value={appPassport}
                  onChange={(e) => setAppPassport(e.target.value)}
                  placeholder="Passport No."
                  className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs"
                />
                <div className="flex gap-1">
                  <button
                    type="submit"
                    className="h-8 flex-1 rounded-lg bg-slate-900 text-xs font-semibold text-white"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAddApp(false)}
                    className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </form>
            )}

            <div className="space-y-2">
              {profile.applicants.map((ap) => (
                <div
                  key={ap.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2.5 text-xs"
                >
                  <div>
                    <div className="font-bold text-slate-900">
                      {ap.fullName}{' '}
                      <span className="ml-1 rounded-full bg-[#E2136E]/10 px-2 py-0.5 text-[10px] font-bold text-[#E2136E]">
                        {ap.relationship}
                      </span>
                    </div>
                    <div className="font-mono text-[11px] text-slate-500">
                      {ap.applicantCode}
                      {ap.passportNumber ? ` • Passport: ${ap.passportNumber}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingApp(ap);
                          setAppFirst(
                            ap.firstName ?? ap.fullName.split(' ')[0] ?? '',
                          );
                          setAppLast(
                            ap.lastName ??
                              ap.fullName.split(' ').slice(1).join(' ') ??
                              '',
                          );
                          setAppRel(ap.relationship);
                          setAppPassport(ap.passportNumber ?? '');
                          setAppPhone(ap.phone ?? '');
                          setShowAddApp(true);
                        }}
                        className="rounded-lg p-1.5 text-slate-600 hover:bg-white"
                        title="Edit Applicant"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                    )}
                    {canDelete &&
                      ap.relationship.toLowerCase() !== 'self' &&
                      (ap._count?.applications ?? 0) === 0 && (
                        <button
                          type="button"
                          onClick={() => handleDeleteApplicant(ap)}
                          className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50"
                          title="Remove Applicant"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Customer History & Orders */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="mb-3 flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-500">
              <History className="h-4 w-4 text-[#E2136E]" />
              Applications &amp; Customer History ({profile.serviceCases.length})
            </h2>
            <div className="space-y-2">
              {profile.serviceCases.map((sc) => (
                <div
                  key={sc.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 p-3 text-xs"
                >
                  <div>
                    <div className="font-mono font-bold text-slate-900">
                      {sc.orderCode ?? sc.caseCode}{' '}
                      <span className="ml-1 font-sans text-[11px] font-semibold text-[#E2136E]">
                        ({sc.applicationType})
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {sc.category}
                      {sc.destination ? ` • ${sc.destination}` : ''} • Status:{' '}
                      <strong>{sc.status}</strong>
                    </div>
                  </div>
                  <Link
                    href="/travel-ops"
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <FileText className="h-3 w-3" /> Open in Travel Ops
                  </Link>
                </div>
              ))}
              {profile.serviceCases.length === 0 && (
                <p className="text-xs text-slate-400">
                  No applications recorded for this customer yet.
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Optional Photo-Enabled Print Sheet */}
      {photoPrintOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 print:static print:bg-white print:p-0">
          <div className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-8 shadow-2xl print:border-0 print:shadow-none">
            <div className="mb-6 flex items-center justify-between border-b border-slate-200 pb-4">
              <div className="flex items-center gap-4">
                {isStaff && resolvedPhotoUrl ? (
                  <img
                    src={resolvedPhotoUrl}
                    alt={profile.fullName}
                    className="h-20 w-20 rounded-full border-2 border-[#E2136E] object-cover"
                  />
                ) : (
                  <div className="flex h-20 w-20 items-center justify-center rounded-full border-2 border-slate-200 bg-slate-100 text-lg font-extrabold text-slate-600">
                    {profile.fullName.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#E2136E]">
                    Fly Foreign — Photo-Enabled Customer Identification Sheet
                  </div>
                  <h2 className="text-xl font-extrabold text-slate-900">
                    {profile.title} {profile.fullName}
                  </h2>
                  <div className="font-mono text-xs text-slate-600">
                    Customer ID: {profile.customerCode}
                  </div>
                </div>
              </div>
              <BarcodeSvg
                value={profile.barcodeCode ?? profile.customerCode}
                height={44}
              />
            </div>

            <div className="grid grid-cols-2 gap-4 text-xs">
              <div>
                <span className="text-slate-500">Phone:</span>{' '}
                <strong>
                  {profile.countryCode} {profile.phone}
                </strong>
              </div>
              <div>
                <span className="text-slate-500">WhatsApp:</span>{' '}
                <strong>
                  {profile.whatsappCountryCode ?? profile.countryCode}{' '}
                  {profile.whatsappNumber ?? profile.phone}
                </strong>
              </div>
              <div>
                <span className="text-slate-500">Email:</span>{' '}
                <strong>{profile.email ?? '—'}</strong>
              </div>
              <div>
                <span className="text-slate-500">Passport:</span>{' '}
                <strong>{profile.passportNumber ?? '—'}</strong>
              </div>
              <div className="col-span-2">
                <span className="text-slate-500">Address:</span>{' '}
                <strong>
                  {[profile.presentAddress, profile.city, profile.country]
                    .filter(Boolean)
                    .join(', ') || '—'}
                </strong>
              </div>
            </div>

            <div className="mt-5 border-t border-slate-200 pt-4">
              <div className="mb-2 text-xs font-bold uppercase text-slate-500">
                Registered Applicants ({profile.applicants.length})
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                {profile.applicants.map((a) => (
                  <div
                    key={a.id}
                    className="rounded-lg border border-slate-200 px-3 py-1.5"
                  >
                    <strong>{a.fullName}</strong> ({a.relationship}) —{' '}
                    <span className="font-mono text-[11px]">
                      {a.applicantCode}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-2 print:hidden">
              <button
                type="button"
                onClick={() => setPhotoPrintOpen(false)}
                className="h-9 rounded-xl border border-slate-200 px-4 text-xs font-semibold"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#E2136E] px-4 text-xs font-semibold text-white"
              >
                <Printer className="h-3.5 w-3.5" /> Print Customer Sheet
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
