import { redirect } from "next/navigation";
import { getDb, isAdminRole } from "@connect/db";
import { hasPermission } from "@connect/db/people";
import { PageHead, Section } from "@/components/settings-ui";
import { requireOrg } from "@/lib/session";
import { InvitePanel } from "./invite-panel";

export const dynamic = "force-dynamic";

/** Invite people for someone whose custom role has "Invite people" but who isn't an admin (R2-5). Admins use Members. */
export default async function InvitePage() {
  const { org, role, user } = await requireOrg();
  if (isAdminRole(role)) redirect("/settings/members");
  if (!(await hasPermission(getDb(), org.id, user.id, "invite_people"))) redirect("/settings/profile");
  return (
    <div className="flex flex-col gap-4">
      <PageHead title="Invite people" subtitle={`Your role lets you invite people to ${org.name} as a Member, Guest or Client.`} />
      <Section title="Send invites">
        <div className="mt-2"><InvitePanel orgName={org.name} /></div>
      </Section>
    </div>
  );
}
