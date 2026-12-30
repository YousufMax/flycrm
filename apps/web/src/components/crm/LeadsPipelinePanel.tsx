'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { SlaTimerBadge } from './SlaTimerBadge';
import { CustomerPhotoCapture } from './CustomerPhotoCapture';
import { ProfessionSelect } from './ProfessionSelect';
import { SearchableNationalitySelect } from '@/components/ui/country-phone-input';
import { buildWhatsAppUrl } from '@/lib/whatsapp';
import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Download,
  Eye,
  FileText,
  MessageCircle,
  Pencil,
  Phone,
  Plus,
  Search,
  Trash2,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

export interface LeadDocItem {
  id: string;
  documentType: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  createdAt: string;
}

export interface LeadRow {
  id: string;
  source: string;
  fullName: string;
  phone: string;
  whatsappNumber?: string | null;
  email?: string | null;
  profession?: string | null;
  nationality?: string | null;
  serviceInterest: string;
  stage: string;
  followUpAt?: string | null;
  lostReason?: string | null;
  photoUrl?: string | null;
  customerId?: string | null;
  customer?: {
    id: string;
    customerCode: string;
    fullName: string;
    photoUrl?: string | null;
  } | null;
  convertedAt?: string | null;
  convertedById?: string | null;
  convertedByName?: string | null;
  branchId?: string | null;
  branchName?: string | null;
  branchCode?: string | null;
  assignedToId?: string | null;
  assignedToName?: string | null;
  documents?: LeadDocItem[];
  createdAt: string;
}

interface PendingLeadFile {
  id: string;
  documentName: string;
  fileName: string;
  dataUrl: string;
}

function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function LeadAvatar({
  lead,
  sizeClass = 'h-9 w-9 text-[11px]',
}: {
  lead: LeadRow;
  sizeClass?: string;
}) {
  const [src, setSrc] = useState<string | null>(null);
  const rawUrl = lead.photoUrl || lead.customer?.photoUrl || null;
  useEffect(() => {
    if (!rawUrl) {
      setSrc(null);
      return;
    }
    if (rawUrl.startsWith('data:')) {
      setSrc(rawUrl);
      return;
    }
    let active = true;
    let objUrl: string | null = null;
    const apiOrigin = API_BASE.replace(/\/api\/v1\/?$/, '');
    const fullUrl = rawUrl.startsWith('http') ? rawUrl : `${apiOrigin}${rawUrl}`;
    fetch(fullUrl, { credentials: 'include' })
      .then((r) => (r.ok ? r.blob() : null))
      .then((b) => {
        if (!active || !b) return;
        objUrl = URL.createObjectURL(b);
        setSrc(objUrl);
      })
      .catch(() => {});
    return () => {
      active = false;
      if (objUrl) URL.revokeObjectURL(objUrl);
    };
  }, [rawUrl]);

  const initials = (lead.fullName || 'L')
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');

  if (src) {
    return (
      <img
        src={src}
        alt={lead.fullName}
        className={`${sizeClass} shrink-0 rounded-full border border-slate-200 object-cover`}
      />
    );
  }
  return (
    <div
      className={`flex ${sizeClass} shrink-0 items-center justify-center rounded-full border border-pink-100 bg-pink-50 font-bold text-[#E2136E]`}
    >
      {initials || 'L'}
    </div>
  );
}

const PRESET_SOURCES = [
  'Walk-In',
  'Facebook / Social',
  'WhatsApp',
  'B2B Agent',
  'Referral',
  'Website',
];

const PRESET_SERVICES = [
  'Tourist Visa',
  'Tour Package',
  'International Study',
  'Air Ticket',
  'Hotel Reservation',
  'Family Visa',
  'Foreign Medical',
  'Digital Products',
  'Airport Pickups',
  'Partnership',
];

function formatLeadStageLabel(stage: string): string {
  const s = String(stage || '').trim();
  if (!s) return 'New';
  if (s === s.toUpperCase() && /^[A-Z0-9_\s-]+$/.test(s)) {
    return s
      .replace(/[_-]+/g, ' ')
      .toLowerCase()
      .replace(/\b\w/g, (ch) => ch.toUpperCase());
  }
  return s;
}

const PRESET_STAGES = [
  'NEW',
  'CONTACTED',
  'QUALIFIED',
  'PROPOSAL',
  'WON',
  'LOST',
];

function stageBadgeClass(stage: string): string {
  const s = stage.toUpperCase();
  if (s === 'NEW') return 'bg-pink-50 text-[#E2136E] border-[#E2136E]/25';
  if (s === 'CONTACTED') return 'bg-sky-50 text-sky-700 border-sky-200';
  if (s === 'QUALIFIED') return 'bg-indigo-50 text-indigo-700 border-indigo-200';
  if (s === 'PROPOSAL') return 'bg-amber-50 text-amber-700 border-amber-200';
  if (s === 'WON') return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  if (s === 'LOST') return 'bg-rose-50 text-rose-700 border-rose-200';
  return 'bg-purple-50 text-purple-700 border-purple-200';
}

