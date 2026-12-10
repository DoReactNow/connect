import Link from "next/link";
import { redirect } from "next/navigation";
import { and, eq, isNotNull, isNull } from "drizzle-orm";
import { getDb, ROLE_LABELS, schema, type Role } from "@connect/db";
import { officeAllowsNewOrg } from "@connect/db/access";
import { domainOrgFor, pendingInvitesFor } from "@connect/db/people";
import { hasFullName } from "@connect/shared";
import { Logo } from "@/components/logo";
import { btn } from "@/components/ui";
import { officeLockNow } from "@/lib/access";
import { requireSession } from "@/lib/session";
import { SignOutButton } from "../no-organisation/sign-out";
import { JoinButton, OpenOrgButton } from "./join-button";

export const dynamic = "force-dynamic";
export const metadata = { title: "Get started · JD Connect" };

const initials = (n: string) => n.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();

/**
 * Get started (2026-11-26, Amit: "onboarding should be simple"). After signing up:
 *  1. your company is already on Connect (your email's domain) → "Join JD Fusion" (one click);
 *  2. invites waiting for you → View invite;
 *  3. otherwise → Create an organisation.
 * Creating your own when (1) applies goes through here once ("?from=create") so nobody makes a second company by mistake.
 */
export default async function Start({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const { from } = await searchParams;
  const { user } = await requireSession();
  if (!hasFullName(user.name)) redirect("/welcome");
  const db = getDb();
  const creating = from === "create";
  const mine = await db
    .select({ id: schema.organizations.id, name: schema.organizations.name })
    .from(schema.members)
    .innerJoin(schema.organizations, eq(schema.organizations.id, schema.members.organizationId))
    .where(and(eq(schema.members.userId, user.id), isNull(schema.members.deactivatedAt)));
  if (mine.length && !creating) redirect("/"); // already in a company
  const [domainOrg, invites, off] = await Promise.all([
    domainOrgFor(db, { id: user.id, email: user.email }),
    pendingInvitesFor(db, user.email),
    db.select({ name: schema.organizations.name }).from(schema.members).innerJoin(schema.organizations, eq(schema.organizations.id, schema.members.organizationId)).where(and(eq(schema.members.userId, user.id), isNotNull(schema.members.deactivatedAt))),
  ]);
  // Office network lock: only the company itself from its office network
  const office = await officeLockNow({ userId: user.id, email: user.email });
  const canCreate = officeAllowsNewOrg(office.lock);
  const canJoin = domainOrg && officeAllowsNewOrg(office.lock, domainOrg.id);
  if (!canCreate && !canJoin && !invites.length && !mine.length) redirect("/blocked?r=office");
  if (creating && !domainOrg && !mine.length && canCreate) redirect("/create-organisation?new=1"); // nothing to warn about
  const first = (user.name ?? "").split(/\s+/)[0];
  const hasChoice = Boolean(canJoin || invites.length || mine.length);
  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <div className="w-[460px] max-w-full rounded-[20px] border border-border bg-surface p-7 sm:p-9">
        <Logo size={36} />
        <h1 className="mt-7 mb-1.5 text-[22px] font-bold">{creating ? "Before you create a new organisation" : `Welcome, ${first}`}</h1>
        <p className="text-[13px] text-text2">
          {creating && (canJoin || mine.length) ? "Your company already uses JD Connect — most people just join it." : <>Signed in as <strong className="text-text">{user.email}</strong>.</>}
        </p>

        {canJoin && domainOrg && (
          <div className="mt-5 rounded-xl border border-brand/40 bg-tint/40 p-4">
            <div className="flex items-center gap-3">
              {domainOrg.logo ? <img src={domainOrg.logo} alt="" className="h-11 w-11 rounded-xl object-cover" /> : <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand text-[15px] font-bold text-on-brand">{initials(domainOrg.name)}</span>}
              <div className="min-w-0">
                <div className="truncate text-[16px] font-bold">{domainOrg.name}</div>
                <div className="text-[12px] text-text2">{domainOrg.members} {domainOrg.members === 1 ? "person" : "people"} · for everyone with an @{domainOrg.domain} email</div>
              </div>
            </div>
            <JoinButton label={`Join ${domainOrg.name}`} />
          </div>
        )}

        {creating && mine.length > 0 && (
          <div className="mt-5 rounded-xl border border-border p-4">
            <div className="text-[13px] text-text2">You’re already in</div>
            <div className="text-[16px] font-bold">{mine.map((m) => m.name).join(", ")}</div>
            <OpenOrgButton orgId={mine[0]!.id} label={`Open ${mine[0]!.name}`} />
          </div>
        )}

        {invites.length > 0 && (
          <>
            <h2 className="mt-5 text-[13px] font-bold text-text2">Invites for you</h2>
            <ul className="mt-2 flex flex-col gap-2">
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
        )}

        {off.length > 0 && !hasChoice && (
          <p className="mt-5 rounded-lg bg-well p-3 text-[13px] text-text2">An admin of <strong className="text-text">{off.map((o) => o.name).join(", ")}</strong> switched off your access. Ask them to reactivate you.</p>
        )}

        {canCreate && (
          hasChoice ? (
            <div className="mt-5 border-t border-border pt-4 text-center">
              <p className="text-[13px] text-text2">Starting something separate from your company?</p>
              <Link href="/create-organisation?new=1" className="mt-1 inline-block text-[14px] font-semibold text-brand-text hover:underline">Create a new organisation instead</Link>
            </div>
          ) : (
            <>
              <p className="mt-5 text-[14px] text-text2">Set up your company’s space in about a minute, then invite your team. Joining a team that already uses JD Connect? Ask its admin to invite <strong className="text-text">{user.email}</strong>.</p>
              <Link href="/create-organisation?new=1" className={`${btn.primary} mt-4 h-11 w-full text-sm`}>Create an organisation</Link>
            </>
          )
        )}
        <SignOutButton />
      </div>
    </div>
  );
}
