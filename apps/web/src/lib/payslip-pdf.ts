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
  const clean = `*${(value || 'FF-PAY-0000')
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

export interface CorporatePayslipPdfInput {
  slipNo: string;
  periodMonth: string;
  employeeName: string;
  employeeCode: string;
  position: string;
  branchName: string;
  branchCode: string;
  branchAddress: string;
  branchPhone: string;
  branchEmail?: string | null;
  basicSalary: number;
  performanceAllowance: number;
  customBonus: number;
  customBonusTitle?: string | null;
  advanceDeduction: number;
  customDeduction: number;
  customDeductionTitle?: string | null;
  netPayable: number;
  status: string;
  paymentMethod?: string | null;
  referenceNo?: string | null;
  paidAt?: string | null;
}

function formatSalaryMonth(periodMonth: string): string {
  const m = String(periodMonth || '').match(/^(\d{4})-(\d{2})$/);
  if (!m) return periodMonth || '—';
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, 1));
  return dt.toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export async function downloadCorporatePayslipPdf(
  slip: CorporatePayslipPdfInput,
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

  const qrPayload = `FLY_FOREIGN|PAYSLIP|${slip.slipNo}|${slip.employeeCode}|${slip.netPayable}BDT|${slip.branchCode || 'HQ'}|${slip.status}`;
  const qrDataUrl = await generateBrandedQrDataUrl(qrPayload, 360);

  // performanceAllowance already includes customBonus, and advanceDeduction
  // already includes customDeduction. Split them for display only so totals
  // match the net payable stored on the payroll item.
  const bonusAmt = Math.max(0, slip.customBonus || 0);
  const baseAllowance = Math.max(0, slip.performanceAllowance - bonusAmt);
  const customDedAmt = Math.max(0, slip.customDeduction || 0);
  const baseDeduction = Math.max(0, slip.advanceDeduction - customDedAmt);
  const grossEarnings = slip.basicSalary + slip.performanceAllowance;
  const totalDeductions = slip.advanceDeduction;
  const isPaid = slip.status === 'PAID' || slip.status === 'APPROVED';
  const salaryMonthLabel = formatSalaryMonth(slip.periodMonth);

  [0, 1].forEach((idx) => {
    if (idx > 0) doc.addPage();

  // Top Accent Bar
  doc.setFillColor(226, 19, 110);
  doc.rect(0, 0, pageW, 2.5, 'F');

  // Header Left: Bigger Logo + Dynamic Branch Info
  if (logoMeta) {
    const logoH = 21;
    const logoW = Math.min(68, (logoMeta.width / logoMeta.height) * logoH);
    doc.addImage(logoMeta.dataUrl, 'PNG', margin, 6.5, logoW, logoH);
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  const branchHeading = `${slip.branchName}${slip.branchCode ? ` (${slip.branchCode})` : ''}`;
  doc.text(doc.splitTextToSize(branchHeading, 120)[0] ?? branchHeading, margin, 29.8);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.4);
  doc.setTextColor(71, 85, 105);
  const headerAddr = (slip.branchAddress || company.address || '').trim();
  const headerPhone = (slip.branchPhone || company.phone || '').trim();
  const headerEmail = (slip.branchEmail || company.email || '').trim();
  if (headerAddr) {
    doc.text(doc.splitTextToSize(headerAddr, 120)[0] ?? headerAddr, margin, 33.4);
  }
  const contactStr = [headerPhone ? `Tel: ${headerPhone}` : '', headerEmail].filter(Boolean).join(' • ');
  if (contactStr) {
    doc.text(doc.splitTextToSize(contactStr, 120)[0] ?? contactStr, margin, headerAddr ? 36.8 : 33.4);
  }

  // Header Right: Deterministic Scannable Code-39 Barcode
  const bcW = 54;
  const bcX = pageW - margin - bcW;
  drawVectorCode39Barcode(doc, slip.slipNo, bcX, 9.5, bcW, 12.5);
  doc.setFont('courier', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(15, 23, 42);
  doc.text(slip.slipNo, bcX + bcW / 2, 26, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(148, 163, 184);
  doc.text(`Scannable ID (${slip.slipNo})`, bcX + bcW / 2, 29.5, {
    align: 'center',
  });

  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.35);
  doc.line(margin, 38.5, pageW - margin, 38.5);

  // Title Row + Status Pill
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(15, 23, 42);
  doc.text(`Official Salary Payslip — ${salaryMonthLabel}`, margin, 48.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Salary Month: ${salaryMonthLabel} (${slip.periodMonth})${slip.paidAt ? ` • Paid ${new Date(slip.paidAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}` : ''}`,
    margin,
    54,
  );

  if (isPaid) {
    doc.setFillColor(236, 253, 245);
    doc.setDrawColor(167, 243, 208);
    doc.setTextColor(4, 120, 87);
  } else {
    doc.setFillColor(255, 251, 235);
    doc.setDrawColor(253, 230, 138);
    doc.setTextColor(180, 83, 9);
  }
  doc.roundedRect(pageW - margin - 26, 43.5, 26, 7.5, 3.5, 3.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text(slip.status, pageW - margin - 13, 48.5, { align: 'center' });

  // 2-Column Rounded Metadata Cards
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
  doc.text('EMPLOYEE DETAILS', margin + 5, cardY + 6.5);
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text(slip.employeeName, margin + 5, cardY + 13);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text(`Employee ID: ${slip.employeeCode}`, margin + 5, cardY + 19);
  doc.text(`Designation: ${slip.position || 'Staff'}`, margin + 5, cardY + 24);
  doc.text(`Branch: ${slip.branchName}`, margin + 5, cardY + 29);

  const rx = margin + cardW + 11;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(148, 163, 184);
  doc.text('PAYOUT & VERIFICATION', rx, cardY + 6.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text('Payslip ID:', rx, cardY + 13);
  doc.setFont('courier', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(slip.slipNo, rx + 28, cardY + 13);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text('Salary Month:', rx, cardY + 19);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(226, 19, 110);
  doc.text(salaryMonthLabel, rx + 28, cardY + 19);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text('Method:', rx, cardY + 24);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(slip.paymentMethod || 'Pending', rx + 28, cardY + 24);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text('Ref No:', rx, cardY + 29);
  doc.setFont('courier', 'bold');
  doc.setTextColor(67, 56, 202);
  doc.text(slip.referenceNo || '—', rx + 28, cardY + 29);

  // Earnings & Deductions Table (show Allowance / Bonus / Deduction rows only when > 0)
  const lineItems: Array<{ label: string; type: string; amount: number; isDed?: boolean }> = [
    {
      label: `Basic Monthly Salary (${salaryMonthLabel})`,
      type: 'Salary',
      amount: slip.basicSalary,
    },
  ];
  if (baseAllowance > 0) {
    lineItems.push({
      label: 'Performance / Allowance',
      type: 'Allowance',
      amount: baseAllowance,
    });
  }
  if (bonusAmt > 0) {
    lineItems.push({
      label: slip.customBonusTitle || 'Special Bonus / Commission',
      type: 'Bonus',
      amount: bonusAmt,
    });
  }
  if (baseDeduction > 0) {
    lineItems.push({
      label: 'Salary Advance Deduction',
      type: 'Deduction',
      amount: baseDeduction,
      isDed: true,
    });
  }
  if (customDedAmt > 0) {
    lineItems.push({
      label: slip.customDeductionTitle || 'Other Deduction',
      type: 'Deduction',
      amount: customDedAmt,
      isDed: true,
    });
  }

  const tblY = 105;
  const rowH = 9.5;
  const tblH = 11 + lineItems.length * rowH;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(margin, tblY, contentW, tblH, 3, 3, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(100, 116, 139);
  doc.text(
    totalDeductions > 0 ? 'DESCRIPTION OF EARNINGS & DEDUCTIONS' : 'SALARY DESCRIPTION',
    margin + 5,
    tblY + 6.5,
  );
  doc.text('TYPE', margin + 118, tblY + 6.5);
  doc.text('AMOUNT (BDT)', pageW - margin - 5, tblY + 6.5, { align: 'right' });
  doc.line(margin, tblY + 9.5, pageW - margin, tblY + 9.5);

  let ry = tblY + 15.5;
  lineItems.forEach((item, i) => {
    if (i > 0) {
      doc.setDrawColor(241, 245, 249);
      doc.line(margin + 4, ry - 5.5, pageW - margin - 4, ry - 5.5);
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text(item.label, margin + 5, ry);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(item.type, margin + 118, ry);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    if (item.isDed) {
      doc.setTextColor(225, 29, 72);
    } else {
      doc.setTextColor(15, 23, 42);
    }
    doc.text(
      `${item.isDed ? '-' : ''}BDT ${item.amount.toLocaleString('en-US', { minimumFractionDigits: 2 })}`,
      pageW - margin - 5,
      ry,
      { align: 'right' },
    );
    ry += rowH;
  });

  // Bottom Split: Notice + Summary Card
  const sumY = tblY + tblH + 10;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text('OFFICIAL CORPORATE PAYSLIP', margin, sumY + 5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `This payslip is digitally generated & registered by ${company.companyName || 'Fly Foreign'}.`,
    margin,
    sumY + 10.5,
  );
  doc.text(
    'Scan the QR code below to verify authenticity and disbursement details.',
    margin,
    sumY + 14.5,
  );

  const sCardX = margin + cardW + 6;
  const showDeductionSummary = totalDeductions > 0;
  const sCardH = showDeductionSummary ? 34 : 26;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(sCardX, sumY, cardW, sCardH, 3, 3, 'FD');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(showDeductionSummary ? 'Gross Earnings' : 'Basic Salary', sCardX + 5, sumY + 8);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text(
    `BDT ${grossEarnings.toLocaleString('en-US', { minimumFractionDigits: 2 })}`,
    pageW - margin - 5,
    sumY + 8,
    { align: 'right' },
  );
  if (showDeductionSummary) {
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(225, 29, 72);
    doc.text('Total Deductions', sCardX + 5, sumY + 15);
    doc.setFont('helvetica', 'bold');
    doc.text(
      `-BDT ${totalDeductions.toLocaleString('en-US', { minimumFractionDigits: 2 })}`,
      pageW - margin - 5,
      sumY + 15,
      { align: 'right' },
    );
  }
  const dividerY = showDeductionSummary ? sumY + 20 : sumY + 12.5;
  const netRowY = showDeductionSummary ? sumY + 27.5 : sumY + 20;
  doc.setDrawColor(226, 232, 240);
  doc.line(sCardX + 5, dividerY, pageW - margin - 5, dividerY);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(5, 150, 105);
  doc.text('Net Payable Disbursed', sCardX + 5, netRowY);
  doc.text(
    `BDT ${slip.netPayable.toLocaleString('en-US', { minimumFractionDigits: 2 })}`,
    pageW - margin - 5,
    netRowY,
    { align: 'right' },
  );

  // Apple-style Framed QR Card + Employee Signature & Authorized Corporate Signatory
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.35);
  doc.roundedRect(margin, 217, 34, 41, 3, 3, 'FD');
  doc.addImage(qrDataUrl, 'PNG', margin + 3, 220, 28, 28);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(15, 23, 42);
  doc.text('SCAN TO VERIFY', margin + 17, 253.5, { align: 'center' });

  const sigW = 54;
  const authSigX = pageW - margin - sigW; // 141..195
  const empSigX = authSigX - 20 - sigW; // 67..121 (18mm gap after QR card ending at 49)
  const sigLineY = 246;
  const empSub =
    doc.splitTextToSize((slip.employeeName || 'Employee').trim(), sigW)[0] ?? '';
  const authSub =
    doc.splitTextToSize((company.companyName || 'Fly Foreign').trim(), sigW)[0] ?? '';

  doc.setDrawColor(100, 116, 139);
  doc.setLineWidth(0.45);
  doc.line(empSigX, sigLineY, empSigX + sigW, sigLineY);
  doc.line(authSigX, sigLineY, authSigX + sigW, sigLineY);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(15, 23, 42);
  doc.text('Employee Signature', empSigX + sigW / 2, 251.5, {
    align: 'center',
  });
  doc.text('Authorized Corporate Signatory', authSigX + sigW / 2, 251.5, {
    align: 'center',
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);
  if (empSub) {
    doc.text(empSub, empSigX + sigW / 2, 255.8, { align: 'center' });
  }
  if (authSub) {
    doc.text(authSub, authSigX + sigW / 2, 255.8, { align: 'center' });
  }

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
    `${(company.companyName || 'Fly Foreign').toUpperCase()} • ${slip.branchName}${slip.branchCode ? ` (${slip.branchCode})` : ''}`,
    margin,
    279,
  );
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);
  const footerLine = company.footerText
    ? company.footerText
    : [company.address || slip.branchAddress, company.website, company.email]
        .filter(Boolean)
        .join(' • ');
  const footerLines = doc.splitTextToSize(footerLine, contentW - 35);
  doc.text(footerLines.slice(0, 2), margin, 283.5);
  doc.text(`Document ID: ${slip.slipNo}`, pageW - margin, 279, {
    align: 'right',
  });
  doc.text(`Page ${idx + 1} of 2`, pageW - margin, 283.5, { align: 'right' });
  });

  doc.save(`Fly_Foreign_Payslip_${slip.slipNo}.pdf`);
}
