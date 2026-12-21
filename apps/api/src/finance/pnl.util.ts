export interface PnlCaseInput {
  sellingPrice: unknown;
  supplierCost: unknown;
}

export interface PnlCreditNoteInput {
  kind: string;
  amount: unknown;
}

export interface PnlCommissionInput {
  commissionAmt: unknown;
}

export interface PnlJournalInput {
  lines: Array<{
    debit: unknown;
    credit: unknown;
    account: {
      code: string;
      type: string;
    };
  }>;
}

export interface ProfitAndLossResult {
  totalSalesRevenue: number;
  glOtherIncome: number;
  grossRevenue: number;
  totalRefunds: number;
  netRevenue: number;
  totalSupplierCost: number;
  grossProfit: number;
  glOperatingExpenses: number;
  glSalaryExpenses: number;
  totalCommissions: number;
  totalCost: number;
  netProfit: number;
}

/**
 * Single source of truth for Profit & Loss accounting.
 *
 * - Gross Revenue = Recognized Service Sales (including cases later refunded) + GL Other Income
 * - Less: Refunds = Completed cash refunds (contra-revenue, NEVER inside operating costs)
 * - Net Revenue   = Gross Revenue - Completed Refunds
 * - Total Cost    = Actual Supplier Cost + GL Operating Expenses + Staff Salaries + Commissions
 * - Profit / Loss = Net Revenue - Total Cost
 */
export function computeProfitAndLossSummary(input: {
  cases: PnlCaseInput[];
  creditNotes: PnlCreditNoteInput[];
  journals: PnlJournalInput[];
  commissions: PnlCommissionInput[];
}): ProfitAndLossResult {
  let glOtherIncome = 0;
  let glOperatingExpenses = 0;
  let glSalaryExpenses = 0;

  for (const j of input.journals) {
    for (const l of j.lines) {
      const code = l.account.code;
      // Exclude refund contra-revenue and commission payout accounts here because
      // they are sourced directly from creditNote and commissionSnapshot below.
      if (code === '4900-REFUNDS' || code === '5000-COMMISSION') continue;

      if (l.account.type === 'REVENUE') {
        glOtherIncome += Number(l.credit || 0) - Number(l.debit || 0);
      } else if (l.account.type === 'EXPENSE') {
        const val = Number(l.debit || 0) - Number(l.credit || 0);
        if (code === '5000-SALARY') glSalaryExpenses += val;
        else glOperatingExpenses += val;
      }
    }
  }

  const totalSalesRevenue = input.cases.reduce(
    (s, c) => s + Number(c.sellingPrice || 0),
    0,
  );
  const totalSupplierCost = input.cases.reduce(
    (s, c) => s + Number(c.supplierCost || 0),
    0,
  );
  // Credit notes/adjustments already reduce ServiceCase.sellingPrice directly;
  // only completed cash refunds are deducted here as contra-revenue.
  const totalRefunds = input.creditNotes
    .filter((cn) => cn.kind === 'REFUND')
    .reduce((s, cn) => s + Number(cn.amount || 0), 0);
  const totalCommissions = input.commissions.reduce(
    (s, c) => s + Number(c.commissionAmt || 0),
    0,
  );

  const grossRevenue = totalSalesRevenue + glOtherIncome;
  const netRevenue = grossRevenue - totalRefunds;
  const totalCost =
    totalSupplierCost +
    glOperatingExpenses +
    glSalaryExpenses +
    totalCommissions;
  const grossProfit = totalSalesRevenue - totalRefunds - totalSupplierCost;
  const netProfit = netRevenue - totalCost;

  return {
    totalSalesRevenue,
    glOtherIncome,
    grossRevenue,
    totalRefunds,
    netRevenue,
    totalSupplierCost,
    grossProfit,
    glOperatingExpenses,
    glSalaryExpenses,
    totalCommissions,
    totalCost,
    netProfit,
  };
}
