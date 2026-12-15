const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000;

/**
 * Returns YYYY-MM-DD in Asia/Dhaka (UTC+06:00).
 */
export function getDhakaDateStr(date: Date = new Date()): string {
  return new Date(date.getTime() + DHAKA_OFFSET_MS).toISOString().slice(0, 10);
}

/**
 * Returns YYYY-MM in Asia/Dhaka (UTC+06:00).
 */
export function getDhakaMonthStr(date: Date = new Date()): string {
  return getDhakaDateStr(date).slice(0, 7);
}

/**
 * Computes UTC offset in minutes for an IANA timezone at the given instant.
 * Falls back to +360 (Asia/Dhaka) if timezone string is empty or invalid.
 */
export function getTimezoneOffsetMinutes(
  timeZone = 'Asia/Dhaka',
  at: Date = new Date(),
): number {
  const tz = (timeZone || 'Asia/Dhaka').trim();
  if (tz === 'UTC' || tz === 'Etc/UTC') return 0;
  if (tz === 'Asia/Dhaka') return 360;
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).formatToParts(at);
    const map: Record<string, number> = {};
    for (const p of parts) {
      if (p.type !== 'literal') map[p.type] = Number(p.value);
    }
    const asUtc = Date.UTC(
      map.year,
      map.month - 1,
      map.day,
      map.hour === 24 ? 0 : map.hour,
      map.minute,
      map.second,
    );
    return Math.round((asUtc - at.getTime()) / 60000);
  } catch {
    return 360;
  }
}
