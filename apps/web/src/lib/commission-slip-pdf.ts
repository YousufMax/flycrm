import { jsPDF } from 'jspdf';
import { getCompanySettingsSnapshot } from './company-settings';
import { amountToWords } from './number-to-words';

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
  const clean = `*${(value || 'FF-COM-0000')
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

export interface CommissionSlipPdfInput {
  slipNumber: string;
  employeeName: string;
  employeeCode: string;
  position?: string | null;
  caseCode: string;
  serviceCategory: string;
  customerName?: string | null;
  customerCode?: string | null;
  baseAmount: number;
  commissionAmount: number;
  ruleLabel: string;
  status: string;
  issuedAt: string;
  branchName?: string | null;
  branchCode?: string | null;
  branchAddress?: string | null;
  branchCity?: string | null;
  branchPhone?: string | null;
  branchEmail?: string | null;
}

/**
 * Generates an official A4 Corporate Commission Slip PDF using saved Company Settings
 * and the commission's actual associated Branch Management record.
 */
export async function downloadCommissionSlipPdf(input: CommissionSlipPdfInput) {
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

  const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
  const isSettled = input.status.toUpperCase() === 'SETTLED';
  const branchTitle = input.branchName
    ? `${input.branchName}${input.branchCode ? ` (${input.branchCode})` : ''}`
    : 'Branch Not Assigned';
  const rawAddr = (input.branchAddress || '').trim();
  const rawCity = (input.branchCity || '').trim();
  const branchAddrLine =
    rawAddr && rawCity && !rawAddr.toLowerCase().includes(rawCity.toLowerCase())
      ? `${rawAddr}, ${rawCity}`
      : rawAddr || rawCity;

  // 1. Top Corporate Pink Accent Bar
  doc.setFillColor(226, 19, 110);
  doc.rect(0, 0, pageW, 2.5, 'F');

  // 2. Header Left: Company Logo + Actual Branch Info + Company Contact
  if (logoMeta) {
    const logoH = 20;
    const logoW = Math.min(66, (logoMeta.width / logoMeta.height) * logoH);
    doc.addImage(logoMeta.dataUrl, 'PNG', margin, 6.5, logoW, logoH);
  } else {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(226, 19, 110);
    doc.text(company.companyName || 'Fly Foreign', margin, 18);
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text(doc.splitTextToSize(branchTitle, 118)[0] ?? branchTitle, margin, 29.8);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.4);
  doc.setTextColor(71, 85, 105);
  const resolvedAddr = (branchAddrLine || company.address || '').trim();
  const resolvedPhone = (input.branchPhone || company.phone || '').trim();
  const resolvedEmail = (input.branchEmail || company.email || '').trim();
  if (resolvedAddr) {
    doc.text(doc.splitTextToSize(resolvedAddr, 118)[0] ?? resolvedAddr, margin, 33.4);
  }
  const contactLine = [
    resolvedPhone ? `Tel: ${resolvedPhone}` : '',
    resolvedEmail,
  ]
    .filter(Boolean)
    .join('  •  ');
  if (contactLine) {
    doc.text(
      doc.splitTextToSize(contactLine, 118)[0] ?? '',
      margin,
      resolvedAddr ? 36.8 : 33.4,
    );
  }

  // 3. Header Right: Scannable Code-39 Barcode
  const bcW = 54;
  const bcX = pageW - margin - bcW;
  drawVectorCode39Barcode(doc, input.slipNumber, bcX, 9.5, bcW, 12.5);
  doc.setFont('courier', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(15, 23, 42);
  doc.text(input.slipNumber, bcX + bcW / 2, 26, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(148, 163, 184);
  doc.text('Commission Reference Barcode', bcX + bcW / 2, 29.5, { align: 'center' });

  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.35);
  doc.line(margin, 38, pageW - margin, 38);

  // 4. Title Row + Status Pill
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(15, 23, 42);
  doc.text('OFFICIAL COMMISSION SLIP', margin, 48);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `${company.companyName || 'Fly Foreign'}  •  Issued ${input.issuedAt}`,
    margin,
    53.5,
  );

  // Status Pill
  const pillW = 34;
  const pillX = pageW - margin - pillW;
  if (isSettled) {
    doc.setFillColor(209, 250, 229);
    doc.setDrawColor(16, 185, 129);
    doc.setTextColor(6, 95, 70);
  } else {
    doc.setFillColor(253, 242, 248);
    doc.setDrawColor(226, 19, 110);
    doc.setTextColor(190, 24, 93);
  }
  doc.roundedRect(pillX, 43, pillW, 8.5, 4, 4, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.text(isSettled ? 'SETTLED / PAID' : 'APPROVED', pillX + pillW / 2, 48.4, {
    align: 'center',
  });

  // 5. Two-Column Metadata Cards
  const cardY = 60;
  const cardGap = 6;
  const cardW = (contentW - cardGap) / 2;
  const cardH = 38;

  // Left Card: Employee & Branch
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.3);
  doc.roundedRect(margin, cardY, cardW, cardH, 3, 3, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(226, 19, 110);
  doc.text('BENEFICIARY / EMPLOYEE DETAILS', margin + 5, cardY + 6.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(
    doc.splitTextToSize(input.employeeName || 'Employee', cardW - 10)[0] ?? '',
    margin + 5,
    cardY + 13.5,
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(71, 85, 105);
  doc.text(`Employee ID: ${input.employeeCode || '—'}`, margin + 5, cardY + 19.5);
  doc.text(`Designation: ${input.position || 'Staff'}`, margin + 5, cardY + 25);
  doc.text(
    doc.splitTextToSize(`Branch: ${branchTitle}`, cardW - 10)[0] ?? '',
    margin + 5,
    cardY + 30.5,
  );

  // Right Card: Service Case & Slip Info
  const rightX = margin + cardW + cardGap;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(rightX, cardY, cardW, cardH, 3, 3, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(226, 19, 110);
  doc.text('SERVICE FILE & SLIP METADATA', rightX + 5, cardY + 6.5);

  const metaRows: Array<[string, string]> = [
    ['Slip Number:', input.slipNumber],
    ['Service File:', input.caseCode || '—'],
    ['Service Sector:', input.serviceCategory || '—'],
    [
      'Client:',
      input.customerName
        ? `${input.customerName}${input.customerCode ? ` (${input.customerCode})` : ''}`
        : '—',
    ],
  ];
  let my = cardY + 13.5;
  metaRows.forEach(([k, v]) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(k, rightX + 5, my);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(
      doc.splitTextToSize(v, cardW - 34)[0] ?? '',
      rightX + 30,
      my,
    );
    my += 5.8;
  });

  // 6. Commission Breakdown Table
  const tblY = 106;
  doc.setFillColor(15, 23, 42);
  doc.roundedRect(margin, tblY, contentW, 9.5, 2, 2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.setTextColor(255, 255, 255);
  doc.text('DESCRIPTION', margin + 5, tblY + 6.2);
  doc.text('BASE AMOUNT', margin + 108, tblY + 6.2, { align: 'right' });
  doc.text('RULE', margin + 140, tblY + 6.2, { align: 'right' });
  doc.text('COMMISSION', pageW - margin - 5, tblY + 6.2, { align: 'right' });

  const rowY = tblY + 9.5;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(226, 232, 240);
  doc.rect(margin, rowY, contentW, 20, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`Staff Commission — ${input.serviceCategory}`, margin + 5, rowY + 8);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Ref File: ${input.caseCode}${branchAddrLine ? `  •  ${branchTitle}` : ''}`,
    margin + 5,
    rowY + 14,
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(51, 65, 85);
  doc.text(fmt(input.baseAmount), margin + 108, rowY + 11, { align: 'right' });
  doc.text(input.ruleLabel || 'Standard', margin + 140, rowY + 11, { align: 'right' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(5, 150, 105);
  doc.text(fmt(input.commissionAmount), pageW - margin - 5, rowY + 11, { align: 'right' });

  // 7. Net Payout Summary Card + Amount in Words
  const sumY = rowY + 27;
  const sumW = 84;
  const sumX = pageW - margin - sumW;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(sumX, sumY, sumW, 28, 3, 3, 'FD');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(100, 116, 139);
  doc.text('Base Eligible Amount:', sumX + 5, sumY + 8);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(fmt(input.baseAmount), sumX + sumW - 5, sumY + 8, { align: 'right' });

  doc.setDrawColor(226, 232, 240);
  doc.line(sumX + 5, sumY + 13, sumX + sumW - 5, sumY + 13);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text(isSettled ? 'Total Paid Out:' : 'Net Payable Commission:', sumX + 5, sumY + 21.5);
  doc.setFontSize(12);
  doc.setTextColor(226, 19, 110);
  doc.text(fmt(input.commissionAmount), sumX + sumW - 5, sumY + 21.5, { align: 'right' });

  // Amount in Words on Left
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('AMOUNT IN WORDS', margin, sumY + 7);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(15, 23, 42);
  const wordsLines = doc.splitTextToSize(
    amountToWords(Math.round(input.commissionAmount)),
    contentW - sumW - 8,
  );
  doc.text(wordsLines, margin, sumY + 13);

  // 8. Watermark
  if (logoMeta) {
    doc.saveGraphicsState();
    const GStateCtor = (
      doc as unknown as {
        GState?: new (opts: { opacity: number }) => unknown;
      }
    ).GState;
    if (GStateCtor) {
      doc.setGState(new GStateCtor({ opacity: 0.055 }));
    }
    const wmW = 92;
    const wmH = (logoMeta.height / logoMeta.width) * wmW;
    doc.addImage(
      logoMeta.dataUrl,
      'PNG',
      (pageW - wmW) / 2,
      (pageH - wmH) / 2,
      wmW,
      wmH,
    );
    doc.restoreGraphicsState();
  }

  // 9. Signature Lines
  const sigY = 232;
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.35);
  doc.line(margin, sigY, margin + 58, sigY);
  doc.line(pageW - margin - 58, sigY, pageW - margin, sigY);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(51, 65, 85);
  doc.text('Employee Signature', margin + 29, sigY + 5, { align: 'center' });
  doc.text('Authorized Corporate Signatory', pageW - margin - 29, sigY + 5, {
    align: 'center',
  });

  // 10. Footer
  doc.setDrawColor(226, 232, 240);
  doc.line(margin, 272, pageW - margin, 272);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(100, 116, 139);
  const footerLine =
    company.footerText?.trim() ||
    `${company.companyName || 'Fly Foreign'} • ${branchTitle}${company.website ? ` • ${company.website}` : ''}`;
  doc.text(footerLine, pageW / 2, 277.5, { align: 'center' });

  doc.save(`${input.slipNumber}-Commission-Slip.pdf`);
}
