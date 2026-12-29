/** Runs after each deploy: does every connected website accept Connect's signed text requests? Asks about a lead that doesn't exist, so nothing is written or sent. */
import { closeDb, getDb, schema } from "./index";
import { askSite, textsUrl } from "./leads/ai-texts";

const settings = await getDb().select({ on: schema.leadSettings.aiTextsSince }).from(schema.leadSettings);
console.log(`AI texts: ${settings.some((s) => s.on) ? "on" : "off"}`);
for (const s of await getDb().select().from(schema.leadSources)) {
  if (!s.enabled || !s.secret || !textsUrl(s)) continue;
  const answer = await askSite(s, { sourceId: s.id, externalId: "connect-check" }, "text.thread").then(() => "answered", (e: Error) => e.message);
  console.log(`${s.name}: ${s.aiMode}, ${s.aiName}. Website says: ${answer}`);
}
await closeDb();
