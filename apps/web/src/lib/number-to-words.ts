const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
];
const TENS = [
  '',
  '',
  'Twenty',
  'Thirty',
  'Forty',
  'Fifty',
  'Sixty',
  'Seventy',
  'Eighty',
  'Ninety',
];

function convertBelowThousand(n: number): string {
  if (n === 0) return '';
  if (n < 20) return ONES[n];
  if (n < 100) {
    return `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ''}`;
  }
  return `${ONES[Math.floor(n / 100)]} Hundred${n % 100 ? ` ${convertBelowThousand(n % 100)}` : ''}`;
}

import { findCurrencyByCode } from '@fly-foreign/shared';

const CURRENCY_WORD_UNITS: Record<string, { main: string; sub?: string }> = {
  BDT: { main: 'Taka', sub: 'Paisa' },
  MYR: { main: 'Malaysian Ringgit', sub: 'Sen' },
  USD: { main: 'US Dollars', sub: 'Cents' },
  EUR: { main: 'Euros', sub: 'Cents' },
  GBP: { main: 'British Pounds', sub: 'Pence' },
  SAR: { main: 'Saudi Riyals', sub: 'Halalas' },
  AED: { main: 'UAE Dirhams', sub: 'Fils' },
  INR: { main: 'Indian Rupees', sub: 'Paise' },
  SGD: { main: 'Singapore Dollars', sub: 'Cents' },
  CAD: { main: 'Canadian Dollars', sub: 'Cents' },
  AUD: { main: 'Australian Dollars', sub: 'Cents' },
  CNY: { main: 'Chinese Yuan', sub: 'Fen' },
  JPY: { main: 'Japanese Yen' },
  KRW: { main: 'South Korean Won' },
  RUB: { main: 'Russian Rubles', sub: 'Kopeks' },
  QAR: { main: 'Qatari Riyals', sub: 'Dirhams' },
  KWD: { main: 'Kuwaiti Dinars', sub: 'Fils' },
  OMR: { main: 'Omani Rials', sub: 'Baisa' },
  BHD: { main: 'Bahraini Dinars', sub: 'Fils' },
  THB: { main: 'Thai Baht', sub: 'Satang' },
  TRY: { main: 'Turkish Lira', sub: 'Kurus' },
  CHF: { main: 'Swiss Francs', sub: 'Rappen' },
  NZD: { main: 'New Zealand Dollars', sub: 'Cents' },
  HKD: { main: 'Hong Kong Dollars', sub: 'Cents' },
};

function integerToWords(n: number): string {
  if (n === 0) return 'Zero';
  const scales = ['', 'Thousand', 'Million', 'Billion'];
  let rem = n;
  let idx = 0;
  const parts: string[] = [];
  while (rem > 0) {
    const chunk = rem % 1000;
    if (chunk > 0) {
      parts.unshift(
        `${convertBelowThousand(chunk)}${scales[idx] ? ` ${scales[idx]}` : ''}`,
      );
    }
    rem = Math.floor(rem / 1000);
    idx += 1;
  }
  return parts.join(' ');
}

export function amountToWords(amount: number, currency = 'BDT'): string {
  const safe = Math.max(0, Number(amount) || 0);
  const code = (currency || 'BDT').trim().toUpperCase();
  const mapped = CURRENCY_WORD_UNITS[code];
  const unit = mapped?.main ?? findCurrencyByCode(code)?.name ?? code;
  const whole = Math.floor(safe + 1e-9);
  const frac = Math.round((safe - whole) * 100);

  if (whole === 0 && frac === 0) return `Zero ${unit} Only`;
  const wholeWords = whole > 0 ? `${integerToWords(whole)} ${unit}` : '';
  if (frac > 0 && mapped?.sub) {
    const fracWords = `${integerToWords(frac)} ${mapped.sub}`;
    return wholeWords ? `${wholeWords} and ${fracWords} Only` : `${fracWords} Only`;
  }
  return `${wholeWords || `Zero ${unit}`} Only`;
}
