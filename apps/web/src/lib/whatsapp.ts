/**
 * Normalizes any local or international phone number for WhatsApp `wa.me` links.
 * - Handles `+` and `00` international prefixes (UAE, Saudi, UK, US, Malaysia, etc.)
 * - Converts local Bangladesh numbers (`01XXXXXXXXX` or `1XXXXXXXXX`) to `8801XXXXXXXXX`
 * - Never blindly prepends `880` to foreign numbers that already include a country code
 */
export function normalizeWhatsAppNumber(raw: string | null | undefined): string {
  const input = String(raw ?? '').trim();
  if (!input) return '';

  const hasPlus = input.startsWith('+');
  let digits = input.replace(/\D/g, '');
  if (!digits) return '';

  // Strip international exit code `00` (e.g. 00971..., 00880...)
  if (digits.startsWith('00') && digits.length > 10) {
    digits = digits.slice(2);
  }

  // Already explicitly international (started with `+` or `00`)
  if (hasPlus) {
    // Fix common mistake `+88001...` -> `8801...`
    if (digits.startsWith('8800') && digits.length === 14) {
      return `880${digits.slice(4)}`;
    }
    return digits;
  }

  // Fix common mistake `88001...` -> `8801...`
  if (digits.startsWith('8800') && digits.length === 14) {
    return `880${digits.slice(4)}`;
  }

  // Bangladesh with country code already present
  if (digits.startsWith('880') && digits.length >= 13) {
    return digits;
  }

  // Bangladesh local format: 013..019 (11 digits)
  if (/^01[3-9]\d{8}$/.test(digits)) {
    return `880${digits.slice(1)}`;
  }

  // Bangladesh local without leading 0: 13..19 (10 digits)
  if (/^1[3-9]\d{8}$/.test(digits)) {
    return `880${digits}`;
  }

  // Otherwise assume it already contains a foreign country code (e.g. 971..., 966..., 60..., 44..., 1...)
  return digits;
}

export function buildWhatsAppUrl(
  phone: string | null | undefined,
  text?: string,
): string {
  const num = normalizeWhatsAppNumber(phone);
  if (!num) return '#';
  const base = `https://wa.me/${num}`;
  return text ? `${base}?text=${encodeURIComponent(text)}` : base;
}
