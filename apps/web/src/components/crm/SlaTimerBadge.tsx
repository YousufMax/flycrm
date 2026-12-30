'use client';

import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Clock, Timer, X } from 'lucide-react';

const COMPLETED_STATUSES = new Set([
  'APPROVED',
  'COMPLETED',
  'DELIVERED',
  'WON',
]);

const CLOSED_STATUSES = new Set([
  'CANCELLED',
  'REJECTED',
  'REFUNDED',
  'LOST',
]);

function toLocalDateTimeInput(iso?: string | null): string {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
}

function formatCountdown(diffMs: number): string {
  const absSec = Math.floor(Math.abs(diffMs) / 1000);
  const days = Math.floor(absSec / 86400);
  const hrs = Math.floor((absSec % 86400) / 3600);
  const mins = Math.floor((absSec % 3600) / 60);
  const secs = absSec % 60;
  if (days > 0) return `${days}d ${String(hrs).padStart(2, '0')}h ${String(mins).padStart(2, '0')}m`;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function SlaTimerBadge({
  deadlineIso,
  status,
  label,
  canEdit = true,
  onSaveDeadline,
}: {
  deadlineIso?: string | null;
  status?: string | null;
  label?: string;
  canEdit?: boolean;
  onSaveDeadline: (nextIso: string | null) => Promise<void>;
}) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [open, setOpen] = useState(false);
  const [customVal, setCustomVal] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!deadlineIso) return;
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [deadlineIso]);

  const normalizedStatus = String(status || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '_');
  const isCompleted = COMPLETED_STATUSES.has(normalizedStatus);
  const isClosed = CLOSED_STATUSES.has(normalizedStatus);
  const parsedMs = deadlineIso ? new Date(deadlineIso).getTime() : NaN;
  const targetMs = Number.isFinite(parsedMs) ? parsedMs : null;
  const diffMs = targetMs !== null ? targetMs - nowMs : null;
  const isOverdue = !isCompleted && !isClosed && diffMs !== null && diffMs <= 0;
  const isActive = !isCompleted && !isClosed && diffMs !== null && diffMs > 0;

  const applyPresetHours = async (hours: number) => {
    setSaving(true);
    try {
      const next = new Date(Date.now() + hours * 3600 * 1000).toISOString();
      await onSaveDeadline(next);
      setOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const applyCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customVal) return;
    setSaving(true);
    try {
      await onSaveDeadline(new Date(customVal).toISOString());
      setOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const clearTimer = async () => {
    setSaving(true);
    try {
      await onSaveDeadline(null);
      setOpen(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setCustomVal(toLocalDateTimeInput(deadlineIso));
          setOpen(true);
        }}
        title="Click to set or update completion deadline timer"
        className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-bold transition ${
          isCompleted
            ? 'border border-emerald-200 bg-emerald-50 text-emerald-700'
            : isClosed
              ? 'border border-slate-200 bg-slate-100 text-slate-500'
              : isOverdue
                ? 'border border-rose-300 bg-rose-50 text-rose-700 shadow-xs hover:bg-rose-100'
                : isActive
                  ? 'border border-emerald-300 bg-emerald-50 text-emerald-700 shadow-xs hover:bg-emerald-100'
                  : 'border border-dashed border-slate-300 bg-white text-slate-500 hover:border-[#E2136E] hover:text-[#E2136E]'
        }`}
      >
        {isCompleted ? (
          <>
            <CheckCircle2 className="h-3 w-3 shrink-0" />
            <span>Completed</span>
          </>
        ) : isClosed ? (
          <>
            <Clock className="h-3 w-3 shrink-0" />
            <span>Closed</span>
          </>
        ) : isOverdue ? (
          <>
            <span className="h-2 w-2 animate-ping rounded-full bg-rose-500" />
            <AlertTriangle className="h-3 w-3 shrink-0 text-rose-600" />
            <span className="font-mono tabular-nums">
              Overdue -{formatCountdown(diffMs!)}
            </span>
          </>
        ) : isActive ? (
          <>
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            <Clock className="h-3 w-3 shrink-0 text-emerald-600" />
            <span className="font-mono tabular-nums">
              {formatCountdown(diffMs!)}
            </span>
          </>
        ) : (
          <>
            <Timer className="h-3 w-3 shrink-0" />
            <span>Set Timer</span>
          </>
        )}
      </button>

      {open && canEdit && (
        <div
          onClick={(e) => {
            e.stopPropagation();
            setOpen(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm space-y-4 rounded-2xl border border-slate-200 bg-white p-5 text-left text-xs shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-slate-900">
                  <Timer className="h-4 w-4 text-[#E2136E]" />
                  Set Due Date
                </h3>
                {label && (
                  <p className="mt-0.5 text-[11px] text-slate-500">{label}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <div className="mb-2 text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
                Quick Deadline Presets
              </div>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { label: '+2 Hours', hrs: 2 },
                  { label: '+6 Hours', hrs: 6 },
                  { label: '+1 Day', hrs: 24 },
                  { label: '+2 Days', hrs: 48 },
                  { label: '+3 Days', hrs: 72 },
                  { label: '+7 Days', hrs: 168 },
                ].map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    disabled={saving}
                    onClick={() => applyPresetHours(p.hrs)}
                    className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 font-bold text-slate-700 transition hover:border-[#E2136E] hover:bg-pink-50 hover:text-[#E2136E] disabled:opacity-50"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <form onSubmit={applyCustom} className="space-y-2 border-t border-slate-100 pt-3">
              <label className="block text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
                Custom Date &amp; Time
              </label>
              <div className="flex gap-2">
                <input
                  type="datetime-local"
                  required
                  value={customVal}
                  onChange={(e) => setCustomVal(e.target.value)}
                  className="h-9 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-800 outline-none focus:border-[#E2136E]"
                />
                <button
                  type="submit"
                  disabled={saving || !customVal}
                  className="h-9 rounded-xl bg-[#E2136E] px-3.5 font-bold text-white hover:bg-[#c8105f] disabled:opacity-50"
                >
                  Save
                </button>
              </div>
            </form>

            {deadlineIso && (
              <div className="flex items-center justify-between border-t border-slate-100 pt-3">
                <span className="text-[11px] text-slate-500">
                  Due: {new Date(deadlineIso).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                </span>
                <button
                  type="button"
                  disabled={saving}
                  onClick={clearTimer}
                  className="text-[11px] font-bold text-rose-600 hover:underline"
                >
                  Clear Timer
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
