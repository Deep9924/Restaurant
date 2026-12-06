export const now = () => Date.now();

// Start of the current day in a specific IANA timezone (for daily reports —
// the server's own timezone is not necessarily the restaurant's).
export function dayStartInTimezone(tz: string, at = Date.now()): number {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
    }).formatToParts(new Date(at));
    const p: Record<string, number> = {};
    for (const part of parts) if (part.type !== "literal") p[part.type] = Number(part.value);
    const wallAsUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    const offset = wallAsUtc - Math.floor(at / 1000) * 1000;
    return Date.UTC(p.year, p.month - 1, p.day, 0, 0, 0) - offset;
  } catch {
    const d = new Date(at); d.setHours(0, 0, 0, 0); return d.getTime();
  }
}
