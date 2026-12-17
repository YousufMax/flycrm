'use client';

import React, { useState } from 'react';
import { Check, Eye, FileText, FileUp, Image as ImageIcon, Plus, X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export interface ChecklistDocDef {
  id: string;
  name: string;
  sectionName?: string;
  accept?: string;
  formatLabel?: string;
  isRequired?: boolean;
  maxSizeMb?: number;
}

export interface UploadedDocItem {
  docName: string;
  fileName: string;
  dataUrl: string;
  sizeLabel?: string;
  maxSizeMb?: number;
}

export interface CustomDocItem {
  id: string;
  docName: string;
  format: string;
  maxMb: number;
  fileName: string;
  dataUrl: string;
}

export const CORE_VISA_DOCS: ChecklistDocDef[] = [
  {
    id: 'prev-passport',
    name: 'Previous Passport (JPG)',
    accept: '.jpg,.jpeg,image/jpeg',
    formatLabel: 'JPG only • Max 2 MB',
    isRequired: false,
    maxSizeMb: 2,
  },
  {
    id: 'new-passport',
    name: 'New Passport (Digital Image)',
    accept: '.jpg,.jpeg,.png,image/jpeg,image/png',
    formatLabel: 'Digital Image (JPG/PNG) • Optional • Max 2 MB',
    isRequired: false,
    maxSizeMb: 2,
  },
  {
    id: 'hotel-booking',
    name: 'Hotel Booking',
    accept: '.pdf,.jpg,.jpeg,.png',
    formatLabel: 'PDF / JPG / PNG • Max 2 MB',
    isRequired: true,
    maxSizeMb: 2,
  },
  {
    id: 'air-ticket',
    name: 'Air Ticket',
    accept: '.pdf,.jpg,.jpeg,.png',
    formatLabel: 'PDF / JPG / PNG • Max 2 MB',
    isRequired: true,
    maxSizeMb: 2,
  },
  {
    id: 'bank-statement',
    name: 'Bank Statement',
    accept: '.pdf,.jpg,.jpeg,.png',
    formatLabel: 'PDF / JPG / PNG • Max 2 MB',
    isRequired: true,
    maxSizeMb: 2,
  },
  {
    id: 'business-docs',
    name: 'Business Documents',
    accept: '.pdf,.jpg,.jpeg,.png',
    formatLabel: 'PDF / JPG / PNG • Max 2 MB',
    isRequired: false,
    maxSizeMb: 2,
  },
];

const FORMAT_ACCEPT: Record<string, string> = {
  JPG: '.jpg,.jpeg,image/jpeg',
  PNG: '.png,image/png',
  PDF: '.pdf,application/pdf',
  ALL: '.pdf,.jpg,.jpeg,.png',
};

export function DocumentChecklistGrid({
  countryLabel,
  docsList,
  uploadedMap,
  onUploadDoc,
  onRemoveDoc,
  customDocs,
  onAddCustomDoc,
  onRemoveCustomDoc,
  onError,
}: {
  countryLabel: string;
  docsList: ChecklistDocDef[];
  uploadedMap: Record<string, UploadedDocItem>;
  onUploadDoc: (docName: string, item: UploadedDocItem) => void;
  onRemoveDoc?: (docName: string) => void;
  customDocs: CustomDocItem[];
  onAddCustomDoc: (item: CustomDocItem) => void;
  onRemoveCustomDoc: (id: string) => void;
  onError: (msg: string) => void;
}) {
  const [customName, setCustomName] = useState('');
  const [customMaxMb, setCustomMaxMb] = useState<number>(2);
  const [customFormat, setCustomFormat] = useState<'JPG' | 'PNG' | 'PDF' | 'ALL'>('ALL');
  const [previewDoc, setPreviewDoc] = useState<{ name: string; dataUrl: string } | null>(null);

  const handleFilePick = (
    file: File | undefined,
    maxMb: number,
    formatRule: string,
    onDone: (dataUrl: string, fileName: string, sizeLabel: string) => void,
  ) => {
    if (!file) return;
    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    if (formatRule === 'JPG' && !['jpg', 'jpeg'].includes(ext)) {
      onError(`"${file.name}" must be a JPG/JPEG image.`);
      return;
    }
    if (formatRule === 'PNG' && ext !== 'png') {
      onError(`"${file.name}" must be a PNG image.`);
      return;
    }
    if (formatRule === 'PDF' && ext !== 'pdf') {
      onError(`"${file.name}" must be a PDF file.`);
      return;
    }
    if (file.size > maxMb * 1024 * 1024) {
      onError(`"${file.name}" exceeds the ${maxMb} MB limit.`);
      return;
    }
    onError('');
    const sizeLabel =
      file.size >= 1024 * 1024
        ? `${(file.size / (1024 * 1024)).toFixed(2)} MB`
        : `${Math.max(1, Math.round(file.size / 1024))} KB`;
    const reader = new FileReader();
    reader.onload = () => onDone(String(reader.result), file.name, sizeLabel);
    reader.readAsDataURL(file);
  };

  const uploadedCount = Object.keys(uploadedMap).length;

  return (
    <div className="mt-5 space-y-5 border-t border-slate-200/80 pt-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-bold tracking-tight text-slate-900">
          Documents — {countryLabel}
        </h4>
        <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
          {uploadedCount} / {docsList.length} Uploaded
        </span>
      </div>

      {/* Grouped or Flat Apple-Style Document Cards */}
      {(() => {
        const groups = docsList.reduce<Record<string, ChecklistDocDef[]>>((acc, d) => {
          const sec = d.sectionName || 'Document Checklist';
          if (!acc[sec]) acc[sec] = [];
          acc[sec].push(d);
          return acc;
        }, {});
        const entries = Object.entries(groups);
        const showHeaders = entries.length > 1 || (entries.length === 1 && entries[0][0] !== 'Document Checklist');

        const renderDocCard = (doc: ChecklistDocDef) => {
          const uploaded = uploadedMap[doc.name];
          const maxMb = doc.maxSizeMb ?? 2;
          const isImg = doc.name.toLowerCase().includes('jpg') || doc.name.toLowerCase().includes('image');
          return (
            <div
              key={doc.id}
              className={`group relative flex flex-col justify-between rounded-2xl border p-4 transition-all ${
                uploaded
                  ? 'border-emerald-300 bg-emerald-50/50 shadow-xs'
                  : 'border-slate-200/90 bg-white hover:border-[#E2136E]/50 hover:shadow-sm'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <div
                    className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                      uploaded
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-slate-100 text-slate-600 group-hover:bg-pink-50 group-hover:text-[#E2136E]'
                    }`}
                  >
                    {uploaded ? (
                      <Check className="h-4 w-4" />
                    ) : isImg ? (
                      <ImageIcon className="h-4 w-4" />
                    ) : (
                      <FileText className="h-4 w-4" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 leading-snug">
                      {doc.name}{' '}
                      {doc.isRequired && <span className="text-[#E2136E]">*</span>}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500">
                      {doc.formatLabel ?? `JPG / PNG / PDF • Max ${maxMb} MB`}
                    </div>
                  </div>
                </div>

                {uploaded && (
                  <div className="flex items-center gap-1">
                    {uploaded.dataUrl.startsWith('data:image/') && (
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewDoc({ name: doc.name, dataUrl: uploaded.dataUrl })
                        }
                        className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 hover:text-[#E2136E]"
                        title="Preview image"
                      >
                        <Eye className="h-3.5 w-3.5" />
                      </button>
                    )}
                    {onRemoveDoc && (
                      <button
                        type="button"
                        onClick={() => onRemoveDoc(doc.name)}
                        className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        title="Remove file"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                )}
              </div>

              {uploaded && uploaded.dataUrl.startsWith('data:image/') && (
                <button
                  type="button"
                  onClick={() =>
                    setPreviewDoc({ name: doc.name, dataUrl: uploaded.dataUrl })
                  }
                  className="mt-3 overflow-hidden rounded-xl border border-emerald-200 bg-white"
                >
                  <img
                    src={uploaded.dataUrl}
                    alt={doc.name}
                    className="h-24 w-full object-cover transition hover:scale-105"
                  />
                </button>
              )}

              <label className="mt-3.5 flex cursor-pointer items-center justify-between rounded-xl border border-slate-200/80 bg-slate-50/80 px-3 py-2 text-[11px] font-semibold text-slate-700 transition hover:border-[#E2136E]/40 hover:bg-white">
                <span className="truncate">
                  {uploaded ? (
                    <span className="text-emerald-700">
                      ✓ {uploaded.fileName} {uploaded.sizeLabel ? `(${uploaded.sizeLabel})` : ''}
                    </span>
                  ) : (
                    'Choose File to Upload'
                  )}
                </span>
                <FileUp className="h-3.5 w-3.5 shrink-0 text-[#E2136E]" />
                <input
                  type="file"
                  accept={doc.accept ?? '.pdf,.jpg,.jpeg,.png'}
                  className="hidden"
                  onChange={(e) => {
                    const rule = doc.name.includes('(JPG)') ? 'JPG' : 'ALL';
                    handleFilePick(
                      e.target.files?.[0],
                      maxMb,
                      rule,
                      (dataUrl, fileName, sizeLabel) =>
                        onUploadDoc(doc.name, {
                          docName: doc.name,
                          fileName,
                          dataUrl,
                          sizeLabel,
                          maxSizeMb: maxMb,
                        }),
                    );
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
          );
        };

        if (!showHeaders) {
          return (
            <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
              {docsList.map(renderDocCard)}
            </div>
          );
        }

        return (
          <div className="space-y-4">
            {entries.map(([sec, docs]) => (
              <div key={sec} className="space-y-2.5">
                <div className="flex items-center justify-between border-b border-slate-100 pb-1.5">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#E2136E]">
                    {sec}
                  </span>
                  <span className="text-[10.5px] font-semibold text-slate-400">
                    {docs.filter((d) => Boolean(uploadedMap[d.name])).length} / {docs.length}
                  </span>
                </div>
                <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                  {docs.map(renderDocCard)}
                </div>
              </div>
            ))}
          </div>
        );
      })()}

      {/* Apple-Level Custom Document Builder */}
      <div className="rounded-2xl border border-slate-200 bg-gradient-to-b from-slate-50/70 to-white p-5 shadow-xs">
        <div className="mb-3 flex items-center gap-2">
          <h5 className="text-xs font-bold text-slate-900">
            Custom Document
          </h5>
        </div>

        <div className="grid gap-3 sm:grid-cols-4">
          <div className="space-y-1 sm:col-span-2">
            <Label className="text-[11px] font-semibold text-slate-600">
              1. Document Name *
            </Label>
            <Input
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
              placeholder="e.g. Police Clearance, Marriage Certificate..."
              className="h-10 bg-white text-xs"
            />
          </div>

          <div className="space-y-1">
            <Label className="text-[11px] font-semibold text-slate-600">
              2. Max Size (MB)
            </Label>
            <select
              value={customMaxMb}
              onChange={(e) => setCustomMaxMb(Number(e.target.value))}
              className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
            >
              <option value={1}>1 MB</option>
              <option value={2}>2 MB</option>
              <option value={5}>5 MB</option>
              <option value={10}>10 MB</option>
              <option value={15}>15 MB</option>
              <option value={20}>20 MB</option>
              <option value={50}>50 MB</option>
            </select>
          </div>

          <div className="space-y-1">
            <Label className="text-[11px] font-semibold text-slate-600">
              3. File Format
            </Label>
            <select
              value={customFormat}
              onChange={(e) =>
                setCustomFormat(e.target.value as 'JPG' | 'PNG' | 'PDF' | 'ALL')
              }
              className="flex h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#E2136E]"
            >
              <option value="JPG">JPG</option>
              <option value="PNG">PNG</option>
              <option value="PDF">PDF</option>
              <option value="ALL">JPG / PNG / PDF</option>
            </select>
          </div>
        </div>

        {/* Upload Button appears cleanly once Document Name is entered */}
        {customName.trim().length > 0 && (
          <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-dashed border-[#E2136E]/50 bg-pink-50/40 px-4 py-3">
            <div className="text-xs text-slate-700">
              Ready to upload <strong className="text-slate-900">{customName.trim()}</strong>{' '}
              <span className="text-slate-500">
                ({customFormat === 'ALL' ? 'JPG/PNG/PDF' : customFormat} • Max {customMaxMb} MB)
              </span>
            </div>
            <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl bg-[#E2136E] px-4 text-xs font-semibold text-white shadow-xs transition hover:bg-[#c8105f]">
              <Plus className="h-3.5 w-3.5" />
              Upload Document
              <input
                type="file"
                accept={FORMAT_ACCEPT[customFormat]}
                className="hidden"
                onChange={(e) => {
                  const title = customName.trim();
                  handleFilePick(
                    e.target.files?.[0],
                    customMaxMb,
                    customFormat,
                    (dataUrl, fileName) => {
                      onAddCustomDoc({
                        id: `${Date.now()}`,
                        docName: title,
                        format: customFormat,
                        maxMb: customMaxMb,
                        fileName,
                        dataUrl,
                      });
                      setCustomName('');
                    },
                  );
                  e.target.value = '';
                }}
              />
            </label>
          </div>
        )}

        {customDocs.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {customDocs.map((cd) => (
              <span
                key={cd.id}
                className="inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-900"
              >
                {cd.dataUrl.startsWith('data:image/') ? (
                  <button
                    type="button"
                    onClick={() =>
                      setPreviewDoc({ name: cd.docName, dataUrl: cd.dataUrl })
                    }
                    className="h-6 w-6 overflow-hidden rounded border border-emerald-300"
                  >
                    <img
                      src={cd.dataUrl}
                      alt={cd.docName}
                      className="h-full w-full object-cover"
                    />
                  </button>
                ) : (
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                )}
                {cd.docName} ({cd.format}, ≤{cd.maxMb}MB): {cd.fileName}
                <button
                  type="button"
                  onClick={() => onRemoveCustomDoc(cd.id)}
                  className="rounded p-0.5 text-rose-600 hover:bg-rose-100"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      {previewDoc && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4"
          onClick={() => setPreviewDoc(null)}
        >
          <div
            className="max-w-lg rounded-2xl bg-white p-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-900">{previewDoc.name}</span>
              <button
                type="button"
                onClick={() => setPreviewDoc(null)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <img
              src={previewDoc.dataUrl}
              alt={previewDoc.name}
              className="max-h-[70vh] w-auto rounded-xl object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
}
