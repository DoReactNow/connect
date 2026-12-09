import Link from "next/link";
import { I18nProvider } from "@/lib/i18n/client";
import { getLang, getT } from "@/lib/i18n/server";

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  const t = await getT();
  return (
    <I18nProvider lang={await getLang()}>
    <div className="relative flex min-h-screen flex-col items-center justify-center gap-6 overflow-hidden p-4 sm:p-10">
      <div
        aria-hidden
        className="pointer-events-none absolute -right-56 -top-64 h-[760px] w-[760px] rounded-full"
        style={{
          background:
            "radial-gradient(circle at 40% 40%, rgba(124,108,255,.35), rgba(196,140,240,.22) 40%, rgba(255,176,130,.18) 62%, rgba(255,255,255,0) 72%)",
        }}
      />
      <div className="relative w-[440px] max-w-full rounded-[20px] border border-border bg-surface p-7 shadow-[0_20px_60px_rgba(20,24,36,.06)] sm:p-9">
        {children}
      </div>
      {/* Design p4.py → auth_page footer */}
      <p className="relative text-center text-[12px] text-muted">
        {t("auth.footer.agree")} <Link href="/terms" className="text-brand-text">{t("auth.footer.terms")}</Link> {t("auth.footer.and")} <Link href="/privacy" className="text-brand-text">{t("auth.footer.privacy")}</Link>{t("auth.footer.agreeAfter")} · <Link href="/support" className="text-brand-text">{t("auth.footer.support")}</Link> · jdconnect.in
      </p>
    </div>
    </I18nProvider>
  );
}
