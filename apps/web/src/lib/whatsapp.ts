import { findCountryByNameOrCode } from '@fly-foreign/shared';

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

/**
 * Formats a customer phone or WhatsApp number with its international country dial code
 * for display on invoices, receipts, and statements without duplicating the dial code.
 */
export function formatDisplayPhone(
  rawNumber: string | null | undefined,
  dialCode?: string | null,
): string {
  const raw = String(rawNumber ?? '').trim();
  if (!raw) return '—';

  const rawDial = String(dialCode ?? '').trim();
  const countryFallback =
    rawDial && !/^\+?\d+$/.test(rawDial) ? findCountryByNameOrCode(rawDial) : null;
  const resolvedDial = countryFallback ? countryFallback.dialCode : rawDial;
  const dialDigits = resolvedDial.replace(/\D/g, '');

  // Input already starts with '+' (e.g. "+8801400000001", "+60 12-000-0002", "+971 50 000 003")
  if (raw.startsWith('+')) {
    const allDigits = raw.replace(/\D/g, '');
    if (!allDigits) return raw;
    if (dialDigits && allDigits.startsWith(dialDigits)) {
      let local = allDigits.slice(dialDigits.length);
      if (dialDigits !== '39' && local.startsWith('0') && local.length >= 8) {
        local = local.replace(/^0+/, '');
      }
      return local ? `+${dialDigits} ${local}` : `+${dialDigits}`;
    }
    const match = raw.match(/^\+(\d{1,4})[\s\-]*(.+)$/);
    if (match) {
      const code = match[1];
      let rest = match[2].replace(/\D/g, '');
      if (code !== '39' && rest.startsWith('0') && rest.length >= 8) {
        rest = rest.replace(/^0+/, '');
      }
      return rest ? `+${code} ${rest}` : `+${code}`;
    }
    return `+${allDigits}`;
  }

  let digits = raw.replace(/\D/g, '');
  if (!digits) return raw;

  // Strip international exit code '00'
  if (digits.startsWith('00') && digits.length > 10) {
    digits = digits.slice(2);
  }

  if (!dialDigits) return digits;
  const normalizedDial = `+${dialDigits}`;

  let localDigits = digits;
  if (digits.startsWith(dialDigits) && digits.length >= dialDigits.length + 6) {
    localDigits = digits.slice(dialDigits.length);
  }
  // Strip national trunk leading zero for E.164 international dialing (except Italy +39)
  if (dialDigits !== '39' && localDigits.startsWith('0') && localDigits.length >= 8) {
    localDigits = localDigits.replace(/^0+/, '');
  }
  return `${normalizedDial} ${localDigits}`;
}
