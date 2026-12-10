import Link from "next/link";
import { Icon, type IconName } from "@/components/icons";
import { cta } from "@/components/site/site-shell";
import { siteMeta } from "@/lib/site/meta";

export const metadata = siteMeta({
  title: "Security at JD Connect: how your company's data is protected",
  description: "HTTPS everywhere, two-step sign-in, single sign-on, office network lock, roles, an audit log, full export and account deletion. JD Connect runs on a private server.",
  path: "/security",
});

type Item = { icon: IconName; name: string; text: React.ReactNode };
const GROUPS: { id: string; title: string; lead: string; items: Item[] }[] = [
  {
    id: "sign-in",
    title: "Signing in",
    lead: "Only the right people get into your workspace.",
    items: [
      { icon: "mail", name: "Work email, code or password", text: "Sign in with an email code or a password. Passwords are stored only as a one-way hash. New accounts need a work email address." },
      { icon: "lock", name: "Two-step sign-in", text: "Anyone can add a code from an authenticator app. Admins can make it required for the whole company." },
      { icon: "zap", name: "Single sign-on", text: "JD Connect works with your identity provider over SAML or OIDC, and with Google and Microsoft accounts." },
      { icon: "clock", name: "Sessions you control", text: "Set how long an idle session lasts, see each signed-in device and sign people out of all of them at once." },
    ],
  },
  {
    id: "access",
    title: "Who sees what",
    lead: "People see what their role allows, and nothing else.",
    items: [
      { icon: "users", name: "Roles and permissions", text: "Owner, admin, manager, member and guest, plus custom roles built from ten permissions." },
      { icon: "target", name: "Lead access", text: "Give each person all leads, their team's, only their own or none, and mask customer phone numbers and emails." },
      { icon: "building", name: "Office network lock", text: "Allow sign-in only from your office networks, block addresses, or keep other workspaces off your office Wi-Fi." },
      { icon: "hash", name: "Private channels", text: "Private channels and direct messages are visible only to the people in them." },
    ],
  },
  {
    id: "records",
    title: "Records and your data",
    lead: "Your company's data stays yours.",
    items: [
      { icon: "list", name: "Audit log", text: "Sign-ins, invites, role and access changes, exports and other admin actions are recorded with who and when." },
      { icon: "download", name: "Full export", text: "Owners can download everything as a ZIP: channels and messages, tasks, leads and members as spreadsheets." },
      { icon: "x", name: "Delete an account", text: <>Anyone can ask for their account to be deleted from inside the app or on the <Link href="/delete-account" className="font-semibold text-brand-text"><span className="site-link">delete account</span></Link> page.</> },
      { icon: "alert", name: "No advertising", text: "Your data is used to run JD Connect. No ads, no selling or renting of data, no tracking across other apps or websites." },
    ],
  },
  {
    id: "infrastructure",
    title: "Where it runs",
    lead: "A private server, encrypted connections and one company's data kept apart from another's.",
    items: [
      { icon: "globe", name: "HTTPS everywhere", text: "Every page, file and app connection uses HTTPS, on the web, the Windows app and the phone apps." },
      { icon: "monitor", name: "A private server", text: "JD Connect runs on its own private server, not on shared hosting." },
      { icon: "checks", name: "Companies kept apart", text: "Each company's rows are separated in the database itself (row-level security), not only by the app." },
      { icon: "phone", name: "Phone app lock", text: "The phone app can ask for Face ID or a fingerprint before it opens." },
    ],
  },
];

export default function SecurityPage() {
  return (
    <>
      <section aria-labelledby="sec-title" className="relative overflow-hidden border-b border-border">
        <div aria-hidden className="site-glow pointer-events-none absolute -right-64 -top-72 h-[760px] w-[760px] rounded-full" />
        <div className="site-wrap relative pb-16 pt-14 sm:pt-20">
          <div data-enter className="max-w-[760px]">
            <p className="text-[13px] font-bold uppercase tracking-[.08em] text-brand-text">Security</p>
            <h1 id="sec-title" className="mt-3 text-balance text-[40px] font-extrabold leading-[1.05] tracking-[-.03em] sm:text-[56px]">How JD Connect protects your company&apos;s data</h1>
            <p className="mt-5 max-w-[620px] text-[18px] leading-7 text-text2">Every connection uses HTTPS, every company&apos;s data is kept apart in the database, and admins decide who can sign in, from where and what they see.</p>
            <nav aria-label="On this page" className="mt-8 flex flex-wrap gap-2">
              {GROUPS.map((g) => (
                <a key={g.id} href={`#${g.id}`} className="site-btn inline-flex h-11 items-center rounded-full border border-border bg-surface px-4 text-[14px] font-semibold text-text2 hover:text-text">{g.title}</a>
              ))}
            </nav>
          </div>
        </div>
      </section>

      {GROUPS.map((g, gi) => (
        <section key={g.id} id={g.id} aria-labelledby={`${g.id}-title`} className={`scroll-mt-16 py-16 sm:py-20 ${gi % 2 === 0 ? "bg-surface" : ""} ${gi > 0 ? "border-t border-border" : ""}`}>
          <div className="site-wrap grid gap-10 lg:grid-cols-[320px_1fr]">
            <div>
              <h2 id={`${g.id}-title`} className="text-[28px] font-extrabold tracking-[-.02em]">{g.title}</h2>
              <p className="mt-2 text-[15.5px] leading-7 text-text2">{g.lead}</p>
            </div>
            <ul className="grid gap-x-8 gap-y-8 sm:grid-cols-2">
              {g.items.map((it) => (
                <li key={it.name} className="flex gap-4">
                  <span className="inline-flex size-10 flex-none items-center justify-center rounded-lg bg-tint text-brand-text"><Icon name={it.icon} size={19} /></span>
                  <span>
                    <span className="block text-[16px] font-bold">{it.name}</span>
                    <span className="mt-1 block text-[14.5px] leading-6 text-text2">{it.text}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </section>
      ))}

      <section aria-labelledby="sec-q" className="border-t border-border py-20">
        <div className="site-wrap flex flex-col items-start justify-between gap-6 md:flex-row md:items-center">
          <div>
            <h2 id="sec-q" className="text-[28px] font-extrabold tracking-[-.02em]">A question about security?</h2>
            <p className="mt-2 text-[15.5px] text-text2">Read the <Link href="/privacy" className="font-semibold text-brand-text"><span className="site-link">privacy policy</span></Link> or ask us directly.</p>
          </div>
          <Link href="/contact" className={cta.primary}>Contact us</Link>
        </div>
      </section>
    </>
  );
}
