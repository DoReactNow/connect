import { officeAllowsNewOrg } from "@connect/db/access";
import { officeLockNow } from "@/lib/access";
import { redirect } from "next/navigation";
import Link from "next/link";
import { and, eq, isNotNull } from "drizzle-orm";
import { getDb, ROLE_LABELS, schema, type Role } from "@connect/db";
import { pendingInvitesFor } from "@connect/db/people";
import { Logo } from "@/components/logo";
import { btn } from "@/components/ui";
import { requireSession } from "@/lib/session";
import { SignOutButton } from "./sign-out";

export const dynamic = "force-dynamic";

export default async function NoOrg() {
  const { user } = await requireSession();
  // Office network lock: no new organisations from a locked office network
  const office = await officeLockNow({ userId: user.id, email: user.email });
  if (!officeAllowsNewOrg(office.lock)) redirect(office.lock.locked && office.lock.allowedOrgIds.length ? "/" : "/blocked?r=office");
  const invites = await pendingInvitesFor(getDb(), user.email);
  // Deactivated in Settings → Members: say so instead of "not in an organisation"
  const off = await getDb()
    .select({ name: schema.organizations.name })
    .from(schema.members)
    .innerJoin(schema.organizations, eq(schema.organizations.id, schema.members.organizationId))
    .where(and(eq(schema.members.userId, user.id), isNotNull(schema.members.deactivatedAt)));
  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <div className="w-[440px] max-w-full rounded-[20px] border border-border bg-surface p-9">
        <Logo size={36} />
        {invites.length > 0 ? (
          <>
            <h1 className="mt-7 mb-1.5 text-[22px] font-bold">You’ve been invited</h1>
            <p className="text-[13px] text-text2">Signed in as <strong className="text-text">{user.email}</strong>.</p>
            <ul className="mt-4 flex flex-col gap-2">
              {invites.map((i) => (
                <li key={i.id} className="flex items-center justify-between gap-3 rounded-lg border border-border p-3">
                  <div className="min-w-0">
                    <div className="truncate font-semibold">{i.orgName}</div>
                    <div className="text-[12px] text-text2">as {ROLE_LABELS[(i.role ?? "member") as Role] ?? "Member"}</div>
                  </div>
                  <Link href={`/invite/${i.id}`} className={`${btn.primary} h-9 px-3 text-[13px]`}>View invite</Link>
                </li>
              ))}
            </ul>
          </>
        ) : off.length > 0 ? (
          <>
            <h1 className="mt-7 mb-1.5 text-[22px] font-bold">Your access is switched off</h1>
            <p className="text-[13px] text-text2">
              An admin of <strong className="text-text">{off.map((o) => o.name).join(", ")}</strong> deactivated your account there ({user.email}). Ask them to reactivate you.
            </p>
          </>
        ) : (
          <>
            <h1 className="mt-7 mb-1.5 text-[22px] font-bold">Set up Connect for your team</h1>
            <p className="text-[13px] text-text2">
              You signed in as <strong className="text-text">{user.email}</strong>. Create your company’s space in about a minute — then
              invite your team. Joining a team that already uses Connect? Ask your admin to invite this email.
            </p>
          </>
        )}
        <Link href="/create-organisation" className={`${invites.length || off.length ? btn.secondary : btn.primary} mt-6 h-11 w-full text-sm`}>Create an organisation</Link>
        <SignOutButton />
      </div>
    </div>
  );
}
