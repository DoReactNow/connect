import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth, enabledProviders } from "@/lib/auth";
import { safeNext } from "@/lib/next-path";
import { SignInForm } from "./sign-in-form";

export const dynamic = "force-dynamic";

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  if (await auth.api.getSession({ headers: await headers() })) redirect(safeNext((await searchParams).next));
  return <SignInForm providers={enabledProviders()} />;
}
