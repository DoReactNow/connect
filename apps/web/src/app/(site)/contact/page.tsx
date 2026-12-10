import Link from "next/link";
import { Icon } from "@/components/icons";
import { cta } from "@/components/site/site-shell";
import { supportEmail } from "@/lib/site/config";
import { siteMeta } from "@/lib/site/meta";

export const metadata = siteMeta({
  title: "Contact JD Connect",
  description: "Questions about JD Connect, connecting your websites' lead forms, or help with your workspace: how to reach us.",
  path: "/contact",
});

export default function ContactPage() {
  const email = supportEmail(); // SUPPORT_EMAIL on the server; without it the page points to /support
  return (
    <section aria-labelledby="contact-title" className="relative overflow-hidden">
      <div aria-hidden className="site-glow pointer-events-none absolute -right-64 -top-72 h-[760px] w-[760px] rounded-full" />
      <div className="site-wrap relative grid gap-12 pb-24 pt-14 sm:pt-20 lg:grid-cols-[1.1fr_1fr] lg:items-start">
        <div data-enter>
          <p className="text-[13px] font-bold uppercase tracking-[.08em] text-brand-text">Contact</p>
          <h1 id="contact-title" className="mt-3 text-balance text-[40px] font-extrabold leading-[1.05] tracking-[-.03em] sm:text-[56px]">Talk to the people who build JD Connect</h1>
          <p className="mt-5 max-w-[560px] text-[18px] leading-7 text-text2">Ask about pricing, connecting your websites&apos; enquiry forms to Leads, moving your team over, or anything that isn&apos;t working.</p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            {email ? (
              <a href={`mailto:${email}`} className={cta.primary}><Icon name="mail" size={18} /> Email {email}</a>
            ) : (
              <Link href="/support" className={cta.primary}>Go to support</Link>
            )}
            <Link href="/sign-up" className={cta.secondary}>Get started</Link>
          </div>
          {email && <p className="mt-4 text-[13.5px] text-muted">We reply within one working day.</p>}
        </div>
        <ul className="flex flex-col gap-4">
          {([
            ["target", "Leads from your websites", "Tell us which websites and forms you use, and we'll help you connect them."],
            ["users", "Already using JD Connect?", "Your company's JD Connect admin can add people, reset two-step sign-in and change settings."],
            ["help", "Help with the app", <>Common fixes for sign-in and notifications are on the <Link href="/support" className="font-semibold text-brand-text"><span className="site-link">support page</span></Link>.</>],
          ] as const).map(([icon, n, t]) => (
            <li key={n} className="flex gap-4 rounded-[18px] border border-border bg-surface p-6">
              <span className="inline-flex size-10 flex-none items-center justify-center rounded-lg bg-tint text-brand-text"><Icon name={icon} size={19} /></span>
              <span>
                <span className="block text-[16px] font-bold">{n}</span>
                <span className="mt-1 block text-[14.5px] leading-6 text-text2">{t}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
