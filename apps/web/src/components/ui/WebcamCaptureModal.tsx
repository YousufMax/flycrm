'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, Check, RefreshCw, RotateCcw, X } from 'lucide-react';

interface WebcamCaptureModalProps {
  title: string;
  onCapture: (dataUrl: string) => void;
  onClose: () => void;
}

export function WebcamCaptureModal({
  title,
  onCapture,
  onClose,
}: WebcamCaptureModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [snapshot, setSnapshot] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(true);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const startCamera = useCallback(
    async (mode: 'environment' | 'user') => {
      stopStream();
      setStarting(true);
      setError(null);
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setError('Camera is not supported in this browser. Please use Upload File.');
        setStarting(false);
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: mode }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
      } catch {
        // Fallback: try any available camera without facingMode constraint
        try {
          const fallbackStream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
          streamRef.current = fallbackStream;
          if (videoRef.current) {
            videoRef.current.srcObject = fallbackStream;
            await videoRef.current.play().catch(() => {});
          }
        } catch (err) {
          const msg =
            err instanceof Error && err.name === 'NotAllowedError'
              ? 'Camera permission denied. Allow camera access in your browser address bar, then try again.'
              : 'No camera found or camera is in use by another app. You can use Upload File instead.';
          setError(msg);
        }
      } finally {
        setStarting(false);
      }
    },
    [stopStream],
  );

  useEffect(() => {
    if (!snapshot) {
      void startCamera(facingMode);
    }
    return () => {
      stopStream();
    };
  }, [facingMode, snapshot, startCamera, stopStream]);

  const handleCapture = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !video.videoWidth || !video.videoHeight) return;
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
    stopStream();
    setSnapshot(dataUrl);
  };

  const handleConfirm = () => {
    if (!snapshot) return;
    stopStream();
    onCapture(snapshot);
    onClose();
  };

  const handleClose = () => {
    stopStream();
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs"
      onClick={handleClose}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-3xl border border-slate-700/60 bg-slate-900 text-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
          <div className="flex items-center gap-2 text-sm font-bold">
            <Camera className="h-4 w-4 text-[#E2136E]" />
            <span>{title}</span>
          </div>
          <button
            type="button"
            aria-label="Close camera"
            onClick={handleClose}
            className="rounded-full p-1.5 text-slate-300 transition hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="relative flex aspect-video items-center justify-center bg-black">
          {error ? (
            <div className="max-w-sm px-6 text-center text-xs leading-relaxed text-rose-200">
              {error}
            </div>
          ) : snapshot ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={snapshot}
              alt="Captured preview"
              className="h-full w-full object-contain"
            />
          ) : (
            <>
              <video
                ref={videoRef}
                playsInline
                muted
                autoPlay
                className="h-full w-full object-cover"
              />
              {starting && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/60 text-xs font-semibold text-slate-200">
                  Opening camera...
                </div>
              )}
            </>
          )}
          <canvas ref={canvasRef} className="hidden" />
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-white/10 px-5 py-4">
          {snapshot ? (
            <>
              <button
                type="button"
                onClick={() => setSnapshot(null)}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-white/20 px-4 text-xs font-semibold text-white transition hover:bg-white/10"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Retake
              </button>
              <button
                type="button"
                onClick={handleConfirm}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-emerald-600 px-5 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-500"
              >
                <Check className="h-4 w-4" />
                Use Photo
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() =>
                  setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))
                }
                disabled={Boolean(error) || starting}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-white/20 px-3.5 text-xs font-semibold text-white transition hover:bg-white/10 disabled:opacity-40"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Switch
              </button>
              <button
                type="button"
                onClick={handleCapture}
                disabled={Boolean(error) || starting}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#E2136E] px-6 text-xs font-bold text-white shadow-sm transition hover:bg-[#c8105f] disabled:opacity-40"
              >
                <Camera className="h-4 w-4" />
                Capture Photo
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
