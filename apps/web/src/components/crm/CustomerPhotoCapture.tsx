'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, RefreshCw, Trash2, Upload, User, X } from 'lucide-react';
import {
  attachStreamToVideo,
  type CameraFacingMode,
  getCameraErrorMessage,
  openCameraStream,
  stopMediaStream,
  waitMs,
} from '@/lib/camera-utils';

export function CustomerPhotoCapture({
  currentPhotoUrl,
  onPhotoChange,
  canEdit = true,
  size = 'md',
}: {
  currentPhotoUrl?: string | null;
  onPhotoChange: (dataUrl: string | null) => void;
  canEdit?: boolean;
  size?: 'sm' | 'md' | 'lg';
}) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(
    currentPhotoUrl ?? null,
  );
  const [cameraOpen, setCameraOpen] = useState(false);
  const [facingMode, setFacingMode] = useState<CameraFacingMode>('user');
  const [starting, setStarting] = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [imgError, setImgError] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const nativeCameraInputRef = useRef<HTMLInputElement | null>(null);
  const reqIdRef = useRef(0);

  useEffect(() => {
    setImgError(false);
    if (!currentPhotoUrl) {
      setPreviewUrl(null);
      return;
    }
    if (currentPhotoUrl.startsWith('data:') || currentPhotoUrl.startsWith('blob:')) {
      setPreviewUrl(currentPhotoUrl);
      return;
    }
    let active = true;
    let objectUrl: string | null = null;
    fetch(currentPhotoUrl, { credentials: 'include' })
      .then((res) => (res.ok ? res.blob() : null))
      .then((blob) => {
        if (!active) return;
        if (blob) {
          objectUrl = URL.createObjectURL(blob);
          setPreviewUrl(objectUrl);
        } else {
          setPreviewUrl(null);
        }
      })
      .catch(() => {
        if (active) setPreviewUrl(null);
      });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [currentPhotoUrl]);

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
        const stream = await openCameraStream(mode, { width: 640, height: 640 });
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

  // Safely attach stream after <video> mounts on iOS Safari & Android Chrome
  useEffect(() => {
    if (!cameraOpen) return;
    void launchStream(facingMode, reqIdRef.current > 0);
    return () => {
      reqIdRef.current++;
      stopMediaStream(streamRef.current, videoRef.current);
      streamRef.current = null;
    };
  }, [cameraOpen, facingMode, launchStream]);

  const cropSquareToDataUrl = (
    source: HTMLVideoElement | HTMLImageElement,
    srcW: number,
    srcH: number,
    mirror = false,
  ) => {
    const side = Math.min(srcW, srcH);
    const sx = (srcW - side) / 2;
    const sy = (srcH - side) / 2;
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    if (mirror) {
      ctx.translate(512, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(source, sx, sy, side, side, 0, 0, 512, 512);
    return canvas.toDataURL('image/jpeg', 0.9);
  };

  const captureFromCamera = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;
    const dataUrl = cropSquareToDataUrl(
      video,
      video.videoWidth,
      video.videoHeight,
      facingMode === 'user',
    );
    if (dataUrl) {
      setPreviewUrl(dataUrl);
      setImgError(false);
      onPhotoChange(dataUrl);
    }
    stopCamera();
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!/^image\/(jpeg|jpg|png|webp)$/i.test(file.type)) {
      setCameraError('Please select a JPEG, PNG, or WEBP image.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setCameraError('Image must be 5 MB or smaller.');
      return;
    }
    setCameraError(null);
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const dataUrl = cropSquareToDataUrl(img, img.width, img.height, false);
        if (dataUrl) {
          setPreviewUrl(dataUrl);
          setImgError(false);
          onPhotoChange(dataUrl);
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const dim =
    size === 'lg' ? 'h-28 w-28' : size === 'sm' ? 'h-16 w-16' : 'h-24 w-24';

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-4">
        <div
          className={`${dim} relative shrink-0 overflow-hidden rounded-full border-2 border-[#E2136E]/25 bg-slate-100 shadow-sm`}
        >
          {previewUrl && !imgError ? (
            <img
              src={previewUrl}
              alt="Customer"
              crossOrigin={previewUrl.startsWith('data:') ? undefined : 'use-credentials'}
              onError={() => setImgError(true)}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-slate-400">
              <User className="h-8 w-8" />
            </div>
          )}
        </div>

        {canEdit && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setCameraError(null);
                setCameraOpen(true);
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#E2136E] px-3 text-xs font-semibold text-white hover:bg-[#c8105f]"
            >
              <Camera className="h-3.5 w-3.5" />
              {previewUrl ? 'Retake Photo' : 'Capture Camera'}
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Upload className="h-3.5 w-3.5" />
              {previewUrl ? 'Replace Upload' : 'Upload Photo'}
            </button>
            {previewUrl && (
              <button
                type="button"
                onClick={() => {
                  setPreviewUrl(null);
                  onPhotoChange(null);
                }}
                className="inline-flex h-9 items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 text-xs font-semibold text-rose-700 hover:bg-rose-100"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear
              </button>
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleFileUpload}
              className="hidden"
            />
            <input
              ref={nativeCameraInputRef}
              type="file"
              accept="image/*"
              capture="user"
              onChange={handleFileUpload}
              className="hidden"
            />
          </div>
        )}
      </div>

      {cameraError && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs text-amber-800">
          <span>{cameraError}</span>
          {canEdit && (
            <button
              type="button"
              onClick={() => nativeCameraInputRef.current?.click()}
              className="inline-flex items-center gap-1 rounded-md bg-amber-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-700"
            >
              <Camera className="h-3 w-3" />
              Open Device Camera
            </button>
          )}
        </div>
      )}

      {cameraOpen && (
        <div className="rounded-2xl border border-slate-200 bg-slate-900 p-4 text-white">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold">
              Center face inside the circular frame
            </span>
            <button
              type="button"
              aria-label="Close camera"
              onClick={stopCamera}
              className="rounded-lg p-1 text-slate-300 hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="relative mx-auto h-56 w-56 overflow-hidden rounded-full border-4 border-[#E2136E] bg-black">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              onLoadedMetadata={() => setVideoReady(true)}
              className={`h-full w-full object-cover ${
                facingMode === 'user' ? '-scale-x-100' : ''
              }`}
            />
            {(starting || !videoReady) && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/70 text-[11px] font-semibold text-slate-200">
                Opening camera...
              </div>
            )}
          </div>
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            <button
              type="button"
              disabled={starting}
              onClick={() =>
                setFacingMode((m) => (m === 'user' ? 'environment' : 'user'))
              }
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-white/20 px-3.5 text-xs font-semibold text-white hover:bg-white/10 disabled:opacity-40"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              {facingMode === 'user' ? 'Back Camera' : 'Front Camera'}
            </button>
            <button
              type="button"
              disabled={starting || !videoReady}
              onClick={captureFromCamera}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#E2136E] px-4 text-xs font-semibold text-white hover:bg-[#c8105f] disabled:opacity-40"
            >
              <Camera className="h-3.5 w-3.5" />
              Capture Photo
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
