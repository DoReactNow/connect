import Image from "next/image";
import Link from "next/link";
import { Icon, type IconName } from "@/components/icons";
import { cta } from "@/components/site/site-shell";
import { FeatureList, SectionHead, TextLink } from "@/components/site/section";
import { ChatWindow, LeadCard, LeadFlow, TaskBoard, ThreadPanel } from "@/components/site/mocks";
import { AppCards } from "@/components/site/app-cards";
import { siteMeta } from "@/lib/site/meta";

/**
 * The public landing page. Served on "/" to signed-out browsers (src/proxy.ts rewrites "/" → /landing);
 * signed-in people and the desktop / phone apps never see it.
 */
export const metadata = siteMeta({
  title: "JD Connect: team chat, tasks and website leads for your company",
  description: "Channels, direct messages, tasks and leads from your websites in one app. New leads go to someone on shift with a 15-minute reply timer. English and Hindi, on Windows and the web.",
  path: "/",
});

const SECURITY: { icon: IconName; name: string; text: string }[] = [
  { icon: "users", name: "Roles you can shape", text: "Owner, admin, manager, member and guest, plus custom roles built from ten permissions." },
  { icon: "building", name: "Office network lock", text: "Limit sign-in to your office Wi-Fi, or keep other workspaces off your network." },
  { icon: "lock", name: "Two-step sign-in", text: "Require a code from an authenticator app for everyone, and sign out all devices at once." },
  { icon: "zap", name: "Single sign-on", text: "SAML or OIDC through your identity provider, with Google and Microsoft sign-in too." },
  { icon: "list", name: "Audit log", text: "A record of sign-ins, invites, access changes, exports and more." },
  { icon: "download", name: "Export and delete", text: "Download everything as a ZIP of messages and spreadsheets, or delete an account." },
];

const WORDS: [string, string][] = [
  ["Needs you", "आपके लिए"],
  ["Tasks due today", "आज के टास्क"],
  ["Open lead", "लीड खोलें"],
  ["Mark done", "पूरा करें"],
];

