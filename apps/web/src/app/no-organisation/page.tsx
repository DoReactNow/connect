import { Logo } from "@/components/logo";
import { requireSession } from "@/lib/session";
import { SignOutButton } from "./sign-out";

export const dynamic = "force-dynamic";

export default async function NoOrg() {
  const { user } = await requireSession();
  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <div className="w-[440px] max-w-full rounded-[20px] border border-border bg-surface p-9">
        <Logo size={36} />
        <h1 className="mt-7 mb-1.5 text-[22px] font-bold">You’re not in an organisation yet</h1>
        <p className="text-[13px] text-text2">
          You signed in as <strong className="text-text">{user.email}</strong>, but this email isn’t part of any organisation on Connect.
          Ask your admin to invite you, or sign in with your work email.
        </p>
        <SignOutButton />
      </div>
    </div>
  );
}
