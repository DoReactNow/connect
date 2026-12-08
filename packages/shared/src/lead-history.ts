/**
 * Lead history without the noise: changing a status from "New" in Connect also records a "Replied" event (it stops
 * the reply timer). Shown together that's two rows for one tap (three with the note — QA 2026-12-09), so the implied
 * "Replied" row is hidden when the same person changed the status within a few seconds. Logged calls / texts and
 * replies reported by the site stay.
 */
export function hideImpliedReplies<E extends { type: string; at: string | Date; actor?: string | null; data?: unknown }>(events: E[]): E[] {
  const ms = (e: E) => new Date(e.at).getTime();
  return events.filter((e) => {
    if (e.type !== "replied") return true;
    const channel = (e.data as { channel?: string } | null)?.channel;
    if (channel && channel !== "other") return true;
    return !events.some((s) => s.type === "status" && (s.actor ?? null) === (e.actor ?? null) && Math.abs(ms(s) - ms(e)) < 5000);
  });
}
