import Link from "next/link";
import { Logo } from "@/components/logo";
import { btn } from "@/components/ui";
import "./site.css";

const NAV = [
  { href: "/#features", label: "Features" },
  { href: "/download", label: "Download" },
  { href: "/security", label: "Security" },
];

export const cta = {
  primary: `${btn.primary} site-btn h-11 px-5 text-[15px]`,
  secondary: `${btn.secondary} site-btn h-11 px-5 text-[15px]`,
};

function SiteHeader() {
  return (
    <header className="sticky top-0 z-30 border-b border-border bg-[color-mix(in_srgb,var(--c-bg)_86%,transparent)] backdrop-blur-md">
      <div className="site-wrap flex h-16 items-center gap-6">
        <Link href="/" aria-label="JD Connect home" className="mr-auto rounded-md"><Logo size={30} /></Link>
        <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className="rounded-md px-3 py-2 text-[14px] font-semibold text-text2 transition-colors hover:bg-hover hover:text-text">{n.label}</Link>
          ))}
        </nav>
        <div className="hidden items-center gap-2 md:flex">
          <a href="/sign-in" className={`${btn.ghost} site-btn h-10 px-4 text-[14px]`}>Sign in</a>
          <a href="/sign-up" className={`${btn.primary} site-btn h-10 px-4 text-[14px]`}>Get started</a>
        </div>
        {/* Phones: a full-width menu, no script needed */}
        <details className="site-menu md:hidden">
          <summary aria-label="Menu" className="flex size-11 cursor-pointer items-center justify-center rounded-md text-text hover:bg-hover">
            <svg aria-hidden width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
          </summary>
          <div className="absolute inset-x-0 top-16 border-b border-border bg-bg px-5 pb-6 pt-2 shadow-overlay">
            <nav aria-label="Main" className="flex flex-col">
              {NAV.map((n) => (
                <Link key={n.href} href={n.href} className="flex h-12 items-center border-b border-border text-[16px] font-semibold text-text">{n.label}</Link>
              ))}
            </nav>
            <div className="mt-5 grid gap-2">
              <a href="/sign-up" className={`${cta.primary} w-full`}>Get started</a>
              <a href="/sign-in" className={`${cta.secondary} w-full`}>Sign in</a>
            </div>
          </div>
        </details>
      </div>
    </header>
  );
}

const FOOT = [
  { title: "Product", links: [{ href: "/#features", label: "Features" }, { href: "/download", label: "Download" }, { href: "/security", label: "Security" }] },
  { title: "Company", links: [{ href: "/contact", label: "Contact" }, { href: "/support", label: "Support" }] },
  { title: "Legal", links: [{ href: "/privacy", label: "Privacy" }, { href: "/terms", label: "Terms" }, { href: "/delete-account", label: "Delete account" }] },
];

const FOOT_LINK = "inline-flex min-h-11 items-center text-[14px] font-medium text-text2 hover:text-text";

function SiteFooter() {
  return (
    <footer className="border-t border-border bg-surface">
      <div className="site-wrap grid gap-10 py-14 md:grid-cols-[1.4fr_repeat(3,1fr)]">
        <div className="flex flex-col gap-3">
          <Logo size={28} />
          <p className="max-w-[30ch] text-[14px] leading-6 text-text2">Team chat, tasks and website leads for growing companies in India.</p>
        </div>
        {FOOT.map((col) => (
          <div key={col.title}>
            <h2 className="text-[13px] font-bold uppercase tracking-[.06em] text-muted">{col.title}</h2>
            <ul className="mt-3 flex flex-col">
              {col.links.map((l) => (
                <li key={l.href}>
                  {/* Delete account is on app.jdconnect.in (it needs the sign-in): a plain link, see lib/site/hosts.ts */}
                  {l.href === "/delete-account"
                    ? <a href={l.href} className={FOOT_LINK}><span className="site-link">{l.label}</span></a>
                    : <Link href={l.href} className={FOOT_LINK}><span className="site-link">{l.label}</span></Link>}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="site-wrap flex flex-wrap justify-between gap-2 border-t border-border py-6 text-[13px] text-muted">
        <span>JD Connect · jdconnect.in</span>
        <a href="/sign-in" className="hover:text-text"><span className="site-link">Sign in to your workspace</span></a>
      </div>
    </footer>
  );
}

/** Header + page + footer for every public page. */
export function SiteShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-bg text-[15px] leading-6 text-text">
      <a href="#main" className="sr-only z-50 rounded-md bg-brand px-4 py-2 font-semibold text-on-brand focus:not-sr-only focus:fixed focus:left-4 focus:top-4">Skip to content</a>
      <SiteHeader />
      <main id="main" className="flex-1">{children}</main>
      <SiteFooter />
    </div>
  );
}
