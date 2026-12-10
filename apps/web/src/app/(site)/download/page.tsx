import Link from "next/link";
import { Icon } from "@/components/icons";
import { AppCards } from "@/components/site/app-cards";
import { cta } from "@/components/site/site-shell";
import { SectionHead } from "@/components/site/section";
import { APPS, DESKTOP_UPDATES_PATH } from "@/lib/site/config";
import { formatSize } from "@/lib/site/latest-yml";
import { siteMeta } from "@/lib/site/meta";
import { latestWindowsRelease } from "@/lib/site/release";

export const revalidate = 300; // latest.yml is read again at most every 5 minutes

export const metadata = siteMeta({
  title: "Download JD Connect for Windows",
  description: "Download the JD Connect desktop app for Windows 10 and 11 (64-bit). It updates itself. Mac, iPhone and Android apps are coming soon.",
  path: "/download",
});

export default async function DownloadPage() {
  const release = await latestWindowsRelease();
  const size = formatSize(release?.size ?? null);
  return (
    <>
      <section aria-labelledby="dl-title" className="relative overflow-hidden">
        <div aria-hidden className="site-glow pointer-events-none absolute -right-64 -top-72 h-[760px] w-[760px] rounded-full" />
        <div className="site-wrap relative grid gap-12 pb-20 pt-14 sm:pt-20 lg:grid-cols-[1.1fr_1fr] lg:items-center">
          <div data-enter>
            <p className="text-[13px] font-bold uppercase tracking-[.08em] text-brand-text">Desktop app</p>
            <h1 id="dl-title" className="mt-3 text-balance text-[40px] font-extrabold leading-[1.05] tracking-[-.03em] sm:text-[56px]">Download JD Connect for Windows</h1>
            <p className="mt-5 max-w-[560px] text-[18px] leading-7 text-text2">Chat, tasks and leads in their own window, with a badge for unread messages and updates that install themselves.</p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
              {release ? (
                <a href={release.href} download className={`${cta.primary} h-12 px-6 text-[16px]`}>
                  <Icon name="download" size={18} /> Download for Windows
                </a>
              ) : (
                <a href={`${DESKTOP_UPDATES_PATH}/`} className={`${cta.primary} h-12 px-6 text-[16px]`}>
                  <Icon name="download" size={18} /> Download for Windows
                </a>
              )}
              <Link href="/sign-in" className={`${cta.secondary} h-12 px-6 text-[16px]`}>Use it in the browser</Link>
            </div>
            <p className="mt-4 text-[13.5px] text-muted">
              {release ? <>Version {release.version}{size ? ` · ${size}` : ""} · Windows 10 and 11, 64-bit</> : <>Windows 10 and 11, 64-bit. The newest installer is in the update folder.</>}
            </p>
          </div>

          {/* The SmartScreen note, set like the Windows dialog */}
          <div className="rounded-[18px] border border-border bg-surface p-6 shadow-[0_24px_60px_-24px_rgba(20,24,36,.25)]" aria-labelledby="smartscreen-title">
            <h2 id="smartscreen-title" className="text-[17px] font-bold">If Windows says “Windows protected your PC”</h2>
            <p className="mt-2 text-[14.5px] leading-6 text-text2">The direct download isn&apos;t signed with a Microsoft certificate yet, so Windows may stop it the first time. It is safe to continue:</p>
            <div aria-hidden className="mt-5 rounded-lg bg-info p-5 text-on-brand">
              <div className="text-[18px] font-semibold">Windows protected your PC</div>
              <div className="mt-2 text-[13px] opacity-90">Microsoft Defender SmartScreen prevented an unrecognised app from starting.</div>
              <div className="mt-2 text-[13px] font-semibold underline underline-offset-2">More info</div>
              <div className="mt-4 flex justify-end gap-2 text-[13px]">
                <span className="rounded border border-on-brand px-3 py-1 font-semibold">Run anyway</span>
                <span className="rounded border border-on-brand/60 px-3 py-1 opacity-80">Don&apos;t run</span>
              </div>
            </div>
            <ol className="mt-5 flex flex-col gap-2 text-[14.5px] leading-6">
              <li className="flex gap-3"><span className="inline-flex size-6 flex-none items-center justify-center rounded-full bg-tint text-[12px] font-bold text-brand-text">1</span>Click <b>More info</b>.</li>
              <li className="flex gap-3"><span className="inline-flex size-6 flex-none items-center justify-center rounded-full bg-tint text-[12px] font-bold text-brand-text">2</span>Check the app is <b>JD Connect</b>, then click <b>Run anyway</b>.</li>
            </ol>
            <p className="mt-4 text-[13px] text-muted">The Microsoft Store version, coming soon, won&apos;t show this message.</p>
          </div>
        </div>
      </section>

      <section aria-labelledby="req-title" className="border-t border-border bg-surface py-20">
        <div className="site-wrap grid gap-12 lg:grid-cols-2">
          <div>
            <h2 id="req-title" className="text-[28px] font-extrabold tracking-[-.02em]">System requirements</h2>
            <dl className="mt-6 divide-y divide-border rounded-[18px] border border-border">
              {([
                ["Windows", "Windows 10 or Windows 11, 64-bit"],
                ["Internet", "An internet connection"],
                ["Account", "A work email, or an invite from your company"],
              ] as const).map(([k, v]) => (
                <div key={k} className="grid grid-cols-[120px_1fr] gap-4 px-5 py-4 text-[14.5px]">
                  <dt className="font-semibold">{k}</dt>
                  <dd className="text-text2">{v}</dd>
                </div>
              ))}
            </dl>
          </div>
          <div>
            <h2 className="text-[28px] font-extrabold tracking-[-.02em]">Microsoft Store</h2>
            <p className="mt-4 text-[15px] leading-7 text-text2">JD Connect is on its way to the Microsoft Store, where Windows installs and updates it for you. {APPS.microsoftStore.live && APPS.microsoftStore.href ? <a href={APPS.microsoftStore.href} className="font-semibold text-brand-text"><span className="site-link">Get it from Microsoft</span></a> : "Until then, use the download above."}</p>
          </div>
        </div>
      </section>

      <section aria-labelledby="other-title" className="py-20">
        <div className="site-wrap">
          <SectionHead id="other-title" eyebrow="Other devices" title="Web today; Mac, iPhone and Android soon" />
          <div className="mt-10"><AppCards only={["web", "mac", "iphone", "android"]} /></div>
        </div>
      </section>
    </>
  );
}
