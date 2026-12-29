import { toZonedTime, fromZonedTime, formatInTimeZone } from "date-fns-tz";

// The clinic operates on India time. India has no DST, so this is stable.
// "Today" is computed in this zone regardless of the server's timezone
// (Vercel runs in UTC), so the queue / day-end / reports match the clinic's day.
export const CLINIC_TZ = "Asia/Kolkata";

export function todayRange(now: Date = new Date()) {
  const zoned = toZonedTime(now, CLINIC_TZ);
  const startWall = new Date(zoned.getFullYear(), zoned.getMonth(), zoned.getDate(), 0, 0, 0, 0);
  const endWall = new Date(zoned.getFullYear(), zoned.getMonth(), zoned.getDate(), 23, 59, 59, 999);
  return { start: fromZonedTime(startWall, CLINIC_TZ), end: fromZonedTime(endWall, CLINIC_TZ) };
}

// The last `count` clinic days, oldest first, ending today. Use this for per-day charts:
// setHours()/format() would bucket and label by the server's day, not the clinic's.
export function recentDays(count: number, now: Date = new Date()) {
  const { start, end } = todayRange(now);
  return Array.from({ length: count }, (_, i) => {
    const back = count - 1 - i;
    const shift = back * 86_400_000;
    const dStart = new Date(start.getTime() - shift);
    return { start: dStart, end: new Date(end.getTime() - shift), label: formatInTimeZone(dStart, CLINIC_TZ, "EEE") };
  });
}
