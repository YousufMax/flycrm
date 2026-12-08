'use client';

import React, { useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { FolderLock, Trash2, RotateCcw, BellRing, CalendarClock } from 'lucide-react';

interface DocItem {
  id: string;
  fileName: string;
  type: string;
  expiresAt?: string;
  isTrashed: boolean;
}

export default function DocumentsPage() {
  const [docs, setDocs] = useState<DocItem[]>([
    { id: 'D-01', fileName: 'passport_nusrat.pdf', type: 'PASSPORT', expiresAt: '2027-04-12', isTrashed: false },
    { id: 'D-02', fileName: 'nid_front_back_emp04.jpg', type: 'NID_RECORD', isTrashed: false },
    { id: 'D-03', fileName: 'offer_letter_signed_2sig.pdf', type: 'OFFER_LETTER', isTrashed: false },
  ]);
  const [notifications, setNotifications] = useState<string[]>([]);

  const moveToTrash = (id: string) => {
    const target = docs.find((d) => d.id === id);
    if (!target) return;
    setDocs((prev) => prev.map((d) => (d.id === id ? { ...d, isTrashed: true } : d)));
    setNotifications((prev) => [
      `Deleted File Alert: "${target.fileName}" moved to Trash File at ${new Date().toLocaleTimeString()}.`,
      ...prev,
    ]);
  };

  const restoreDoc = (id: string) => {
    setDocs((prev) => prev.map((d) => (d.id === id ? { ...d, isTrashed: false } : d)));
  };

  const activeDocs = docs.filter((d) => !d.isTrashed);
  const trashedDocs = docs.filter((d) => d.isTrashed);

  return (
    <AppShell title="Documents & Trash">
      <div className="mb-6">
        <h1 className="flex items-center gap-2 text-2xl font-extrabold tracking-tight text-slate-900">
          <FolderLock className="h-6 w-6 text-[#E2136E]" />
          Document Vault, Expiry Alerts &amp; Trash File
        </h1>
        <p className="text-xs text-slate-500">
          Private S3 pre-signed access, document expiration alerts, Trash File recovery, and deleted-file admin notifications.
        </p>
      </div>

      {notifications.length > 0 && (
        <div className="mb-6 rounded-2xl border border-amber-200 bg-amber-50 p-4">
          <div className="flex items-center gap-2 text-xs font-bold text-amber-800">
            <BellRing className="h-4 w-4" />
            Deleted File Notifications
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
          <h2 className="mb-4 text-sm font-bold text-slate-900">Active Documents</h2>
          <div className="space-y-3">
            {activeDocs.map((d) => (
              <div
                key={d.id}
                className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3"
              >
                <div>
                  <div className="text-xs font-semibold text-slate-900">{d.fileName}</div>
                  <div className="mt-0.5 flex items-center gap-2 text-[11px] text-slate-500">
                    <span>{d.type}</span>
                    {d.expiresAt && (
                      <span className="inline-flex items-center gap-1 text-amber-600">
                        <CalendarClock className="h-3 w-3" />
                        Expires: {d.expiresAt}
                      </span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => moveToTrash(d.id)}
                  className="btn-zoom inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-100"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Trash
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="mb-4 text-sm font-bold text-[#E2136E]">Trash File (Recycle Bin)</h2>
          {trashedDocs.length === 0 ? (
            <p className="text-xs text-slate-400">Trash is empty.</p>
          ) : (
            <div className="space-y-3">
              {trashedDocs.map((d) => (
                <div
                  key={d.id}
                  className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3"
                >
                  <div>
                    <div className="text-xs font-semibold text-slate-700">{d.fileName}</div>
                    <div className="text-[11px] text-slate-500">{d.type}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => restoreDoc(d.id)}
                    className="btn-zoom inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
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
