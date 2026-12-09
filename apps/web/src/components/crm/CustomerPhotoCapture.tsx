'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Camera, RefreshCw, Trash2, Upload, User, X } from 'lucide-react';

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
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [imgError, setImgError] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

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

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
  };

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const startCamera = async () => {
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera API is not supported in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 640 } },
      });
      streamRef.current = stream;
      setCameraOpen(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      }, 60);
    } catch {
      setCameraError(
        'Could not access camera. Please allow camera permission or upload an image file.',
      );
    }
  };

  const cropSquareToDataUrl = (
    source: HTMLVideoElement | HTMLImageElement,
    srcW: number,
    srcH: number,
  ) => {
    const side = Math.min(srcW, srcH);
    const sx = (srcW - side) / 2;
    const sy = (srcH - side) / 2;
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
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
        const dataUrl = cropSquareToDataUrl(img, img.width, img.height);
        if (dataUrl) {
          setPreviewUrl(dataUrl);
          setImgError(false);
          onPhotoChange(dataUrl);
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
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
              onClick={startCamera}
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
          </div>
        )}
      </div>

      {cameraError && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs text-amber-800">
          {cameraError}
        </p>
      )}

      {cameraOpen && (
        <div className="rounded-2xl border border-slate-200 bg-slate-900 p-4 text-white">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold">
              Center face inside the circular frame
            </span>
            <button
              type="button"
              onClick={stopCamera}
              className="rounded-lg p-1 text-slate-300 hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="relative mx-auto h-56 w-56 overflow-hidden rounded-full border-4 border-[#E2136E]">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="h-full w-full object-cover"
            />
          </div>
          <div className="mt-3 flex justify-center gap-2">
            <button
              type="button"
              onClick={captureFromCamera}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#E2136E] px-4 text-xs font-semibold text-white hover:bg-[#c8105f]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Capture Circular Photo
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
