function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const paragraphs = text.replace(/\r\n/g, '\n').split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        if (current) lines.push(current);
        current = word;
        if (lines.length >= maxLines) break;
      }
    }
    if (current && lines.length < maxLines) {
      lines.push(current);
    }
    if (lines.length >= maxLines) break;
  }

  return lines.slice(0, maxLines);
}

export function renderTermsBoxDataUrl(
  widthMm = 180,
  heightMm = 16,
  customTermsText?: string,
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
    const maxW = pxW - padX * 2;
    const prefix = 'Terms & Conditions: ';
    const cleaned = (customTermsText ?? '').trim();

    if (cleaned) {
      // Dynamic font size so 1–3 wrapped lines always fit cleanly inside the box
      const fontSize = Math.round((cleaned.length > 220 ? 2.25 : 2.65) * scale);
      ctx.textBaseline = 'middle';
      ctx.font = `500 ${fontSize}px "Segoe UI", "Noto Sans Bengali", "Vrinda", Arial, sans-serif`;
      const maxLines = cleaned.length > 220 ? 3 : 2;
      const lines = wrapCanvasText(ctx, `${prefix}${cleaned}`, maxW, maxLines);

      const lineH = fontSize * 1.45;
      const totalH = lines.length * lineH;
      let y = (pxH - totalH) / 2 + lineH / 2;

      lines.forEach((line, idx) => {
        if (idx === 0 && line.startsWith(prefix)) {
          ctx.font = `700 ${fontSize}px "Segoe UI", "Noto Sans Bengali", Arial, sans-serif`;
          ctx.fillStyle = '#0F172A';
          ctx.fillText(prefix, padX, y);
          const prefixW = ctx.measureText(prefix).width;
          ctx.font = `500 ${fontSize}px "Segoe UI", "Noto Sans Bengali", "Vrinda", Arial, sans-serif`;
          ctx.fillStyle = '#334155';
          ctx.fillText(line.slice(prefix.length), padX + prefixW, y, maxW - prefixW);
        } else {
          ctx.font = `500 ${fontSize}px "Segoe UI", "Noto Sans Bengali", "Vrinda", Arial, sans-serif`;
          ctx.fillStyle = '#334155';
          ctx.fillText(line, padX, y, maxW);
        }
        y += lineH;
      });
    } else {
      const fontSize = Math.round(2.9 * scale);
      const line1Y = Math.round(6.2 * scale);
      const line2Y = Math.round(11.6 * scale);

      ctx.textBaseline = 'middle';
      ctx.font = `700 ${fontSize}px "Segoe UI", "Noto Sans Bengali", Arial, sans-serif`;
      ctx.fillStyle = '#0F172A';
      ctx.fillText(prefix, padX, line1Y);
      const prefixW = ctx.measureText(prefix).width;

      ctx.font = `500 ${fontSize}px "Segoe UI", "Noto Sans Bengali", "Vrinda", Arial, sans-serif`;
      ctx.fillStyle = '#334155';
      const line1Rest =
        'কোনো ধরনের ভিসা রিফিউজ বা রিজেক্ট অ্যাম্বাসির সিদ্ধান্তের ওপর নির্ভরশীল; ফ্লাই ফরেন এর জন্য দায়ী নয়। (Any visa refusal or';
      ctx.fillText(line1Rest, padX + prefixW, line1Y, maxW - prefixW);

      const line2 =
        'rejection depends on the Embassy; Fly Foreign is not responsible.)';
      ctx.fillText(line2, padX, line2Y, maxW);
    }

    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}
