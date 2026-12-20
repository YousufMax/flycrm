import QRCode from 'qrcode';
import { getCompanySettingsSnapshot } from './company-settings';

/**
 * Generates an Apple-level, brand-colored (#E2136E -> #0f172a) scannable QR code
 * with High Error Correction ('H'), 4 corner viewfinder brackets, and a center Fly Foreign badge.
 */
export async function generateBrandedQrDataUrl(
  value: string,
  sizePx = 320,
): Promise<string> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return QRCode.toDataURL(value, {
      width: sizePx,
      margin: 1,
      errorCorrectionLevel: 'H',
      color: { dark: '#E2136E', light: '#ffffff' },
    });
  }

  const qr = QRCode.create(value || 'https://www.flyforeign.info', {
    errorCorrectionLevel: 'H',
  });
  const count = qr.modules.size;
  const data = qr.modules.data;

  const canvas = document.createElement('canvas');
  canvas.width = sizePx;
  canvas.height = sizePx;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return QRCode.toDataURL(value, {
      width: sizePx,
      margin: 1,
      errorCorrectionLevel: 'H',
      color: { dark: '#E2136E', light: '#ffffff' },
    });
  }

  // White background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, sizePx, sizePx);

  // Outer padding for 4 corner viewfinder brackets
  const outerPad = Math.round(sizePx * 0.085);
  const qrArea = sizePx - outerPad * 2;
  const cell = qrArea / count;

  // Brand gradient (#0f172a bottom-left -> #E2136E top-right)
  const grad = ctx.createLinearGradient(outerPad, sizePx - outerPad, sizePx - outerPad, outerPad);
  grad.addColorStop(0, '#0f172a');
  grad.addColorStop(0.45, '#be123c');
  grad.addColorStop(1, '#E2136E');
  ctx.fillStyle = grad;

  // Center emblem exclusion box (small ~18% of QR area so Error Correction H scans 100% reliably)
  const centerIdxStart = Math.floor(count * 0.39);
  const centerIdxEnd = Math.ceil(count * 0.61);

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
      const x = outerPad + c * cell;
      const y = outerPad + r * cell;
      ctx.fillRect(x, y, Math.ceil(cell), Math.ceil(cell));
    }
  }

  // 4 Corner Viewfinder Brackets in #E2136E
  const bLen = Math.round(sizePx * 0.14);
  const bThick = Math.max(3, Math.round(sizePx * 0.022));
  const bOff = Math.round(sizePx * 0.03);
  ctx.strokeStyle = '#E2136E';
  ctx.lineWidth = bThick;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Top-Left
  ctx.beginPath();
  ctx.moveTo(bOff, bOff + bLen);
  ctx.lineTo(bOff, bOff);
  ctx.lineTo(bOff + bLen, bOff);
  ctx.stroke();

  // Top-Right
  ctx.beginPath();
  ctx.moveTo(sizePx - bOff - bLen, bOff);
  ctx.lineTo(sizePx - bOff, bOff);
  ctx.lineTo(sizePx - bOff, bOff + bLen);
  ctx.stroke();

  // Bottom-Left
  ctx.beginPath();
  ctx.moveTo(bOff, sizePx - bOff - bLen);
  ctx.lineTo(bOff, sizePx - bOff);
  ctx.lineTo(bOff + bLen, sizePx - bOff);
  ctx.stroke();

  // Bottom-Right
  ctx.beginPath();
  ctx.moveTo(sizePx - bOff - bLen, sizePx - bOff);
  ctx.lineTo(sizePx - bOff, sizePx - bOff);
  ctx.lineTo(sizePx - bOff, sizePx - bOff - bLen);
  ctx.stroke();

  // Center Brand Emblem: White rounded box + actual Fly Foreign company logo
  const boxW = Math.round(qrArea * 0.30);
  const boxH = Math.round(qrArea * 0.21);
  const bx = (sizePx - boxW) / 2;
  const by = (sizePx - boxH) / 2;
  const rad = Math.round(boxH * 0.24);

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.roundRect(bx - 3, by - 3, boxW + 6, boxH + 6, rad + 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(226, 19, 110, 0.25)';
  ctx.lineWidth = Math.max(1.5, sizePx * 0.005);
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
    const padX = boxW * 0.1;
    const padY = boxH * 0.1;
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
