/** Calendar days in India, whatever time zone the server runs in. India has no summer time. */
const TIME_ZONE = "Asia/Kolkata";
const OFFSET_MS = 5.5 * 60 * 60 * 1000;
export const DAY_MS = 24 * 60 * 60 * 1000;

/** Midnight in India at the start of today, or of a day before it. */
export function startOfDay(now: Date, daysAgo = 0): Date {
  const today = Math.floor((now.getTime() + OFFSET_MS) / DAY_MS);
  return new Date((today - daysAgo) * DAY_MS - OFFSET_MS);
}

/** "2026-12-29" for each of the last days, oldest first, today included. */
export const lastDays = (now: Date, days: number): string[] =>
  Array.from({ length: days }, (_, index) =>
    new Date(startOfDay(now, days - 1 - index).getTime() + OFFSET_MS).toISOString().slice(0, 10),
  );

/** The same text, calculated by MongoDB from a date field. */
export const dayOf = (field: string) => ({ $dateToString: { date: field, format: "%Y-%m-%d", timezone: TIME_ZONE } });
