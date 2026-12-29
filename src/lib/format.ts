const RUPEES = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
const NUMBER = new Intl.NumberFormat("en-IN");
const DATE_TIME = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
  // Fixed, so the server and every browser show the same time.
  timeZone: "Asia/Kolkata",
});

const WHOLE_RUPEES = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
// The text is already a day in India, so no time zone may shift it.
const DAY = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });

/** For sums in overviews, where paise are only noise. */
export const formatRupees = (paise: number) => WHOLE_RUPEES.format(paise / 100);
/** "2026-12-29" as "29 Dec". */
export const formatDay = (day: string) => DAY.format(new Date(day));
export const formatPaise = (paise: number) => RUPEES.format(paise / 100);
export const formatNumber = (value: number) => NUMBER.format(value);
export const formatChange = (value: number) => `${value > 0 ? "+" : "−"}${NUMBER.format(Math.abs(value))}`;
export const formatDateTime = (value: string | Date) => DATE_TIME.format(new Date(value));

/** Reads "1,299.50" as 129950. Works on the digits, because 1299.5 * 100 can be inexact. */
export function parseRupees(text: string): number | null {
  const match = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(text.replace(/[₹,\s]/g, ""));
  if (!match) return null;
  return Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
}

export const paiseToInput = (paise: number) => (paise / 100).toFixed(2);

/** Reads "12.5" as 1250 basis points. */
export function parsePercent(text: string): number | null {
  const match = /^(\d{1,3})(?:\.(\d{1,2}))?$/.exec(text.replace(/[%\s]/g, ""));
  if (!match) return null;
  return Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
}

export const formatPercent = (bps: number) => `${bps / 100}%`;

/** Reads "1,200" as 1200. Null when it is not a whole number, which the server then refuses. */
export function readWholeNumber(text: string): number | null {
  const digits = text.replace(/[,\s]/g, "");
  return /^\d{1,12}$/.test(digits) ? Number(digits) : null;
}
