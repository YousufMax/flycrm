import { jsPDF } from 'jspdf';

export interface JoiningLetterData {
  provisionalId: string;
  fullName: string;
  roleLabel: string;
  branchName: string;
  branchAddress?: string | null;
  branchPhone?: string | null;
  branchEmail?: string | null;
  joiningDate: string;
  probationMonths: string;
  basicSalary: string;
  currency: string;
  presentAddress: string;
  mobileNumber: string;
  email: string;
  nidOrPassport: string;
}

async function loadImageWithMeta(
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

export async function buildJoiningLetterPdf(
  data: JoiningLetterData,
): Promise<jsPDF> {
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
    (company.logoUrl ? await loadImageWithMeta(company.logoUrl) : null) ??
    (await loadImageWithMeta('/fly-foreign-logo.png')) ??
    (await loadImageWithMeta('/assets/logo.jpg'));

  [0, 1].forEach((pageIdx) => {
    if (pageIdx > 0) doc.addPage();

  // 1. Top Brand Accent Bar
  doc.setFillColor(226, 19, 110); // #E2136E
  doc.rect(0, 0, pageW, 3.5, 'F');

  // 2. Company Logo + Apple-Grade Corporate Letterhead
  if (logoMeta) {
    const logoH = 19;
    const logoW = Math.min(64, (logoMeta.width / logoMeta.height) * logoH);
    doc.addImage(logoMeta.dataUrl, 'PNG', margin, 6.5, logoW, logoH);
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  const letterheadAddr = (data.branchAddress || company.address || '').trim();
  const letterheadPhone = (data.branchPhone || company.phone || '').trim();
  const letterheadEmail = (data.branchEmail || company.email || '').trim();
  doc.text(
    doc.splitTextToSize(letterheadAddr, 118)[0] ?? letterheadAddr,
    margin,
    29.5,
  );

  // Right-aligned Contact Info
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.text(letterheadPhone ? `Phone: ${letterheadPhone}` : '', pageW - margin, 14, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text(letterheadEmail ? `Email: ${letterheadEmail}` : '', pageW - margin, 19, {
    align: 'right',
  });
  doc.setTextColor(226, 19, 110);
  doc.setFont('helvetica', 'bold');
  doc.text(company.website || '', pageW - margin, 24, { align: 'right' });

  // Divider
  doc.setDrawColor(226, 19, 110);
  doc.setLineWidth(0.6);
  doc.line(margin, 32, pageW - margin, 32);

  // 4. Ref & Date
  const formattedDate = new Date().toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`Ref No: ${data.provisionalId}`, margin, 39);
  doc.text(`Date: ${formattedDate}`, pageW - margin, 39, { align: 'right' });

  // 5. Title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(15, 23, 42);
  doc.text('OFFICIAL OFFER & JOINING LETTER', pageW / 2, 49, {
    align: 'center',
  });
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.4);
  doc.line(pageW / 2 - 42, 51, pageW / 2 + 42, 51);

  // 6. Recipient Block
  let y = 59;
  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'bold');
  doc.text(`To: ${data.fullName}`, margin, y);
  y += 4.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  if (data.presentAddress) {
    doc.text(data.presentAddress, margin, y);
    y += 4.2;
  }
  doc.text(
    `Phone: ${data.mobileNumber || 'On Record'}  |  Email: ${
      data.email || 'On Record'
    }${data.nidOrPassport ? `  |  NID/Passport: ${data.nidOrPassport}` : ''}`,
    margin,
    y,
  );

  // 7. Salutation & Intro
  y += 8;
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`Dear ${data.fullName},`, margin, y);
  y += 5.5;
  const brandName = company.companyName || 'Fly Foreign';
  const introText = `We are pleased to offer you an appointment with ${brandName} as ${data.roleLabel} assigned to ${data.branchName}, effective from ${data.joiningDate}, subject to final management verification and approval.`;
  const introLines = doc.splitTextToSize(introText, contentW) as string[];
  doc.setFontSize(9);
  doc.setTextColor(51, 65, 85);
  doc.text(introLines, margin, y);
  y += introLines.length * 4.5 + 4;

  // 8. Structured Appointment Terms Table
  const probationLabel =
    data.probationMonths === '0'
      ? 'Permanent Appointment'
      : `${data.probationMonths} Months Probation / Contract (Level 1 to Level 2 review at 6 months)`;
  const salaryLabel = `${Number(data.basicSalary || 0).toLocaleString()} ${
    data.currency
  } / month + Performance Allowance (1,000 BDT at >=60% KPI) & Commissions`;

  const rows: [string, string][] = [
    ['Employee / Agent ID', data.provisionalId],
    ['Position & Category', data.roleLabel],
    ['Assigned Branch', data.branchName],
    ['Contract & Probation', probationLabel],
    ['Duty Hours & Holiday', '10:00 AM - 8:00 PM (1 Hour Break) | Weekly Holiday: Friday'],
    ['Basic Compensation', salaryLabel],
  ];

  const col1W = 48;
  const rowH = 8;
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.25);

  rows.forEach(([label, val], idx) => {
    if (idx % 2 === 0) {
      doc.setFillColor(248, 250, 252);
      doc.rect(margin, y, contentW, rowH, 'FD');
    } else {
      doc.rect(margin, y, contentW, rowH, 'D');
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(51, 65, 85);
    doc.text(label, margin + 3, y + 5.2);

    doc.setFont(idx === 0 ? 'helvetica' : 'helvetica', idx === 0 ? 'bold' : 'normal');
    if (idx === 0) {
      doc.setTextColor(226, 19, 110);
    } else {
      doc.setTextColor(15, 23, 42);
    }
    const valLines = doc.splitTextToSize(val, contentW - col1W - 5) as string[];
    doc.text(valLines[0] ?? '', margin + col1W + 2, y + 5.2);
    y += rowH;
  });

  // 9. Terms of Employment, Immediate Termination & Confidentiality
  y += 18;
  doc.setFillColor(253, 242, 248);
  doc.setDrawColor(244, 182, 211);
  doc.roundedRect(margin, y, contentW, 44, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Terms of Employment, Termination, Notice & Confidentiality:', margin + 4, y + 6);

  const clauses = [
    '1. Immediate Termination: The Company reserves the right to terminate employment immediately at any time without prior notice in accordance with company policy.',
    '2. Resignation Notice: Voluntary resignation requires a minimum of 1 month prior written notice and formal management approval.',
    '3. Confidentiality & Anti-Theft: Unauthorized sharing, copying, or removal of company files, client records, or intellectual property is strictly prohibited and subject to legal action.',
    '4. Activation: Portal credentials activate automatically upon final Management Approval.',
  ];

  let cy = y + 11.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(51, 65, 85);
  for (const clause of clauses) {
    const wrapped = doc.splitTextToSize(clause, contentW - 8) as string[];
    doc.text(wrapped, margin + 4, cy);
    cy += wrapped.length * 3.8 + 1.2;
  }

  // 10. Dual Authorized Signatures (CEO + Manager) + Employee Acceptance
  const sigY = 258;
  const sigW = 50;
  const positions = [margin, pageW / 2 - sigW / 2, pageW - margin - sigW];
  const titles = [
    'Chief Executive Officer (CEO)',
    'HR / Branch Manager',
    data.fullName,
  ];
  const subtitles = [
    `Authorized Signature • ${brandName}`,
    `Authorized Signature • ${brandName}`,
    'Employee / Agent Acceptance',
  ];

  positions.forEach((sx, i) => {
    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.4);
    doc.line(sx, sigY, sx + sigW, sigY);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text(titles[i], sx + sigW / 2, sigY + 4.5, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(subtitles[i], sx + sigW / 2, sigY + 8.5, { align: 'center' });
  });

  // 11. Large Corporate-Grade Centered Company Image Watermark (opacity 0.14)
  if (logoMeta) {
    doc.saveGraphicsState();
    const GStateCtor = (doc as unknown as { GState?: new (opts: { opacity: number }) => unknown }).GState;
    if (GStateCtor) {
      doc.setGState(new GStateCtor({ opacity: 0.14 }));
    }
    const wmW = 175;
    const wmH = (logoMeta.height / logoMeta.width) * wmW;
    const wmY = (pageH - wmH) / 2 + 4;
    doc.addImage(
      logoMeta.dataUrl,
      'PNG',
      (pageW - wmW) / 2,
      wmY,
      wmW,
      wmH,
    );
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(226, 19, 110);
    doc.text(
      `OFFICIAL CORPORATE RECORD  •  VERIFIED BY ${brandName.toUpperCase()}`,
      pageW / 2,
      wmY + wmH + 4,
      { align: 'center' },
    );
    doc.restoreGraphicsState();
  }

  // 12. Footer & Bottom Brand Accent Bar
  doc.setFontSize(7);
  doc.setTextColor(148, 163, 184);
  doc.text(
    company.footerText ||
      [company.companyName, company.address, company.phone ? `Tel: ${company.phone}` : '', company.website]
        .filter(Boolean)
        .join(' • '),
    pageW / 2,
    285,
    { align: 'center' },
  );
  doc.setFillColor(226, 19, 110);
  doc.rect(0, pageH - 2.5, pageW, 2.5, 'F');
  });

  return doc;
}

import { getCompanySettingsSnapshot } from './company-settings';

export async function downloadJoiningLetterPdf(data: JoiningLetterData) {
  const doc = await buildJoiningLetterPdf(data);
  doc.save(`Fly_Foreign_Joining_Letter_${data.provisionalId}.pdf`);
}
