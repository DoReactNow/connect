/** Runs after each deploy: does every connected website accept Connect's signed text requests? Asks about a lead that doesn't exist, so nothing is written or sent. */
import { and, desc, eq, isNull } from "drizzle-orm";
import { closeDb, getDb, schema } from "./index";
import { askSite, siteThread, textsUrl } from "./leads/ai-texts";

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
await closeDb();
