/**
 * One CSV cell, safe to open in Excel / Google Sheets. Text from outside (website lead forms, people's names) that
 * starts with = + - @ (or a tab / carriage return) would run as a formula, so it gets a leading ' (shown as text).
 */
export function csvCell(v: unknown): string {
  const s = v == null ? "" : v instanceof Date ? v.toISOString() : String(v);
  const formula = /^[=+\-@\t\r]/.test(s);
  return formula || /[",\r\n]/.test(s) ? `"${(formula ? "'" : "") + s.replace(/"/g, '""')}"` : s;
}

export const csvRow = (cells: unknown[]) => cells.map(csvCell).join(",");
