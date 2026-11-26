import { hasFullName } from "@connect/shared";
import { redirect } from "next/navigation";
import { officeAllowsNewOrg } from "@connect/db/access";
import { officeLockNow } from "@/lib/access";
import { requireSession } from "@/lib/session";
import { Wizard } from "./wizard";

export const dynamic = "force-dynamic";
export const metadata = { title: "Create organisation · Connect" };

/** Self-serve: any signed-in person can create an organisation (OrgWizard 1–4). */
export default async function CreateOrganisationPage() {
  const { user } = await requireSession();
  // Office network lock: no new organisations from a locked office network
  const office = await officeLockNow({ userId: user.id, email: user.email });
  if (!officeAllowsNewOrg(office.lock)) redirect(office.lock.locked && office.lock.allowedOrgIds.length ? "/" : "/blocked?r=office");
  const origin = (process.env.BETTER_AUTH_URL ?? "https://app.jdconnect.in").replace(/\/$/, "");
  return <Wizard needsName={!hasFullName(user.name)} appUrl={origin.replace(/^https?:\/\//, "")} appOrigin={origin} />;
}
