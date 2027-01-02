import {
  extractJournalBranchCode,
  formatJournalBranchTag,
  isNonCashCreditNoteJournal,
  matchesJournalBranch,
  normalizeCashAccountCode,
} from './finance-accounting.util';

describe('finance-accounting.util', () => {
  describe('normalizeCashAccountCode', () => {
    it('unifies BANK, BANK_TRANSFER, and bank transfer into 1010-BANK', () => {
      expect(normalizeCashAccountCode('BANK')).toEqual({ code: '1010-BANK', label: 'BANK' });
      expect(normalizeCashAccountCode('BANK_TRANSFER')).toEqual({ code: '1010-BANK', label: 'BANK' });
      expect(normalizeCashAccountCode('bank transfer')).toEqual({ code: '1010-BANK', label: 'BANK' });
    });

    it('normalizes standard methods and custom methods consistently', () => {
      expect(normalizeCashAccountCode('CASH')).toEqual({ code: '1010-CASH', label: 'CASH' });
      expect(normalizeCashAccountCode('')).toEqual({ code: '1010-CASH', label: 'CASH' });
      expect(normalizeCashAccountCode('bKash')).toEqual({ code: '1010-BKASH', label: 'BKASH' });
      expect(normalizeCashAccountCode('MOBILE_BANKING')).toEqual({
        code: '1010-MOBILEBANK',
        label: 'MOBILE_BANKING',
      });
      expect(normalizeCashAccountCode('Rocket Mobile')).toEqual({
        code: '1010-ROCKETMOBI',
        label: 'ROCKET MOBILE',
      });
    });
  });

  describe('extractJournalBranchCode & matchesJournalBranch', () => {
    const known = new Set(['JSR-L3', 'JSR-L4', 'DHK-MAIN', 'MALAYSIA PLAZA-138']);

    it('extracts branch code from quick-entry, salary, commission, and refund descriptions', () => {
      expect(
        extractJournalBranchCode('[EXPENSE] [JSR-L3] Office Rent (CASH)', known),
      ).toBe('JSR-L3');
      expect(
        extractJournalBranchCode(
          '[EXPENSE] [DHK-MAIN] Staff Salary Payout (For 2026-12) — Nusrat [BANK_TRANSFER]',
          known,
        ),
      ).toBe('DHK-MAIN');
      expect(
        extractJournalBranchCode('[REFUND] [JSR-L4] FF-CN-2026-123456 on FF-INV-1', known),
      ).toBe('JSR-L4');
      expect(
        extractJournalBranchCode('[EXPENSE] Custom Travel Insurance (ROCKET)', known),
      ).toBeNull();
    });

    it('matches only the selected branch and allows all entries when target is null', () => {
      expect(
        matchesJournalBranch('[EXPENSE] [JSR-L3] Office Rent (CASH)', 'JSR-L3', known),
      ).toBe(true);
      expect(
        matchesJournalBranch('[EXPENSE] [JSR-L3] Office Rent (CASH)', 'JSR-L4', known),
      ).toBe(false);
      expect(
        matchesJournalBranch('[EXPENSE] Custom Travel Insurance (ROCKET)', 'JSR-L3', known),
      ).toBe(false);
      expect(
        matchesJournalBranch('[EXPENSE] Custom Travel Insurance (ROCKET)', null, known),
      ).toBe(true);
    });

    it('formats branch tag safely', () => {
      expect(formatJournalBranchTag('JSR-L3')).toBe('[JSR-L3] ');
      expect(formatJournalBranchTag('')).toBe('');
      expect(formatJournalBranchTag(null)).toBe('');
    });
  });

  describe('isNonCashCreditNoteJournal', () => {
    it('identifies credit note adjustments (including reversals) while keeping cash refunds separate', () => {
      expect(
        isNonCashCreditNoteJournal({
          description: '[CREDIT_NOTE] FF-CN-1 on FF-INV-1 — discount',
          lines: [{ credit: 4000, account: { code: '1020-AR' } }],
        }),
      ).toBe(true);
      expect(
        isNonCashCreditNoteJournal({
          description: '[CREDIT_NOTE] [JSR-L3] Reversal of JE-1 — Service file FF-APP-AF557D deleted',
          lines: [{ debit: 4000, credit: 0, account: { code: '1020-AR' } }],
        }),
      ).toBe(true);
      expect(
        isNonCashCreditNoteJournal({
          description: '[REFUND] FF-CN-2 on FF-INV-1 — cash back',
          lines: [{ credit: 2000, account: { code: '1010-CASH' } }],
        }),
      ).toBe(false);
    });
  });
});
