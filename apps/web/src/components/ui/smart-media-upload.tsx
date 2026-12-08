'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Camera, CheckCircle2, Upload, X } from 'lucide-react';

export interface SmartMediaValue {
  previewUrl: string | null;
  fileName: string | null;
  file?: File | null;
}

interface SmartMediaUploadProps {
  label: string;
  specText: string;
  accept?: string;
  captureMode?: 'user' | 'environment';
  compact?: boolean;
  value?: SmartMediaValue;
  onFileChange?: (next: SmartMediaValue) => void;
}

export function SmartMediaUpload({
  label,
  specText,
  accept = 'image/jpeg,image/png,image/webp',
  captureMode = 'environment',
  compact = false,
  value,
  onFileChange,
}: SmartMediaUploadProps) {
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const fallbackCameraInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [internalPreviewUrl, setInternalPreviewUrl] = useState<string | null>(null);
  const [internalFileName, setInternalFileName] = useState<string | null>(null);
  const previewUrl = value !== undefined ? value.previewUrl : internalPreviewUrl;
  const fileName = value !== undefined ? value.fileName : internalFileName;
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
  };

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

  const handleFile = (file?: File) => {
    if (!file) return;
    const nextUrl = file.type.startsWith('image/') ? URL.createObjectURL(file) : null;
    setInternalFileName(file.name);
    setInternalPreviewUrl(nextUrl);
    onFileChange?.({ previewUrl: nextUrl, fileName: file.name, file });
  };

  const openCamera = async () => {
    setCameraError(null);
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      fallbackCameraInputRef.current?.click();
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: captureMode } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraOpen(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      });
    } catch {
      setCameraError(
        'Camera permission denied or no webcam detected. Use Upload instead.',
      );
      fallbackCameraInputRef.current?.click();
    }
  };

  const capturePhoto = () => {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const capturedFile = new File(
          [blob],
          `${label.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_${Date.now()}.jpg`,
          { type: 'image/jpeg' },
        );
        handleFile(capturedFile);
        stopCamera();
      },
      'image/jpeg',
      0.92,
    );
  };

  const clearFile = () => {
    setInternalPreviewUrl(null);
    setInternalFileName(null);
    onFileChange?.({ previewUrl: null, fileName: null, file: null });
    if (uploadInputRef.current) uploadInputRef.current.value = '';
    if (fallbackCameraInputRef.current) fallbackCameraInputRef.current.value = '';
  };

  return (
    <div
      className={`rounded-2xl border border-slate-200 bg-slate-50/70 transition-colors hover:border-[#E2136E]/40 ${
        compact ? 'p-3' : 'p-4'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-xs font-semibold text-slate-800">{label}</div>
          <div className="mt-0.5 text-[11px] text-slate-500">{specText}</div>
        </div>
        {fileName && (
          <button
            type="button"
            onClick={clearFile}
            aria-label={`Remove ${label}`}
            className="rounded-full p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {cameraError && (
        <p className="mt-2 text-[11px] text-rose-600">{cameraError}</p>
      )}

      {previewUrl ? (
        <div className="mt-3 flex items-center gap-3 rounded-xl border border-emerald-200 bg-white p-2">
          <img
            src={previewUrl}
            alt={label}
            className="h-14 w-14 rounded-lg object-cover ring-1 ring-slate-200"
          />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              Verified Preview
            </div>
            <div className="truncate text-[11px] text-slate-500">{fileName}</div>
          </div>
        </div>
      ) : (
        <div className="mt-3 flex gap-2">
          <button
            type="button"
            onClick={() => uploadInputRef.current?.click()}
            className="btn-zoom inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-[11px] font-semibold text-slate-700 hover:border-[#E2136E] hover:text-[#E2136E]"
          >
            <Upload className="h-3.5 w-3.5" />
            Upload
          </button>
          <button
            type="button"
            onClick={openCamera}
            className="btn-zoom inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#E2136E]/10 px-2.5 py-2 text-[11px] font-semibold text-[#E2136E] hover:bg-[#E2136E]/20"
          >
            <Camera className="h-3.5 w-3.5" />
            Camera
          </button>
        </div>
      )}

      <input
        ref={uploadInputRef}
        type="file"
        accept={accept}
        className="hidden"
        onChange={(e) => handleFile(e.target.files?.[0])}
      />
      <input
        ref={fallbackCameraInputRef}
        type="file"
        accept="image/*"
        capture={captureMode}
        className="hidden"
        onChange={(e) => handleFile(e.target.files?.[0])}
      />

      {cameraOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <span className="text-sm font-bold text-slate-900">
                Camera Capture — {label}
              </span>
              <button
                type="button"
                onClick={stopCamera}
                aria-label="Close camera"
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="bg-black">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="h-72 w-full object-cover"
              />
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-200 px-4 py-3">
              <button
                type="button"
                onClick={stopCamera}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={capturePhoto}
                className="btn-zoom inline-flex items-center gap-1.5 rounded-lg bg-[#E2136E] px-5 py-2 text-xs font-semibold text-white hover:bg-[#c81061]"
              >
                <Camera className="h-3.5 w-3.5" />
                Capture Photo
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
