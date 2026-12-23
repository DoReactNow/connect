import Link from "next/link";
import { Icon, type IconName } from "@/components/icons";
import { APPS, type AppLink } from "@/lib/site/config";

/** Device pictograms (no third-party logos). */
function Mark({ k }: { k: keyof typeof APPS }) {
  if (k === "iphone" || k === "android")
    return <svg aria-hidden width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><rect x="6" y="2.5" width="12" height="19" rx="2.5" /><path d="M10.5 18.5h3" /></svg>;
  const icon: IconName = k === "web" ? "globe" : "monitor";
  return <Icon name={icon} size={26} />;
}

const CARD = "site-card flex w-full flex-col rounded-[18px] border border-border bg-surface p-6";
const ORDER: (keyof typeof APPS)[] = ["iphone", "android", "windows", "mac", "web"];

/** One card per platform; "Coming soon" until APPS (lib/site/config.ts) gives it a link. */
export function AppCards({ only }: { only?: (keyof typeof APPS)[] }) {
  const keys = only ?? ORDER;
  return (
    <ul className={`grid gap-4 sm:grid-cols-2 ${keys.length === 4 ? "lg:grid-cols-4" : "lg:grid-cols-5"}`}>
      {keys.map((k) => {
        const a: AppLink = APPS[k];
        const body = (
          <>
            <span className={a.live ? "text-text" : "text-muted"}><Mark k={k} /></span>
            <span className="mt-5 block text-[17px] font-bold">{a.name}</span>
            <span className="block text-[13.5px] text-text2">{a.detail}</span>
            <span className={`mt-4 inline-flex items-center gap-1 text-[13.5px] font-semibold ${a.live ? "text-brand-text" : "text-muted"}`}>
              {a.live ? (k === "web" ? "Open in your browser" : "Download") : "Coming soon"}
              {a.live && <Icon name="right" size={15} />}
            </span>
          </>
        );
        return (
          <li key={k} className="flex">
            {a.live && a.href && (k === "web" || a.href.startsWith("http")) ? (
              // the app itself (app.jdconnect.in) or a store: a plain link, not a page of this website
              <a href={a.href} {...(k === "web" ? {} : { target: "_blank", rel: "noopener noreferrer" })} className={CARD}>{body}</a>
            ) : a.live && a.href ? (
              <Link href={a.href} className={CARD}>{body}</Link>
            ) : (
              <div className="flex w-full flex-col rounded-[18px] border border-dashed border-border2 p-6">{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
