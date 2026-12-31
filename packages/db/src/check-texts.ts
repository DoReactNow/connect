/** Runs after each deploy: does every connected website accept Connect's signed text requests? Asks about a lead that doesn't exist, so nothing is written or sent. */
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { closeDb, getDb, schema } from "./index";
import { mustSayAi } from "./leads/customer-hours";
import { askSite, customersToFollowUp, customersToText, readBacklog, siteThread, textsUrl } from "./leads/ai-texts";

const settings = await getDb().select({ on: schema.leadSettings.aiTextsSince, follow: schema.leadSettings.aiFollowUpsSince }).from(schema.leadSettings);
console.log(`AI texts: ${settings.some((s) => s.on) ? "on" : "off"}`);
for (const s of await getDb().select().from(schema.leadSources)) {
  if (!s.enabled || !s.secret || !textsUrl(s)) continue;
  const answer = await askSite(s, { sourceId: s.id, externalId: "connect-check" }, "text.thread").then(() => "answered", (e: Error) => e.message);
  console.log(`${s.name}: ${s.aiMode}, ${s.aiName}. Website says: ${answer}`);
  // The newest leads that began as a text must show at least that text. Only counts are printed, never what was said.
  const L = schema.leads;
  const recent = await getDb().select().from(L).where(and(eq(L.sourceId, s.id), eq(L.kind, "inbound_text"), eq(L.test, false), isNull(L.deletedAt))).orderBy(desc(L.receivedAt)).limit(8);
  const seen = await Promise.all(recent.map((l) => siteThread(s, l).then((c) => c.messages.some((m) => m.from === "customer"), () => false)));
  if (seen.length) console.log(`  newest ${seen.length} leads that began as a text: ${seen.filter(Boolean).length} show it`);
}

// The one-time catch-up: who is still waiting for an answer from before it was switched on, at noon on the west coast
for (const r of await readBacklog(getDb())) console.log(`Catch-up, ${r.source}: read ${r.read} chats${r.stopped.length ? `; replied STOP: ${r.stopped.length}` : ""}${r.errors.length ? `; could not read ${r.errors.length}` : ""}`);
const noon = new Date();
if (noon.getUTCHours() >= 20) noon.setUTCDate(noon.getUTCDate() + 1);
noon.setUTCHours(20, 0, 0, 0);
const waiting = (await customersToText(getDb(), noon)).filter((l) => l.backlog);
for (const s of await getDb().select().from(schema.leadSources)) {
  const mine = waiting.filter((l) => l.sourceId === s.id);
  if (s.aiBacklogBefore) console.log(`Catch-up, ${s.name}: ${mine.length} still waiting`);
}

const D = schema.leadAiTexts;
const lately = await getDb().select({ status: D.status, text: sql<boolean>`${D.text} is not null`, n: sql<number>`count(*)::int` }).from(D).where(sql`${D.createdAt} > now() - interval '2 days'`).groupBy(D.status, sql`${D.text} is not null`);
console.log(`AI answers in two days: ${lately.map((d) => `${d.n} ${d.status === "sent" && !d.text ? "passed on without a text" : d.status}`).join(", ") || "none"}`);

// Follow-ups: who is due, whatever the hour is where they live, and what became of the ones so far
const due = await customersToFollowUp(getDb(), new Date());
const chased = await getDb().select({ status: D.status, n: sql<number>`count(*)::int` }).from(D).where(eq(D.reason, "follow_up")).groupBy(D.status);
console.log(`Follow-ups: ${settings.some((s) => s.follow) ? "on" : "off"}, ${due.length} customers due; so far ${chased.map((d) => `${d.n} ${d.status}`).join(", ") || "none"}`);

// Her texts in blocks of three hours (UTC): how many carry an opt-out line or bring up AI. Totals only: this log is public.
const wrote = await getDb().select({ site: schema.leadSources.name, at: D.createdAt, text: D.text, reason: D.reason, phone: schema.leads.phone, zip: schema.leads.zip, state: schema.leads.state })
  .from(D).innerJoin(schema.leads, eq(schema.leads.id, D.leadId)).innerJoin(schema.leadSources, eq(schema.leadSources.id, schema.leads.sourceId))
  .where(and(eq(D.status, "sent"), sql`${D.text} is not null and ${D.createdAt} > now() - interval '36 hours'`));
const spans = new Map<string, number[]>();
for (const w of wrote) {
  const from = new Date(Math.floor(w.at.getTime() / 3600_000 / 3) * 3 * 3600_000).toISOString().slice(5, 13);
  const n = spans.get(`${from}h ${w.site}`) ?? [0, 0, 0, 0];
  n[0]!++;
  if (/\bSTOP\b|\bopt(?:ing)?[ -]?out\b|\b(?:reply|text|say|send) ["“']?stop\b|\bunsubscribe\b|\b(?:no (?:more|further)|rather not get|don['’]t want) (?:any )?(?:more )?(?:texts|messages)\b/i.test(w.text!)) n[1]!++;
  if (/\bA\.?I\b|\b(?:automated|virtual|digital) assistant\b|\bbot\b/.test(w.text!)) n[mustSayAi(w.phone ?? "", w.zip, w.state) ? 2 : 3]!++;
  spans.set(`${from}h ${w.site}`, n);
}
for (const [k, n] of [...spans].sort()) console.log(`Her texts from ${k}: ${n[0]} sent, ${n[1]} with an opt-out line, AI named: ${n[2]} where the law asks, ${n[3]} elsewhere`);

// Open leads from the last two weeks that no text of ours has reached, and why. Totals only: this log is public.
const L = schema.leads;
const labels: [RegExp, string][] = [[/STOP/, "replied STOP"], [/agree to texts|ask for texts/i, "did not agree to texts"], [/asked for (an email|a call)/i, "asked for a call or an email"], [/phone number/i, "no phone number"]];
for (const s of await getDb().select().from(schema.leadSources)) {
  if (!s.enabled || s.aiMode === "off") continue;
  const open = await getDb().select().from(L).where(and(eq(L.sourceId, s.id), eq(L.test, false), isNull(L.deletedAt), sql`${L.status} not in ('won', 'lost') and ${L.receivedAt} > now() - interval '14 days'`)).orderBy(desc(L.receivedAt)).limit(150);
  let reached = 0;
  const none = new Map<string, number>();
  for (const l of open) {
    const chat = await siteThread(s, l).catch(() => null);
    const ours = chat?.messages.filter((m) => !m.failed && m.from !== "customer") ?? [];
    if (ours.some((m) => m.from !== "auto")) { reached++; continue; }
    const tries = await getDb().select({ status: D.status, handOff: D.handOff }).from(D).where(eq(D.leadId, l.id)).orderBy(desc(D.createdAt)).limit(1);
    const said = tries[0]?.handOff ? (labels.find(([r]) => r.test(tries[0]!.handOff!))?.[1] ?? "passed to an agent") : null;
    const why = [l.kind, l.status === "new" ? null : "status changed", l.phone ? null : "no phone", l.aiPaused ? "Mia off" : null, l.firstReplyAt ? "reply recorded" : null, tries[0] ? `Mia: ${said ?? tries[0].status}` : "Mia never tried", chat ? null : "chat not readable"].filter(Boolean).join(", ");
    none.set(why, (none.get(why) ?? 0) + 1);
  }
  const total = [...none.values()].reduce((x, y) => x + y, 0);
  console.log(`No personal text yet, ${s.name}: ${total} of ${open.length} open leads (${reached} have one)${[...none].sort((x, y) => y[1] - x[1]).map(([why, n]) => `\n  ${n} x ${why}`).join("")}`);
}
await closeDb();
