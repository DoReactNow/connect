import { headers } from "next/headers";
import { auth, enabledProviders, ssoAvailable } from "@/lib/auth";
import { expireIfIdle } from "@/lib/session-timeout";
import { donePath, isChallenge, parseProvider, safeNext } from "./handoff";
import { DesktopProblem, DesktopStart } from "./start";

export const dynamic = "force-dynamic";

/**
 * Opened by the desktop app in the normal browser: /desktop/sign-in?provider=google|microsoft|sso&challenge=…&next=…
 * Signs in here (Google blocks sign-in inside the app), then /desktop/sign-in/done hands a one-time code back to the
 * app. See ./handoff.ts.
 */
export default async function DesktopSignInPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const provider = parseProvider(sp.provider);
  const challenge = typeof sp.challenge === "string" ? sp.challenge : "";
  if (!provider || !isChallenge(challenge)) return <DesktopProblem title="This sign-in link isn’t complete" text="Go back to JD Connect and choose Continue with Google, Microsoft or SSO again." />;
  const next = safeNext(sp.next);
  const available = provider === "sso" ? await ssoAvailable().catch(() => false) : enabledProviders()[provider];
  if (!available) return <DesktopProblem title="This sign-in option isn’t switched on" text="Go back to JD Connect and sign in with your work email instead." />;
  const h = await headers();
  await expireIfIdle(h);
  const s = await auth.api.getSession({ headers: h });
  const self = `/desktop/sign-in?${new URLSearchParams({ provider, challenge, next })}`;
  return <DesktopStart provider={provider} done={donePath(challenge, next)} retry={self} signedInAs={s?.user.email ?? null} failed={Boolean(sp.error) || sp.sso === "failed"} />;
}
