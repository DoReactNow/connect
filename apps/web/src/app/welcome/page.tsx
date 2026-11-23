import { redirect } from "next/navigation";
import { Logo } from "@/components/logo";
import { requireSession } from "@/lib/session";
import { WelcomeForm } from "./welcome-form";

export const dynamic = "force-dynamic";

/** First sign-in: ask for the person's name so the team sees "Ravi Kumar", not an email address. */
export default async function Welcome() {
  const { user } = await requireSession();
  if (user.name?.trim()) redirect("/");
  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <div className="w-[440px] max-w-full rounded-[20px] border border-border bg-surface p-7 sm:p-9">
        <Logo size={36} />
        <h1 className="mt-7 mb-1.5 text-[22px] font-bold">Welcome to Connect</h1>
        <p className="text-[13px] text-text2">
          What’s your name? Your team sees it on leads, assignments and notes. You signed in as <strong className="text-text">{user.email}</strong>.
        </p>
        <WelcomeForm />
      </div>
    </div>
  );
}
