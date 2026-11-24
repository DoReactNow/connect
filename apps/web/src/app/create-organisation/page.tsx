import { requireSession } from "@/lib/session";
import { Wizard } from "./wizard";

export const dynamic = "force-dynamic";
export const metadata = { title: "Create organisation · Connect" };

/** Self-serve: any signed-in person can create an organisation (OrgWizard 1–4). */
export default async function CreateOrganisationPage() {
  const { user } = await requireSession();
  const origin = (process.env.BETTER_AUTH_URL ?? "https://app.jdconnect.in").replace(/\/$/, "");
  return <Wizard needsName={!user.name?.trim()} appUrl={origin.replace(/^https?:\/\//, "")} appOrigin={origin} />;
}
