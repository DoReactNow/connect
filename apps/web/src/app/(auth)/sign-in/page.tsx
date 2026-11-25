import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth, enabledProviders, ssoAvailable } from "@/lib/auth";
import { safeNext } from "@/lib/next-path";
import { SignInForm } from "./sign-in-form";
import { expireIfIdle } from "@/lib/session-timeout";

export const dynamic = "force-dynamic";

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const h = await headers();
  await expireIfIdle(h);
  if (await auth.api.getSession({ headers: h })) redirect(safeNext((await searchParams).next));
  return <SignInForm providers={{ ...enabledProviders(), sso: await ssoAvailable().catch(() => false) }} />;
}
