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
  const rects: Array<{ rx: number; rw: number }> = [];
  let cursor = 0;

  for (let c = 0; c < clean.length; c++) {
    const pattern = CODE39_MAP[clean[c]] ?? CODE39_MAP['-'];
    for (let i = 0; i < pattern.length; i++) {
      const w = pattern[i] === 'w' ? 5 : 2;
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

const gap = 2;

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

export interface PaymentLedgerPdfRow {
  installmentNo: number;
  dateStr: string;
  invoiceNumber: string;
  method: string;
  paymentCategory?: string | null;
  referenceNo?: string | null;
  previousDue: number;
  paidAmount: number;
  balanceAfter: number;
}

export interface PaymentLedgerPdfInput {
  customerCode: string;
  barcodeCode: string;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  branchName: string;
  branchCode: string;
  branchAddress: string;
  branchPhone?: string | null;
  branchEmail?: string | null;
  totalBilled: number;
  totalPaid: number;
  outstandingDue: number;
  verifyUrl: string;
  rows: PaymentLedgerPdfRow[];
}

export async function downloadPaymentLedgerPdf(input: PaymentLedgerPdfInput) {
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
  const issuedDate = new Date().toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const statusLabel =
    input.outstandingDue <= 0
      ? 'PAID'
      : input.totalPaid > 0
        ? 'PARTIAL'
        : 'UNPAID';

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
    const branchHeading = `${input.branchName}${input.branchCode ? ` (${input.branchCode})` : ''}`;
    doc.text(doc.splitTextToSize(branchHeading, 120)[0] ?? branchHeading, margin, 29.8);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.4);
    doc.setTextColor(71, 85, 105);
    const headerAddr = (input.branchAddress || company.address || '').trim();
    const headerPhone = (input.branchPhone || company.phone || '').trim();
    const headerEmail = (input.branchEmail || company.email || '').trim();
    if (headerAddr) {
      doc.text(doc.splitTextToSize(headerAddr, 120)[0] ?? headerAddr, margin, 33.4);
    }
    const contactStr = [headerPhone ? `Tel: ${headerPhone}` : '', headerEmail].filter(Boolean).join(' • ');
    if (contactStr) {
      doc.text(doc.splitTextToSize(contactStr, 120)[0] ?? contactStr, margin, headerAddr ? 36.8 : 33.4);
    }

    const bcW = 54;
    const bcX = pageW - margin - bcW;
    drawVectorCode39Barcode(doc, input.barcodeCode, bcX, 9.5, bcW, 12.5);
    doc.setFont('courier', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(15, 23, 42);
    doc.text(input.barcodeCode, bcX + bcW / 2, 26, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(148, 163, 184);
    doc.text(`Scannable ID (${input.barcodeCode})`, bcX + bcW / 2, 29.5, {
      align: 'center',
    });

    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.35);
    doc.line(margin, 38.5, pageW - margin, 38.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(15, 23, 42);
    doc.text(
      `Payment Running Ledger — ${input.customerCode}`,
      margin,
      48.5,
    );
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(100, 116, 139);
    doc.text(`Official Payment Statement • Issued ${issuedDate}`, margin, 54);

    if (statusLabel === 'PAID') {
      doc.setFillColor(236, 253, 245);
      doc.setDrawColor(167, 243, 208);
      doc.setTextColor(4, 120, 87);
    } else if (statusLabel === 'PARTIAL') {
      doc.setFillColor(255, 251, 235);
      doc.setDrawColor(253, 230, 138);
      doc.setTextColor(180, 83, 9);
    } else {
      doc.setFillColor(255, 241, 242);
      doc.setDrawColor(254, 205, 211);
      doc.setTextColor(190, 18, 60);
    }
    doc.roundedRect(pageW - margin - 26, 43.5, 26, 7.5, 3.5, 3.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.text(statusLabel, pageW - margin - 13, 48.5, { align: 'center' });

    // Summary Strip
    const cardY = 60;
    const cardW = (contentW - 6) / 2;
    const cardH = 28;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(margin, cardY, cardW, cardH, 3, 3, 'FD');
    doc.roundedRect(margin + cardW + 6, cardY, cardW, cardH, 3, 3, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(148, 163, 184);
    doc.text('CLIENT DETAILS', margin + 5, cardY + 6);
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text(input.customerName, margin + 5, cardY + 12);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(71, 85, 105);
    doc.text(`Phone: ${input.customerPhone}`, margin + 5, cardY + 17.5);
    doc.text(
      doc.splitTextToSize(`Address: ${input.customerAddress || '—'}`, cardW - 10)[0] ?? '',
      margin + 5,
      cardY + 22.5,
    );

    const rx = margin + cardW + 11;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(148, 163, 184);
    doc.text('ACCOUNT BALANCE SUMMARY', rx, cardY + 6);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text('Total Billed:', rx, cardY + 12);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(`BDT ${input.totalBilled.toLocaleString()}`, pageW - margin - 5, cardY + 12, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text('Total Paid:', rx, cardY + 17.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(5, 150, 105);
    doc.text(`BDT ${input.totalPaid.toLocaleString()}`, pageW - margin - 5, cardY + 17.5, { align: 'right' });
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(225, 29, 72);
    doc.text('Current Due:', rx, cardY + 23);
    doc.text(`BDT ${input.outstandingDue.toLocaleString()}`, pageW - margin - 5, cardY + 23, { align: 'right' });

    // Installment Running Ledger Table (summarize earlier rows if > 11 so totals never diverge)
    const tblY = 95;
    let displayRows = input.rows;
    if (input.rows.length > 11) {
      const earlier = input.rows.slice(0, input.rows.length - 10);
      const recent = input.rows.slice(-10);
      const earlierPaid = earlier.reduce((s, r) => s + r.paidAmount, 0);
      const summaryRow = {
        installmentNo: earlier.length,
        invoiceNumber: earlier[0]?.invoiceNumber ?? 'SUMMARY',
        dateStr: `Earlier #1-#${earlier.length}`,
        method: 'SUM',
        referenceNo: `${earlier.length} installments`,
        previousDue: earlier[0]?.previousDue ?? 0,
        paidAmount: earlierPaid,
        balanceAfter: earlier[earlier.length - 1]?.balanceAfter ?? 0,
      };
      displayRows = [summaryRow, ...recent];
    }
    const rowH = 9.5;
    const tblH = 11 + Math.max(1, displayRows.length) * rowH;

    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(margin, tblY, contentW, tblH, 3, 3, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text('#', margin + 4, tblY + 6.5);
    doc.text('DATE & METHOD', margin + 13, tblY + 6.5);
    doc.text('PREVIOUS DUE', margin + 104, tblY + 6.5, { align: 'right' });
    doc.text('PAID NOW', margin + 138, tblY + 6.5, { align: 'right' });
    doc.text('BALANCE AFTER', pageW - margin - 5, tblY + 6.5, { align: 'right' });
    doc.line(margin, tblY + 9.5, pageW - margin, tblY + 9.5);

    if (displayRows.length === 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.2);
      doc.setTextColor(100, 116, 139);
      doc.text('No installment payments recorded yet.', margin + 5, tblY + 16);
    } else {
      let ry = tblY + 15.5;
      displayRows.forEach((r, i) => {
        if (i > 0) {
          doc.setDrawColor(241, 245, 249);
          doc.line(margin + 4, ry - 5.5, pageW - margin - 4, ry - 5.5);
        }
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(15, 23, 42);
        doc.text(r.method === 'SUM' ? 'SUM' : `#${r.installmentNo}`, margin + 4, ry);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.8);
        doc.setTextColor(51, 65, 85);
        const desc = `${r.dateStr} - ${r.method === 'SUM' ? 'Summary' : r.method}${r.paymentCategory ? ` • ${r.paymentCategory}` : ''}${r.referenceNo ? ` (${r.referenceNo})` : ''}`;
        doc.text(doc.splitTextToSize(desc, 68)[0] ?? '', margin + 13, ry);

        doc.setFont('helvetica', 'normal');
        doc.setTextColor(100, 116, 139);
        doc.text(`BDT ${r.previousDue.toLocaleString()}`, margin + 104, ry, { align: 'right' });

        doc.setFont('helvetica', 'bold');
        doc.setTextColor(5, 150, 105);
        doc.text(`+BDT ${r.paidAmount.toLocaleString()}`, margin + 138, ry, { align: 'right' });

        doc.setFont('helvetica', 'bold');
        if (r.balanceAfter <= 0) {
          doc.setTextColor(5, 150, 105);
          doc.text('BDT 0 (PAID)', pageW - margin - 5, ry, { align: 'right' });
        } else {
          doc.setTextColor(225, 29, 72);
          doc.text(`BDT ${r.balanceAfter.toLocaleString()}`, pageW - margin - 5, ry, { align: 'right' });
        }
        ry += rowH;
      });
    }

    // Framed Branded QR + ONLY Authorized Corporate Signatory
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
      `${(company.companyName || 'Fly Foreign').toUpperCase()} • ${input.branchName}${input.branchCode ? ` (${input.branchCode})` : ''}`,
      margin,
      279,
    );
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    const footerLine = company.footerText
      ? company.footerText
      : [company.address || input.branchAddress, company.website, company.email]
          .filter(Boolean)
          .join(' • ');
    const footerLines = doc.splitTextToSize(footerLine, contentW - 35);
    doc.text(footerLines.slice(0, 2), margin, 283.5);
    doc.text(`Document ID: ${input.customerCode}`, pageW - margin, 279, {
      align: 'right',
    });
    doc.text(`Page ${idx + 1} of 2`, pageW - margin, 283.5, { align: 'right' });
  });

  doc.save(`Fly_Foreign_Payment_Ledger_${input.customerCode}.pdf`);
}
