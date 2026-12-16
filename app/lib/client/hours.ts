export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;

type Hours = { open?: string; close?: string };

export function fmtTime(value: string): string {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value);
  if (!match) return value;
  const hour = Number(match[1]);
  const minute = match[2];
  const suffix = hour >= 12 ? "PM" : "AM";
  const displayHour = hour % 12 || 12;
  return `${displayHour}:${minute} ${suffix}`;
}

export function openState(hours: Hours, timezone: string, at = Date.now()): {
  hasHours: boolean;
  openNow: boolean;
  detail: string;
  todayIdx: number;
} {
  if (!hours.open || !hours.close) return { hasHours: false, openNow: true, detail: "", todayIdx: 0 };
  let todayIdx = new Date(at).getDay();
  let current = new Date(at);
  try {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone: timezone, weekday: "long", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(current);
    const day = parts.find((part) => part.type === "weekday")?.value;
    const hour = Number(parts.find((part) => part.type === "hour")?.value ?? 0);
    const minute = Number(parts.find((part) => part.type === "minute")?.value ?? 0);
    const found = WEEKDAYS.indexOf(day as typeof WEEKDAYS[number]);
    if (found >= 0) todayIdx = found;
    current = new Date(2000, 0, 1, hour, minute);
  } catch { /* use the local clock as a safe fallback */ }
  const toMinutes = (value: string) => {
    const [hour, minute] = value.split(":").map(Number);
    return hour * 60 + minute;
  };
  const nowMinutes = current.getHours() * 60 + current.getMinutes();
  const open = toMinutes(hours.open);
  const close = toMinutes(hours.close);
  const overnight = close <= open;
  const openNow = overnight ? nowMinutes >= open || nowMinutes < close : nowMinutes >= open && nowMinutes < close;
  return { hasHours: true, openNow, detail: openNow ? `closes ${fmtTime(hours.close)}` : `opens ${fmtTime(hours.open)}`, todayIdx };
}
