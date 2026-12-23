import Link from "next/link";
import { Icon } from "@/components/icons";
import { AppCards } from "@/components/site/app-cards";
import { cta } from "@/components/site/site-shell";
import { SectionHead } from "@/components/site/section";
import { APPS, DESKTOP_UPDATES_PATH } from "@/lib/site/config";
import { formatSize } from "@/lib/site/latest-yml";
import { siteMeta } from "@/lib/site/meta";
import { latestMacRelease, latestWindowsRelease } from "@/lib/site/release";

export const revalidate = 300; // latest.yml is read again at most every 5 minutes

export const metadata = siteMeta({
  title: "Download JD Connect for iPhone, Android, Windows and Mac",
  description: "JD Connect for iPhone on the App Store and for Android on Google Play. For Windows 10 and 11 from the Microsoft Store or as an installer, and for Mac (Apple Silicon and Intel).",
  path: "/download",
});

export default async function DownloadPage() {
  const [release, mac] = await Promise.all([latestWindowsRelease(), latestMacRelease()]);
  const size = formatSize(release?.size ?? null);
  const store = APPS.microsoftStore;
  const installerHref = release ? release.href : `${DESKTOP_UPDATES_PATH}/`;
  return (
    <>
      <section aria-labelledby="dl-title" className="relative overflow-hidden">
        <div aria-hidden className="site-glow pointer-events-none absolute -right-64 -top-72 h-[760px] w-[760px] rounded-full" />
        <div className="site-wrap relative grid gap-12 pb-20 pt-14 sm:pt-20 lg:grid-cols-[1.1fr_1fr] lg:items-center">
          <div data-enter>
            <p className="text-[13px] font-bold uppercase tracking-[.08em] text-brand-text">Desktop app</p>
            <h1 id="dl-title" className="mt-3 text-balance text-[40px] font-extrabold leading-[1.05] tracking-[-.03em] sm:text-[56px]">Download JD Connect for Windows</h1>
            <p className="mt-5 max-w-[560px] text-[18px] leading-7 text-text2">Chat, tasks and leads in their own window, with a badge for unread messages and updates that install themselves.</p>
            {/* People often open this page on their phone (invites, "install the app" messages) */}
            <p className="mt-4 text-[15px] text-text2">
              On your phone? Get it for <a href={APPS.iphone.href} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-text"><span className="site-link">iPhone</span></a> or <a href={APPS.android.href} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-text"><span className="site-link">Android</span></a>.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
              {store.live && store.href ? (
                <>
                  <a href={store.href} target="_blank" rel="noopener noreferrer" className={`${cta.primary} h-12 px-6 text-[16px]`}>
                    <Icon name="download" size={18} /> Get it from Microsoft Store
                  </a>
                  <a href={installerHref} download={release ? true : undefined} className={`${cta.secondary} h-12 px-6 text-[16px]`}>
                    Download the installer (.exe)
                  </a>
                </>
              ) : (
                <>
                  <a href={installerHref} download={release ? true : undefined} className={`${cta.primary} h-12 px-6 text-[16px]`}>
                    <Icon name="download" size={18} /> Download for Windows
                  </a>
                  <a href="/sign-in" className={`${cta.secondary} h-12 px-6 text-[16px]`}>Use it in the browser</a>
                </>
              )}
            </div>
            <p className="mt-4 text-[13.5px] text-muted">
              {release ? <>Version {release.version}{size ? ` · ${size}` : ""} · Windows 10 and 11, 64-bit</> : <>Windows 10 and 11, 64-bit. The newest installer is in the update folder.</>}
            </p>
            {store.live && (
              <p className="mt-2 max-w-[560px] text-[13.5px] leading-6 text-muted">
                Both are the same app. Install only one of them: the Microsoft Store is the easiest, and Windows won&apos;t warn you. Or <a href="/sign-in" className="font-semibold text-brand-text"><span className="site-link">use it in the browser</span></a>.
              </p>
            )}
          </div>

          {/* The SmartScreen note, set like the Windows dialog */}
          <div className="rounded-[18px] border border-border bg-surface p-6 shadow-[0_24px_60px_-24px_rgba(20,24,36,.25)]" aria-labelledby="smartscreen-title">
            <h2 id="smartscreen-title" className="text-[17px] font-bold">{store.live ? "Using the installer? If Windows says “Windows protected your PC”" : "If Windows says “Windows protected your PC”"}</h2>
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
            <p className="mt-4 text-[13px] text-muted">{store.live ? "The Microsoft Store version doesn’t show this message." : "The Microsoft Store version, coming soon, won’t show this message."}</p>
          </div>
        </div>
      </section>

      {/* Mac: signed and notarised, so no warning; two downloads (Apple Silicon / Intel) from latest-mac.yml */}
      <section id="mac" aria-labelledby="mac-title" className="scroll-mt-24 border-t border-border py-20">
        <div className="site-wrap grid gap-12 lg:grid-cols-2 lg:items-center">
          <div>
            <h2 id="mac-title" className="text-[32px] font-extrabold leading-tight tracking-[-.02em]">JD Connect for Mac</h2>
            <p className="mt-4 max-w-[520px] text-[16px] leading-7 text-text2">The same app, with an unread badge in the Dock. It&apos;s checked by Apple and updates itself.</p>
            {mac ? (
              <>
                <div className="mt-7 flex flex-col gap-3 sm:flex-row">
                  <a href={mac.arm64Href} download className={`${cta.primary} h-12 px-6 text-[16px]`}><Icon name="download" size={18} /> Apple Silicon (M1 and newer)</a>
                  <a href={mac.x64Href} download className={`${cta.secondary} h-12 px-6 text-[16px]`}>Intel Mac</a>
                </div>
                <p className="mt-4 text-[13.5px] text-muted">Version {mac.version}{formatSize(mac.arm64.size) ? ` · ${formatSize(mac.arm64.size)}` : ""} · macOS 13 or newer</p>
              </>
            ) : (
              <p className="mt-7 text-[15px] text-text2">The Mac download isn&apos;t available right now. <a href="/sign-in" className="font-semibold text-brand-text"><span className="site-link">Use it in the browser</span></a> meanwhile.</p>
            )}
          </div>
          <ol className="flex flex-col gap-3 rounded-[18px] border border-border bg-surface p-6 text-[15px] leading-6">
            {["Open the downloaded file.", "Drag Connect into the Applications folder.", "Open Connect from Applications and sign in."].map((x, i) => (
              <li key={x} className="flex gap-3"><span className="inline-flex size-6 flex-none items-center justify-center rounded-full bg-tint text-[12px] font-bold text-brand-text">{i + 1}</span>{x}</li>
            ))}
            <li className="mt-1 text-[13.5px] text-muted">Not sure which Mac you have? Apple menu → About This Mac: &ldquo;Chip: Apple M…&rdquo; is Apple Silicon, &ldquo;Processor: Intel&rdquo; is Intel.</li>
          </ol>
        </div>
      </section>

      <section aria-labelledby="req-title" className="border-t border-border bg-surface py-20">
        <div className="site-wrap grid gap-12 lg:grid-cols-2">
          <div>
            <h2 id="req-title" className="text-[28px] font-extrabold tracking-[-.02em]">System requirements</h2>
            <dl className="mt-6 divide-y divide-border rounded-[18px] border border-border">
              {([
                ["Windows", "Windows 10 or Windows 11, 64-bit"],
                ["Mac", "macOS 13 (Ventura) or newer, Apple Silicon or Intel"],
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
            {store.live && store.href ? (
              <p className="mt-4 text-[15px] leading-7 text-text2">JD Connect is on the Microsoft Store, where Windows installs and updates it for you, with no warning when you install. <a href={store.href} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-text"><span className="site-link">Get it from Microsoft</span></a>. Already using the downloaded installer version? Uninstall it first (Settings → Apps), then install from the Store and sign in again.</p>
            ) : (
              <p className="mt-4 text-[15px] leading-7 text-text2">JD Connect is on its way to the Microsoft Store, where Windows installs and updates it for you. Until then, use the download above.</p>
            )}
          </div>
        </div>
      </section>

      <section aria-labelledby="other-title" className="py-20">
        <div className="site-wrap">
          <SectionHead id="other-title" eyebrow="Other devices" title="On your phone, Mac or in the browser" />
          <div className="mt-10"><AppCards only={["iphone", "android", "mac", "web"]} /></div>
        </div>
      </section>
    </>
  );
}
