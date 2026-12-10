/**
 * Daily digest (Home → Daily digest, design board Home): weekdays at 9:00 in the person's own time zone, one summary
 * of what needs them, tasks due today and channels with unread messages — in the app (bell + push) and/or by email.
 * Off until the person turns it on. The worker calls runDailyDigests every few minutes; each person gets it once a day.
 */
import { and, eq, inArray } from "drizzle-orm";
import * as schema from "../schema/index";
import { isFeatureOn, withOrg, type Db } from "../index";
import { viewerFor } from "../tasks/core";
import { channelsToCatchUp, dueToday, needsYou } from "./index";

const DIGEST_HOUR = 9;

/** Local date + weekday + hour in a time zone. */
export function localParts(tz: string, now: Date) {
  const f = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", weekday: "short", hour: "2-digit", hourCycle: "h23" });
  const p = Object.fromEntries(f.formatToParts(now).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, weekday: p.weekday as string, hour: Number(p.hour) };
}

/** Is it time to send this person's digest? Weekdays, during the 9 o'clock hour, not already sent today. */
export function digestDue(tz: string, now: Date, sentOn: string | null) {
  const l = localParts(tz, now);
  if (l.weekday === "Sat" || l.weekday === "Sun") return false;
  return l.hour === DIGEST_HOUR && sentOn !== l.date;
}

export type DigestContent = { title: string; body: string; text: string; empty: boolean };

/** The words of a digest (pure, so tests can check it). */
export function digestText(name: string, appUrl: string, needs: { title: string }[], due: { key: string; title: string }[], channels: { name: string; unread: number }[]): DigestContent {
  const parts: string[] = [];
  if (needs.length) parts.push(`${needs.length} ${needs.length === 1 ? "thing needs" : "things need"} you`);
  if (due.length) parts.push(`${due.length} ${due.length === 1 ? "task" : "tasks"} due today`);
  if (channels.length) parts.push(`${channels.length} ${channels.length === 1 ? "channel" : "channels"} to catch up on`);
  const body = parts.length ? parts.join(" · ") : "Nothing waiting for you today.";
  const lines = [
    `Good morning${name ? `, ${name.split(" ")[0]}` : ""}. Here's your day on JD Connect.`,
    "",
    ...(needs.length ? ["Needs you:", ...needs.slice(0, 10).map((n) => `• ${n.title}`), ""] : []),
    ...(due.length ? ["Due today:", ...due.slice(0, 10).map((t) => `• ${t.key} ${t.title}`), ""] : []),
    ...(channels.length ? ["Catch up:", ...channels.slice(0, 6).map((c) => `• #${c.name} · ${c.unread} new`), ""] : []),
    `Open JD Connect: ${appUrl}/`,
    "Turn the daily digest off on Home → Daily digest.",
  ];
  return { title: "Your daily digest", body, text: lines.join("\n"), empty: !parts.length };
}

export type DigestToSend = { organizationId: string; userId: string; email: string; inApp: boolean; byEmail: boolean; content: DigestContent };

/**
 * Builds every digest due now and marks them sent (so a slow email never sends twice). The caller delivers them:
 * in-app rows are already inserted (returned ids go to the notification queue); emails are returned to send.
 */
export async function runDailyDigests(db: Db, appUrl: string, now = new Date()) {
  const prefs = await db
    .select({ p: schema.notificationPrefs, email: schema.users.email, name: schema.users.name, role: schema.members.role })
    .from(schema.notificationPrefs)
    .innerJoin(schema.users, eq(schema.users.id, schema.notificationPrefs.userId))
    .innerJoin(schema.members, and(eq(schema.members.userId, schema.notificationPrefs.userId), eq(schema.members.organizationId, schema.notificationPrefs.organizationId)))
    .where(eq(schema.notificationPrefs.dailyDigest, true));
  const notificationIds: string[] = [];
  const emails: DigestToSend[] = [];
  for (const { p, email, name, role } of prefs) {
    if (!digestDue(p.timezone, now, p.digestSentOn)) continue;
    const orgId = p.organizationId;
    const [leadsOn, tasksOn] = await Promise.all([isFeatureOn(db, orgId, "leads"), isFeatureOn(db, orgId, "tasks")]);
    const content = await withOrg(orgId, async (tx) => {
      const v = await viewerFor(tx, orgId, p.userId, role);
      const needs = await needsYou(tx, orgId, v, { leadsOn: leadsOn && role !== "guest", tasksOn, now });
      const due = tasksOn && role !== "guest" ? (await dueToday(tx, orgId, v, p.timezone, now)).filter((t) => !t.completedAt) : [];
      const channels = await channelsToCatchUp(tx, orgId, p.userId);
      return digestText(name ?? "", appUrl, needs.map((n) => ({ title: [n.actorName, n.action, n.context].filter(Boolean).join(" ") })), due, channels.map((c) => ({ name: c.name ?? "channel", unread: c.unread })));
    });
    await db
      .update(schema.notificationPrefs)
      .set({ digestSentOn: localParts(p.timezone, now).date })
      .where(and(eq(schema.notificationPrefs.organizationId, orgId), eq(schema.notificationPrefs.userId, p.userId)));
    if (p.digestInApp) {
      const [n] = await withOrg(orgId, (tx) =>
        tx.insert(schema.notifications).values({ organizationId: orgId, userId: p.userId, kind: "system.digest", priority: "low", title: content.title, body: content.body, url: "/" }).returning({ id: schema.notifications.id }),
      );
      if (n) notificationIds.push(n.id);
    }
    if (p.digestEmail && !content.empty) emails.push({ organizationId: orgId, userId: p.userId, email, inApp: p.digestInApp, byEmail: true, content });
  }
  return { notificationIds, emails };
}

/** Home → Daily digest switch and its In app / Email chips. */
export async function setDigestPrefs(db: Db, organizationId: string, userId: string, patch: { dailyDigest?: boolean; digestInApp?: boolean; digestEmail?: boolean }) {
  await db.insert(schema.notificationPrefs).values({ organizationId, userId, ...patch }).onConflictDoUpdate({ target: [schema.notificationPrefs.organizationId, schema.notificationPrefs.userId], set: patch });
}

export async function getDigestPrefs(db: Db, organizationId: string, userId: string) {
  const [p] = await db
    .select({ dailyDigest: schema.notificationPrefs.dailyDigest, digestInApp: schema.notificationPrefs.digestInApp, digestEmail: schema.notificationPrefs.digestEmail })
    .from(schema.notificationPrefs)
    .where(and(eq(schema.notificationPrefs.organizationId, organizationId), inArray(schema.notificationPrefs.userId, [userId])));
  return p ?? { dailyDigest: false, digestInApp: true, digestEmail: true };
}
