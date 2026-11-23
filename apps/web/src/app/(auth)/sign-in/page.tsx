import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth, enabledProviders } from "@/lib/auth";
import { SignInForm } from "./sign-in-form";

export const dynamic = "force-dynamic";

export default async function SignInPage() {
  if (await auth.api.getSession({ headers: await headers() })) redirect("/");
  return <SignInForm providers={enabledProviders()} />;
}
