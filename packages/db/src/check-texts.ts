/** Runs after each deploy: does every connected website accept Connect's signed text requests? Asks about a lead that doesn't exist, so nothing is written or sent. */
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { closeDb, getDb, schema } from "./index";
import { askSite, customersToText, readBacklog, siteThread, textsUrl } from "./leads/ai-texts";

const settings = await getDb().select({ on: schema.leadSettings.aiTextsSince }).from(schema.leadSettings);
console.log(`AI texts: ${settings.some((s) => s.on) ? "on" : "off"}`);
for (const s of await getDb().select().from(schema.leadSources)) {
  if (!s.enabled || !s.secret || !textsUrl(s)) continue;
  const answer = await askSite(s, { sourceId: s.id, externalId: "connect-check" }, "text.thread").then(() => "answered", (e: Error) => e.message);
  console.log(`${s.name}: ${s.aiMode}, ${s.aiName}. Website says: ${answer}`);
  // The newest leads that began as a text must show at least that text. Only counts are printed, never what was said.
  const L = schema.leads;
  const recent = await getDb().select().from(L).where(and(eq(L.sourceId, s.id), eq(L.kind, "inbound_text"), eq(L.test, false), isNull(L.deletedAt))).orderBy(desc(L.receivedAt)).limit(8);
  const seen = await Promise.all(recent.map((l) => siteThread(s, l).then((c) => `LD-${l.number}: ${c.messages.filter((m) => m.from === "customer").length}`, (e: Error) => `LD-${l.number}: ${e.message}`)));
  if (seen.length) console.log(`  texts from the customer: ${seen.join(", ")}`);
}

// The one-time catch-up: who is still waiting for an answer from before it was switched on, at noon on the west coast
for (const r of await readBacklog(getDb())) console.log(`Catch-up, ${r.source}: read ${r.read} chats${r.stopped.length ? `; replied STOP: ${r.stopped.join(", ")}` : ""}${r.errors.length ? `; could not read ${r.errors.length}: ${r.errors.slice(0, 5).join(", ")}` : ""}`);
const noon = new Date();
if (noon.getUTCHours() >= 20) noon.setUTCDate(noon.getUTCDate() + 1);
noon.setUTCHours(20, 0, 0, 0);
const waiting = (await customersToText(getDb(), noon)).filter((l) => l.backlog);
for (const s of await getDb().select().from(schema.leadSources)) {
  const mine = waiting.filter((l) => l.sourceId === s.id);
  if (s.aiBacklogBefore) console.log(`Catch-up, ${s.name}: ${mine.length} still waiting: ${mine.map((l) => `LD-${l.number}`).join(", ")}`);
}

// What became of the AI's recent answers. Only counts and who wrote last, never what was said (this log is public).
const D = schema.leadAiTexts;
const recent = await getDb().select({ leadId: D.leadId, status: D.status, text: sql<boolean>`${D.text} is not null` }).from(D).where(sql`${D.createdAt} > now() - interval '2 days'`).orderBy(desc(D.createdAt)).limit(100);
for (const id of [...new Set(recent.map((d) => d.leadId))].slice(0, 25)) {
  const lead = await getDb().query.leads.findFirst({ where: eq(schema.leads.id, id) });
  const source = lead && (await getDb().query.leadSources.findFirst({ where: eq(schema.leadSources.id, lead.sourceId) }));
  if (!lead || !source || lead.deletedAt) continue;
  const own = recent.filter((d) => d.leadId === id);
  const chat = await siteThread(source, lead).then((c) => {
    const real = c.messages.filter((m) => !m.failed && m.from !== "auto");
    const n = (from: string) => real.filter((m) => m.from === from).length;
    return `customer ${n("customer")}, AI ${n("ai")}, staff ${n("staff")}, last: ${real.at(-1)?.from ?? "nobody"}, not delivered: ${c.messages.filter((m) => m.failed).length}`;
  }, (e: Error) => e.message);
  console.log(`AI answers, LD-${lead.number}: ${own.map((d) => (d.status === "sent" && !d.text ? "passed on without a text" : d.status)).join(", ")} | chat: ${chat}`);
}
await closeDb();
