import Link from "next/link";
import { headers } from "next/headers";
import { getDb, ROLE_LABELS, type Role } from "@connect/db";
import { describeInvite } from "@connect/db/people";
import { Logo } from "@/components/logo";
import { btn } from "@/components/ui";
import { auth } from "@/lib/auth";
import { SignOutButton } from "../../no-organisation/sign-out";
import { AcceptButton } from "./accept-button";
import { expireIfIdle } from "@/lib/session-timeout";

export const dynamic = "force-dynamic";
export const metadata = { title: "Invitation · JD Connect", robots: { index: false } };

/** /invite/<id> — the link in the invite email. Works signed in or out (sign in with an email code, then accept). */
export default async function InvitePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const inv = await describeInvite(getDb(), id);
  const h = await headers();
  await expireIfIdle(h);
  const s = await auth.api.getSession({ headers: h });
  const role = inv ? (ROLE_LABELS[inv.role as Role] ?? "Member") : "";
  const signInHref = inv ? `/sign-in?email=${encodeURIComponent(inv.email)}&next=${encodeURIComponent(`/invite/${id}`)}` : "/sign-in";

  let body: React.ReactNode;
  if (!inv) body = <p className="text-[13px] text-text2">This invite link isn’t valid. Check that you copied the whole link, or ask your admin for a new one.</p>;
  else if (inv.status === "revoked") body = <p className="text-[13px] text-text2">This invite to <strong className="text-text">{inv.orgName}</strong> was cancelled. Ask your admin for a new one.</p>;
  else if (inv.status === "expired") body = <p className="text-[13px] text-text2">This invite to <strong className="text-text">{inv.orgName}</strong> has expired. Ask your admin to send it again.</p>;
  else if (inv.status === "accepted") body = (
    <>
      <p className="text-[13px] text-text2">This invite was already used.</p>
      <Link href="/" className={`${btn.primary} mt-6 h-11 w-full text-sm`}>Open JD Connect</Link>
    </>
  );
  else if (!s) body = (
    <>
      <p className="text-[13px] text-text2">Sign in as <strong className="text-text">{inv.email}</strong> to accept. We’ll email you a code — no password needed.</p>
      <Link href={signInHref} className={`${btn.primary} mt-6 h-11 w-full text-sm`}>Continue as {inv.email}</Link>
    </>
  );
  else if (s.user.email.toLowerCase() !== inv.email.toLowerCase()) body = (
    <>
      <p className="text-[13px] text-text2">
        This invite is for <strong className="text-text">{inv.email}</strong>, but you’re signed in as <strong className="text-text">{s.user.email}</strong>. Sign out and use the invited email.
      </p>
      <SignOutButton to={`/invite/${id}`} />
    </>
  );
  else body = <AcceptButton id={id} />;

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <div className="w-[440px] max-w-full rounded-[20px] border border-border bg-surface p-9">
        <Logo size={36} />
        {inv ? (
          <>
            <h1 className="mt-7 mb-1.5 text-[22px] font-bold">Join {inv.orgName}</h1>
            <p className="mb-4 text-[13px] text-text2">{inv.inviter ? `${inv.inviter} invited you` : "You’ve been invited"} to {inv.orgName} on JD Connect as {role}.</p>
          </>
        ) : (
          <h1 className="mt-7 mb-1.5 text-[22px] font-bold">Invitation</h1>
        )}
        {body}
      </div>
    </div>
  );
}
