import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth, enabledProviders, ssoAvailable } from "@/lib/auth";
import { expireIfIdle } from "@/lib/session-timeout";
import { SignInForm } from "../sign-in/sign-in-form";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sign up · JD Connect" };

/** Sign up: work email → code → first + last name → /start (join your company or create one). */
export default async function SignUpPage() {
  const h = await headers();
  await expireIfIdle(h);
  if (await auth.api.getSession({ headers: h })) redirect("/start");
  return <SignInForm mode="signup" providers={{ ...enabledProviders(), sso: false }} />;
}
