import { jsPDF } from 'jspdf';
import {
  findCurrencyByCode,
  formatCurrencyAmountPdf,
} from '@fly-foreign/shared';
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

export interface CorporateInvoicePdfInput {
  invoiceNumber: string;
  issuedAt: string;
  qrVerifyToken: string;
  verifyUrl: string;
  subtotal: number;
  discount: number;
  taxAmount?: number;
  invoiceStatus?: string;
  totalAmount: number;
  paidAmount: number;
  dueAmount: number;
  customerCode: string;
  barcodeCode: string;
  customerName: string;
  customerPhone: string;
  customerWhatsapp: string;
  customerAddress: string;
  orderCode: string;
  categoryLabel: string;
  paymentCategory?: string | null;
  destination: string;
  branchName: string;
  branchCode: string;
  branchAddress: string;
  branchPhone: string;
  branchEmail?: string | null;
  showBdt?: boolean;
  showAdditionalCurrency?: boolean;
  additionalCurrencyCode?: string | null;
  additionalCurrencyAmount?: number | null;
}

export async function downloadCorporateInvoicePdf(
  inv: CorporateInvoicePdfInput,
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

  const qrDataUrl = await generateBrandedQrDataUrl(inv.verifyUrl, 360);
  const termsBoxUrl = company.termsEnabled
    ? renderTermsBoxDataUrl(contentW, 16, company.termsText)
    : null;

  const normalizedInvStatus = String(inv.invoiceStatus || '').trim().toUpperCase();
  const statusLabel =
    normalizedInvStatus === 'REFUNDED'
      ? 'REFUNDED'
      : normalizedInvStatus === 'CANCELLED'
        ? 'CANCELLED'
        : inv.dueAmount <= 0 && inv.totalAmount > 0
          ? 'PAID'
          : inv.paidAmount > 0
            ? 'PARTIAL'
            : 'UNPAID';

  // Display-only invoice currency configuration (never alters BDT accounting)
  const addCode = inv.additionalCurrencyCode
    ? String(inv.additionalCurrencyCode).trim().toUpperCase()
    : null;
  const addAmount =
    inv.additionalCurrencyAmount !== undefined && inv.additionalCurrencyAmount !== null
      ? Number(inv.additionalCurrencyAmount)
      : NaN;
  const addCurrencyMeta = addCode ? findCurrencyByCode(addCode) : null;
  const showAdditional = Boolean(
    inv.showAdditionalCurrency && addCurrencyMeta && Number.isFinite(addAmount) && addAmount > 0,
  );
  // Safe fallback: if both options are somehow disabled, retain BDT display
  const showBdt =
    inv.showBdt !== undefined && inv.showBdt !== null
      ? Boolean(inv.showBdt) || !showAdditional
      : true;
  const formattedAdditional =
    showAdditional && addCurrencyMeta
      ? formatCurrencyAmountPdf(addAmount, addCurrencyMeta.code)
      : '';

  const copies = [0, 1];

  copies.forEach((_, idx) => {
    if (idx > 0) doc.addPage();

    // Top Accent Bar
    doc.setFillColor(226, 19, 110);
    doc.rect(0, 0, pageW, 2.5, 'F');

    // Header Left: Bigger Logo + Branch Info
    if (logoMeta) {
      const logoH = 21;
      const logoW = Math.min(68, (logoMeta.width / logoMeta.height) * logoH);
      doc.addImage(logoMeta.dataUrl, 'PNG', margin, 6.5, logoW, logoH);
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    const branchHeading = `${inv.branchName}${inv.branchCode ? ` (${inv.branchCode})` : ''}`;
    doc.text(doc.splitTextToSize(branchHeading, 122)[0] ?? branchHeading, margin, 29.8);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.4);
    doc.setTextColor(71, 85, 105);
    const headerAddr = (inv.branchAddress || company.address || '').trim();
    const headerPhone = (inv.branchPhone || company.phone || '').trim();
    const headerEmail = (inv.branchEmail || company.email || '').trim();
    const contactParts = [
      headerPhone ? `Tel: ${headerPhone}` : '',
      headerEmail,
    ].filter(Boolean);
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

    // Header Right: Deterministic Scannable Code-39 Barcode
    const bcW = 52;
    const bcX = pageW - margin - bcW;
    drawVectorCode39Barcode(doc, inv.barcodeCode, bcX, 9.5, bcW, 12.5);
    doc.setFont('courier', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(15, 23, 42);
    doc.text(inv.barcodeCode, bcX + bcW / 2, 26, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(148, 163, 184);
    doc.text(`Scannable ID (${inv.barcodeCode})`, bcX + bcW / 2, 29.5, {
      align: 'center',
    });

    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.35);
    doc.line(margin, 39.2, pageW - margin, 39.2);

    // Title Row + Status Pill
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14.5);
    doc.setTextColor(15, 23, 42);
    doc.text(`Official Service Invoice — ${inv.invoiceNumber}`, margin, 47.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(100, 116, 139);
    doc.text(`Official Invoice • Issued ${inv.issuedAt}`, margin, 53);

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
    doc.roundedRect(pageW - margin - 26, 42.5, 26, 7.5, 3.5, 3.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.text(statusLabel, pageW - margin - 13, 47.5, { align: 'center' });

    // 2-Column Rounded Metadata Cards
    const cardY = 60;
    const cardW = (contentW - 6) / 2;
    const cardH = 35;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(margin, cardY, cardW, cardH, 3, 3, 'FD');
    doc.roundedRect(margin + cardW + 6, cardY, cardW, cardH, 3, 3, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(148, 163, 184);
    doc.text('BILLED TO / RECIPIENT', margin + 5, cardY + 6.5);
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text(inv.customerName, margin + 5, cardY + 13);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text(`Phone: ${inv.customerPhone}`, margin + 5, cardY + 19);
    doc.text(`WhatsApp: ${inv.customerWhatsapp}`, margin + 5, cardY + 24);
    doc.text(
      doc.splitTextToSize(`Address: ${inv.customerAddress || '—'}`, cardW - 10)[0] ?? '',
      margin + 5,
      cardY + 29,
    );

    const rx = margin + cardW + 11;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(148, 163, 184);
    doc.text('DOCUMENT & VERIFICATION', rx, cardY + 6.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text('Document ID:', rx, cardY + 13);
    doc.setFont('courier', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(inv.invoiceNumber, rx + 28, cardY + 13);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text('Order Ref:', rx, cardY + 19);
    doc.setFont('courier', 'bold');
    doc.setTextColor(226, 19, 110);
    doc.text(inv.orderCode, rx + 28, cardY + 19);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text('Customer ID:', rx, cardY + 24);
    doc.setFont('courier', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(inv.customerCode, rx + 28, cardY + 24);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text('Verify Code:', rx, cardY + 29);
    doc.setFont('courier', 'bold');
    doc.setTextColor(67, 56, 202);
    doc.text(inv.qrVerifyToken.slice(0, 14).toUpperCase(), rx + 28, cardY + 29);

    // Line-Item Table
    const tblY = 104;
    const hasPaymentCategory = Boolean(inv.paymentCategory?.trim());
    const tblH = hasPaymentCategory ? 30 : 25;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(margin, tblY, contentW, tblH, 3, 3, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(100, 116, 139);
    doc.text('DESCRIPTION OF SERVICES', margin + 5, tblY + 6.5);
    doc.text('DESTINATION', margin + 95, tblY + 6.5);
    doc.text('STATUS', margin + 128, tblY + 6.5);
    const amountColHeading =
      showBdt && showAdditional
        ? 'AMOUNT'
        : !showBdt && showAdditional && addCurrencyMeta
          ? `AMOUNT (${addCurrencyMeta.code})`
          : 'AMOUNT (BDT)';
    doc.text(amountColHeading, pageW - margin - 5, tblY + 6.5, { align: 'right' });
    doc.line(margin, tblY + 9.5, pageW - margin, tblY + 9.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    const primaryDesc = hasPaymentCategory
      ? inv.paymentCategory!.trim()
      : inv.categoryLabel;
    doc.text(doc.splitTextToSize(primaryDesc, 86)[0] ?? primaryDesc, margin + 5, tblY + 15.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    if (hasPaymentCategory) {
      doc.text(
        `Payment Category • Service: ${inv.categoryLabel}`,
        margin + 5,
        tblY + 20.5,
      );
      doc.text(`Order Ref: ${inv.orderCode}`, margin + 5, tblY + 25.5);
    } else {
      doc.text(`Order Ref: ${inv.orderCode}`, margin + 5, tblY + 21);
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text(inv.destination || 'Global', margin + 95, tblY + 17.5);
    doc.text(
      inv.dueAmount <= 0 && inv.totalAmount > 0 ? 'Completed' : 'In Progress',
      margin + 128,
      tblY + 17.5,
    );
    doc.setFont('helvetica', 'bold');
    if (showBdt && showAdditional && addCurrencyMeta) {
      doc.setTextColor(15, 23, 42);
      doc.text(
        `BDT ${inv.subtotal.toLocaleString('en-US', { minimumFractionDigits: 2 })}`,
        pageW - margin - 5,
        tblY + 16,
        { align: 'right' },
      );
      doc.setFontSize(8);
      doc.setTextColor(226, 19, 110);
      doc.text(
        `${addCurrencyMeta.code}: ${formattedAdditional}`,
        pageW - margin - 5,
        tblY + 21.5,
        { align: 'right' },
      );
    } else if (!showBdt && showAdditional && addCurrencyMeta) {
      doc.setTextColor(15, 23, 42);
      doc.text(
        formattedAdditional,
        pageW - margin - 5,
        tblY + 17.5,
        { align: 'right' },
      );
    } else {
      doc.setTextColor(15, 23, 42);
      doc.text(
        `BDT ${inv.subtotal.toLocaleString('en-US', { minimumFractionDigits: 2 })}`,
        pageW - margin - 5,
        tblY + 17.5,
        { align: 'right' },
      );
    }

    // Bottom Split: Official Notice + Summary Card
    const sumY = 140;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text('OFFICIAL CORPORATE DOCUMENT', margin, sumY + 5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `This document is digitally registered by ${company.companyName || 'Fly Foreign'}.`,
      margin,
      sumY + 10.5,
    );
    doc.text(
      'Scan the QR code below to verify authenticity and real-time status.',
      margin,
      sumY + 14.5,
    );

    const sCardX = margin + cardW + 6;
    let sCardH = 34;
    if (!showBdt && showAdditional && addCurrencyMeta) {
      // Scenario C: Additional Currency Only — zero BDT exposed
      sCardH = 26;
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(226, 232, 240);
      doc.roundedRect(sCardX, sumY, cardW, sCardH, 3, 3, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.2);
      doc.setTextColor(148, 163, 184);
      doc.text('INVOICE TOTAL', sCardX + 5, sumY + 7.5);
      doc.setDrawColor(226, 232, 240);
      doc.line(sCardX + 5, sumY + 10.5, pageW - margin - 5, sumY + 10.5);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(15, 23, 42);
      doc.text(`${addCurrencyMeta.code}:`, sCardX + 5, sumY + 19.5);
      doc.setTextColor(226, 19, 110);
      doc.text(formattedAdditional, pageW - margin - 5, sumY + 19.5, {
        align: 'right',
      });
    } else {
      // Scenario A (Both Currencies) or Scenario B (BDT Only)
      const hasDiscount = inv.discount > 0;
      const hasTax = Number(inv.taxAmount ?? 0) > 0;
      const hasDue = inv.dueAmount > 0;
      let rowCount = 2; // Total Payable + Paid Amount
      if (showAdditional && addCurrencyMeta) rowCount += 1;
      if (hasDiscount) rowCount += 1;
      if (hasTax) rowCount += 1;
      if (hasDue) rowCount += 1;
      sCardH = 14 + rowCount * 6.8 + (hasDue ? 4.5 : 2.5);
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(226, 232, 240);
      doc.roundedRect(sCardX, sumY, cardW, sCardH, 3, 3, 'FD');
      let sy = sumY + 8;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(71, 85, 105);
      doc.text('Total Payable (BDT)', sCardX + 5, sy);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(15, 23, 42);
      doc.text(
        `BDT ${inv.totalAmount.toLocaleString('en-US', { minimumFractionDigits: 2 })}`,
        pageW - margin - 5,
        sy,
        { align: 'right' },
      );
      sy += 6.8;
      if (showAdditional && addCurrencyMeta) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.6);
        doc.setTextColor(15, 23, 42);
        doc.text(`${addCurrencyMeta.code} (${addCurrencyMeta.name})`, sCardX + 5, sy);
        doc.setTextColor(226, 19, 110);
        doc.text(formattedAdditional, pageW - margin - 5, sy, { align: 'right' });
        sy += 6.8;
      }
      if (hasDiscount) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(180, 83, 9);
        doc.text('Corporate Discount', sCardX + 5, sy);
        doc.setFont('helvetica', 'bold');
        doc.text(
          `-BDT ${inv.discount.toLocaleString('en-US', { minimumFractionDigits: 2 })}`,
          pageW - margin - 5,
          sy,
          { align: 'right' },
        );
        sy += 6.8;
      }
      if (hasTax) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(71, 85, 105);
        doc.text('Tax / Extra Fee', sCardX + 5, sy);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(15, 23, 42);
        doc.text(
          `+BDT ${Number(inv.taxAmount ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}`,
          pageW - margin - 5,
          sy,
          { align: 'right' },
        );
        sy += 6.8;
      }
      if (!hasDue) {
        doc.setDrawColor(226, 232, 240);
        doc.line(sCardX + 5, sy - 2.2, pageW - margin - 5, sy - 2.2);
        sy += 3;
      }
      doc.setFont('helvetica', hasDue ? 'normal' : 'bold');
      doc.setFontSize(hasDue ? 8.5 : 9.2);
      doc.setTextColor(hasDue ? 71 : 5, hasDue ? 85 : 150, hasDue ? 105 : 105);
      doc.text('Paid Amount', sCardX + 5, sy);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(5, 150, 105);
      doc.text(
        `BDT ${inv.paidAmount.toLocaleString('en-US', { minimumFractionDigits: 2 })}`,
        pageW - margin - 5,
        sy,
        { align: 'right' },
      );
      if (hasDue) {
        sy += 4.5;
        doc.setDrawColor(226, 232, 240);
        doc.line(sCardX + 5, sy, pageW - margin - 5, sy);
        sy += 6.5;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.5);
        doc.setTextColor(225, 29, 72);
        doc.text('Remaining Balance', sCardX + 5, sy);
        doc.text(
          `BDT ${inv.dueAmount.toLocaleString('en-US', { minimumFractionDigits: 2 })}`,
          pageW - margin - 5,
          sy,
          { align: 'right' },
        );
      }
    }

    // Total Amount (In Words) + Bengali & English Terms & Conditions Box
    const wordsY = Math.max(188, sumY + sCardH + 6);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    let termsY = wordsY + 4.5;
    if (!showBdt && showAdditional && addCurrencyMeta) {
      doc.text(
        `Total Amount (In Words): ${amountToWords(addAmount, addCurrencyMeta.code)}`,
        margin,
        wordsY,
      );
    } else if (showBdt && showAdditional && addCurrencyMeta) {
      doc.text(
        `Total Amount (BDT In Words): ${amountToWords(inv.totalAmount, 'BDT')}`,
        margin,
        wordsY,
      );
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.6);
      doc.setTextColor(71, 85, 105);
      doc.text(
        `${addCurrencyMeta.code} Amount (In Words): ${amountToWords(addAmount, addCurrencyMeta.code)}`,
        margin,
        wordsY + 4.5,
      );
      termsY = wordsY + 8;
    } else {
      doc.text(
        `Total Amount (In Words): ${amountToWords(inv.totalAmount, 'BDT')}`,
        margin,
        wordsY,
      );
    }
    if (termsBoxUrl) {
      doc.addImage(termsBoxUrl, 'PNG', margin, Math.min(termsY, 200), contentW, 15);
    }

    // Bottom QR Card (Apple-style framed) + Signature (ONLY Authorized Corporate Signatory)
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
    doc.text(
      'Authorized Corporate Signatory',
      pageW - margin - 27,
      251.5,
      { align: 'center' },
    );

    // Large Centered Corporate Image Watermark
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

    // Footer
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, 274, pageW - margin, 274);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(15, 23, 42);
    doc.text(
      `${(company.companyName || 'Fly Foreign').toUpperCase()} • ${inv.branchName}${inv.branchCode ? ` (${inv.branchCode})` : ''}`,
      margin,
      279,
    );
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    const footerLine = company.footerText
      ? company.footerText
      : [company.address || inv.branchAddress, company.website, company.email]
          .filter(Boolean)
          .join(' • ');
    const footerLines = doc.splitTextToSize(footerLine, contentW - 35);
    doc.text(footerLines.slice(0, 2), margin, 283.5);
    doc.text(`Document ID: ${inv.invoiceNumber}`, pageW - margin, 279, {
      align: 'right',
    });
    doc.text(`Page ${idx + 1} of 2`, pageW - margin, 283.5, {
      align: 'right',
    });
  });

  doc.save(`Fly_Foreign_Invoice_${inv.invoiceNumber}.pdf`);
}
