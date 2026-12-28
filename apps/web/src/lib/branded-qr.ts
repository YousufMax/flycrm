import QRCode from 'qrcode';
import { getCompanySettingsSnapshot } from './company-settings';

/**
 * Generates a high-contrast, universally scannable branded QR code
 * with a clean 4-module white quiet zone, High Error Correction ('H'),
 * and a compact center company badge well within the 30% recovery budget.
 */
export async function generateBrandedQrDataUrl(
  value: string,
  sizePx = 320,
): Promise<string> {
  const resolvedValue =
    typeof window !== 'undefined'
      ? !value
        ? window.location.origin
        : value.startsWith('/')
          ? `${window.location.origin}${value}`
          : value
      : value || '/';

  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return QRCode.toDataURL(resolvedValue, {
      width: sizePx,
      margin: 4,
      errorCorrectionLevel: 'H',
      color: { dark: '#0f172a', light: '#ffffff' },
    });
  }

  const qr = QRCode.create(resolvedValue, {
    errorCorrectionLevel: 'H',
  });
  const count = qr.modules.size;
  const data = qr.modules.data;

  const canvas = document.createElement('canvas');
  canvas.width = sizePx;
  canvas.height = sizePx;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return QRCode.toDataURL(resolvedValue, {
      width: sizePx,
      margin: 4,
      errorCorrectionLevel: 'H',
      color: { dark: '#0f172a', light: '#ffffff' },
    });
  }

  // Pure white background with standard >= 4-module quiet zone (never draw brackets inside quiet zone)
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, sizePx, sizePx);

  const quietModules = 4;
  const totalModules = count + quietModules * 2;
  const cell = sizePx / totalModules;
  const outerPad = cell * quietModules;
  const qrArea = cell * count;

  // High-contrast crisp dark ink so every phone camera scans instantaneously (screen & print)
  ctx.fillStyle = '#0f172a';

  // Compact center exclusion (~16% of QR modules) so Level H (30%) recovers 100% reliably
  const centerIdxStart = Math.floor(count * 0.42);
  const centerIdxEnd = Math.ceil(count * 0.58);

  for (let r = 0; r < count; r++) {
    for (let c = 0; c < count; c++) {
      if (!data[r * count + c]) continue;
      if (
        r >= centerIdxStart &&
        r < centerIdxEnd &&
        c >= centerIdxStart &&
        c < centerIdxEnd
      ) {
        continue;
      }
      const x = Math.floor(outerPad + c * cell);
      const y = Math.floor(outerPad + r * cell);
      const w = Math.ceil(outerPad + (c + 1) * cell) - x;
      const h = Math.ceil(outerPad + (r + 1) * cell) - y;
      ctx.fillRect(x, y, w, h);
    }
  }

  // Compact Center Brand Emblem: White rounded box + company logo
  const boxW = Math.round(qrArea * 0.21);
  const boxH = Math.round(qrArea * 0.16);
  const bx = (sizePx - boxW) / 2;
  const by = (sizePx - boxH) / 2;
  const rad = Math.round(boxH * 0.24);

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.roundRect(bx - 2, by - 2, boxW + 4, boxH + 4, rad + 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(226, 19, 110, 0.35)';
  ctx.lineWidth = Math.max(1.2, sizePx * 0.004);
  ctx.beginPath();
  ctx.roundRect(bx, by, boxW, boxH, rad);
  ctx.stroke();

  const loadedLogo = await new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    const company = getCompanySettingsSnapshot();
    img.src = company.logoUrl || '/fly-foreign-logo.png';
  });

  if (loadedLogo && loadedLogo.naturalWidth > 0) {
    const padX = boxW * 0.12;
    const padY = boxH * 0.12;
    const maxW = boxW - padX * 2;
    const maxH = boxH - padY * 2;
    const ratio = Math.min(maxW / loadedLogo.naturalWidth, maxH / loadedLogo.naturalHeight);
    const dw = loadedLogo.naturalWidth * ratio;
    const dh = loadedLogo.naturalHeight * ratio;
    ctx.drawImage(loadedLogo, (sizePx - dw) / 2, (sizePx - dh) / 2, dw, dh);
  } else {
    const badgeGrad = ctx.createLinearGradient(bx, by, bx + boxW, by + boxH);
    badgeGrad.addColorStop(0, '#E2136E');
    badgeGrad.addColorStop(1, '#9d174d');
    ctx.fillStyle = badgeGrad;
    ctx.beginPath();
    ctx.roundRect(bx, by, boxW, boxH, rad);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 ${Math.round(boxH * 0.52)}px system-ui, -apple-system, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('FF', sizePx / 2, sizePx / 2 + 1);
  }

  return canvas.toDataURL('image/png');
}
