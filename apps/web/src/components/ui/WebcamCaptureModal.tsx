'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, Check, RefreshCw, RotateCcw, X } from 'lucide-react';
import {
  attachStreamToVideo,
  type CameraFacingMode,
  getCameraErrorMessage,
  openCameraStream,
  stopMediaStream,
  waitMs,
} from '@/lib/camera-utils';

interface WebcamCaptureModalProps {
  title: string;
  initialFacingMode?: CameraFacingMode;
  onCapture: (dataUrl: string) => void;
  onClose: () => void;
}

export function WebcamCaptureModal({
  title,
  initialFacingMode = 'environment',
  onCapture,
  onClose,
}: WebcamCaptureModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const activeRequestRef = useRef(0);

  const [facingMode, setFacingMode] = useState<CameraFacingMode>(initialFacingMode);
  const [snapshot, setSnapshot] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(true);
  const [videoReady, setVideoReady] = useState(false);

  const stopStream = useCallback(() => {
    stopMediaStream(streamRef.current, videoRef.current);
    streamRef.current = null;
    setVideoReady(false);
  }, []);

  const startCamera = useCallback(
    async (mode: CameraFacingMode, needsReleaseDelay = false) => {
      const reqId = ++activeRequestRef.current;
      stopStream();
      setStarting(true);
      setError(null);
      setVideoReady(false);

      if (needsReleaseDelay) {
        await waitMs(220);
      }
      if (reqId !== activeRequestRef.current) return;

      try {
        const stream = await openCameraStream(mode, { width: 1280, height: 720 });
        if (reqId !== activeRequestRef.current) {
          stopMediaStream(stream);
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          await attachStreamToVideo(videoRef.current, stream);
        }
      } catch (err) {
        if (reqId !== activeRequestRef.current) return;
        setError(getCameraErrorMessage(err));
      } finally {
        if (reqId === activeRequestRef.current) {
          setStarting(false);
        }
      }
    },
    [stopStream],
  );

  useEffect(() => {
    if (!snapshot) {
      void startCamera(facingMode, activeRequestRef.current > 0);
    }
    return () => {
      activeRequestRef.current++;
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

    // Mirror captured image to match selfie preview when using front camera
    if (facingMode === 'user') {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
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
    activeRequestRef.current++;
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

        <div className="relative flex aspect-[4/3] sm:aspect-video max-h-[65vh] items-center justify-center bg-black">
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
                onLoadedMetadata={() => setVideoReady(true)}
                className={`h-full w-full object-cover ${
                  facingMode === 'user' ? '-scale-x-100' : ''
                }`}
              />
              {(starting || !videoReady) && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/60 text-xs font-semibold text-slate-200">
                  Opening {facingMode === 'user' ? 'front' : 'back'} camera...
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
                {facingMode === 'environment' ? 'Front Camera' : 'Back Camera'}
              </button>
              <button
                type="button"
                onClick={handleCapture}
                disabled={Boolean(error) || starting || !videoReady}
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