export default function LandingPage() {
  return (
    <>
      {/* Hero */}
      <section aria-labelledby="hero-title" className="relative overflow-hidden">
        <div aria-hidden className="site-glow pointer-events-none absolute -right-64 -top-72 h-[820px] w-[820px] rounded-full" />
        <div className="site-wrap relative pb-16 pt-14 sm:pt-20">
          <div data-enter className="max-w-[780px]">
            <p className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1 text-[13px] font-semibold text-text2">
              <span className="size-2 rounded-full bg-online" /> For growing companies in India
            </p>
            <h1 id="hero-title" className="mt-5 text-balance text-[40px] font-extrabold leading-[1.05] tracking-[-.03em] sm:text-[60px]">
              Team chat, tasks and website leads in one app
            </h1>
            <p className="mt-5 max-w-[620px] text-pretty text-[18px] leading-7 text-text2">
              JD Connect gives your office channels, direct messages and projects, and sends every new lead from your websites to someone on shift, with a 15-minute reply timer.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Link href="/sign-up" className={cta.primary}>Get started</Link>
              <Link href="/sign-in" className={cta.secondary}>Sign in</Link>
            </div>
            <p className="mt-4 text-[13.5px] text-muted">Sign up with your work email. Windows app (on the Microsoft Store) and web today; iPhone and Android coming soon.</p>
          </div>
          <div className="mt-14" data-enter>
            <div><ChatWindow /></div>
          </div>
        </div>
      </section>

      <div id="features" />

      {/* Chat */}
      <section aria-labelledby="chat-title" className="border-t border-border bg-surface py-20 sm:py-28">
        <div className="site-wrap grid items-center gap-12 lg:grid-cols-[1.05fr_1fr] lg:gap-16">
          <div>
            <SectionHead id="chat-title" eyebrow="Chat" title="Every conversation in one place, easy to find later" lead="Public and private channels for each team, direct messages and small groups for everything else. Text first: there are no calls to sit through." />
            <FeatureList items={[
              { icon: "thread", name: "Threads and reactions", text: "Reply in a thread, react, @mention, quote and forward." },
              { icon: "file", name: "Files and photos", text: "Drop in photos and documents; every channel keeps a Files tab." },
              { icon: "search", name: "Search that jumps", text: "Filter by person, channel or date, and land on the message." },
              { icon: "checks", name: "Read by", text: "See who has read a message, add a poll, or schedule a send." },
            ]} />
          </div>
          <ThreadPanel />
        </div>
      </section>

      {/* Tasks */}
      <section aria-labelledby="tasks-title" className="py-20 sm:py-28">
        <div className="site-wrap">
          <div className="grid items-end gap-8 lg:grid-cols-[1fr_auto]">
            <SectionHead id="tasks-title" eyebrow="Tasks" title="Tasks that start in chat and end with a review" lead="Turn a message into a task, give it a due date and a reviewer, and follow it on a board, a list or a calendar. Managers see the whole team on one dashboard." />
          </div>
          <div className="mt-12 flex flex-col gap-12">
            <TaskBoard />
            <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {([
                ["Projects", "Group work by project, with a board, list and calendar for each."],
                ["Review step", "Finished work goes to a reviewer, who approves it or sends it back with a note."],
                ["Due dates and reminders", "Repeating tasks, checklists and reminders in each person's own time zone."],
                ["Manager dashboards", "Open, late and finished tasks per person, without chasing anyone."],
              ] as const).map(([n, t]) => (
                <li key={n} className="border-l-2 border-brand pl-4">
                  <span className="block text-[15px] font-bold">{n}</span>
                  <span className="block text-[14.5px] leading-6 text-text2">{t}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* Leads */}
      <section aria-labelledby="leads-title" className="border-y border-border bg-surface py-20 sm:py-28">
        <div className="site-wrap">
          <SectionHead id="leads-title" eyebrow="Leads" title="Website enquiries reach a salesperson in seconds" lead="JD Connect takes the enquiry form from each of your websites, hands every lead to the next person on shift and starts the clock. Built for sales teams on night shifts as much as day ones." />
          <div className="mt-12 grid gap-6 lg:grid-cols-[1fr_1fr_auto] lg:items-stretch">
            <div className="flex flex-col gap-6">
              <LeadFlow />
              <div className="grid gap-4 sm:grid-cols-2">
                {([
                  ["clock", "15-minute first reply", "The default limit. Miss it and the owner is alerted, or the lead moves to the next person."],
                  ["zap", "Two-way sync", "Status, owner, notes and follow-ups match in JD Connect and your site's own dashboard."],
                ] as const).map(([icon, n, t]) => (
                  <div key={n} className="rounded-[18px] border border-border p-5">
                    <span className="text-brand-text"><Icon name={icon} size={20} /></span>
                    <span className="mt-3 block text-[15px] font-bold">{n}</span>
                    <span className="mt-1 block text-[14px] leading-6 text-text2">{t}</span>
                  </div>
                ))}
              </div>
            </div>
            <LeadCard />
            <div className="hidden justify-center lg:flex">
              <div className="w-[230px] overflow-hidden rounded-[34px] border-[6px] border-text bg-text shadow-[0_24px_60px_-24px_rgba(20,24,36,.35)]">
                <Image src="/site/phone-4-leads.jpg" width={644} height={1400} alt="The Leads list in the JD Connect iPhone app, with late and contacted leads" sizes="230px" className="block h-auto w-full rounded-[28px]" />
              </div>
            </div>
          </div>
          <p className="mt-8 text-[14px] text-text2">Leads is switched on for each company when its websites are connected. <Link href="/contact" className="font-semibold text-brand-text"><span className="site-link">Talk to us to connect yours.</span></Link></p>
        </div>
      </section>

      {/* Admin & security */}
      <section aria-labelledby="admin-title" className="py-20 sm:py-28">
        <div className="site-wrap">
          <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
            <SectionHead id="admin-title" eyebrow="Admin and security" title="Controls you would expect from a much larger tool" lead="Decide who sees what, where people can sign in from and how long a session lasts." />
            <TextLink href="/security">How we protect your data</TextLink>
          </div>
          <ul className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {SECURITY.map((s) => (
              <li key={s.name} className="rounded-[18px] border border-border bg-surface p-6">
                <span className="inline-flex size-10 items-center justify-center rounded-lg bg-tint text-brand-text"><Icon name={s.icon} size={20} /></span>
                <span className="mt-4 block text-[16px] font-bold">{s.name}</span>
                <span className="mt-1 block text-[14.5px] leading-6 text-text2">{s.text}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Hindi + English */}
      <section aria-labelledby="lang-title" className="border-y border-border bg-surface py-20 sm:py-28">
        <div className="site-wrap grid items-center gap-12 lg:grid-cols-[1fr_1.1fr]">
          <SectionHead id="lang-title" eyebrow="Languages" title={<>Use JD Connect in English or <span lang="hi">हिन्दी</span></>} lead="Each person picks their own language under Settings → Appearance. Home, chat, tasks and leads switch straight away; admin pages stay in English for now." />
          <ul className="flex flex-col divide-y divide-border rounded-[18px] border border-border">
            {WORDS.map(([en, hi]) => (
              <li key={en} className="grid grid-cols-2 items-center gap-4 px-6 py-5">
                <span className="text-[20px] font-semibold text-text2 sm:text-[24px]">{en}</span>
                <span lang="hi" className="text-[24px] font-bold text-text sm:text-[30px]">{hi}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Apps */}
      <section aria-labelledby="apps-title" className="py-20 sm:py-28">
        <div className="site-wrap">
          <SectionHead id="apps-title" eyebrow="Apps" title="On the computer today, on phones soon" lead="Get the Windows app from the Microsoft Store; it updates itself. Any modern browser works too." />
          <div className="mt-12"><AppCards /></div>
        </div>
      </section>

      {/* Close */}
      <section aria-labelledby="close-title" className="relative overflow-hidden border-t border-border bg-surface py-24 sm:py-32">
        <div aria-hidden className="site-glow pointer-events-none absolute -bottom-96 left-1/2 h-[820px] w-[820px] -translate-x-1/2 rounded-full" />
        <div className="site-wrap relative text-center">
          <h2 id="close-title" className="mx-auto max-w-[760px] text-balance text-[36px] font-extrabold leading-[1.08] tracking-[-.02em] sm:text-[52px]">Bring your team and your leads onto JD Connect</h2>
          <p className="mx-auto mt-5 max-w-[540px] text-[17px] leading-7 text-text2">Create your company in a couple of minutes, then invite people by email or with a link.</p>
          <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
            <Link href="/sign-up" className={cta.primary}>Get started</Link>
            <Link href="/contact" className={cta.secondary}>Talk to us</Link>
          </div>
        </div>
      </section>
    </>
  );
}
