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

export function amountToWords(amount: number, currency = 'BDT'): string {
  const num = Math.round(Math.max(0, Number(amount) || 0));
  if (num === 0) return `Zero ${currency} Only`;
  const scales = ['', 'Thousand', 'Million', 'Billion'];
  let rem = num;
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
  const unit = currency === 'BDT' ? 'Taka' : currency;
  return `${parts.join(' ')} ${unit} Only`;
}
