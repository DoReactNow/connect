import Link from "next/link";
import { headers } from "next/headers";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@connect/db";
import { describeInviteLink, emailAllowed } from "@connect/db/people";
import { Logo } from "@/components/logo";
import { btn } from "@/components/ui";
import { auth } from "@/lib/auth";
import { expireIfIdle } from "@/lib/session-timeout";
import { SignOutButton } from "../../no-organisation/sign-out";
import { JoinButton } from "./join-button";

export const dynamic = "force-dynamic";
export const metadata = { title: "Join · JD Connect", robots: { index: false } };

/** /join/<token> — an organisation's shareable invite link (Settings → Members → Invite link). Sign in with an email code, then join as Member. */
export default async function JoinPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const link = await describeInviteLink(getDb(), token);
  const h = await headers();
  await expireIfIdle(h);
  const s = await auth.api.getSession({ headers: h });
  const only = link?.domains.length ? link.domains.map((d) => `@${d}`).join(", ") : null;

  let body: React.ReactNode;
  if (!link) body = <p className="text-[13px] text-text2">This invite link isn’t valid any more — it may have been reset or switched off. Ask your admin for a new one.</p>;
  else if (!s) body = (
    <>
      <p className="text-[13px] text-text2">Sign in with {only ? <>your <strong className="text-text">{only}</strong> email</> : "your work email"}. We’ll email you a code — no password needed.</p>
      <Link href={`/sign-in?next=${encodeURIComponent(`/join/${token}`)}`} className={`${btn.primary} mt-6 h-11 w-full text-sm`}>Continue with email</Link>
    </>
  );
  else if (!emailAllowed(s.user.email, link.domains)) body = (
    <>
      <p className="text-[13px] text-text2">
        This link is only for <strong className="text-text">{only}</strong> emails, but you’re signed in as <strong className="text-text">{s.user.email}</strong>. Sign out and use your work email.
      </p>
      <SignOutButton to={`/join/${token}`} />
    </>
  );
  else {
    const already = await getDb().query.members.findFirst({ where: and(eq(schema.members.organizationId, link.orgId), eq(schema.members.userId, s.user.id)), columns: { id: true, deactivatedAt: true } });
    body = already && !already.deactivatedAt ? (
      <>
        <p className="text-[13px] text-text2">You’re already in {link.orgName}.</p>
        <JoinButton token={token} label={`Open ${link.orgName}`} />
      </>
    ) : (
      <>
        <p className="text-[13px] text-text2">You’ll join as <strong className="text-text">{s.user.email}</strong>.</p>
        <JoinButton token={token} label={`Join ${link.orgName}`} />
      </>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <div className="w-[440px] max-w-full rounded-[20px] border border-border bg-surface p-9">
        <Logo size={36} />
        <h1 className="mt-7 mb-1.5 text-[22px] font-bold">{link ? `Join ${link.orgName}` : "Invite link"}</h1>
        {link && <p className="mb-4 text-[13px] text-text2">You’ve been invited to {link.orgName} on JD Connect as Member.</p>}
        {body}
      </div>
    </div>
  );
}
