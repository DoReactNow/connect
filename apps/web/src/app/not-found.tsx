import Link from "next/link";
import { Logo } from "@/components/logo";
import { btn, card } from "@/components/ui";
import { getT } from "@/lib/i18n/server";

/** Any address that doesn't exist (signed in or out): a simple centred card. */
export default async function NotFound() {
  const t = await getT();
  return (
    <main className="flex min-h-dvh items-center justify-center bg-bg p-4">
      <div className={`${card} flex w-full max-w-[400px] flex-col items-center p-8 text-center shadow-overlay`}>
        <Logo size={40} />
        <h1 className="mt-6 mb-1.5 text-[20px] font-bold text-text">{t("errors.notHereTitle")}</h1>
        <p className="text-[14px] leading-[21px] text-text2">{t("errors.notHereBody")}</p>
        <Link href="/" className={`${btn.primary} mt-6 h-10 px-5 text-[14px]`}>{t("common.goToConnect")}</Link>
      </div>
    </main>
  );
}
