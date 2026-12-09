import { redirect } from "next/navigation";
import { Logo } from "@/components/logo";
import { requireSession } from "@/lib/session";
import { WelcomeForm } from "./welcome-form";
import { hasFullName } from "@connect/shared";
import { I18nProvider } from "@/lib/i18n/client";
import { getLang, getT } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";

/** First sign-in: ask for the person's name so the team sees "Ravi Kumar", not an email address. */
export default async function Welcome() {
  const { user } = await requireSession();
  if (hasFullName(user.name)) redirect("/");
  const [first = "", ...rest] = (user.name ?? "").trim().split(/\s+/);
  const t = await getT();
  return (
    <I18nProvider lang={await getLang()}>
    <div className="flex min-h-screen items-center justify-center p-4">
      <div className="w-[440px] max-w-full rounded-[20px] border border-border bg-surface p-7 sm:p-9">
        <Logo size={36} />
        <h1 className="mt-7 mb-1.5 text-[22px] font-bold">{t("auth.welcome.title")}</h1>
        <p className="text-[13px] text-text2">
          {t("auth.welcome.introPre")} <strong className="text-text">{user.email}</strong>{t("auth.welcome.introPost")}
        </p>
        <WelcomeForm first={first} last={rest.join(" ")} />
      </div>
    </div>
    </I18nProvider>
  );
}
