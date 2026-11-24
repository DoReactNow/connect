/** Date helpers in a person's time zone (tasks are stored in UTC; the server takes local "YYYY-MM-DD[THH:mm]" + tz). */
export function partsIn(d: Date, tz: string) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(d).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour === "24" ? "00" : p.hour}:${p.minute}` };
}
export const dayKey = (d: Date, tz: string) => partsIn(d, tz).date;
/** Same local time tomorrow (or tomorrow, all day). */
export function tomorrowLocal(due: string | null, allDay: boolean, tz: string) {
  const base = due ? new Date(due) : new Date();
  const t = partsIn(new Date(base.getTime() + 86400_000), tz);
  const now = partsIn(new Date(Date.now() + 86400_000), tz);
  const date = due && new Date(due).getTime() > Date.now() ? t.date : now.date;
  return due && !allDay ? `${date}T${t.time}` : date;
}
export function fmtDue(iso: string, allDay: boolean, tz: string) {
  const d = new Date(iso);
  const today = dayKey(new Date(), tz), k = dayKey(d, tz), tmr = dayKey(new Date(Date.now() + 86400_000), tz);
  const day = k === today ? "Today" : k === tmr ? "Tomorrow" : d.toLocaleDateString("en-IN", { timeZone: tz, weekday: "short", day: "numeric", month: "short" });
  return allDay ? day : `${day} ${d.toLocaleTimeString("en-IN", { timeZone: tz, hour: "numeric", minute: "2-digit" })}`;
}
