/** Runs after each deploy: does every connected website accept Connect's signed text requests? Asks about a lead that doesn't exist, so nothing is written or sent. */
import { and, desc, eq, isNull } from "drizzle-orm";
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
await closeDb();
