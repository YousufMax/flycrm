import { PrismaClient } from '@prisma/client';

/**
 * Normalizes payment / payout method names into consistent Chart of Accounts
 * asset codes (`1010-...`) across Quick Entry, Payroll, Commissions, and Refunds.
 * Prevents duplicate accounts such as 1010-BANK, 1010-BANKTRANSF, and 1010-BANK_TRA.
 */
export function normalizeCashAccountCode(method?: string | null): {
  code: string;
  label: string;
} {
  const raw = String(method || 'CASH').trim().toUpperCase();
  const compact = raw.replace(/[^A-Z0-9]/g, '');

  if (!compact || compact === 'CASH') {
    return { code: '1010-CASH', label: 'CASH' };
  }
  if (
    compact === 'BANK' ||
    compact === 'BANKTRANSFER' ||
    compact === 'BANKACCOUNT' ||
    compact === 'WIRE' ||
    compact === 'EFT' ||
    compact === 'NPSB'
  ) {
    return { code: '1010-BANK', label: 'BANK' };
  }
  if (compact === 'BKASH') {
    return { code: '1010-BKASH', label: 'BKASH' };
  }
  if (compact === 'NAGAD') {
    return { code: '1010-NAGAD', label: 'NAGAD' };
  }
  if (compact === 'CARD' || compact === 'CREDITCARD' || compact === 'DEBITCARD') {
    return { code: '1010-CARD', label: 'CARD' };
  }
  if (compact === 'MOBILEBANKING' || compact === 'MFS') {
    return { code: '1010-MOBILEBANK', label: 'MOBILE_BANKING' };
  }

  return {
    code: `1010-${compact.slice(0, 10) || 'CASH'}`,
    label: raw || 'CASH',
  };
}

/**
 * Formats a standardized bracketed branch tag for JournalEntry descriptions.
 */
export function formatJournalBranchTag(branchCode?: string | null): string {
  const clean = String(branchCode || '').trim();
  return clean ? `[${clean}] ` : '';
}

/**
 * Extracts the matching branch code from bracketed tokens in a JournalEntry description.
 * Matches case-insensitively against known branch codes in the tenant so payment-method
 * or entry-type tags like `[EXPENSE]` or `[BANK_TRANSFER]` are never misclassified.
 */
export function extractJournalBranchCode(
  description: string | null | undefined,
  knownBranchCodes: ReadonlySet<string>,
): string | null {
  if (!description || knownBranchCodes.size === 0) return null;
  const regex = /\[([^\]]+)\]/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(description)) !== null) {
    const token = match[1].trim().toUpperCase();
    if (knownBranchCodes.has(token)) {
      return token;
    }
  }
  return null;
}

/**
 * Checks whether a JournalEntry belongs to the requested branch code.
 * When `targetBranchCode` is omitted (All Branches), returns `true`.
 */
export function matchesJournalBranch(
  description: string | null | undefined,
  targetBranchCode: string | null | undefined,
  knownBranchCodes: ReadonlySet<string>,
): boolean {
  if (!targetBranchCode) return true;
  const target = targetBranchCode.trim().toUpperCase();
  if (!target) return true;
  const extracted = extractJournalBranchCode(description, knownBranchCodes);
  return extracted === target;
}

/**
 * Returns true if a 4900-REFUNDS journal entry represents a non-cash Charge Adjustment
 * (`CREDIT_NOTE` / `ADJUSTMENT` crediting `1020-AR`) rather than an actual cash refund.
 */
export function isNonCashCreditNoteJournal(entry: {
  description?: string | null;
  lines?: Array<{
    debit?: unknown;
    credit?: unknown;
    account?: { code?: string | null } | null;
  }>;
}): boolean {
  const desc = String(entry.description || '').trim().toUpperCase();
  if (desc.startsWith('[CREDIT_NOTE]') || desc.startsWith('[ADJUSTMENT]')) {
    return true;
  }
  return (entry.lines ?? []).some(
    (l) =>
      l.account?.code === '1020-AR' &&
      (Number(l.credit || 0) > 0 || Number(l.debit || 0) > 0),
  );
}

/**
 * Resolves all staff identifier aliases (`User.id` + `EmployeeProfile.id`) for
 * own-scoped RBAC queries so `ServiceCase.assignedStaffId` always matches cleanly.
 */
export async function resolveOwnStaffIds(
  prisma: Pick<PrismaClient, 'employeeProfile'>,
  tenantId: string,
  userId: string,
): Promise<string[]> {
  const emp = await prisma.employeeProfile.findFirst({
    where: { tenantId, userId },
    select: { id: true },
  });
  return emp ? Array.from(new Set([userId, emp.id])) : [userId];
}
