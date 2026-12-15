export function renderTermsBoxDataUrl(
  widthMm = 180,
  heightMm = 16,
): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const scale = 6; // high-DPI crisp text for PDF
    const pxW = Math.round(widthMm * scale);
    const pxH = Math.round(heightMm * scale);
    const canvas = document.createElement('canvas');
    canvas.width = pxW;
    canvas.height = pxH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const r = Math.round(2.5 * scale);
    ctx.fillStyle = '#FEFCE8';
    ctx.strokeStyle = '#FDE047';
    ctx.lineWidth = Math.max(1, 0.35 * scale);

    ctx.beginPath();
    ctx.moveTo(r, 0);
    ctx.lineTo(pxW - r, 0);
    ctx.quadraticCurveTo(pxW, 0, pxW, r);
    ctx.lineTo(pxW, pxH - r);
    ctx.quadraticCurveTo(pxW, pxH, pxW - r, pxH);
    ctx.lineTo(r, pxH);
    ctx.quadraticCurveTo(0, pxH, 0, pxH - r);
    ctx.lineTo(0, r);
    ctx.quadraticCurveTo(0, 0, r, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    const padX = Math.round(4 * scale);
    const fontSize = Math.round(2.9 * scale);
    const line1Y = Math.round(6.2 * scale);
    const line2Y = Math.round(11.6 * scale);

    ctx.textBaseline = 'middle';
    ctx.font = `700 ${fontSize}px "Segoe UI", "Noto Sans Bengali", Arial, sans-serif`;
    ctx.fillStyle = '#0F172A';
    const prefix = 'Terms & Conditions: ';
    ctx.fillText(prefix, padX, line1Y);
    const prefixW = ctx.measureText(prefix).width;

    ctx.font = `500 ${fontSize}px "Segoe UI", "Noto Sans Bengali", "Vrinda", Arial, sans-serif`;
    ctx.fillStyle = '#334155';
    const line1Rest =
      'কোনো ধরনের ভিসা রিফিউজ বা রিজেক্ট অ্যাম্বাসির সিদ্ধান্তের ওপর নির্ভরশীল; ফ্লাই ফরেন এর জন্য দায়ী নয়। (Any visa refusal or';
    ctx.fillText(line1Rest, padX + prefixW, line1Y, pxW - padX * 2 - prefixW);

    const line2 =
      'rejection depends on the Embassy; Fly Foreign is not responsible.)';
    ctx.fillText(line2, padX, line2Y, pxW - padX * 2);

    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}
