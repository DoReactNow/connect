import { hasFullName } from "@connect/shared";
import { redirect } from "next/navigation";
import { officeAllowsNewOrg } from "@connect/db/access";
import { officeLockNow } from "@/lib/access";
import { requireSession } from "@/lib/session";
import { Wizard } from "./wizard";
import { I18nProvider } from "@/lib/i18n/client";
import { getLang } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";
export const metadata = { title: "Create organisation · JD Connect" };

/** Self-serve: any signed-in person can create an organisation (OrgWizard 1–4). */
export default async function CreateOrganisationPage({ searchParams }: { searchParams: Promise<{ new?: string }> }) {
  const { user } = await requireSession();
  // Ask once first: if your company is already on Connect (or you're already in one), /start offers that instead
  if ((await searchParams).new !== "1") redirect("/start?from=create");
  // Office network lock: no new organisations from a locked office network
  const office = await officeLockNow({ userId: user.id, email: user.email });
  if (!officeAllowsNewOrg(office.lock)) redirect(office.lock.locked && office.lock.allowedOrgIds.length ? "/" : "/blocked?r=office");
  const origin = (process.env.BETTER_AUTH_URL ?? "https://app.jdconnect.in").replace(/\/$/, "");
  return (
    <I18nProvider lang={await getLang()}>
      <Wizard needsName={!hasFullName(user.name)} appUrl={origin.replace(/^https?:\/\//, "")} appOrigin={origin} />
    </I18nProvider>
  );
}
