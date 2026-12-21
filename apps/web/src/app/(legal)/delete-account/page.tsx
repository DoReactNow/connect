import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { DeleteAccount } from "@/components/delete-account";
import { auth } from "@/lib/auth";
import { legal } from "../legal";

export const metadata: Metadata = { title: "Delete your account · JD Connect" };
export const dynamic = "force-dynamic";

/** Public page for the App Store / Google Play "delete account" link. */
export default async function DeleteAccountPage() {
  const s = await auth.api.getSession({ headers: await headers() }).catch(() => null);
  return (
    <>
      <h1>Delete your JD Connect account</h1>
      <p>For JD Connect on iPhone, the website and desktop, and for “Connect — Team Chat &amp; Leads” on Google Play (Android).</p>
      <p>You can delete your account from the app (You → Delete my account), from the website (Settings → My profile), or here.</p>
      <h2>What happens</h2>
      <ul>
        <li>Straight away: you’re signed out on every device and can’t open any organisation.</li>
        <li>Your organisation’s admin is told and removes your personal data — name, email address, password and sign-ins, phones registered for notifications, profile and status. If they don’t, it happens automatically after 30 days.</li>
        <li>Messages, tasks and lead notes you wrote belong to your company and stay, shown as “Deleted user”. Ask your admin if you need something removed.</li>
      </ul>
      <h2>Delete it now</h2>
      {s ? (
        <DeleteAccount email={s.user.email} />
      ) : (
        <p>
          <Link className="font-semibold text-brand-text" href="/sign-in?next=/delete-account">Sign in</Link> first, then come back to this page.
          {legal.email ? <> Can’t sign in? Email <a className="text-brand-text" href={`mailto:${legal.email}`}>{legal.email}</a> from your work address and we’ll do it for you.</> : null}
        </p>
      )}
    </>
  );
}
