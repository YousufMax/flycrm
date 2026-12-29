import { PrismaService } from '../prisma/prisma.service';

export interface BranchContactInfo {
  phone: string | null;
  email: string | null;
  whatsapp: string | null;
}

/**
 * Loads per-branch contact details (phone, email, whatsapp) from SystemSetting
 * (`BRANCH_CUSTOM_CONFIGS`) once per request so invoices, statements, payslips,
 * commissions, and employee documents always reflect the branch's real contact info.
 */
export async function getBranchContactMap(
  prisma: PrismaService,
  tenantId: string,
): Promise<Map<string, BranchContactInfo>> {
  const map = new Map<string, BranchContactInfo>();
  const setting = await prisma.systemSetting.findUnique({
    where: {
      tenantId_settingKey: {
        tenantId,
        settingKey: 'BRANCH_CUSTOM_CONFIGS',
      },
    },
    select: { valueJson: true },
  });
  const raw = setting?.valueJson;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return map;
  }
  for (const [branchId, entry] of Object.entries(
    raw as Record<string, Record<string, unknown>>,
  )) {
    if (!entry || typeof entry !== 'object') continue;
    const phone =
      typeof entry.contactPhone === 'string' && entry.contactPhone.trim()
        ? entry.contactPhone.trim()
        : null;
    const email =
      typeof entry.contactEmail === 'string' && entry.contactEmail.trim()
        ? entry.contactEmail.trim()
        : null;
    const whatsapp =
      typeof entry.whatsappNumber === 'string' && entry.whatsappNumber.trim()
        ? entry.whatsappNumber.trim()
        : null;
    map.set(branchId, { phone, email, whatsapp });
  }
  return map;
}
