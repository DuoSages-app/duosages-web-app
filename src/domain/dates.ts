// DuoSages Web — dates as the app shows them. Formatters are built once; constructing an
// Intl formatter per list row is a real cost on a long journal.

const short = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" });
const shortYear = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" });
const full = new Intl.DateTimeFormat(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" });

export function fmtShortDate(ms: number): string {
  const d = new Date(ms);
  return d.getFullYear() === new Date().getFullYear() ? short.format(d) : shortYear.format(d);
}

export const fmtFullDate = (ms: number) => full.format(new Date(ms));

/** yyyy-MM-dd in the local calendar, the key a daily draw is stored under. */
export function localDayKey(d = new Date()): string {
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

export function partOfDay(d = new Date()): "morning" | "afternoon" | "evening" {
  const h = d.getHours();
  return h < 12 ? "morning" : h < 18 ? "afternoon" : "evening";
}

// The phones' fmtShortDate, "Oct 05": English and fixed, because the Sages' prompts were
// tuned on exactly this text. Screens use the localised formatters above.
const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const fmtShortDateApp = (ms: number) => {
  const d = new Date(ms);
  return `${MONTHS_SHORT[d.getMonth()]} ${String(d.getDate()).padStart(2, "0")}`;
};

const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** The phones' fmtFullDate, "May 1, 2026". A note's label is this, upper-cased. */
export const fmtFullDateApp = (ms: number) => {
  const d = new Date(ms);
  return `${MONTHS_LONG[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
};
