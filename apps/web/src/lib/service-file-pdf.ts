import { jsPDF } from 'jspdf';
import { generateBrandedQrDataUrl } from './branded-qr';
import { getCompanySettingsSnapshot } from './company-settings';
import { amountToWords } from './number-to-words';
import { renderTermsBoxDataUrl } from './pdf-terms-box';

const CODE39_MAP: Record<string, string> = {
  '0': 'nnnwwnwnn',
  '1': 'wnnwnnnnw',
  '2': 'nnwwnnnnw',
  '3': 'wnwwnnnnn',
  '4': 'nnnwwnnnw',
  '5': 'wnnwwnnnn',
  '6': 'nnwwwnnnn',
  '7': 'nnnwnnwnw',
  '8': 'wnnwnnwnn',
  '9': 'nnwwnnwnn',
  A: 'wnnnnwnnw',
  B: 'nnwnnwnnw',
  C: 'wnwnnwnnn',
  D: 'nnnnwwnnw',
  E: 'wnnnwwnnn',
  F: 'nnwnwwnnn',
  G: 'nnnnnwwnw',
  H: 'wnnnnwwnn',
  I: 'nnwnnwwnn',
  J: 'nnnnwwwnn',
  K: 'wnnnnnnww',
  L: 'nnwnnnnww',
  M: 'wnwnnnnwn',
  N: 'nnnnwnnww',
  O: 'wnnnwnnwn',
  P: 'nnwnwnnwn',
  Q: 'nnnnnnwww',
  R: 'wnnnnnwwn',
  S: 'nnwnnnwwn',
  T: 'nnnnwnwwn',
  U: 'wwnnnnnnw',
  V: 'nwwnnnnnw',
  W: 'wwwnnnnnn',
  X: 'nwnnwnnnw',
  Y: 'wwnnwnnnn',
  Z: 'nwwnwnnnn',
  '-': 'nwnnnnwnw',
  '.': 'wwnnnnwnn',
  ' ': 'nwwnnnwnn',
  '*': 'nwnnwnwnn',
};

export function buildCode39Bars(value: string): {
  rects: Array<{ rx: number; rw: number }>;
  totalWidth: number;
} {
  const clean = `*${(value || 'FF-DOC-000000')
    .toUpperCase()
    .replace(/[^0-9A-Z\-. ]/g, '-')}*`;
  const narrow = 2;
  const wide = 5;
  const gap = 2;
  const rects: Array<{ rx: number; rw: number }> = [];
  let cursor = 0;

  for (let c = 0; c < clean.length; c++) {
    const pattern = CODE39_MAP[clean[c]] ?? CODE39_MAP['-'];
    for (let i = 0; i < pattern.length; i++) {
      const w = pattern[i] === 'w' ? wide : narrow;
      if (i % 2 === 0) rects.push({ rx: cursor, rw: w });
      cursor += w;
    }
    cursor += gap;
  }

  return { rects, totalWidth: Math.max(1, cursor) };
}

function drawVectorCode39Barcode(
  doc: jsPDF,
  value: string,
  x: number,
  y: number,
  targetW: number,
  barH: number,
) {
  const { rects, totalWidth } = buildCode39Bars(value);
  const scale = targetW / totalWidth;
  doc.setFillColor(15, 23, 42);
  for (const r of rects) {
    doc.rect(x + r.rx * scale, y, r.rw * scale, barH, 'F');
  }
}

