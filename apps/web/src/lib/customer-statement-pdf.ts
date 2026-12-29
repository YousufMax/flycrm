import { jsPDF } from 'jspdf';
import { generateBrandedQrDataUrl } from './branded-qr';
import { getCompanySettingsSnapshot } from './company-settings';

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

function drawVectorCode39Barcode(
  doc: jsPDF,
  value: string,
  x: number,
  y: number,
  targetW: number,
  barH: number,
) {
  const clean = `*${(value || 'FFBC-000000')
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

  const scale = targetW / Math.max(1, cursor);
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

export interface CustomerStatementPdfInput {
  customerCode: string;
  barcodeCode: string;
  customerName: string;
  customerPhone: string;
  customerWhatsapp: string;
  customerEmail?: string | null;
  customerAddress: string;
  branchName: string;
  branchCode: string;
  branchAddress: string;
  branchPhone?: string | null;
  branchEmail?: string | null;
  assignedStaff?: string | null;
  status: string;
  totalBilled: number;
  confirmedPaid: number;
  outstandingDue: number;
  applicationsCount: number;
  verifyUrl: string;
}

export async function downloadCustomerStatementPdf(
  stmt: CustomerStatementPdfInput,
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

  const qrDataUrl = await generateBrandedQrDataUrl(stmt.verifyUrl, 360);
  const issuedDate = new Date().toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  [0, 1].forEach((idx) => {
    if (idx > 0) doc.addPage();

    doc.setFillColor(226, 19, 110);
    doc.rect(0, 0, pageW, 2.5, 'F');

    if (logoMeta) {
      const logoH = 21;
      const logoW = Math.min(68, (logoMeta.width / logoMeta.height) * logoH);
      doc.addImage(logoMeta.dataUrl, 'PNG', margin, 6.5, logoW, logoH);
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    const branchHeading = `${stmt.branchName}${stmt.branchCode ? ` (${stmt.branchCode})` : ''}`;
    doc.text(doc.splitTextToSize(branchHeading, 120)[0] ?? branchHeading, margin, 29.8);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.4);
    doc.setTextColor(71, 85, 105);
    const headerAddr = (stmt.branchAddress || company.address || '').trim();
    const headerPhone = (stmt.branchPhone || company.phone || '').trim();
    const headerEmail = (stmt.branchEmail || company.email || '').trim();
    if (headerAddr) {
      doc.text(doc.splitTextToSize(headerAddr, 120)[0] ?? headerAddr, margin, 33.4);
    }
    const contactStr = [headerPhone ? `Tel: ${headerPhone}` : '', headerEmail].filter(Boolean).join(' • ');
    if (contactStr) {
      doc.text(doc.splitTextToSize(contactStr, 120)[0] ?? contactStr, margin, headerAddr ? 36.8 : 33.4);
    }

    const bcW = 54;
    const bcX = pageW - margin - bcW;
    drawVectorCode39Barcode(doc, stmt.barcodeCode, bcX, 9.5, bcW, 12.5);
    doc.setFont('courier', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(15, 23, 42);
    doc.text(stmt.barcodeCode, bcX + bcW / 2, 26, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(148, 163, 184);
    doc.text(`Scannable ID (${stmt.barcodeCode})`, bcX + bcW / 2, 29.5, {
      align: 'center',
    });

    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.35);
    doc.line(margin, 38.5, pageW - margin, 38.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(15, 23, 42);
    doc.text(`Customer Profile & Statement — ${stmt.customerCode}`, margin, 48.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(100, 116, 139);
    doc.text(`Official Statement • Issued ${issuedDate}`, margin, 54);

    doc.setFillColor(236, 253, 245);
    doc.setDrawColor(167, 243, 208);
    doc.roundedRect(pageW - margin - 26, 43.5, 26, 7.5, 3.5, 3.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(4, 120, 87);
    doc.text(stmt.status || 'ACTIVE', pageW - margin - 13, 48.5, {
      align: 'center',
    });

    const cardY = 61;
    const cardW = (contentW - 6) / 2;
    const cardH = 35;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(margin, cardY, cardW, cardH, 3, 3, 'FD');
    doc.roundedRect(margin + cardW + 6, cardY, cardW, cardH, 3, 3, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(148, 163, 184);
    doc.text('CUSTOMER DETAILS', margin + 5, cardY + 6.5);
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text(stmt.customerName, margin + 5, cardY + 13);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text(`Phone: ${stmt.customerPhone}`, margin + 5, cardY + 19);
    doc.text(`WhatsApp: ${stmt.customerWhatsapp}`, margin + 5, cardY + 24);
    doc.text(
      doc.splitTextToSize(`Address: ${stmt.customerAddress || '—'}`, cardW - 10)[0] ?? '',
      margin + 5,
      cardY + 29,
    );

    const rx = margin + cardW + 11;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(148, 163, 184);
    doc.text('ACCOUNT & VERIFICATION', rx, cardY + 6.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text('Customer ID:', rx, cardY + 13);
    doc.setFont('courier', 'bold');
    doc.setTextColor(226, 19, 110);
    doc.text(stmt.customerCode, rx + 28, cardY + 13);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text('Barcode ID:', rx, cardY + 19);
    doc.setFont('courier', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(stmt.barcodeCode, rx + 28, cardY + 19);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text('Applications:', rx, cardY + 24);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(`${stmt.applicationsCount} Active File(s)`, rx + 28, cardY + 24);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text('Consultant:', rx, cardY + 29);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(stmt.assignedStaff || `${company.companyName || 'Fly Foreign'} Staff`, rx + 28, cardY + 29);

    const sumY = 108;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text('OFFICIAL CORPORATE STATEMENT', margin, sumY + 5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `This statement is digitally registered by ${company.companyName || 'Fly Foreign'}.`,
      margin,
      sumY + 10.5,
    );
    doc.text(
      'Scan the QR code below to verify live application & payment status.',
      margin,
      sumY + 14.5,
    );

    const sCardX = margin + cardW + 6;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(sCardX, sumY, cardW, 34, 3, 3, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text('Total Billed', sCardX + 5, sumY + 8);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(
      `BDT ${stmt.totalBilled.toLocaleString('en-US', { minimumFractionDigits: 2 })}`,
      pageW - margin - 5,
      sumY + 8,
      { align: 'right' },
    );
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text('Confirmed Paid', sCardX + 5, sumY + 15);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(5, 150, 105);
    doc.text(
      `BDT ${stmt.confirmedPaid.toLocaleString('en-US', { minimumFractionDigits: 2 })}`,
      pageW - margin - 5,
      sumY + 15,
      { align: 'right' },
    );
    doc.setDrawColor(226, 232, 240);
    doc.line(sCardX + 5, sumY + 20, pageW - margin - 5, sumY + 20);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(225, 29, 72);
    doc.text('Outstanding Due', sCardX + 5, sumY + 27.5);
    doc.text(
      `BDT ${stmt.outstandingDue.toLocaleString('en-US', { minimumFractionDigits: 2 })}`,
      pageW - margin - 5,
      sumY + 27.5,
      { align: 'right' },
    );

    // Apple-Style Framed QR Card + ONLY Authorized Corporate Signatory
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.35);
    doc.roundedRect(margin, 217, 34, 41, 3, 3, 'FD');
    doc.addImage(qrDataUrl, 'PNG', margin + 3, 220, 28, 28);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(15, 23, 42);
    doc.text('SCAN TO VERIFY', margin + 17, 253.5, { align: 'center' });

    doc.setDrawColor(100, 116, 139);
    doc.setLineWidth(0.45);
    doc.line(pageW - margin - 54, 246, pageW - margin, 246);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(15, 23, 42);
    doc.text('Authorized Corporate Signatory', pageW - margin - 27, 251.5, {
      align: 'center',
    });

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

    doc.setDrawColor(226, 232, 240);
    doc.line(margin, 274, pageW - margin, 274);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(15, 23, 42);
    doc.text(
      `${(company.companyName || 'Fly Foreign').toUpperCase()} • ${stmt.branchName}${stmt.branchCode ? ` (${stmt.branchCode})` : ''}`,
      margin,
      279,
    );
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    const footerLine = company.footerText
      ? company.footerText
      : [company.address || stmt.branchAddress, company.website, company.email]
          .filter(Boolean)
          .join(' • ');
    const footerLines = doc.splitTextToSize(footerLine, contentW - 35);
    doc.text(footerLines.slice(0, 2), margin, 283.5);
    doc.text(`Document ID: ${stmt.customerCode}`, pageW - margin, 279, {
      align: 'right',
    });
    doc.text(`Page ${idx + 1} of 2`, pageW - margin, 283.5, { align: 'right' });
  });

  doc.save(`Fly_Foreign_Statement_${stmt.customerCode}.pdf`);
}
