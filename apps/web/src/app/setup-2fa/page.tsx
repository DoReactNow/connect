import { redirect } from "next/navigation";
import { and, eq, isNotNull } from "drizzle-orm";
import { getDb, schema } from "@connect/db";
import { Logo } from "@/components/logo";
import { requireOrg, twoFactorMissing } from "@/lib/session";
import { SignOutButton } from "../no-organisation/sign-out";
import { SetupNow } from "./setup-now";

export const dynamic = "force-dynamic";

/** The organisation requires two-step sign-in and this person hasn't set it up yet. */
export default async function SetupTwoFactorPage() {
  const { org, user } = await requireOrg({ allowMissing2fa: true });
  if (!(await twoFactorMissing(org.id, user))) redirect("/");
  const pw = await getDb().query.accounts.findFirst({ where: and(eq(schema.accounts.userId, user.id), eq(schema.accounts.providerId, "credential"), isNotNull(schema.accounts.password)), columns: { id: true } });
  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <div className="w-[520px] max-w-full rounded-[20px] border border-border bg-surface p-9">
        <Logo size={36} />
        <h1 className="mt-7 mb-1.5 text-[22px] font-bold">Set up two-step sign-in</h1>
        <p className="mb-5 text-[13px] text-text2">
          <strong className="text-text">{org.name}</strong> asks everyone to use a code from an authenticator app when they sign in. It takes about a minute.
        </p>
        <SetupNow hasPassword={Boolean(pw)} />
        <SignOutButton />
      </div>
    </div>
  );
}
