'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, CheckCircle2, RefreshCw, Upload, X } from 'lucide-react';
import {
  attachStreamToVideo,
  type CameraFacingMode,
  getCameraErrorMessage,
  openCameraStream,
  stopMediaStream,
  waitMs,
} from '@/lib/camera-utils';

export interface SmartMediaValue {
  previewUrl: string | null;
  fileName: string | null;
  file?: File | null;
}

interface SmartMediaUploadProps {
  label: string;
  specText: string;
  accept?: string;
  captureMode?: CameraFacingMode;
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
  const nativeCameraInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const reqIdRef = useRef(0);

  const [internalPreviewUrl, setInternalPreviewUrl] = useState<string | null>(null);
  const [internalFileName, setInternalFileName] = useState<string | null>(null);
  const previewUrl = value !== undefined ? value.previewUrl : internalPreviewUrl;
  const fileName = value !== undefined ? value.fileName : internalFileName;

  const [cameraOpen, setCameraOpen] = useState(false);
  const [facingMode, setFacingMode] = useState<CameraFacingMode>(captureMode);
  const [starting, setStarting] = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  const stopCamera = useCallback(() => {
    reqIdRef.current++;
    stopMediaStream(streamRef.current, videoRef.current);
    streamRef.current = null;
    setVideoReady(false);
    setStarting(false);
    setCameraOpen(false);
  }, []);

  const launchStream = useCallback(
    async (mode: CameraFacingMode, withDelay = false) => {
      const reqId = ++reqIdRef.current;
      stopMediaStream(streamRef.current, videoRef.current);
      streamRef.current = null;
      setVideoReady(false);
      setStarting(true);
      setCameraError(null);

      if (withDelay) {
        await waitMs(220);
      }
      if (reqId !== reqIdRef.current) return;

      try {
        const stream = await openCameraStream(mode, { width: 1280, height: 720 });
        if (reqId !== reqIdRef.current) {
          stopMediaStream(stream);
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          await attachStreamToVideo(videoRef.current, stream);
        }
      } catch (err) {
        if (reqId !== reqIdRef.current) return;
        // Never call programmatic input.click() after await (blocked by iOS Safari)
        setCameraError(getCameraErrorMessage(err));
        setCameraOpen(false);
      } finally {
        if (reqId === reqIdRef.current) {
          setStarting(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    if (!cameraOpen) return;
    void launchStream(facingMode, reqIdRef.current > 0);
    return () => {
      reqIdRef.current++;
      stopMediaStream(streamRef.current, videoRef.current);
      streamRef.current = null;
    };
  }, [cameraOpen, facingMode, launchStream]);

  const handleFile = (file?: File) => {
    if (!file) return;
    const nextUrl = file.type.startsWith('image/') ? URL.createObjectURL(file) : null;
    setInternalFileName(file.name);
    setInternalPreviewUrl(nextUrl);
    onFileChange?.({ previewUrl: nextUrl, fileName: file.name, file });
  };

  const capturePhoto = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (facingMode === 'user') {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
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
            onClick={() => {
              setCameraError(null);
              setFacingMode(captureMode);
              setCameraOpen(true);
            }}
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
        ref={nativeCameraInputRef}
        type="file"
        accept="image/*"
        capture={facingMode}
        className="hidden"
        onChange={(e) => handleFile(e.target.files?.[0])}
      />
      {cameraError && (
        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs text-amber-800">
          <span>{cameraError}</span>
          <button
            type="button"
            onClick={() => nativeCameraInputRef.current?.click()}
            className="inline-flex items-center gap-1 rounded-md bg-amber-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-700"
          >
            <Camera className="h-3 w-3" />
            Open Device Camera
          </button>
        </div>
      )}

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
            <div className="relative bg-black">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                onLoadedMetadata={() => setVideoReady(true)}
                className={`h-72 w-full object-cover ${
                  facingMode === 'user' ? '-scale-x-100' : ''
                }`}
              />
              {(starting || !videoReady) && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/70 text-xs font-semibold text-white">
                  Opening {facingMode === 'user' ? 'front' : 'back'} camera...
                </div>
              )}
            </div>
            <div className="flex items-center justify-between gap-2 border-t border-slate-200 px-4 py-3">
              <button
                type="button"
                disabled={starting}
                onClick={() =>
                  setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                {facingMode === 'environment' ? 'Front' : 'Back'}
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={stopCamera}
                  className="rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={starting || !videoReady}
                  onClick={capturePhoto}
                  className="btn-zoom inline-flex items-center gap-1.5 rounded-lg bg-[#E2136E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#c81061] disabled:opacity-40"
                >
                  <Camera className="h-3.5 w-3.5" />
                  Capture
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
