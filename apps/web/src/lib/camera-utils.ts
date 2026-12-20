export type CameraFacingMode = 'user' | 'environment';

export function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

export function stopMediaStream(
  stream: MediaStream | null,
  video?: HTMLVideoElement | null,
): void {
  if (stream) {
    stream.getTracks().forEach((track) => {
      try {
        track.stop();
      } catch {
        // Ignore already-stopped track errors
      }
    });
  }
  if (video) {
    try {
      video.pause();
    } catch {
      // Ignore pause errors
    }
    video.srcObject = null;
  }
}

export async function attachStreamToVideo(
  video: HTMLVideoElement,
  stream: MediaStream,
): Promise<void> {
  video.setAttribute('playsinline', 'true');
  video.setAttribute('webkit-playsinline', 'true');
  video.muted = true;
  video.autoplay = true;
  video.srcObject = stream;
  await video.play().catch(() => {});
}

export function getCameraErrorMessage(err: unknown): string {
  if (typeof window !== 'undefined' && !window.isSecureContext) {
    return 'Camera requires HTTPS on mobile devices. Please open this site over https:// or use Upload File.';
  }
  if (err && typeof err === 'object' && 'name' in err) {
    const name = String((err as { name?: string }).name || '');
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
      return 'Camera permission denied. Allow camera access in your browser settings, then try again.';
    }
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      return 'No camera found on this device. Please use Upload File instead.';
    }
    if (name === 'NotReadableError' || name === 'TrackStartError') {
      return 'Camera is currently busy or used by another app. Close other camera apps and try again.';
    }
  }
  return 'Could not open camera on this device. Please use Upload File instead.';
}

/**
 * Opens a reliable front/back MediaStream on both iOS Safari and Android Chrome.
 * Uses exact -> ideal -> enumerateDevices(deviceId) -> generic fallback chain.
 */
export async function openCameraStream(
  mode: CameraFacingMode,
  preferredSize?: { width: number; height: number },
): Promise<MediaStream> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    const e = new Error('Camera API unavailable');
    e.name = 'NotSupportedError';
    throw e;
  }

  const sizeConstraints = preferredSize
    ? { width: { ideal: preferredSize.width }, height: { ideal: preferredSize.height } }
    : {};

  // 1. Strict facingMode (forces real front/back switch on iOS & Android)
  try {
    return await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { exact: mode }, ...sizeConstraints },
      audio: false,
    });
  } catch (err) {
    if (err instanceof Error && (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError')) {
      throw err;
    }
  }

  // 2. Ideal facingMode
  try {
    return await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: mode }, ...sizeConstraints },
      audio: false,
    });
  } catch (err) {
    if (err instanceof Error && (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError')) {
      throw err;
    }
  }

  // 3. Explicit deviceId lookup for stubborn Android WebViews / multi-lens devices
  if (navigator.mediaDevices.enumerateDevices) {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const videoInputs = devices.filter((d) => d.kind === 'videoinput');
      const pattern =
        mode === 'user' ? /front|user|selfie|facetime/i : /back|rear|environment|world/i;
      const match =
        videoInputs.find((d) => pattern.test(d.label)) ||
        (mode === 'environment' ? videoInputs[videoInputs.length - 1] : videoInputs[0]);
      if (match?.deviceId) {
        return await navigator.mediaDevices.getUserMedia({
          video: { deviceId: { exact: match.deviceId }, ...sizeConstraints },
          audio: false,
        });
      }
    } catch {
      // Fall through to generic constraint
    }
  }

  // 4. Final fallback: any available camera
  return navigator.mediaDevices.getUserMedia({
    video: true,
    audio: false,
  });
}
