import { eq } from "drizzle-orm";
import { getDb, schema } from "@connect/db";
import { TIMEZONES } from "@connect/shared";
import { PageHead, Section, SRow } from "@/components/settings-ui";
import { requireOrg } from "@/lib/session";
import { saveClock, saveTimezone, saveWeekStart } from "../appearance-actions";
import { SaveSegment, SaveSelect, ThemeTiles } from "./appearance-controls";

export const dynamic = "force-dynamic";

/** Board SetAppearance: theme tiles + Time & date. (Density, accent, text size and language aren't decided yet.) */
export default async function AppearancePage() {
  const { user } = await requireOrg();
  const prefs = await getDb().query.userPrefs.findFirst({ where: eq(schema.userPrefs.userId, user.id) });
  return (
    <div className="flex flex-col gap-4">
      <PageHead title="Appearance" subtitle="Personal settings · apply to this account on every device" />
      <Section title="Theme" desc="System follows your computer or phone. The phone app uses the same choice.">
        <ThemeTiles />
      </Section>
      <Section title="Time & date">
        <SRow label="Time zone" desc="Task due dates, the calendar and reminders use it. Working the US shift from India? Pick the US zone — or keep IST." htmlFor="tz">
          <SaveSelect id="tz" label="Time zone" options={TIMEZONES.map((t) => ({ id: t.id, label: t.label }))} value={prefs?.timezone ?? "Asia/Kolkata"} action={saveTimezone} />
        </SRow>
        <SRow label="Clock" desc="How times are written for you, e.g. 9:30 PM or 21:30.">
          <SaveSegment label="Clock" options={[["12h", "12-hour"], ["24h", "24-hour"]]} value={prefs?.clock ?? "12h"} action={saveClock} />
        </SRow>
        <SRow label="Week starts on" desc="For calendars and “this week”." last>
          <SaveSegment label="Week starts on" options={[["mon", "Monday"], ["sun", "Sunday"]]} value={prefs?.weekStart ?? "mon"} action={saveWeekStart} />
        </SRow>
        <p className="mt-2 text-[12px] text-muted">Clock and week start are saved to your account now; screens switch over to them step by step.</p>
      </Section>
    </div>
  );
}
