import {
  CURRENCIES,
  findCurrencyByCode,
  formatCurrencyAmountPdf,
  formatCurrencyAmountUi,
  validateInvoiceCurrencyDisplay,
} from '@fly-foreign/shared';

describe('Invoice-Level Multi-Currency Display (Display Only)', () => {
  it('supports all required ISO 4217 currencies plus full world coverage with flags', () => {
    const required = [
      'BDT',
      'MYR',
      'USD',
      'EUR',
      'GBP',
      'SAR',
      'AED',
      'INR',
      'SGD',
      'CAD',
      'AUD',
      'CNY',
      'JPY',
      'KRW',
      'RUB',
    ];
    for (const code of required) {
      const c = findCurrencyByCode(code);
      expect(c).not.toBeNull();
      expect(c?.flagCountryCode.length).toBe(2);
      expect(c?.countries.length).toBeGreaterThan(0);
    }
    expect(CURRENCIES.length).toBeGreaterThan(100);
  });

  it('defaults to BDT only when omitted or when both checkboxes are false', () => {
    const def = validateInvoiceCurrencyDisplay({});
    expect(def).toEqual({
      valid: true,
      value: {
        showBdt: true,
        showAdditionalCurrency: false,
        additionalCurrencyCode: null,
        additionalCurrencyAmount: null,
      },
    });

    const bothOff = validateInvoiceCurrencyDisplay({
      showBdt: false,
      showAdditionalCurrency: false,
    });
    expect(bothOff).toEqual({
      valid: true,
      value: {
        showBdt: true,
        showAdditionalCurrency: false,
        additionalCurrencyCode: null,
        additionalCurrencyAmount: null,
      },
    });
  });

  it('supports Scenario A (Both BDT + MYR) and Scenario C (MYR only) without exchange-rate conversion', () => {
    const both = validateInvoiceCurrencyDisplay({
      showBdt: true,
      showAdditionalCurrency: true,
      additionalCurrencyCode: 'myr',
      additionalCurrencyAmount: '22635',
    });
    expect(both).toEqual({
      valid: true,
      value: {
        showBdt: true,
        showAdditionalCurrency: true,
        additionalCurrencyCode: 'MYR',
        additionalCurrencyAmount: 22635,
      },
    });

    const myrOnly = validateInvoiceCurrencyDisplay({
      showBdt: false,
      showAdditionalCurrency: true,
      additionalCurrencyCode: 'MYR',
      additionalCurrencyAmount: 22635.5,
    });
    expect(myrOnly).toEqual({
      valid: true,
      value: {
        showBdt: false,
        showAdditionalCurrency: true,
        additionalCurrencyCode: 'MYR',
        additionalCurrencyAmount: 22635.5,
      },
    });
  });

  it('rejects missing, negative, zero, malformed, or unsupported currency inputs when enabled', () => {
    expect(
      validateInvoiceCurrencyDisplay({
        showBdt: true,
        showAdditionalCurrency: true,
        additionalCurrencyCode: '',
        additionalCurrencyAmount: '100',
      }).valid,
    ).toBe(false);

    expect(
      validateInvoiceCurrencyDisplay({
        showBdt: true,
        showAdditionalCurrency: true,
        additionalCurrencyCode: 'XXX',
        additionalCurrencyAmount: '100',
      }).valid,
    ).toBe(false);

    expect(
      validateInvoiceCurrencyDisplay({
        showBdt: true,
        showAdditionalCurrency: true,
        additionalCurrencyCode: 'MYR',
        additionalCurrencyAmount: '-500',
      }).valid,
    ).toBe(false);

    expect(
      validateInvoiceCurrencyDisplay({
        showBdt: true,
        showAdditionalCurrency: true,
        additionalCurrencyCode: 'MYR',
        additionalCurrencyAmount: '0',
      }).valid,
    ).toBe(false);

    expect(
      validateInvoiceCurrencyDisplay({
        showBdt: true,
        showAdditionalCurrency: true,
        additionalCurrencyCode: 'MYR',
        additionalCurrencyAmount: 'abc',
      }).valid,
    ).toBe(false);
  });

  it('formats currency strings cleanly for UI and PDF (WinAnsi-safe)', () => {
    expect(formatCurrencyAmountUi(22635, 'MYR')).toBe('RM 22,635');
    expect(formatCurrencyAmountPdf(22635, 'MYR')).toBe('RM 22,635.00');
    expect(formatCurrencyAmountUi(1500, 'USD')).toBe('$1,500');
    expect(formatCurrencyAmountPdf(1500, 'USD')).toBe('$1,500.00');
    expect(formatCurrencyAmountPdf(185000, 'BDT')).toBe('BDT 185,000.00');
    expect(formatCurrencyAmountPdf(50000, 'JPY')).toBe('JPY 50,000');
  });
});
