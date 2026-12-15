'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { SlaTimerBadge } from './SlaTimerBadge';
import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  MessageCircle,
  Pencil,
  Phone,
  Plus,
  Search,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

export interface LeadRow {
  id: string;
  source: string;
  fullName: string;
  phone: string;
  email?: string | null;
  serviceInterest: string;
  stage: string;
  followUpAt?: string | null;
  lostReason?: string | null;
  customerId?: string | null;
  createdAt: string;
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
  onNotice,
}: {
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
  onNotice: (msg: string) => void;
}) {
  const router = useRouter();
  const [leads, setLeads] = useState<LeadRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [stageFilter, setStageFilter] = useState('ALL');
  const [showAdd, setShowAdd] = useState(false);

  // Add Lead Form State with Custom Options
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [source, setSource] = useState('Walk-In');
  const [customSource, setCustomSource] = useState('');
  const [service, setService] = useState('Tourist Visa');
  const [customService, setCustomService] = useState('');
  const [stage, setStage] = useState('NEW');
  const [customStage, setCustomStage] = useState('');
  const [followUpAt, setFollowUpAt] = useState('');
  const [saving, setSaving] = useState(false);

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
  const [editEmail, setEditEmail] = useState('');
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
    setEditLead(lead);
    setEditName(lead.fullName);
    setEditPhone(lead.phone);
    setEditEmail(lead.email ?? '');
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
      const resolvedStage =
        editStage === '__CUSTOM__' ? editCustomStage.trim() || 'CUSTOM' : editStage;
      const res = await fetch(`${API_BASE}/operations/leads/${editLead.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          fullName: editName.trim(),
          phone: editPhone.trim(),
          email: editEmail.trim() || null,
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
      await loadLeads();
    } finally {
      setSavingEdit(false);
    }
  };

  const stageCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const s of PRESET_STAGES) map[s] = 0;
    for (const l of leads) {
      const key = (l.stage || 'NEW').toUpperCase();
      map[key] = (map[key] ?? 0) + 1;
    }
    return map;
  }, [leads]);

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

  const filteredLeads = useMemo(() => {
    const q = search.trim().toLowerCase();
    return leads.filter((l) => {
      const matchStage =
        stageFilter === 'ALL' ||
        l.stage.toUpperCase() === stageFilter.toUpperCase();
      const matchQuery =
        !q ||
        l.fullName.toLowerCase().includes(q) ||
        l.phone.toLowerCase().includes(q) ||
        l.source.toLowerCase().includes(q) ||
        l.serviceInterest.toLowerCase().includes(q);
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
    try {
      const res = await fetch(`${API_BASE}/operations/leads`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          fullName: fullName.trim(),
          phone: phone.trim(),
          email: email.trim() || undefined,
          source: resolvedSource,
          serviceInterest: resolvedService,
          stage: resolvedStage,
          followUpAt: followUpAt || undefined,
        }),
      });
      if (res.ok) {
        onNotice(`Lead "${fullName.trim()}" added to pipeline.`);
        setFullName('');
        setPhone('');
        setEmail('');
        setCustomSource('');
        setCustomService('');
        setCustomStage('');
        setFollowUpAt('');
        setShowAdd(false);
        await loadLeads();
      }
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
    const res = await fetch(`${API_BASE}/operations/leads/${lead.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ stage: nextStage }),
    });
    if (res.ok) {
      onNotice(`${lead.fullName} moved to ${nextStage}.`);
      await loadLeads();
    }
  };

  const saveCustomRowStage = async (lead: LeadRow) => {
    if (!customStageRowVal.trim()) return;
    const nextStage = customStageRowVal.trim().toUpperCase();
    setCustomStageRowId(null);
    await changeLeadStage(lead, nextStage);
  };

  const convertToCustomer = async (lead: LeadRow) => {
    await fetch(`${API_BASE}/operations/leads/${lead.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ stage: 'WON' }),
    });
    const params = new URLSearchParams({
      leadName: lead.fullName,
      leadPhone: lead.phone,
      leadEmail: lead.email ?? '',
    });
    router.push(`/crm/new?${params.toString()}`);
  };

  const removeLead = async (lead: LeadRow) => {
    if (!window.confirm(`Delete lead "${lead.fullName}"?`)) return;
    const res = await fetch(`${API_BASE}/operations/leads/${lead.id}`, {
      method: 'DELETE',
      credentials: 'include',
    });
    if (res.ok) {
      onNotice(`Lead "${lead.fullName}" deleted.`);
      await loadLeads();
    }
  };

  return (
    <div className="space-y-4">
      {/* Stage Funnel Pill Strip */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
        <button
          type="button"
          onClick={() => setStageFilter('ALL')}
          className={`rounded-2xl border p-3.5 text-left transition-all ${
            stageFilter === 'ALL'
              ? 'border-[#E2136E] bg-pink-50/70 shadow-sm'
              : 'border-slate-200 bg-white hover:border-slate-300'
          }`}
        >
          <div className="text-[11px] font-semibold text-slate-500">All Leads</div>
          <div className="mt-1 text-2xl font-extrabold tabular-nums text-slate-900">
            {leads.length}
          </div>
        </button>
        {PRESET_STAGES.map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStageFilter(st)}
            className={`rounded-2xl border p-3.5 text-left transition-all ${
              stageFilter === st
                ? 'border-[#E2136E] bg-pink-50/70 shadow-sm'
                : 'border-slate-200 bg-white hover:border-slate-300'
            }`}
          >
            <div className="text-[11px] font-semibold text-slate-500">{st}</div>
            <div className="mt-1 text-2xl font-extrabold tabular-nums text-slate-900">
              {stageCounts[st] ?? 0}
            </div>
          </button>
        ))}
      </div>

      {/* Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="relative min-w-[240px] flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search lead name, phone, source, or service..."
            className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 text-xs outline-none focus:border-[#E2136E] focus:bg-white"
          />
        </div>

        {canCreate && (
          <button
            type="button"
            onClick={() => setShowAdd((v) => !v)}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#E2136E] px-4 text-xs font-semibold text-white shadow-sm hover:bg-[#c8105f]"
          >
            <Plus className="h-3.5 w-3.5" />
            {showAdd ? 'Close Lead Form' : 'Add New Lead / Inquiry'}
          </button>
        )}
      </div>

      {/* Add New Lead Form with Custom Options */}
      {showAdd && (
        <form
          onSubmit={submitNewLead}
          className="space-y-3 rounded-2xl border border-[#E2136E]/25 bg-white p-5 shadow-sm text-xs"
        >
          <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
            New Lead &amp; Inquiry Capture
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block font-semibold text-slate-600">
                Client Name *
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
                Phone / WhatsApp *
              </label>
              <input
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+88017..."
                className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3"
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
                {PRESET_SERVICES.map((s) => (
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
                Pipeline Stage
              </label>
              <select
                value={stage}
                onChange={(e) => setStage(e.target.value)}
                className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 font-medium"
              >
                {PRESET_STAGES.map((s) => (
                  <option key={s} value={s}>
                    {s}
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

      {/* Leads Pipeline Table */}
      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
            <tr>
              <th className="px-4 py-3 font-semibold">Prospect</th>
              <th className="px-4 py-3 font-semibold">Contact</th>
              <th className="px-4 py-3 font-semibold">Source</th>
              <th className="px-4 py-3 font-semibold">Service Interest</th>
              <th className="px-4 py-3 font-semibold">Follow-Up</th>
              <th className="px-4 py-3 font-semibold">Stage</th>
              <th className="px-4 py-3 text-right font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                  Loading leads pipeline...
                </td>
              </tr>
            ) : filteredLeads.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                  No leads found. Click &ldquo;Add New Lead / Inquiry&rdquo; to capture a prospect.
                </td>
              </tr>
            ) : (
              filteredLeads.map((lead) => {
                const digits = lead.phone.replace(/\D/g, '');
                const waUrl = digits
                  ? `https://wa.me/${digits.startsWith('880') ? digits : `880${digits.replace(/^0/, '')}`}`
                  : '#';
                return (
                  <tr key={lead.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="font-bold text-slate-900">{lead.fullName}</div>
                      <div className="text-[10.5px] text-slate-400">
                        Added {new Date(lead.createdAt).toLocaleDateString('en-GB')}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="inline-flex items-center gap-1 font-medium text-slate-800 tabular-nums">
                        <Phone className="h-3 w-3 text-slate-400" />
                        {lead.phone}
                      </div>
                      {lead.email && (
                        <div className="text-[10.5px] text-slate-500">{lead.email}</div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700">
                        {lead.source}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-800">
                      {lead.serviceInterest}
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      <SlaTimerBadge
                        deadlineIso={lead.followUpAt}
                        status={lead.stage}
                        label={lead.fullName}
                        canEdit={canEdit}
                        onSaveDeadline={async (nextIso) => {
                          const res = await fetch(`${API_BASE}/operations/leads/${lead.id}`, {
                            method: 'PATCH',
                            credentials: 'include',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ followUpAt: nextIso }),
                          });
                          if (res.ok) {
                            await loadLeads();
                          }
                        }}
                      />
                    </td>
                    <td className="px-4 py-3">
                      {customStageRowId === lead.id ? (
                        <div className="flex items-center gap-1">
                          <input
                            value={customStageRowVal}
                            onChange={(e) => setCustomStageRowVal(e.target.value)}
                            placeholder="Custom stage..."
                            className="h-7 w-28 rounded-lg border border-[#E2136E] px-2 text-[11px]"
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
                          value={lead.stage}
                          onChange={(e) => changeLeadStage(lead, e.target.value)}
                          className={`h-7 rounded-full border px-2.5 text-[11px] font-bold outline-none ${stageBadgeClass(lead.stage)}`}
                        >
                          {allStages.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                          <option value="__CUSTOM__">+ Custom Stage...</option>
                        </select>
                      ) : (
                        <span
                          className={`inline-block rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${stageBadgeClass(lead.stage)}`}
                        >
                          {lead.stage}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {digits && (
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex h-7 items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
                          >
                            <MessageCircle className="h-3 w-3" />
                            WhatsApp
                          </a>
                        )}
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => openEditLeadModal(lead)}
                            aria-label="Edit lead"
                            className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-700 hover:border-[#E2136E] hover:text-[#E2136E]"
                          >
                            <Pencil className="h-3 w-3" /> Edit
                          </button>
                        )}
                        {canCreate && (
                          <button
                            type="button"
                            onClick={() => convertToCustomer(lead)}
                            className="inline-flex h-7 items-center gap-1 rounded-lg bg-[#E2136E] px-2.5 text-[11px] font-semibold text-white hover:bg-[#c8105f]"
                          >
                            <UserPlus className="h-3 w-3" />
                            Convert
                            <ArrowRight className="h-3 w-3" />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => removeLead(lead)}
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
                <p className="text-[11px] text-slate-500">
                  Update contact details, custom source, service, stage or notes
                </p>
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
                  onChange={(e) => setEditName(e.target.value)}
                  className="h-9 w-full rounded-xl border border-slate-200 px-3"
                />
              </div>
              <div>
                <label className="mb-1 block text-[10.5px] font-bold text-slate-600">Phone</label>
                <input
                  required
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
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
                  value={editStage}
                  onChange={(e) => setEditStage(e.target.value)}
                  className="h-9 w-full rounded-xl border border-slate-200 bg-white px-3"
                >
                  {PRESET_STAGES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                  <option value="__CUSTOM__">+ Custom Stage...</option>
                </select>
                {editStage === '__CUSTOM__' && (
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
