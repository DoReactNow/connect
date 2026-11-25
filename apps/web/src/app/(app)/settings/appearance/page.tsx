import { eq } from "drizzle-orm";
import { getDb, schema } from "@connect/db";
import { TIMEZONES } from "@connect/shared";
import { PageHead, Section, SRow } from "@/components/settings-ui";
import { requireOrg } from "@/lib/session";
import { saveAccent, saveClock, saveDensity, saveLanguage, saveTextSize, saveTimezone, saveWeekStart } from "../appearance-actions";
import { AccentPicker, LiveSegment, SaveSegment, SaveSelect, ThemeTiles } from "./appearance-controls";
import { getT } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";

/** Board SetAppearance: theme tiles, Look (density, text size, accent — R2-10, also on the phone) and Time & date. */
export default async function AppearancePage() {
  const { user } = await requireOrg();
  const t = await getT();
  const prefs = await getDb().query.userPrefs.findFirst({ where: eq(schema.userPrefs.userId, user.id) });
  return (
    <div className="flex flex-col gap-4">
      <PageHead title={t("settings.appearance.title")} subtitle={t("settings.appearance.subtitle")} />
      <Section title={t("settings.appearance.theme")} desc={t("settings.appearance.themeDesc")}>
        <ThemeTiles />
      </Section>
      <Section title={t("settings.appearance.look")} desc={t("settings.appearance.lookDesc")}>
        <SRow label={t("settings.appearance.language")} desc={t("settings.appearance.languageDesc")}>
          <SaveSegment label={t("settings.appearance.language")} options={[["en", "English"], ["hi", "हिन्दी"]]} value={prefs?.language ?? "en"} action={saveLanguage} />
        </SRow>
        <SRow label={t("settings.appearance.density")} desc={t("settings.appearance.densityDesc")}>
          <LiveSegment label={t("settings.appearance.density")} attr="density" options={[["comfortable", t("settings.appearance.comfortable")], ["compact", t("settings.appearance.compact")]]} value={prefs?.density ?? "comfortable"} action={saveDensity} />
        </SRow>
        <SRow label={t("settings.appearance.textSize")} desc={t("settings.appearance.textSizeDesc")}>
          <LiveSegment label={t("settings.appearance.textSize")} attr="textSize" options={[["small", t("settings.appearance.small")], ["default", t("settings.appearance.default")], ["large", t("settings.appearance.large")]]} value={prefs?.textSize ?? "default"} action={saveTextSize} />
        </SRow>
        <SRow label={t("settings.appearance.accent")} desc={t("settings.appearance.accentDesc")} last>
          <AccentPicker value={prefs?.accent ?? "indigo"} action={saveAccent} />
        </SRow>
      </Section>
      <Section title={t("settings.appearance.timeDate")}>
        <SRow label={t("settings.appearance.timezone")} desc={t("settings.appearance.timezoneDesc")} htmlFor="tz">
          <SaveSelect id="tz" label={t("settings.appearance.timezone")} options={TIMEZONES.map((t) => ({ id: t.id, label: t.label }))} value={prefs?.timezone ?? "Asia/Kolkata"} action={saveTimezone} />
        </SRow>
        <SRow label={t("settings.appearance.clock")} desc={t("settings.appearance.clockDesc")}>
          <SaveSegment label={t("settings.appearance.clock")} options={[["12h", t("settings.appearance.h12")], ["24h", t("settings.appearance.h24")]]} value={prefs?.clock ?? "12h"} action={saveClock} />
        </SRow>
        <SRow label={t("settings.appearance.weekStart")} desc={t("settings.appearance.weekStartDesc")} last>
          <SaveSegment label={t("settings.appearance.weekStart")} options={[["mon", t("settings.appearance.monday")], ["sun", t("settings.appearance.sunday")]]} value={prefs?.weekStart ?? "mon"} action={saveWeekStart} />
        </SRow>
      </Section>
    </div>
  );
}