export function LeadsPipelinePanel({
  canCreate,
  canEdit,
  canDelete,
  initialShowAdd = false,
  onNotice,
}: {
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
  initialShowAdd?: boolean;
  onNotice: (msg: string) => void;
}) {
  const router = useRouter();
  const [leads, setLeads] = useState<LeadRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [stageFilter, setStageFilter] = useState('ALL');
  const [showAdd, setShowAdd] = useState(initialShowAdd);
  useEffect(() => {
    if (initialShowAdd && canCreate) setShowAdd(true);
  }, [initialShowAdd, canCreate]);
  const [selectedLead, setSelectedLead] = useState<LeadRow | null>(null);
  const [docBusyId, setDocBusyId] = useState<string | null>(null);

  const openLeadDocument = async (
    leadId: string,
    doc: LeadDocItem,
    mode: 'view' | 'download',
  ) => {
    setDocBusyId(doc.id);
    setLeadError(null);
    try {
      const res = await fetch(
        `${API_BASE}/operations/leads/${leadId}/documents/${doc.id}/file`,
        { credentials: 'include' },
      );
      if (!res.ok) {
        setLeadError('Unable to open this file. Please try again.');
        return;
      }
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      if (mode === 'view') {
        window.open(objUrl, '_blank', 'noopener,noreferrer');
      } else {
        const a = document.createElement('a');
        a.href = objUrl;
        a.download = doc.fileName || doc.documentType || 'document';
        document.body.appendChild(a);
        a.click();
        a.remove();
      }
      window.setTimeout(() => URL.revokeObjectURL(objUrl), 60_000);
    } catch {
      setLeadError('Network error while loading file.');
    } finally {
      setDocBusyId(null);
    }
  };

  // Add Lead Form State with Custom Options
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [whatsappSame, setWhatsappSame] = useState(true);
  const [whatsappNumber, setWhatsappNumber] = useState('');
  const [email, setEmail] = useState('');
  const [profession, setProfession] = useState('');
  const [nationality, setNationality] = useState('');
  const [source, setSource] = useState('Walk-In');
  const [customSource, setCustomSource] = useState('');
  const [service, setService] = useState('Tourist Visa');
  const [customService, setCustomService] = useState('');
  const [stage, setStage] = useState('NEW');
  const [customStage, setCustomStage] = useState('');
  const [followUpAt, setFollowUpAt] = useState('');
  const [leadPhotoDataUrl, setLeadPhotoDataUrl] = useState<string | null>(null);
  const [customDocName, setCustomDocName] = useState('');
  const [pendingFiles, setPendingFiles] = useState<PendingLeadFile[]>([]);
  const [saving, setSaving] = useState(false);

  const handleCustomFilePick = (file: File | undefined) => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setLeadError('File must be smaller than 5 MB.');
      return;
    }
    const label = customDocName.trim() || file.name.replace(/\.[^.]+$/, '') || 'Custom Document';
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPendingFiles((prev) => [
          ...prev,
          {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            documentName: label,
            fileName: file.name,
            dataUrl: reader.result as string,
          },
        ]);
        setCustomDocName('');
        setLeadError(null);
      }
    };
    reader.readAsDataURL(file);
  };

  // Inline custom stage editor per row
  const [customStageRowId, setCustomStageRowId] = useState<string | null>(null);
  const [customStageRowVal, setCustomStageRowVal] = useState('');

  const loadLeads = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/operations/leads`, {
        credentials: 'include',
      });
      if (res.ok) {
        setLeads(await res.json());
      }
    } finally {
      setLoading(false);
    }
  }, []);

  const [serviceOptions, setServiceOptions] = useState<string[]>(PRESET_SERVICES);

  useEffect(() => {
    loadLeads();
  }, [loadLeads]);

  useEffect(() => {
    let active = true;
    const loadServices = async () => {
      try {
        const res = await fetch(`${API_BASE}/config-center/categories`, {
          credentials: 'include',
        });
        if (!res.ok) return;
        const rows = await res.json();
        if (active && Array.isArray(rows) && rows.length > 0) {
          const enabledNames = rows
            .filter((r: { isEnabled?: boolean; name?: string }) => r.isEnabled !== false && r.name)
            .map((r: { name: string }) => r.name);
          if (enabledNames.length > 0) {
            setServiceOptions(enabledNames);
          }
        }
      } catch {
        // keep preset fallback
      }
    };
    loadServices();
    const onUpdated = () => loadServices();
    window.addEventListener('ff:categories-updated', onUpdated);
    return () => {
      active = false;
      window.removeEventListener('ff:categories-updated', onUpdated);
    };
  }, []);

  // Edit Lead Modal State
  const [editLead, setEditLead] = useState<LeadRow | null>(null);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editWhatsapp, setEditWhatsapp] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editProfession, setEditProfession] = useState('');
  const [editNationality, setEditNationality] = useState('');
  const [editSource, setEditSource] = useState('Walk-In');
  const [editCustomSource, setEditCustomSource] = useState('');
  const [editService, setEditService] = useState('Tourist Visa');
  const [editCustomService, setEditCustomService] = useState('');
  const [editStage, setEditStage] = useState('NEW');
  const [editCustomStage, setEditCustomStage] = useState('');
  const [editFollowUp, setEditFollowUp] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [leadError, setLeadError] = useState<string | null>(null);

  const openEditLeadModal = (lead: LeadRow) => {
    setLeadError(null);
    setEditLead(lead);
    setEditName(lead.fullName);
    setEditPhone(lead.phone);
    setEditWhatsapp(lead.whatsappNumber ?? '');
    setEditEmail(lead.email ?? '');
    setEditProfession(lead.profession ?? '');
    setEditNationality(lead.nationality ?? '');
    if (PRESET_SOURCES.includes(lead.source)) {
      setEditSource(lead.source);
      setEditCustomSource('');
    } else {
      setEditSource('__CUSTOM__');
      setEditCustomSource(lead.source);
    }
    if (serviceOptions.includes(lead.serviceInterest)) {
      setEditService(lead.serviceInterest);
      setEditCustomService('');
    } else {
      setEditService('__CUSTOM__');
      setEditCustomService(lead.serviceInterest);
    }
    if (PRESET_STAGES.includes(lead.stage.toUpperCase())) {
      setEditStage(lead.stage.toUpperCase());
      setEditCustomStage('');
    } else {
      setEditStage('__CUSTOM__');
      setEditCustomStage(lead.stage);
    }
    setEditFollowUp(lead.followUpAt ? lead.followUpAt.slice(0, 10) : '');
    setEditNotes(lead.lostReason ?? '');
  };

  const submitEditLead = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editLead) return;
    setSavingEdit(true);
    setLeadError(null);
    try {
      const resolvedSource =
        editSource === '__CUSTOM__' ? editCustomSource.trim() || 'Other' : editSource;
      const resolvedService =
        editService === '__CUSTOM__' ? editCustomService.trim() || 'Other' : editService;
      const resolvedStage = editLead.customerId
        ? 'WON'
        : editStage === '__CUSTOM__'
          ? (editCustomStage.trim() || 'CUSTOM').toUpperCase()
          : editStage;
      const res = await fetch(`${API_BASE}/operations/leads/${editLead.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          fullName: editName.trim(),
          phone: editPhone.trim(),
          whatsappNumber: editWhatsapp.replace(/\D/g, '') || null,
          email: editEmail.trim() || null,
          profession:
            editProfession.trim() && editProfession.trim() !== '__CUSTOM__'
              ? editProfession.trim()
              : null,
          nationality: editNationality.trim() || null,
          source: resolvedSource,
          serviceInterest: resolvedService,
          stage: resolvedStage,
          followUpAt: editFollowUp ? new Date(editFollowUp).toISOString() : null,
          lostReason: editNotes.trim() || null,
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setLeadError(body?.message || 'Failed to save lead changes.');
        return;
      }
      setEditLead(null);
      setSelectedLead(null);
      onNotice(`Lead "${editName.trim()}" updated.`);
      await loadLeads();
    } finally {
      setSavingEdit(false);
    }
  };

  const allStages = useMemo(() => {
    const extra = Array.from(
      new Set(
        leads
          .map((l) => l.stage)
          .filter((s) => s && !PRESET_STAGES.includes(s.toUpperCase())),
      ),
    );
    return [...PRESET_STAGES, ...extra];
  }, [leads]);

  const conversionStats = useMemo(() => {
    const converted = leads.filter((l) => Boolean(l.customerId));
    const active = leads.filter(
      (l) => !l.customerId && l.stage.toUpperCase() !== 'LOST',
    );
    return {
      total: leads.length,
      active: active.length,
      converted: converted.length,
    };
  }, [leads]);

  const filteredLeads = useMemo(() => {
    const q = search.trim().toLowerCase();
    return leads.filter((l) => {
      const matchStage =
        stageFilter === 'ALL'
          ? true
          : stageFilter === 'ACTIVE'
            ? !l.customerId && l.stage.toUpperCase() !== 'LOST'
            : stageFilter === 'CONVERTED'
              ? Boolean(l.customerId)
              : l.stage.toUpperCase() === stageFilter.toUpperCase();
      const matchQuery =
        !q ||
        l.fullName.toLowerCase().includes(q) ||
        l.phone.toLowerCase().includes(q) ||
        l.source.toLowerCase().includes(q) ||
        l.serviceInterest.toLowerCase().includes(q) ||
        (l.customer?.fullName ?? '').toLowerCase().includes(q) ||
        (l.customer?.customerCode ?? '').toLowerCase().includes(q);
      return matchStage && matchQuery;
    });
  }, [leads, search, stageFilter]);

  const submitNewLead = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !phone.trim()) return;
    const resolvedSource =
      source === '__CUSTOM__' ? customSource.trim() || 'Custom' : source;
    const resolvedService =
      service === '__CUSTOM__' ? customService.trim() || 'Custom Service' : service;
    const resolvedStage =
      stage === '__CUSTOM__'
        ? (customStage.trim() || 'CUSTOM').toUpperCase()
        : stage;

    setSaving(true);
    setLeadError(null);
    try {
      const res = await fetch(`${API_BASE}/operations/leads`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          fullName: fullName.trim(),
          phone: phone.replace(/\D/g, '') || phone.trim(),
          whatsappNumber:
            (whatsappSame ? phone : whatsappNumber).replace(/\D/g, '') || undefined,
          email: email.trim() || undefined,
          profession:
            profession.trim() && profession.trim() !== '__CUSTOM__'
              ? profession.trim()
              : undefined,
          nationality: nationality.trim() || undefined,
          source: resolvedSource,
          serviceInterest: resolvedService,
          stage: resolvedStage,
          followUpAt: followUpAt || undefined,
        }),
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        setLeadError(
          typeof errBody?.message === 'string'
            ? errBody.message
            : 'Failed to create lead. Please check your inputs.',
        );
        return;
      }
      const createdLead: LeadRow = await res.json();
      const uploadWarnings: string[] = [];
      if (createdLead?.id && leadPhotoDataUrl) {
        try {
          const pRes = await fetch(`${API_BASE}/operations/leads/${createdLead.id}/photo`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ dataUrl: leadPhotoDataUrl }),
          });
          if (!pRes.ok) {
            const pErr = await pRes.json().catch(() => ({}));
            uploadWarnings.push(`Photo: ${pErr?.message || `HTTP ${pRes.status}`}`);
          }
        } catch {
          uploadWarnings.push('Photo upload failed.');
        }
      }
      if (createdLead?.id && pendingFiles.length > 0) {
        for (const pf of pendingFiles) {
          try {
            const dRes = await fetch(`${API_BASE}/operations/leads/${createdLead.id}/documents`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              credentials: 'include',
              body: JSON.stringify({
                documentName: pf.documentName,
                fileName: pf.fileName,
                dataUrl: pf.dataUrl,
              }),
            });
            if (!dRes.ok) {
              const dErr = await dRes.json().catch(() => ({}));
              uploadWarnings.push(`${pf.documentName}: ${dErr?.message || `HTTP ${dRes.status}`}`);
            }
          } catch {
            uploadWarnings.push(`${pf.documentName}: upload failed.`);
          }
        }
      }
      if (uploadWarnings.length > 0) {
        setLeadError(`Lead saved, but some attachments failed: ${uploadWarnings.join(' • ')}`);
      }
      onNotice(`Lead "${fullName.trim()}" added.`);
      setFullName('');
      setPhone('');
      setWhatsappSame(true);
      setWhatsappNumber('');
      setEmail('');
      setProfession('');
      setNationality('');
      setCustomSource('');
      setCustomService('');
      setCustomStage('');
      setFollowUpAt('');
      setLeadPhotoDataUrl(null);
      setCustomDocName('');
      setPendingFiles([]);
      setShowAdd(false);
      await loadLeads();
    } finally {
      setSaving(false);
    }
  };

  const changeLeadStage = async (lead: LeadRow, nextStage: string) => {
    if (nextStage === '__CUSTOM__') {
      setCustomStageRowId(lead.id);
      setCustomStageRowVal('');
      return;
    }
    setLeadError(null);
    const res = await fetch(`${API_BASE}/operations/leads/${lead.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ stage: nextStage }),
    });
    if (res.ok) {
      onNotice(`${lead.fullName} moved to ${nextStage}.`);
      await loadLeads();
    } else {
      const errBody = await res.json().catch(() => ({}));
      setLeadError(
        typeof errBody?.message === 'string'
          ? errBody.message
          : 'Unable to update lead stage.',
      );
    }
  };

  const saveCustomRowStage = async (lead: LeadRow) => {
    if (!customStageRowVal.trim()) return;
    const nextStage = customStageRowVal.trim().toUpperCase();
    setCustomStageRowId(null);
    await changeLeadStage(lead, nextStage);
  };

  const convertToCustomer = async (lead: LeadRow) => {
    const params = new URLSearchParams({
      leadId: lead.id,
      leadName: lead.fullName,
      leadPhone: (lead.phone ?? '').replace(/\D/g, ''),
      leadWhatsapp: (lead.whatsappNumber ?? '').replace(/\D/g, ''),
      leadEmail: lead.email ?? '',
      leadProfession: lead.profession ?? '',
      leadNationality: lead.nationality ?? '',
      leadService: lead.serviceInterest ?? '',
    });
    router.push(`/crm/new?${params.toString()}`);
  };

  const removeLead = async (lead: LeadRow) => {
    if (!window.confirm(`Delete lead "${lead.fullName}"?`)) return;
    setLeadError(null);
    const res = await fetch(`${API_BASE}/operations/leads/${lead.id}`, {
      method: 'DELETE',
      credentials: 'include',
    });
    if (res.ok) {
      if (selectedLead?.id === lead.id) setSelectedLead(null);
      onNotice(`Lead "${lead.fullName}" deleted.`);
      await loadLeads();
    } else {
      const body = await res.json().catch(() => null);
      setLeadError(body?.message || 'Only Super Admin can delete leads.');
    }
  };

  return (
    <div className="space-y-4">
      {/* Apple-Level Minimal 3-Card Summary Strip */}
      <div className="grid grid-cols-3 gap-3">
        <button
          type="button"
          onClick={() => setStageFilter('ALL')}
          className={`rounded-2xl border p-4 text-left transition-all ${
            stageFilter === 'ALL'
              ? 'border-[#E2136E] bg-pink-50/60 shadow-sm'
              : 'border-slate-200 bg-white hover:border-slate-300'
          }`}
        >
          <div className="text-[11px] font-semibold text-slate-500">All Leads</div>
          <div className="mt-1 text-2xl font-extrabold tabular-nums text-slate-900">
            {conversionStats.total}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStageFilter('ACTIVE')}
          className={`rounded-2xl border p-4 text-left transition-all ${
            stageFilter === 'ACTIVE'
              ? 'border-sky-500 bg-sky-50/70 shadow-sm'
              : 'border-slate-200 bg-white hover:border-slate-300'
          }`}
        >
          <div className="text-[11px] font-semibold text-slate-500">Active</div>
          <div className="mt-1 text-2xl font-extrabold tabular-nums text-sky-700">
            {conversionStats.active}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStageFilter('CONVERTED')}
          className={`rounded-2xl border p-4 text-left transition-all ${
            stageFilter === 'CONVERTED'
              ? 'border-emerald-500 bg-emerald-50/70 shadow-sm'
              : 'border-slate-200 bg-white hover:border-slate-300'
          }`}
        >
          <div className="text-[11px] font-semibold text-slate-500">Converted</div>
          <div className="mt-1 text-2xl font-extrabold tabular-nums text-emerald-700">
            {conversionStats.converted}
          </div>
        </button>
      </div>

      {/* Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
        <div className="flex min-w-[240px] flex-1 flex-wrap items-center gap-2.5">
          <div className="relative min-w-[190px] flex-1 max-w-md">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, phone, or service..."
              className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 text-xs outline-none focus:border-[#E2136E] focus:bg-white"
            />
          </div>

          <select
            value={
              stageFilter === 'ALL' || stageFilter === 'ACTIVE' || stageFilter === 'CONVERTED'
                ? 'ALL'
                : stageFilter
            }
            onChange={(e) => setStageFilter(e.target.value)}
            aria-label="Filter by status"
            className="h-9 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 outline-none focus:border-[#E2136E] focus:bg-white"
          >
            <option value="ALL">All Status</option>
            {allStages.map((s) => (
              <option key={s} value={s}>
                {formatLeadStageLabel(s)}
              </option>
            ))}
          </select>
        </div>

        {canCreate && (
          <button
            type="button"
            onClick={() => setShowAdd((v) => !v)}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#E2136E] px-4 text-xs font-semibold text-white shadow-sm hover:bg-[#c8105f]"
          >
            <Plus className="h-3.5 w-3.5" />
            {showAdd ? 'Close Lead Form' : 'Add New Lead'}
          </button>
        )}
      </div>

      {leadError && !editLead && !selectedLead && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700">
          <span>{leadError}</span>
          <button type="button" onClick={() => setLeadError(null)}>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Add New Lead Form with Custom Options */}
      {showAdd && (
        <form
          onSubmit={submitNewLead}
          className="hide-input-placeholders space-y-3 rounded-2xl border border-[#E2136E]/25 bg-white p-5 shadow-sm text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-sm font-extrabold text-slate-900">
              Add New Lead
            </div>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10.5px] font-semibold text-slate-500">
              Lead Mode — No Pricing or Invoice
            </span>
          </div>

          {/* Lead Photo (Camera + Upload) & ONLY Custom File Upload */}
          <div className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-slate-50/60 p-4 lg:grid-cols-2">
            <div className="space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                Lead Photo (Upload / Camera)
              </div>
              <CustomerPhotoCapture
                currentPhotoUrl={leadPhotoDataUrl}
                onPhotoChange={setLeadPhotoDataUrl}
                canEdit
                size="md"
              />
            </div>

            <div className="space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                Custom File Upload
              </div>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  value={customDocName}
                  onChange={(e) => setCustomDocName(e.target.value)}
                  placeholder="Document name (e.g. Passport, Visiting Card)"
                  className="h-9 flex-1 rounded-xl border border-slate-200 bg-white px-3 text-xs outline-none focus:border-[#E2136E]"
                />
                <label className="inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#E2136E]/30 bg-pink-50 px-3.5 text-xs font-bold text-[#E2136E] hover:bg-pink-100">
                  <Upload className="h-3.5 w-3.5" />
                  Add File
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,application/pdf"
                    className="hidden"
                    onChange={(e) => {
                      handleCustomFilePick(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>
              {pendingFiles.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  {pendingFiles.map((pf) => (
                    <div
                      key={pf.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[11px]"
                    >
                      <span className="flex min-w-0 items-center gap-1.5">
                        <FileText className="h-3.5 w-3.5 shrink-0 text-[#E2136E]" />
                        <strong className="truncate text-slate-800">
                          {pf.documentName}
                        </strong>
                        <span className="truncate text-slate-400">
                          ({pf.fileName})
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setPendingFiles((prev) =>
                            prev.filter((x) => x.id !== pf.id),
                          )
                        }
                        className="text-slate-400 hover:text-rose-600"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block font-semibold text-slate-600">
                Full Name *
              </label>
              <input
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g. Tanvir Ahmed"
                className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-slate-600">
                Mobile Number *
              </label>
              <input
                required
                type="tel"
                inputMode="numeric"
                value={phone}
                onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))}
                placeholder="Digits only (e.g. 1623363623)"
                className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3"
              />
            </div>
            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <label className="font-semibold text-slate-600">
                  WhatsApp Number
                </label>
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-[10.5px] font-semibold text-slate-600">
                  <input
                    type="checkbox"
                    checked={whatsappSame}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setWhatsappSame(next);
                      if (next) setWhatsappNumber(phone);
                    }}
                    className="h-3.5 w-3.5 accent-[#E2136E]"
                  />
                  Same as Mobile
                </label>
              </div>
              <input
                type="tel"
                inputMode="numeric"
                disabled={whatsappSame}
                value={whatsappSame ? phone : whatsappNumber}
                onChange={(e) => setWhatsappNumber(e.target.value.replace(/\D/g, ''))}
                placeholder={whatsappSame ? 'Same as mobile number' : 'Digits only'}
                className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 disabled:bg-slate-100 disabled:text-slate-500"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-slate-600">
                Email (Optional)
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="client@email.com"
                className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-slate-600">
                Profession / Occupation
              </label>
              <ProfessionSelect
                value={profession}
                onChange={setProfession}
                className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 font-medium"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold text-slate-600">
                Nationality
              </label>
              <SearchableNationalitySelect
                value={nationality}
                onChange={setNationality}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <div>
              <label className="mb-1 block font-semibold text-slate-600">
                Lead Source
              </label>
              <select
                value={source}
                onChange={(e) => setSource(e.target.value)}
                className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 font-medium"
              >
                {PRESET_SOURCES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
                <option value="__CUSTOM__">+ Custom Source...</option>
              </select>
              {source === '__CUSTOM__' && (
                <input
                  required
                  value={customSource}
                  onChange={(e) => setCustomSource(e.target.value)}
                  placeholder="Enter custom source..."
                  className="mt-1.5 h-9 w-full rounded-xl border border-[#E2136E]/50 bg-white px-3"
                />
              )}
            </div>

            <div>
              <label className="mb-1 block font-semibold text-slate-600">
                Service Interest
              </label>
              <select
                value={service}
                onChange={(e) => setService(e.target.value)}
                className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 font-medium"
              >
                {serviceOptions.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
                <option value="__CUSTOM__">+ Custom Service...</option>
              </select>
              {service === '__CUSTOM__' && (
                <input
                  required
                  value={customService}
                  onChange={(e) => setCustomService(e.target.value)}
                  placeholder="Enter custom service..."
                  className="mt-1.5 h-9 w-full rounded-xl border border-[#E2136E]/50 bg-white px-3"
                />
              )}
            </div>

            <div>
              <label className="mb-1 block font-semibold text-slate-600">
                Status
              </label>
              <select
                value={stage}
                onChange={(e) => setStage(e.target.value)}
                className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 font-medium"
              >
                {PRESET_STAGES.map((s) => (
                  <option key={s} value={s}>
                    {formatLeadStageLabel(s)}
                  </option>
                ))}
                <option value="__CUSTOM__">+ Custom Stage...</option>
              </select>
              {stage === '__CUSTOM__' && (
                <input
                  required
                  value={customStage}
                  onChange={(e) => setCustomStage(e.target.value)}
                  placeholder="Enter custom stage..."
                  className="mt-1.5 h-9 w-full rounded-xl border border-[#E2136E]/50 bg-white px-3"
                />
              )}
            </div>

            <div>
              <label className="mb-1 block font-semibold text-slate-600">
                Next Follow-Up Date
              </label>
              <input
                type="date"
                value={followUpAt}
                onChange={(e) => setFollowUpAt(e.target.value)}
                className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="h-9 rounded-xl border border-slate-200 px-4 font-semibold text-slate-600"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#E2136E] px-5 font-semibold text-white hover:bg-[#c8105f] disabled:opacity-50"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {saving ? 'Saving...' : 'Save Lead'}
            </button>
          </div>
        </form>
      )}

      {/* Compact Apple-Level Leads Table */}
      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
            <tr>
              <th className="px-4 py-3 font-semibold">Lead</th>
              <th className="px-4 py-3 font-semibold">Phone</th>
              <th className="px-4 py-3 font-semibold">Service</th>
              <th className="px-4 py-3 font-semibold">Stage</th>
              <th className="px-4 py-3 font-semibold">Follow-Up</th>
              <th className="px-4 py-3 text-right font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-slate-400">
                  Loading leads...
                </td>
              </tr>
            ) : filteredLeads.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-slate-400">
                  No leads found. Click &ldquo;Add New Lead&rdquo; to add one.
                </td>
              </tr>
            ) : (
              filteredLeads.map((lead) => {
                const waUrl = buildWhatsAppUrl(lead.whatsappNumber || lead.phone);
                const docCount = lead.documents?.length ?? 0;
                return (
                  <tr key={lead.id} className="transition-colors hover:bg-slate-50/80">
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => {
                          setLeadError(null);
                          setSelectedLead(lead);
                        }}
                        className="group flex items-center gap-3 text-left focus:outline-none"
                      >
                        <LeadAvatar lead={lead} />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate font-bold text-slate-900 group-hover:text-[#E2136E] group-hover:underline">
                              {lead.fullName}
                            </span>
                            {docCount > 0 && (
                              <span className="inline-flex items-center gap-0.5 rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                                <FileText className="h-2.5 w-2.5" />
                                {docCount}
                              </span>
                            )}
                            {lead.customerId && (
                              <span className="rounded-full border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">
                                Converted
                              </span>
                            )}
                          </div>
                          <div className="text-[10.5px] text-slate-400">
                            Click to view details
                            {docCount > 0 ? ` • ${docCount} file${docCount > 1 ? 's' : ''}` : ''}
                          </div>
                        </div>
                      </button>
                    </td>
                    <td className="px-4 py-3">
                      <div className="inline-flex items-center gap-1 font-medium tabular-nums text-slate-800">
                        <Phone className="h-3 w-3 text-slate-400" />
                        {lead.phone}
                      </div>
                      {lead.email && (
                        <div className="max-w-[180px] truncate text-[10.5px] text-slate-500">
                          {lead.email}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-800">
                      <div>{lead.serviceInterest}</div>
                      <div className="text-[10.5px] font-normal text-slate-400">
                        {lead.source}
                        {lead.branchCode ? ` • ${lead.branchCode}` : ''}
                        {lead.assignedToName ? ` • ${lead.assignedToName}` : ''}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {lead.customerId ? (
                        <span
                          className={`inline-block rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${stageBadgeClass('WON')}`}
                        >
                          WON
                        </span>
                      ) : customStageRowId === lead.id ? (
                        <div className="flex items-center gap-1">
                          <input
                            value={customStageRowVal}
                            onChange={(e) => setCustomStageRowVal(e.target.value)}
                            placeholder="Custom stage..."
                            className="h-7 w-24 rounded-lg border border-[#E2136E] px-2 text-[11px]"
                          />
                          <button
                            type="button"
                            onClick={() => saveCustomRowStage(lead)}
                            className="rounded-lg bg-[#E2136E] px-2 py-1 text-[10.5px] font-semibold text-white"
                          >
                            Save
                          </button>
                        </div>
                      ) : canEdit ? (
                        <select
                          value={
                            allStages.find(
                              (s) => s.toUpperCase() === lead.stage.toUpperCase(),
                            ) ?? lead.stage
                          }
                          onChange={(e) => changeLeadStage(lead, e.target.value)}
                          className={`h-7 rounded-full border px-2.5 text-[11px] font-bold outline-none ${stageBadgeClass(lead.stage)}`}
                        >
                          {allStages.map((s) => (
                            <option key={s} value={s}>
                              {formatLeadStageLabel(s)}
                            </option>
                          ))}
                          <option value="__CUSTOM__">+ Custom...</option>
                        </select>
                      ) : (
                        <span
                          className={`inline-block rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${stageBadgeClass(lead.stage)}`}
                        >
                          {lead.stage}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <SlaTimerBadge
                        deadlineIso={lead.followUpAt}
                        status={lead.customerId ? 'WON' : lead.stage}
                        label={lead.fullName}
                        canEdit={canEdit}
                        onSaveDeadline={async (nextIso) => {
                          const res = await fetch(
                            `${API_BASE}/operations/leads/${lead.id}`,
                            {
                              method: 'PATCH',
                              credentials: 'include',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({ followUpAt: nextIso }),
                            },
                          );
                          if (res.ok) {
                            await loadLeads();
                          } else {
                            const errBody = await res.json().catch(() => ({}));
                            setLeadError(
                              typeof errBody?.message === 'string'
                                ? errBody.message
                                : 'Failed to update follow-up date.',
                            );
                          }
                        }}
                      />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {waUrl !== '#' && (
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noreferrer"
                            title="WhatsApp"
                            aria-label="WhatsApp"
                            className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                          </a>
                        )}
                        {lead.customerId ? (
                          <button
                            type="button"
                            onClick={() => router.push(`/crm/${lead.customerId}`)}
                            className="inline-flex h-7 items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
                          >
                            View Client
                            <ArrowRight className="h-3 w-3" />
                          </button>
                        ) : (
                          canCreate && (
                            <button
                              type="button"
                              onClick={() => convertToCustomer(lead)}
                              className="inline-flex h-7 items-center gap-1 rounded-lg bg-[#E2136E] px-2.5 text-[11px] font-semibold text-white hover:bg-[#c8105f]"
                            >
                              <UserPlus className="h-3 w-3" />
                              Convert
                            </button>
                          )
                        )}
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => openEditLeadModal(lead)}
                            title="Edit lead"
                            aria-label="Edit lead"
                            className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:border-[#E2136E] hover:text-[#E2136E]"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => removeLead(lead)}
                            title="Delete lead"
                            aria-label="Delete lead"
                            className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Apple-Style Lead Details Modal */}
      {selectedLead && (
        <div
          onClick={() => setSelectedLead(null)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setSelectedLead(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-[2px]"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl"
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-4 border-b border-slate-100 bg-slate-50/70 px-6 py-5">
              <div className="flex items-center gap-4">
                <LeadAvatar lead={selectedLead} sizeClass="h-16 w-16 text-lg" />
                <div>
                  <h3 className="text-lg font-extrabold tracking-tight text-slate-900">
                    {selectedLead.fullName}
                  </h3>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-block rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${stageBadgeClass(selectedLead.stage)}`}
                    >
                      {selectedLead.stage}
                    </span>
                    <span className="text-[11px] text-slate-500">
                      Added {new Date(selectedLead.createdAt).toLocaleDateString('en-GB')}
                    </span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setSelectedLead(null)}
                className="rounded-full p-1.5 text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5 text-xs">
              {selectedLead.customerId && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-emerald-800">
                  <div className="font-semibold">
                    Converted →{' '}
                    <strong>
                      {selectedLead.customer?.customerCode ?? 'Client'}
                      {selectedLead.customer?.fullName
                        ? ` (${selectedLead.customer.fullName})`
                        : ''}
                    </strong>
                    {selectedLead.convertedByName
                      ? ` • by ${selectedLead.convertedByName}`
                      : ''}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedLead(null);
                      router.push(`/crm/${selectedLead.customerId}`);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-700"
                  >
                    Open Profile
                    <ArrowRight className="h-3 w-3" />
                  </button>
                </div>
              )}

              {/* Info Grid */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-2xl border border-slate-100 bg-slate-50/70 p-3">
                  <div className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">
                    Mobile Number
                  </div>
                  <div className="mt-0.5 font-bold tabular-nums text-slate-900">
                    {selectedLead.phone || '—'}
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-100 bg-slate-50/70 p-3">
                  <div className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">
                    WhatsApp
                  </div>
                  <div className="mt-0.5 font-bold tabular-nums text-slate-900">
                    {selectedLead.whatsappNumber || selectedLead.phone || '—'}
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-100 bg-slate-50/70 p-3">
                  <div className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">
                    Email
                  </div>
                  <div className="mt-0.5 truncate font-semibold text-slate-800">
                    {selectedLead.email || '—'}
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-100 bg-slate-50/70 p-3">
                  <div className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">
                    Profession
                  </div>
                  <div className="mt-0.5 font-semibold text-slate-800">
                    {selectedLead.profession || '—'}
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-100 bg-slate-50/70 p-3">
                  <div className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">
                    Nationality
                  </div>
                  <div className="mt-0.5 font-semibold text-slate-800">
                    {selectedLead.nationality || '—'}
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-100 bg-slate-50/70 p-3">
                  <div className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">
                    Lead Source
                  </div>
                  <div className="mt-0.5 font-semibold text-slate-800">
                    {selectedLead.source || '—'}
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-100 bg-slate-50/70 p-3">
                  <div className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">
                    Service Interest
                  </div>
                  <div className="mt-0.5 font-bold text-slate-900">
                    {selectedLead.serviceInterest || '—'}
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-100 bg-slate-50/70 p-3">
                  <div className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">
                    Follow-Up Date
                  </div>
                  <div className="mt-1">
                    <SlaTimerBadge
                      deadlineIso={selectedLead.followUpAt}
                      status={selectedLead.stage}
                      label={selectedLead.fullName}
                      canEdit={canEdit}
                      onSaveDeadline={async (nextIso) => {
                        const res = await fetch(
                          `${API_BASE}/operations/leads/${selectedLead.id}`,
                          {
                            method: 'PATCH',
                            credentials: 'include',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ followUpAt: nextIso }),
                          },
                        );
                        if (res.ok) {
                          setSelectedLead((prev) =>
                            prev ? { ...prev, followUpAt: nextIso } : null,
                          );
                          await loadLeads();
                        }
                      }}
                    />
                  </div>
                </div>
              </div>

              {selectedLead.lostReason && (
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
                  <div className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">
                    Notes
                  </div>
                  <div className="mt-1 whitespace-pre-wrap text-slate-700">
                    {selectedLead.lostReason}
                  </div>
                </div>
              )}

              {/* Uploaded Custom Files */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Uploaded Custom Files ({selectedLead.documents?.length ?? 0})
                  </div>
                </div>
                {(selectedLead.documents?.length ?? 0) === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 px-4 py-5 text-center text-slate-400">
                    No files uploaded for this lead.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {selectedLead.documents!.map((doc) => (
                      <div
                        key={doc.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-pink-50 text-[#E2136E]">
                            <FileText className="h-4 w-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="truncate font-bold text-slate-900">
                              {doc.documentType}
                            </div>
                            <div className="truncate text-[10.5px] text-slate-500">
                              {doc.fileName}
                              {doc.fileSizeBytes
                                ? ` • ${formatFileSize(doc.fileSizeBytes)}`
                                : ''}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={docBusyId === doc.id}
                            onClick={() => openLeadDocument(selectedLead.id, doc, 'view')}
                            className="inline-flex h-8 items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 text-[11px] font-semibold text-slate-700 hover:border-[#E2136E] hover:text-[#E2136E] disabled:opacity-50"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            View
                          </button>
                          <button
                            type="button"
                            disabled={docBusyId === doc.id}
                            onClick={() =>
                              openLeadDocument(selectedLead.id, doc, 'download')
                            }
                            className="inline-flex h-8 items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                          >
                            <Download className="h-3.5 w-3.5" />
                            Download
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {leadError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-semibold text-rose-700">
                  {leadError}
                </div>
              )}
            </div>

            {/* Footer Actions */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/70 px-6 py-4 text-xs">
              <button
                type="button"
                onClick={() => setSelectedLead(null)}
                className="h-9 rounded-xl border border-slate-200 bg-white px-4 font-semibold text-slate-700 hover:bg-slate-50"
              >
                Close
              </button>
              <div className="flex flex-wrap items-center gap-2">
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = selectedLead;
                      setSelectedLead(null);
                      openEditLeadModal(target);
                    }}
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 font-semibold text-slate-700 hover:border-[#E2136E] hover:text-[#E2136E]"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Edit
                  </button>
                )}
                {buildWhatsAppUrl(selectedLead.whatsappNumber || selectedLead.phone) !== '#' && (
                  <a
                    href={buildWhatsAppUrl(selectedLead.whatsappNumber || selectedLead.phone)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 font-semibold text-emerald-700 hover:bg-emerald-100"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    WhatsApp
                  </a>
                )}
                {selectedLead.customerId ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedLead(null);
                      router.push(`/crm/${selectedLead.customerId}`);
                    }}
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-emerald-600 px-4 font-bold text-white hover:bg-emerald-700"
                  >
                    View Client
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                ) : (
                  canCreate && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedLead(null);
                        convertToCustomer(selectedLead);
                      }}
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#E2136E] px-4 font-bold text-white hover:bg-[#c8105f]"
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      Convert to Client
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  )
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Full Edit Lead Modal (with Custom Options) */}
      {editLead && (
        <div
          onKeyDown={(e) => {
            if (e.key === 'Escape') setEditLead(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <form
            onSubmit={submitEditLead}
            className="w-full max-w-lg space-y-3 rounded-2xl bg-white p-6 text-xs shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">
                  Edit Lead — {editLead.fullName}
                </h3>
              </div>
              <button type="button" aria-label="Close" onClick={() => setEditLead(null)}>
                <X className="h-4 w-4 text-slate-500" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[10.5px] font-bold text-slate-600">Full Name</label>
                <input
                  required
                  value={editName}
                  placeholder="Enter full name"
                  onChange={(e) => setEditName(e.target.value)}
                  className="h-9 w-full rounded-xl border border-slate-200 px-3"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10.5px] font-bold text-slate-600">Phone</label>
                <input
                  required
                  value={editPhone}
                  placeholder="Enter phone number"
                  onChange={(e) => setEditPhone(e.target.value)}
                  className="h-9 w-full rounded-xl border border-slate-200 px-3"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10.5px] font-bold text-slate-600">WhatsApp Number</label>
                <input
                  value={editWhatsapp}
                  onChange={(e) => setEditWhatsapp(e.target.value.replace(/\D/g, ''))}
                  placeholder="Optional digits"
                  className="h-9 w-full rounded-xl border border-slate-200 px-3"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10.5px] font-bold text-slate-600">Email</label>
                <input
                  type="email"
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  placeholder="Optional"
                  className="h-9 w-full rounded-xl border border-slate-200 px-3"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10.5px] font-bold text-slate-600">Profession</label>
                <ProfessionSelect
                  value={editProfession}
                  onChange={setEditProfession}
                  className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10.5px] font-bold text-slate-600">Nationality</label>
                <SearchableNationalitySelect
                  value={editNationality}
                  onChange={setEditNationality}
                />
              </div>
              <div>
                <label className="mb-1 block text-[10.5px] font-bold text-slate-600">Follow-up Date</label>
                <input
                  type="date"
                  value={editFollowUp}
                  onChange={(e) => setEditFollowUp(e.target.value)}
                  className="h-9 w-full rounded-xl border border-slate-200 px-3"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10.5px] font-bold text-slate-600">Lead Source</label>
                <select
                  value={editSource}
                  onChange={(e) => setEditSource(e.target.value)}
                  className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3"
                >
                  {PRESET_SOURCES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                  <option value="__CUSTOM__">+ Custom Source...</option>
                </select>
                {editSource === '__CUSTOM__' && (
                  <input
                    required
                    value={editCustomSource}
                    onChange={(e) => setEditCustomSource(e.target.value)}
                    placeholder="Type custom source..."
                    className="mt-1.5 h-8 w-full rounded-xl border border-[#E2136E] px-2.5"
                  />
                )}
              </div>
              <div>
                <label className="mb-1 block text-[10.5px] font-bold text-slate-600">Service Interest</label>
                <select
                  value={editService}
                  onChange={(e) => setEditService(e.target.value)}
                  className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3"
                >
                  {serviceOptions.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                  <option value="__CUSTOM__">+ Custom Service...</option>
                </select>
                {editService === '__CUSTOM__' && (
                  <input
                    required
                    value={editCustomService}
                    onChange={(e) => setEditCustomService(e.target.value)}
                    placeholder="Type custom service..."
                    className="mt-1.5 h-8 w-full rounded-xl border border-[#E2136E] px-2.5"
                  />
                )}
              </div>
              <div>
                <label className="mb-1 block text-[10.5px] font-bold text-slate-600">Stage</label>
                <select
                  value={editLead.customerId ? 'WON' : editStage}
                  disabled={Boolean(editLead.customerId)}
                  onChange={(e) => setEditStage(e.target.value)}
                  className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3 disabled:bg-slate-100 disabled:text-slate-500"
                >
                  {PRESET_STAGES.map((s) => (
                    <option key={s} value={s}>{formatLeadStageLabel(s)}</option>
                  ))}
                  <option value="__CUSTOM__">+ Custom Stage...</option>
                </select>
                {!editLead.customerId && editStage === '__CUSTOM__' && (
                  <input
                    required
                    value={editCustomStage}
                    onChange={(e) => setEditCustomStage(e.target.value)}
                    placeholder="Type custom stage..."
                    className="mt-1.5 h-8 w-full rounded-xl border border-[#E2136E] px-2.5"
                  />
                )}
              </div>
              <div>
                <label className="mb-1 block text-[10.5px] font-bold text-slate-600">Notes / Lost Reason</label>
                <input
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder="Optional notes..."
                  className="h-9 w-full rounded-xl border border-slate-200 px-3"
                />
              </div>
            </div>

            {leadError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-semibold text-rose-700">
                {leadError}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditLead(null)}
                className="h-9 rounded-xl border border-slate-200 px-4 font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="h-9 rounded-xl bg-[#E2136E] px-5 font-bold text-white hover:bg-[#c8105f] disabled:opacity-50"
              >
                {savingEdit ? 'Saving...' : 'Save Lead Changes'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