async function loadLogoMeta(
  src: string,
): Promise<{ dataUrl: string; width: number; height: number } | null> {
  if (typeof window === 'undefined') return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(null);
        ctx.drawImage(img, 0, 0);
        resolve({
          dataUrl: canvas.toDataURL('image/png'),
          width: img.naturalWidth,
          height: img.naturalHeight,
        });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function fmtBdt(amount: number): string {
  return `BDT ${Math.round(amount).toLocaleString('en-US')}`;
}

export interface ServiceFile2CopyPdfInput {
  caseCode: string;
  orderCode: string;
  applicationType?: string;
  customerName: string;
  customerCode: string;
  customerPhone?: string | null;
  customerAddress?: string | null;
  sector: string;
  destination?: string | null;
  stage: string;
  branchName?: string | null;
  branchCode?: string | null;
  branchAddress?: string | null;
  branchPhone?: string | null;
  branchEmail?: string | null;
  regularPrice?: number;
  discount?: number;
  sellingPrice: number;
  confirmedPaid: number;
  outstandingDue: number;
  custodyBarcode?: string | null;
  passportNumber?: string | null;
  verifyUrl: string;
}

export async function downloadServiceFile2CopyPdf(
  input: ServiceFile2CopyPdfInput,
) {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageW = 210;
  const pageH = 297;
  const margin = 15;
  const contentW = pageW - margin * 2;

  const company = getCompanySettingsSnapshot();
  const logoMeta =
    (company.logoUrl ? await loadLogoMeta(company.logoUrl) : null) ??
    (await loadLogoMeta('/fly-foreign-logo.png')) ??
    (await loadLogoMeta('/assets/logo.jpg'));
  const qrDataUrl = await generateBrandedQrDataUrl(input.verifyUrl, 360);
  const termsBoxUrl = company.termsEnabled
    ? renderTermsBoxDataUrl(contentW, 16, company.termsText)
    : null;

  const issuedDate = new Date().toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  const regular = Math.max(input.regularPrice ?? input.sellingPrice, input.sellingPrice);
  const discount = Math.max(0, input.discount ?? regular - input.sellingPrice);
  const paymentStatus =
    input.outstandingDue <= 0
      ? 'PAID'
      : input.confirmedPaid > 0
        ? 'PARTIAL'
        : 'UNPAID';
  const barcodeVal = input.custodyBarcode || input.caseCode;
  const branchLabel = input.branchName || 'Branch Not Assigned';

  const copies = [
    { badge: 'COPY 1 OF 2 — OFFICE COPY' },
    { badge: 'COPY 2 OF 2 — CLIENT COPY' },
  ];

  copies.forEach((copy, idx) => {
    if (idx > 0) doc.addPage();

    // 1. Top Corporate Pink Accent Bar
    doc.setFillColor(226, 19, 110);
    doc.rect(0, 0, pageW, 2.5, 'F');

    // 2. Header Left: Big Logo + Branch Info (matching Invoice PDF)
    if (logoMeta) {
      const logoH = 21;
      const logoW = Math.min(68, (logoMeta.width / logoMeta.height) * logoH);
      doc.addImage(logoMeta.dataUrl, 'PNG', margin, 6.5, logoW, logoH);
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    const branchHeading = `${branchLabel}${input.branchCode ? ` (${input.branchCode})` : ''}`;
    doc.text(doc.splitTextToSize(branchHeading, 122)[0] ?? branchHeading, margin, 29.8);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.4);
    doc.setTextColor(71, 85, 105);
    const resolvedAddr = (input.branchAddress || company.address || '').trim();
    const resolvedPhone = (input.branchPhone || company.phone || '').trim();
    const resolvedEmail = (input.branchEmail || company.email || '').trim();
    if (resolvedAddr) {
      doc.text(doc.splitTextToSize(resolvedAddr, 122)[0] ?? resolvedAddr, margin, 33.4);
    }
    const contactStr = [resolvedPhone ? `Tel: ${resolvedPhone}` : '', resolvedEmail].filter(Boolean).join(' • ');
    if (contactStr) {
      doc.text(doc.splitTextToSize(contactStr, 122)[0] ?? contactStr, margin, resolvedAddr ? 36.8 : 33.4);
    }

    // 3. Header Right: Scannable Code-39 Barcode
    const bcW = 52;
    const bcX = pageW - margin - bcW;
    drawVectorCode39Barcode(doc, barcodeVal, bcX, 9.5, bcW, 12.5);
    doc.setFont('courier', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(15, 23, 42);
    doc.text(barcodeVal, bcX + bcW / 2, 26, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(148, 163, 184);
    doc.text(`Scannable ID (${barcodeVal})`, bcX + bcW / 2, 29.5, {
      align: 'center',
    });

    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.35);
    doc.line(margin, 37.5, pageW - margin, 37.5);

    // 4. Title Row + Copy Badge + Payment Status Pill
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(15, 23, 42);
    doc.text(`Official Application File — ${input.caseCode}`, margin, 46.5);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(226, 19, 110);
    doc.text(
      `${copy.badge}  •  Issued ${issuedDate}`,
      margin,
      51.8,
    );

    if (paymentStatus === 'PAID') {
      doc.setFillColor(236, 253, 245);
      doc.setDrawColor(167, 243, 208);
      doc.setTextColor(4, 120, 87);
    } else if (paymentStatus === 'PARTIAL') {
      doc.setFillColor(255, 251, 235);
      doc.setDrawColor(253, 230, 138);
      doc.setTextColor(180, 83, 9);
    } else {
      doc.setFillColor(255, 241, 242);
      doc.setDrawColor(254, 205, 211);
      doc.setTextColor(190, 18, 60);
    }
    doc.roundedRect(pageW - margin - 26, 41.5, 26, 7.5, 3.5, 3.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.text(paymentStatus, pageW - margin - 13, 46.5, { align: 'center' });

    // 5. 2-Column Rounded Metadata Cards
    const cardY = 57;
    const cardW = (contentW - 6) / 2;
    const cardH = 34;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(margin, cardY, cardW, cardH, 3, 3, 'FD');
    doc.roundedRect(margin + cardW + 6, cardY, cardW, cardH, 3, 3, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(148, 163, 184);
    doc.text('APPLICANT / RECIPIENT', margin + 5, cardY + 6.5);
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text(input.customerName, margin + 5, cardY + 13);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text(`Phone: ${input.customerPhone || '—'}`, margin + 5, cardY + 18.5);
    doc.text(
      `Passport: ${input.passportNumber || 'Not Recorded'}`,
      margin + 5,
      cardY + 23.5,
    );
    doc.text(
      doc.splitTextToSize(
        `Address: ${input.customerAddress || branchLabel}`,
        cardW - 10,
      )[0] ?? '',
      margin + 5,
      cardY + 28.5,
    );

    const rx = margin + cardW + 11;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(148, 163, 184);
    doc.text('DOCUMENT & VERIFICATION', rx, cardY + 6.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text('App ID:', rx, cardY + 13);
    doc.setFont('courier', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(input.caseCode, rx + 26, cardY + 13);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text('Order Ref:', rx, cardY + 18.5);
    doc.setFont('courier', 'bold');
    doc.setTextColor(226, 19, 110);
    doc.text(input.orderCode, rx + 26, cardY + 18.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text('Customer ID:', rx, cardY + 23.5);
    doc.setFont('courier', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(input.customerCode, rx + 26, cardY + 23.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text('Custody ID:', rx, cardY + 28.5);
    doc.setFont('courier', 'bold');
    doc.setTextColor(67, 56, 202);
    doc.text(input.custodyBarcode || 'PENDING', rx + 26, cardY + 28.5);

    // 6. Service Line-Item Table
    const tblY = 97;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(margin, tblY, contentW, 24, 3, 3, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(100, 116, 139);
    doc.text('DESCRIPTION OF SERVICES', margin + 5, tblY + 6.5);
    doc.text('DESTINATION', margin + 92, tblY + 6.5);
    doc.text('STAGE', margin + 128, tblY + 6.5);
    doc.text('AMOUNT (BDT)', pageW - margin - 5, tblY + 6.5, { align: 'right' });
    doc.line(margin, tblY + 9.5, pageW - margin, tblY + 9.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text(`${input.sector} (${input.applicationType || 'SINGLE'})`, margin + 5, tblY + 15.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(`Order Ref: ${input.orderCode}`, margin + 5, tblY + 20.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(15, 23, 42);
    doc.text((input.destination || 'Global').slice(0, 20), margin + 92, tblY + 17);
    doc.text(input.stage.slice(0, 18), margin + 128, tblY + 17);
    doc.setFont('helvetica', 'bold');
    doc.text(fmtBdt(regular), pageW - margin - 5, tblY + 17, { align: 'right' });

    // 7. Mid Split: Official Document + Framed QR (Left) & Totals Card (Right)
    const sumY = 128;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text('OFFICIAL CORPORATE DOCUMENT', margin, sumY + 5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.6);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `This document is digitally registered by ${company.companyName || 'Fly Foreign'}.`,
      margin,
      sumY + 10,
    );
    doc.text(
      'Scan the QR code below to verify live application & payment status.',
      margin,
      sumY + 14,
    );

    // Framed Branded Pink QR Card
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.35);
    doc.roundedRect(margin, sumY + 18, 34, 40, 3, 3, 'FD');
    if (qrDataUrl) {
      doc.addImage(qrDataUrl, 'PNG', margin + 3, sumY + 21, 28, 28);
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(15, 23, 42);
    doc.text('SCAN TO VERIFY', margin + 17, sumY + 54, { align: 'center' });

    // Summary Totals Card on Right
    const sCardX = margin + cardW + 6;
    const sCardH = discount > 0 ? 41 : 35;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(sCardX, sumY, cardW, sCardH, 3, 3, 'FD');
    let sy = sumY + 7.5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(71, 85, 105);
    doc.text('Regular Amount', sCardX + 5, sy);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(fmtBdt(regular), pageW - margin - 5, sy, { align: 'right' });
    sy += 6;
    if (discount > 0) {
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(180, 83, 9);
      doc.text('Corporate Discount', sCardX + 5, sy);
      doc.setFont('helvetica', 'bold');
      doc.text(`-${fmtBdt(discount)}`, pageW - margin - 5, sy, {
        align: 'right',
      });
      sy += 6;
    }
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text('Total Payable', sCardX + 5, sy);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(fmtBdt(input.sellingPrice), pageW - margin - 5, sy, {
      align: 'right',
    });
    sy += 6;
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text('Confirmed Paid', sCardX + 5, sy);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(5, 150, 105);
    doc.text(fmtBdt(input.confirmedPaid), pageW - margin - 5, sy, {
      align: 'right',
    });
    sy += 4;
    doc.setDrawColor(226, 232, 240);
    doc.line(sCardX + 5, sy, pageW - margin - 5, sy);
    sy += 5.5;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.2);
    doc.setTextColor(225, 29, 72);
    doc.text('Remaining Balance', sCardX + 5, sy);
    doc.text(fmtBdt(input.outstandingDue), pageW - margin - 5, sy, {
      align: 'right',
    });

    // Authorized Corporate Signatory right below summary card
    doc.setDrawColor(100, 116, 139);
    doc.setLineWidth(0.4);
    doc.line(pageW - margin - 52, sumY + 53, pageW - margin, sumY + 53);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(15, 23, 42);
    doc.text('Authorized Corporate Signatory', pageW - margin - 26, sumY + 57.5, {
      align: 'center',
    });

    // 8. 5-Column KPI Summary Strip (matching Invoice Preview)
    const stripY = 193;
    const stripW = (contentW - 8) / 5;
    const kpis = [
      { label: 'Regular Price', val: fmtBdt(regular), color: [15, 23, 42] as const },
      { label: 'Discount', val: `-${fmtBdt(discount)}`, color: [180, 83, 9] as const },
      { label: 'Total Payable', val: fmtBdt(input.sellingPrice), color: [15, 23, 42] as const },
      { label: 'Advance / Paid', val: fmtBdt(input.confirmedPaid), color: [5, 150, 105] as const },
      { label: 'Due Balance', val: fmtBdt(input.outstandingDue), color: [226, 19, 110] as const },
    ];
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(margin, stripY, contentW, 17, 2.5, 2.5, 'FD');
    kpis.forEach((k, ki) => {
      const kx = margin + 4 + ki * (stripW + 1.5) + stripW / 2;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.8);
      doc.setTextColor(100, 116, 139);
      doc.text(k.label, kx, stripY + 6, { align: 'center' });
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(k.color[0], k.color[1], k.color[2]);
      doc.text(k.val, kx, stripY + 12.5, { align: 'center' });
    });

    // 9. Amount In Words
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    doc.text(
      `Total Amount (In Words): ${amountToWords(input.sellingPrice, 'BDT')}`,
      margin,
      218,
    );

    // 10. Soft Yellow Terms & Conditions Box (Bengali + English)
    if (termsBoxUrl) {
      doc.addImage(termsBoxUrl, 'PNG', margin, 223, contentW, 16);
    } else {
      doc.setFillColor(254, 252, 232);
      doc.setDrawColor(254, 240, 138);
      doc.roundedRect(margin, 223, contentW, 16, 2.5, 2.5, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(133, 77, 14);
      doc.text('Terms & Conditions:', margin + 4, 229);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      const tcLines = doc.splitTextToSize(
        `Any visa refusal, embassy decision, or authority processing delay depends solely on the respective Embassy/Authority; ${company.companyName || 'Fly Foreign'} is not responsible.`,
        contentW - 36,
      );
      doc.text(tcLines, margin + 32, 229);
    }

    // 11. 3-Column Corporate Signature Footer
    const sigY = 256;
    const sigW = 46;
    const sigPositions = [
      { x: margin + 2, title: `${company.companyName || 'Fly Foreign'} Desk`, sub: 'Consultant Signature' },
      { x: (pageW - sigW) / 2, title: `CEO — ${company.companyName || 'Fly Foreign'}`, sub: 'CEO Signature' },
      { x: pageW - margin - sigW - 2, title: 'Office Admin / Authority', sub: 'Office Admin / Authorities' },
    ];
    sigPositions.forEach((sp) => {
      doc.setDrawColor(148, 163, 184);
      doc.setLineWidth(0.35);
      doc.line(sp.x, sigY, sp.x + sigW, sigY);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.8);
      doc.setTextColor(15, 23, 42);
      doc.text(sp.title, sp.x + sigW / 2, sigY + 4.5, { align: 'center' });
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.8);
      doc.setTextColor(100, 116, 139);
      doc.text(sp.sub, sp.x + sigW / 2, sigY + 8.5, { align: 'center' });
    });

    // 12. Large Centered Corporate Image Watermark (same opacity 0.11 as Invoice PDF)
    if (logoMeta) {
      doc.saveGraphicsState();
      const GStateCtor = (
        doc as unknown as {
          GState?: new (opts: { opacity: number }) => unknown;
        }
      ).GState;
      if (GStateCtor) {
        doc.setGState(new GStateCtor({ opacity: 0.11 }));
      }
      const wmW = 165;
      const wmH = (logoMeta.height / logoMeta.width) * wmW;
      doc.addImage(
        logoMeta.dataUrl,
        'PNG',
        (pageW - wmW) / 2,
        (pageH - wmH) / 2 + 5,
        wmW,
        wmH,
      );
      doc.restoreGraphicsState();
    }

    // 13. Corporate Footer
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, 274, pageW - margin, 274);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(15, 23, 42);
    doc.text(
      `${(company.companyName || 'Fly Foreign').toUpperCase()} • ${branchLabel}${input.branchCode ? ` (${input.branchCode})` : ''}`,
      margin,
      279,
    );
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    const footerLine = company.footerText
      ? company.footerText
      : [
          input.branchAddress || company.address,
          input.branchPhone || company.phone,
          input.branchEmail || company.email,
          company.website,
        ]
          .filter(Boolean)
          .join(' • ');
    const footerLines = doc.splitTextToSize(footerLine, contentW - 35);
    doc.text(footerLines.slice(0, 2), margin, 283.5);
    doc.text(`Document ID: ${input.caseCode}`, pageW - margin, 279, {
      align: 'right',
    });
    doc.text(`Page ${idx + 1} of 2`, pageW - margin, 283.5, {
      align: 'right',
    });
  });

  doc.save(`${input.caseCode}-2Copy-Application.pdf`);
}

export interface CustodyStickerPdfInput {
  barcodeCode: string;
  caseCode: string;
  orderCode: string;
  applicantName: string;
  customerPhone?: string | null;
  categoryLabel?: string | null;
  destination?: string | null;
  passportNumber?: string | null;
  officeHoldsPassport: boolean;
  officeHoldsDocs: boolean;
  heldCategories?: string[] | null;
  submittedByName?: string | null;
  receivedByName?: string | null;
  receiverName?: string | null;
  receiverPhone?: string | null;
  deliveryAddress?: string | null;
  internalRemarks?: string | null;
  deliveryMethod: string;
  isDelivered?: boolean;
  deliveredDate?: string | null;
  receivedDate?: string | null;
  branchName?: string | null;
  branchCode?: string | null;
  branchAddress?: string | null;
  branchPhone?: string | null;
  branchEmail?: string | null;
  verifyUrl?: string;
}

const PDF_HELD_PRESETS = [
  'Office Document',
  'Original Certificate',
  'Result',
  'Passport',
] as const;

function formatDeliveryMethodLabel(raw?: string | null): string {
  if (!raw) return 'Office Pickup';
  const clean = raw.trim();
  if (clean === 'OFFICE_PICKUP') return 'Office Pickup';
  if (clean === 'COURIER') return 'Courier Dispatch';
  if (clean === 'BY_HAND') return 'By Hand Delivery';
  return clean.replace(/_/g, ' ');
}

function drawVectorCheckbox(
  doc: jsPDF,
  x: number,
  y: number,
  checked: boolean,
) {
  const size = 3.5;
  if (checked) {
    doc.setFillColor(226, 19, 110);
    doc.setDrawColor(226, 19, 110);
    doc.roundedRect(x, y, size, size, 0.7, 0.7, 'FD');
    doc.setDrawColor(255, 255, 255);
    doc.setLineWidth(0.55);
    doc.line(x + 0.75, y + 1.85, x + 1.45, y + 2.6);
    doc.line(x + 1.45, y + 2.6, x + 2.8, y + 0.9);
    doc.setLineWidth(0.25);
  } else {
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.3);
    doc.roundedRect(x, y, size, size, 0.7, 0.7, 'FD');
  }
}

export async function downloadCustodyBarcodeStickerPdf(
  input: CustodyStickerPdfInput,
) {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageW = 210;
  const pageH = 297;
  const margin = 15;
  const contentW = pageW - margin * 2;

  const company = getCompanySettingsSnapshot();
  const logoMeta =
    (company.logoUrl ? await loadLogoMeta(company.logoUrl) : null) ??
    (await loadLogoMeta('/fly-foreign-logo.png')) ??
    (await loadLogoMeta('/assets/logo.jpg'));

  const resolvedVerifyUrl =
    input.verifyUrl ||
    (typeof window !== 'undefined'
      ? `${window.location.origin}/track?code=${encodeURIComponent(input.barcodeCode)}`
      : `https://flymiva.com/track?code=${encodeURIComponent(input.barcodeCode)}`);

  const qrDataUrl = await generateBrandedQrDataUrl(resolvedVerifyUrl, 360);

  const resolvedHeld: string[] =
    Array.isArray(input.heldCategories) && input.heldCategories.length > 0
      ? input.heldCategories.filter((x) => typeof x === 'string' && x.trim().length > 0)
      : [
          ...(input.officeHoldsPassport ? ['Passport'] : []),
          ...(input.officeHoldsDocs ? ['Office Document'] : []),
        ];
  const heldLowerSet = new Set(resolvedHeld.map((x) => x.trim().toLowerCase()));
  const presetLowerSet = new Set(PDF_HELD_PRESETS.map((p) => p.toLowerCase()));
  const customHeldItems = resolvedHeld.filter(
    (x) => !presetLowerSet.has(x.trim().toLowerCase()),
  );

  const branchNameClean = (input.branchName || company.companyName || 'Fly Foreign').trim();
  const branchHeading = `${branchNameClean}${input.branchCode ? ` (${input.branchCode})` : ''}`;
  const headerAddr = (input.branchAddress || company.address || '').trim();
  const headerPhone = (input.branchPhone || company.phone || '').trim();
  const headerEmail = (input.branchEmail || company.email || '').trim();
  const contactParts = [
    headerPhone ? `Tel: ${headerPhone}` : '',
    headerEmail,
  ].filter(Boolean);

  const recordDate = input.deliveredDate
    ? new Date(input.deliveredDate).toLocaleDateString('en-GB')
    : input.receivedDate
      ? new Date(input.receivedDate).toLocaleDateString('en-GB')
      : new Date().toLocaleDateString('en-GB');

  const receiverDisplay = [input.receiverName?.trim(), input.receiverPhone?.trim()]
    .filter(Boolean)
    .join(' • ');

  const copies: Array<'OFFICE COPY' | 'CLIENT COPY'> = ['OFFICE COPY', 'CLIENT COPY'];

  copies.forEach((copyLabel, idx) => {
    if (idx > 0) doc.addPage();

    // 1. Top Corporate Pink Accent Bar (matching Payment Invoice)
    doc.setFillColor(226, 19, 110);
    doc.rect(0, 0, pageW, 2.5, 'F');

    // 2. Header Left: Big Logo + Dynamic Branch Info
    if (logoMeta) {
      const logoH = 21;
      const logoW = Math.min(68, (logoMeta.width / logoMeta.height) * logoH);
      doc.addImage(logoMeta.dataUrl, 'PNG', margin, 6.5, logoW, logoH);
    } else {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(14);
      doc.setTextColor(15, 23, 42);
      doc.text(company.companyName || 'FLY FOREIGN', margin, 18);
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text(doc.splitTextToSize(branchHeading, 122)[0] ?? branchHeading, margin, 29.8);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.4);
    doc.setTextColor(71, 85, 105);
    if (headerAddr) {
      doc.text(doc.splitTextToSize(headerAddr, 122)[0] ?? headerAddr, margin, 33.4);
    }
    if (contactParts.length > 0) {
      const contactStr = contactParts.join(' • ');
      doc.text(
        doc.splitTextToSize(contactStr, 122)[0] ?? contactStr,
        margin,
        headerAddr ? 36.8 : 33.4,
      );
    }

    // 3. Header Right: Scannable Code-39 Barcode (FF-DOC-...)
    const bcW = 54;
    const bcX = pageW - margin - bcW;
    drawVectorCode39Barcode(doc, input.barcodeCode, bcX, 9.5, bcW, 12.5);
    doc.setFont('courier', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(15, 23, 42);
    doc.text(input.barcodeCode, bcX + bcW / 2, 26, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(148, 163, 184);
    doc.text(`Scannable Custody ID (${input.barcodeCode})`, bcX + bcW / 2, 29.5, {
      align: 'center',
    });

    // Header Divider
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.35);
    doc.line(margin, 39.2, pageW - margin, 39.2);

    // 4. Title Row: Passport Delivery + Original Document Submitted Record inside heading + Status Pill
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14.5);
    doc.setTextColor(15, 23, 42);
    doc.text('Passport Delivery', margin, 47.2);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(226, 19, 110);
    doc.text('Original Document Submitted Record', margin, 52.8);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(100, 116, 139);
    doc.text(`${copyLabel} • Date: ${recordDate}`, margin, 57.4);

    // Status Pill on Right
    const pillW = 38;
    const pillX = pageW - margin - pillW;
    if (input.isDelivered) {
      doc.setFillColor(236, 253, 245);
      doc.setDrawColor(167, 243, 208);
      doc.setTextColor(4, 120, 87);
    } else {
      doc.setFillColor(255, 241, 242);
      doc.setDrawColor(254, 205, 211);
      doc.setTextColor(190, 18, 60);
    }
    doc.roundedRect(pillX, 42.5, pillW, 7.5, 3.5, 3.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.3);
    doc.text(
      input.isDelivered ? 'DELIVERED' : 'IN OFFICE CUSTODY',
      pillX + pillW / 2,
      47.5,
      { align: 'center' },
    );

    // Copy Tag Pill right below status pill
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(pillX, 51.8, pillW, 6.2, 3, 3, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(71, 85, 105);
    doc.text(copyLabel, pillX + pillW / 2, 55.9, { align: 'center' });

    // 5. 2-Column Rounded Metadata Cards (NO Passport Number per Step 6)
    const cardY = 63;
    const cardW = (contentW - 6) / 2;
    const cardH = 38;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(margin, cardY, cardW, cardH, 3, 3, 'FD');
    doc.roundedRect(margin + cardW + 6, cardY, cardW, cardH, 3, 3, 'FD');

    // Left Card: Client & Handover Details
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(148, 163, 184);
    doc.text('APPLICANT & HANDOVER DETAILS', margin + 5, cardY + 6.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text(
      doc.splitTextToSize(input.applicantName || '—', cardW - 10)[0] ?? '—',
      margin + 5,
      cardY + 13,
    );

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text(`Phone: ${input.customerPhone || '—'}`, margin + 5, cardY + 19);
    doc.text(
      `Delivery Method: ${formatDeliveryMethodLabel(input.deliveryMethod)}`,
      margin + 5,
      cardY + 24,
    );
    doc.text(
      doc.splitTextToSize(`Delivered To: ${receiverDisplay || '—'}`, cardW - 10)[0] ?? '',
      margin + 5,
      cardY + 29,
    );
    if (input.deliveryAddress?.trim()) {
      doc.text(
        doc.splitTextToSize(`Address: ${input.deliveryAddress.trim()}`, cardW - 10)[0] ?? '',
        margin + 5,
        cardY + 34,
      );
    }

    // Right Card: Original Document Record (Document Submitted By & Document Received By)
    const rx = margin + cardW + 11;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(148, 163, 184);
    doc.text('ORIGINAL DOCUMENT RECORD', rx, cardY + 6.5);

    const rightRows: Array<[string, string, boolean?]> = [
      ['Doc Submitted By:', input.submittedByName?.trim() || '—'],
      ['Doc Received By:', input.receivedByName?.trim() || '—'],
      ['Custody Barcode:', input.barcodeCode, true],
      [
        'Branch Code:',
        input.branchCode?.trim() ||
          doc.splitTextToSize(branchNameClean, cardW - 39)[0] ||
          '—',
      ],
      ['Record Date:', recordDate],
    ];
    let ry = cardY + 13;
    rightRows.forEach(([lbl, val, isMonoPink]) => {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.8);
      doc.setTextColor(71, 85, 105);
      doc.text(lbl, rx, ry);
      doc.setFont(isMonoPink ? 'courier' : 'helvetica', 'bold');
      doc.setFontSize(7.8);
      doc.setTextColor(isMonoPink ? 226 : 15, isMonoPink ? 19 : 23, isMonoPink ? 110 : 42);
      doc.text(
        doc.splitTextToSize(val, cardW - 39)[0] ?? val,
        rx + 31,
        ry,
      );
      ry += 5.4;
    });

    // 6. Full-Width HELD BY FLY FOREIGN Checklist Card (4 presets + custom docs)
    const heldY = 107;
    const customRows = customHeldItems.length > 0 ? Math.ceil(customHeldItems.length / 2) : 0;
    const heldH = 29 + customRows * 7.5;
    doc.setFillColor(255, 247, 251);
    doc.setDrawColor(244, 198, 220);
    doc.roundedRect(margin, heldY, contentW, heldH, 3, 3, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.6);
    doc.setTextColor(226, 19, 110);
    doc.text('HELD BY FLY FOREIGN — ORIGINAL DOCUMENTS CHECKLIST', margin + 5, heldY + 6.5);
    doc.setFontSize(7.2);
    doc.setTextColor(100, 116, 139);
    doc.text(`${resolvedHeld.length} SELECTED`, pageW - margin - 5, heldY + 6.5, {
      align: 'right',
    });
    doc.setDrawColor(244, 198, 220);
    doc.line(margin, heldY + 9.5, pageW - margin, heldY + 9.5);

    const hCol1 = margin + 5;
    const hCol2 = margin + contentW / 2 + 2;
    PDF_HELD_PRESETS.forEach((label, pIdx) => {
      const colX = pIdx % 2 === 0 ? hCol1 : hCol2;
      const rowY = heldY + 15 + Math.floor(pIdx / 2) * 7.5;
      const checked = heldLowerSet.has(label.toLowerCase());
      drawVectorCheckbox(doc, colX, rowY - 2.7, checked);
      doc.setFont('helvetica', checked ? 'bold' : 'normal');
      doc.setFontSize(8.6);
      doc.setTextColor(checked ? 15 : 100, checked ? 23 : 116, checked ? 42 : 139);
      doc.text(`${pIdx + 1}. ${label}`, colX + 5.5, rowY + 0.3);
    });

    if (customHeldItems.length > 0) {
      customHeldItems.forEach((item, cIdx) => {
        const colX = cIdx % 2 === 0 ? hCol1 : hCol2;
        const rowY = heldY + 30 + Math.floor(cIdx / 2) * 7.5;
        drawVectorCheckbox(doc, colX, rowY - 2.7, true);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.6);
        doc.setTextColor(15, 23, 42);
        const clipped =
          doc.splitTextToSize(`${item} (Custom)`, contentW / 2 - 14)[0] ?? item;
        doc.text(clipped, colX + 5.5, rowY + 0.3);
      });
    }

    // 7. Bottom Verification Row: Left = Working Branded QR Code ("SCAN TO VERIFY") | Right = App / Order & Notes (App/Order at bottom per Step 6)
    const verifyRowY = Math.min(heldY + heldH + 7, 158);
    const qrCardW = 38;
    const qrCardH = 46;
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(margin, verifyRowY, qrCardW, qrCardH, 3, 3, 'FD');
    if (qrDataUrl) {
      doc.addImage(qrDataUrl, 'PNG', margin + 4, verifyRowY + 3, 30, 30);
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(15, 23, 42);
    doc.text('SCAN TO VERIFY', margin + qrCardW / 2, verifyRowY + 38.5, {
      align: 'center',
    });
    doc.setFont('courier', 'bold');
    doc.setFontSize(6.2);
    doc.setTextColor(226, 19, 110);
    doc.text(input.barcodeCode, margin + qrCardW / 2, verifyRowY + 42.8, {
      align: 'center',
    });

    const sumX = margin + qrCardW + 6;
    const sumW = contentW - qrCardW - 6;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(sumX, verifyRowY, sumW, qrCardH, 3, 3, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(148, 163, 184);
    doc.text('HANDOVER SUMMARY & REFERENCE', sumX + 5, verifyRowY + 6.5);

    let sy = verifyRowY + 13;
    if (input.categoryLabel || input.destination) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(71, 85, 105);
      doc.text('Service File:', sumX + 5, sy);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(15, 23, 42);
      const svcText = [input.categoryLabel, input.destination].filter(Boolean).join(' • ');
      doc.text(doc.splitTextToSize(svcText, sumW - 36)[0] ?? svcText, sumX + 30, sy);
      sy += 6;
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text('Remarks:', sumX + 5, sy);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(15, 23, 42);
    const remarksText = input.internalRemarks?.trim() || 'Original documents verified and recorded at office desk.';
    const remarkLines = (doc.splitTextToSize(remarksText, sumW - 36) as string[]).slice(0, 2);
    doc.text(remarkLines, sumX + 30, sy);

    // App / Order explicitly positioned at the bottom of the form card (Step 6)
    const appOrderY = verifyRowY + qrCardH - 8.5;
    doc.setDrawColor(226, 232, 240);
    doc.line(sumX + 5, appOrderY - 4.5, sumX + sumW - 5, appOrderY - 4.5);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text('App / Order:', sumX + 5, appOrderY + 1);
    doc.setFont('courier', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(226, 19, 110);
    doc.text(`${input.caseCode} / ${input.orderCode}`, sumX + 30, appOrderY + 1);

    // 8. 3-Column Corporate Signature Footer (Step 6: 1. Authorized By, 2. Delivered By, 3. Received By)
    const sigY = 264;
    const sigW = 46;
    const sigPositions = [
      { x: margin + 2, title: 'Authorized By', sub: `${company.companyName || 'Fly Foreign'} Authority` },
      { x: (pageW - sigW) / 2, title: 'Delivered By', sub: 'Office Representative' },
      { x: pageW - margin - sigW - 2, title: 'Received By', sub: 'Client / Authorized Receiver' },
    ];
    sigPositions.forEach((sp) => {
      doc.setDrawColor(148, 163, 184);
      doc.setLineWidth(0.35);
      doc.line(sp.x, sigY, sp.x + sigW, sigY);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.2);
      doc.setTextColor(15, 23, 42);
      doc.text(sp.title, sp.x + sigW / 2, sigY + 4.5, { align: 'center' });
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.8);
      doc.setTextColor(100, 116, 139);
      doc.text(sp.sub, sp.x + sigW / 2, sigY + 8.5, { align: 'center' });
    });

    // 9. Large Centered Corporate Logo Watermark (matching Payment Invoice)
    if (logoMeta) {
      doc.saveGraphicsState();
      const GStateCtor = (
        doc as unknown as {
          GState?: new (opts: { opacity: number }) => unknown;
        }
      ).GState;
      if (GStateCtor) {
        doc.setGState(new GStateCtor({ opacity: 0.09 }));
      }
      const wmW = 155;
      const wmH = (logoMeta.height / logoMeta.width) * wmW;
      doc.addImage(
        logoMeta.dataUrl,
        'PNG',
        (pageW - wmW) / 2,
        (pageH - wmH) / 2 + 4,
        wmW,
        wmH,
      );
      doc.restoreGraphicsState();
    }
  });

  doc.save(`${input.barcodeCode}-2Copy-Passport-Delivery-Record.pdf`);
}

export const downloadPassportDeliveryRecordPdf = downloadCustodyBarcodeStickerPdf;

export function downloadBarcodeOnlyPdf(barcodeCode: string) {
  const cleanCode = (barcodeCode || 'FF-DOC-00000000').trim().toUpperCase();
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: [80, 34],
    compress: true,
  });

  const pageW = 80;
  const padX = 6;

  drawVectorCode39Barcode(doc, cleanCode, padX, 5.5, pageW - padX * 2, 16.5);

  doc.setFont('courier', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(cleanCode, pageW / 2, 28.5, { align: 'center' });

  doc.save(`${cleanCode}-Barcode-Only.pdf`);
}

export interface ClientIdCardPdfInput {
  customerName: string;
  customerCode: string;
  barcodeCode: string;
  phone: string;
  passportNumber?: string | null;
  photoUrl?: string | null;
}

async function loadCircularPhotoDataUrl(url: string): Promise<string | null> {
  if (typeof window === 'undefined' || !url) return null;
  try {
    const res = await fetch(url, { credentials: 'include' });
    if (!res.ok) return null;
    const blob = await res.blob();
    const objUrl = URL.createObjectURL(blob);
    try {
      return await new Promise<string | null>((resolve) => {
        const img = new Image();
        img.onload = () => {
          try {
            const size = 240;
            const canvas = document.createElement('canvas');
            canvas.width = size;
            canvas.height = size;
            const ctx = canvas.getContext('2d');
            if (!ctx) return resolve(null);

            ctx.clearRect(0, 0, size, size);
            ctx.save();
            ctx.beginPath();
            ctx.arc(size / 2, size / 2, size / 2 - 6, 0, Math.PI * 2);
            ctx.closePath();
            ctx.clip();

            const scale = Math.max(size / img.naturalWidth, size / img.naturalHeight);
            const dw = img.naturalWidth * scale;
            const dh = img.naturalHeight * scale;
            ctx.drawImage(img, (size - dw) / 2, (size - dh) / 2, dw, dh);
            ctx.restore();

            ctx.strokeStyle = '#E2136E';
            ctx.lineWidth = 6;
            ctx.beginPath();
            ctx.arc(size / 2, size / 2, size / 2 - 4, 0, Math.PI * 2);
            ctx.stroke();

            resolve(canvas.toDataURL('image/png'));
          } catch {
            resolve(null);
          }
        };
        img.onerror = () => resolve(null);
        img.src = objUrl;
      });
    } finally {
      URL.revokeObjectURL(objUrl);
    }
  } catch {
    return null;
  }
}

/**
 * Downloads a compact, clean Client Identification Card PDF (NO QR code):
 * Client Photo, Name, Customer ID, Scannable Barcode, Phone Number, and Passport Number.
 */
export async function downloadClientIdCardPdf(input: ClientIdCardPdfInput) {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: [160, 74],
    compress: true,
  });

  const pageW = 160;
  const margin = 10;
  const company = getCompanySettingsSnapshot();
  const companyTitle = (company.companyName || 'FLY FOREIGN').toUpperCase();
  const photoDataUrl = input.photoUrl
    ? await loadCircularPhotoDataUrl(input.photoUrl)
    : null;

  // Top Corporate Pink Accent Bar
  doc.setFillColor(226, 19, 110);
  doc.rect(0, 0, pageW, 2.5, 'F');

  // Client Photo (or clean initials circle)
  const photoSize = 24;
  const photoX = margin;
  const photoY = 12;
  if (photoDataUrl) {
    doc.addImage(photoDataUrl, 'PNG', photoX, photoY, photoSize, photoSize);
  } else {
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(226, 19, 110);
    doc.setLineWidth(0.7);
    doc.circle(photoX + photoSize / 2, photoY + photoSize / 2, photoSize / 2, 'FD');
    const initials = input.customerName
      .replace(/^(Mr\.|Ms\.|Mrs\.|Miss\.|Dr\.)\s*/i, '')
      .trim()
      .slice(0, 2)
      .toUpperCase();
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(71, 85, 105);
    doc.text(initials || 'CL', photoX + photoSize / 2, photoY + photoSize / 2 + 4, {
      align: 'center',
    });
  }

  // Center-Left: Company Header + Client Name + Customer ID
  const infoX = photoX + photoSize + 6;
  const infoMaxW = 64;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(226, 19, 110);
  const titleLines = doc.splitTextToSize(
    `${companyTitle} — CUSTOMER IDENTIFICATION CARD`,
    infoMaxW,
  );
  doc.text(titleLines, infoX, 16);

  const nameY = 16 + titleLines.length * 3.8 + 3;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.setTextColor(15, 23, 42);
  const nameLine = doc.splitTextToSize(input.customerName, infoMaxW)[0] ?? input.customerName;
  doc.text(nameLine, infoX, nameY);

  doc.setFont('courier', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Customer ID: ${input.customerCode}`, infoX, nameY + 5.8);

  // Right: Scannable Code-39 Barcode + Barcode Code
  const bcW = 48;
  const bcX = pageW - margin - bcW;
  const barcodeVal = input.barcodeCode || input.customerCode;
  drawVectorCode39Barcode(doc, barcodeVal, bcX, 14, bcW, 14);
  doc.setFont('courier', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  doc.text(barcodeVal, bcX + bcW / 2, 32.5, { align: 'center' });

  // Horizontal Divider
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.35);
  doc.line(margin, 44, pageW - margin, 44);

  // Bottom Row: Phone Number & Passport Number
  const rowY = 54.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(100, 116, 139);
  doc.text('Phone:', margin, rowY);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(input.phone || '—', margin + 13.5, rowY);

  const passX = pageW / 2 + 4;
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(100, 116, 139);
  doc.text('Passport:', passX, rowY);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(input.passportNumber?.trim() || 'Not Provided', passX + 17.5, rowY);

  doc.save(`${input.customerCode}-Client-ID-Card.pdf`);
}
