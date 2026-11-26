"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { QRCodeSVG } from "qrcode.react";
import tokens from "@connect/tokens/tokens.json";
import { emailTypoHint } from "@connect/db/csv";
import { ORG_TEMPLATES, slugify, TEAM_SIZES, type OrgTemplate } from "@connect/db/org-templates";
import { ROLE_DESCRIPTIONS, ROLE_LABELS, ROLES, type Role } from "@connect/db/roles";
import { Icon, type IconName } from "@/components/icons";
import { Logo } from "@/components/logo";
import { Pill } from "@/components/settings-ui";
import { btn, field, fieldBase } from "@/components/ui";
import { CsvImport } from "../(app)/settings/members/csv-import";
import { InviteLinkPanel } from "../(app)/settings/members/invite-link";
import { inviteEmails } from "../(app)/settings/people-actions";
import { checkSlug, createOrgAction } from "./actions";
import { hasFullName, joinName } from "@connect/shared";

const STEPS = ["Organisation", "Template", "Invite", "Get the apps"] as const;
const TEMPLATE_ICON: Record<OrgTemplate, IconName> = { sales: "flag", support: "help", engineering: "code", hr: "users", general: "chat", empty: "plus" };
const INDUSTRIES = [
  "Auto parts & dealers", "Software & IT services", "Retail & e-commerce", "Manufacturing", "Healthcare", "Education", "Finance & insurance",
  "Real estate", "Logistics & transport", "Hospitality & travel", "Marketing & agencies", "Professional services", "Non-profit", "Other",
];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Board OrgWizard: brand circles with a ring on the current step, lines between them. */
function Stepper({ step }: { step: number }) {
  return (
    <ol className="mb-8 flex items-center" aria-label={`Step ${step + 1} of 4`}>
      {STEPS.map((s, i) => {
        const done = i < step;
        const cur = i === step;
        return (
          <li key={s} aria-current={cur ? "step" : undefined} className={`flex items-center gap-2.5 ${i === STEPS.length - 1 ? "flex-none" : "flex-1"}`}>
            <span aria-hidden className={`flex h-7 w-7 flex-none items-center justify-center rounded-full text-[13px] font-bold ${done || cur ? "bg-brand text-on-brand" : "bg-hover text-text2"} ${cur ? "shadow-[0_0_0_4px_var(--c-tint)]" : ""}`}>
              {done ? <Icon name="check" size={14} strokeWidth={3} /> : i + 1}
            </span>
            <span className={`hidden text-[13px] whitespace-nowrap sm:inline ${cur ? "font-bold text-text" : done ? "font-semibold text-text" : "font-semibold text-text2"}`}>{s}</span>
            {i < STEPS.length - 1 && <span aria-hidden className={`mx-2 h-0.5 flex-1 rounded ${done ? "bg-brand" : "bg-border"}`} />}
          </li>
        );
      })}
    </ol>
  );
}

type Created = { id: string; slug: string; name: string; generalChannelId: string };

export function Wizard({ needsName, appUrl, appOrigin }: { needsName: boolean; appUrl: string; appOrigin: string }) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  useEffect(() => { window.scrollTo(0, 0); }, [step]); // each step starts at the top on phones
  const [myFirst, setMyFirst] = useState("");
  const [myLast, setMyLast] = useState("");
  const myName = joinName(myFirst, myLast); // first + last name both required
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugEdited, setSlugEdited] = useState(false);
  const [slugState, setSlugState] = useState<{ ok: boolean; problem: string | null } | null>(null);
  const [logo, setLogo] = useState<string | null>(null);
  const [teamSize, setTeamSize] = useState<string | null>(null);
  const [industry, setIndustry] = useState("");
  const [template, setTemplate] = useState<OrgTemplate>("general");
  const [created, setCreated] = useState<Created | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const host = appUrl || "app.jdconnect.in";

  const effectiveSlug = slugEdited ? slug : slugify(name);
  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    if (!effectiveSlug) return setSlugState(null);
    timer.current = setTimeout(() => void checkSlug(effectiveSlug).then((r) => r.slug === effectiveSlug && setSlugState(r)), 350);
  }, [effectiveSlug]);

  const pickLogo = (f: File | undefined) => {
    setError(null);
    if (!f) return;
    if (!/^image\/(png|jpeg|webp)$/.test(f.type)) return setError("Logo must be a PNG, JPG or WebP image.");
    if (f.size > 200_000) return setError("Logo must be under 200 KB.");
    const r = new FileReader();
    r.onload = () => setLogo(String(r.result));
    r.readAsDataURL(f);
  };

  const step1ok = name.trim().length >= 2 && slugState?.ok && (!needsName || hasFullName(myName));

  const create = () =>
    start(async () => {
      setError(null);
      const r = await createOrgAction({ name, slug: effectiveSlug, logo, template, teamSize, industry: industry || null, myName: needsName ? myName : undefined });
      if (!r.ok) return setError(r.error);
      setCreated(r);
      setStep(2);
    });

  const foot = (left: React.ReactNode, right: React.ReactNode) => (
    <div className="mt-7 flex flex-wrap items-center gap-2 border-t border-border pt-5">{left}<span className="flex-1" />{right}</div>
  );

  return (
    <div className="flex min-h-screen items-start justify-center p-4 sm:items-center sm:p-10">
      <div className="w-[760px] max-w-full rounded-[20px] border border-border bg-surface p-6 shadow-overlay sm:px-10 sm:py-9">
        <div className="mb-7 flex items-center">
          <Logo size={28} />
          <span className="flex-1" />
          <span className="tnum text-[13px] text-text2">Step {step + 1} of 4</span>
        </div>
        <Stepper step={step} />

        {step === 0 && (
          <section>
            <h1 className="text-[22px] leading-7 font-bold">Tell us about your organisation</h1>
            <p className="mt-0.5 text-[13px] text-text2">You can change all of this later in Settings.</p>
            <div className="mt-6 flex flex-col gap-6 sm:flex-row">
              <div className="flex flex-none flex-col items-center gap-2 sm:w-[120px]">
                <label className="flex h-24 w-24 cursor-pointer flex-col items-center justify-center gap-1.5 overflow-hidden rounded-[22px] border-2 border-dashed border-border2 bg-well text-[12px] font-semibold text-text2 hover:border-brand focus-within:border-brand">
                  {logo ? <img src={logo} alt="Logo preview" className="h-full w-full object-cover" /> : <><Icon name="image" size={22} />Upload logo</>}
                  <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => pickLogo(e.target.files?.[0])} aria-label={logo ? "Change logo" : "Upload logo"} />
                </label>
                <span className="text-center text-[11px] text-muted">PNG, JPG or WebP, square, under 200 KB · optional</span>
                {logo && <button type="button" onClick={() => setLogo(null)} className="text-[12px] font-semibold text-text2 hover:text-text">Remove</button>}
              </div>
              <div className="flex min-w-0 flex-1 flex-col gap-4">
                {needsName && (
                  <div className="grid grid-cols-2 gap-3">
                    <label className="flex flex-col gap-1.5 text-[13px] font-semibold">
                      Your first name
                      <input value={myFirst} onChange={(e) => setMyFirst(e.target.value)} autoComplete="given-name" placeholder="Amit" maxLength={30} className={`${field} h-10 text-sm font-normal`} />
                    </label>
                    <label className="flex flex-col gap-1.5 text-[13px] font-semibold">
                      Last name
                      <input value={myLast} onChange={(e) => setMyLast(e.target.value)} autoComplete="family-name" placeholder="Srivastav" maxLength={30} className={`${field} h-10 text-sm font-normal`} />
                    </label>
                  </div>
                )}
                <label className="flex flex-col gap-1.5 text-[13px] font-semibold">
                  Organisation name
                  <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="Acme Traders" className={`${field} h-10 text-sm font-normal`} autoFocus={!needsName} />
                </label>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="slug" className="text-[13px] font-semibold">Your Connect address</label>
                  <div className="flex h-10 items-center gap-2 rounded-[10px] border border-border bg-well px-3 text-[14px] focus-within:border-brand">
                    <Icon name="link" size={15} className="text-muted" />
                    <span className="text-text2">{host}/</span>
                    <input id="slug" value={effectiveSlug} onChange={(e) => { setSlugEdited(true); setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "")); }} maxLength={40} className="h-full min-w-0 flex-1 bg-transparent font-bold outline-none" aria-describedby="slug-state" />
                    {slugState?.ok && <Pill tone="success" small><Icon name="check" size={11} strokeWidth={3} />Available</Pill>}
                  </div>
                  <p id="slug-state" className="min-h-4 text-[12px] text-danger">{slugState && !slugState.ok ? slugState.problem : ""}</p>
                </div>
                <fieldset className="flex flex-col gap-2">
                  <legend className="mb-2 text-[13px] font-semibold">Team size</legend>
                  <div role="group" aria-label="Team size" className="flex flex-wrap gap-2">
                    {TEAM_SIZES.map((t) => (
                      <button key={t} type="button" aria-pressed={teamSize === t} onClick={() => setTeamSize(t)} className={`h-[34px] rounded-full px-3.5 text-[13px] font-semibold ${teamSize === t ? "bg-tint text-brand-text" : "text-text2 shadow-[inset_0_0_0_1px_var(--c-border)] hover:bg-hover"}`}>{t}</button>
                    ))}
                  </div>
                </fieldset>
                <label className="flex flex-col gap-1.5 text-[13px] font-semibold">
                  <span>Industry <span className="font-normal text-text2">(optional)</span></span>
                  <select value={industry} onChange={(e) => setIndustry(e.target.value)} className={`${field} h-10 text-sm font-normal`}>
                    <option value="">Choose…</option>
                    {INDUSTRIES.map((i) => <option key={i} value={i}>{i}</option>)}
                  </select>
                </label>
              </div>
            </div>
            {error && <p role="alert" className="mt-3 text-[13px] text-danger">{error}</p>}
            {foot(<Link href="/" className={`${btn.ghost} h-10 px-4 text-sm`}>Cancel</Link>, <button type="button" disabled={!step1ok} onClick={() => setStep(1)} className={`${btn.primary} h-10 px-5 text-sm`}>Continue</button>)}
          </section>
        )}

        {step === 1 && (
          <section>
            <h1 className="text-[22px] leading-7 font-bold">Pick a starting template</h1>
            <p className="mt-0.5 text-[13px] text-text2">{created ? `${created.name} is already set up with the ${ORG_TEMPLATES[template].label} template — rename or delete channels any time.` : "We’ll create these channels and projects. Delete or rename anything later."}</p>
            <div role="radiogroup" aria-label="Template" className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {(Object.keys(ORG_TEMPLATES) as OrgTemplate[]).map((k) => {
                const t = ORG_TEMPLATES[k];
                const on = template === k;
                if (k === "empty")
                  return (
                    <button key={k} type="button" role="radio" aria-checked={on} disabled={Boolean(created)} onClick={() => setTemplate(k)} className={`flex flex-col items-center justify-center gap-1.5 rounded-[14px] p-4 text-[13px] font-semibold ${on ? "bg-tint text-brand-text shadow-[inset_0_0_0_2px_var(--c-brand)]" : "border border-dashed border-border2 text-text2 hover:bg-hover"} disabled:opacity-60`}>
                      <Icon name="plus" size={18} />{t.label}
                      <span className="text-center text-[12px] font-normal">{t.description}</span>
                    </button>
                  );
                return (
                  <button key={k} type="button" role="radio" aria-checked={on} disabled={Boolean(created)} onClick={() => setTemplate(k)} className={`flex flex-col gap-2.5 rounded-[14px] p-4 text-left disabled:opacity-60 ${on ? "bg-tint shadow-[inset_0_0_0_2px_var(--c-brand)]" : "bg-surface shadow-[inset_0_0_0_1px_var(--c-border)] hover:bg-hover"}`}>
                    <span className="flex items-center gap-2.5">
                      <span className={`flex h-[34px] w-[34px] flex-none items-center justify-center rounded-[10px] ${on ? "bg-surface text-brand-text" : "bg-hover text-text2"}`}><Icon name={TEMPLATE_ICON[k]} size={17} /></span>
                      <strong className="flex-1 text-[15px]">{t.label}</strong>
                      {on && <Icon name="circlecheck" size={18} strokeWidth={2} className="text-brand-text" />}
                    </span>
                    <span className="text-[12px] leading-[18px] text-text2">
                      {t.channels.map((c) => `#${c}`).join(", ")}
                      {t.projects.length > 0 && <> · {t.projects.length === 1 ? "Project" : "Projects"}: {t.projects.join(", ")}</>}
                    </span>
                  </button>
                );
              })}
            </div>
            {error && <p role="alert" className="mt-3 text-[13px] text-danger">{error}</p>}
            {foot(
              <button type="button" disabled={Boolean(created)} onClick={() => setStep(0)} className={`${btn.ghost} h-10 px-4 text-sm`}>Back</button>,
              created ? (
                <button type="button" onClick={() => setStep(2)} className={`${btn.primary} h-10 px-5 text-sm`}>Continue</button>
              ) : (
                <button type="button" disabled={pending} onClick={create} className={`${btn.primary} h-10 px-5 text-sm`}>{pending ? "Creating…" : "Create organisation"}</button>
              ),
            )}
          </section>
        )}

        {step === 2 && created && <InviteStep orgName={created.name} onBack={() => setStep(1)} onNext={() => setStep(3)} />}

        {step === 3 && created && (
          <section>
            <h1 className="text-[22px] leading-7 font-bold">Get Connect everywhere</h1>
            <p className="mt-0.5 text-[13px] text-text2">The web app works today. Windows and Linux apps are in beta; the phone apps are coming to the stores.</p>
            <div className="mt-5 flex flex-col gap-5 md:flex-row">
              <div className="grid flex-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <div className="flex flex-col justify-center gap-1.5 rounded-[14px] bg-tint p-4">
                  <strong className="text-[14px] text-brand-text">Web</strong>
                  <span className="text-[12px] text-text2">{host} — you’re using it now</span>
                </div>
                <AppCard name="Android" sub="Google Play" icon="phone" note="Coming to stores soon" />
                <AppCard name="iPhone" sub="App Store" icon="phone" note="Coming to stores soon" />
                <AppCard name="Windows" sub="Windows 10 and later · ask Connect support for the installer" icon="monitor" note="Beta" tone="info" />
                <AppCard name="Linux" sub="Ubuntu and Debian · ask Connect support for the installer" icon="monitor" note="Beta" tone="info" />
                <AppCard name="macOS" sub="Apple silicon & Intel" icon="monitor" note="Coming soon" />
              </div>
              <div className="flex flex-none flex-col items-center gap-2.5 rounded-[14px] border border-border p-[18px] text-center md:w-[200px]">
                <div className="rounded-[10px] border border-border p-2.5" style={{ background: tokens.color.light.surface }}>
                  <QRCodeSVG value={appOrigin} size={120} fgColor={tokens.color.light.text} bgColor={tokens.color.light.surface} title="QR code: open Connect on your phone" />
                </div>
                <span className="text-[13px] font-semibold">Scan to open Connect on your phone</span>
                <span className="text-[12px] text-text2">Opens {host} — add it to your home screen until the apps are in the stores</span>
              </div>
            </div>
            {foot(
              <button type="button" onClick={() => setStep(2)} className={`${btn.ghost} h-10 px-4 text-sm`}>Back</button>,
              <button type="button" onClick={() => { router.push(`/chat/${created.generalChannelId}`); router.refresh(); }} className={`${btn.primary} h-10 px-5 text-sm`}>Go to Connect</button>,
            )}
          </section>
        )}
      </div>
    </div>
  );
}

function AppCard({ name, sub, icon, note, tone }: { name: string; sub: string; icon: IconName; note: string; tone?: "info" }) {
  return (
    <div className="flex flex-col gap-2.5 rounded-[14px] border border-border p-4">
      <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-hover text-text2"><Icon name={icon} size={18} /></span>
      <div>
        <strong className="block text-[14px]">{name}</strong>
        <span className="text-[12px] text-text2">{sub}</span>
      </div>
      <Pill small tone={tone} className="self-start">{note}</Pill>
    </div>
  );
}

/** Step 3 (board OrgWizard3): email chips with typo warnings, role, a dashed CSV card. */
function InviteStep({ orgName, onBack, onNext }: { orgName: string; onBack: () => void; onNext: () => void }) {
  const [emails, setEmails] = useState<string[]>([]);
  const [draft, setDraft] = useState("");
  const [role, setRole] = useState<Role>("member");
  const [csv, setCsv] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const commit = (text: string) => {
    const parts = text.split(/[\s,;]+/).map((e) => e.trim().toLowerCase()).filter(Boolean);
    if (!parts.length) return;
    setEmails((cur) => [...cur, ...parts.filter((p) => !cur.includes(p))].slice(0, 50));
    setDraft("");
  };
  const bad = emails.filter((e) => !EMAIL_RE.test(e));
  const typos = emails.map((e) => ({ e, hint: emailTypoHint(e) })).filter((x) => x.hint);
  const good = emails.filter((e) => EMAIL_RE.test(e));

  const send = () => {
    setError(null);
    const fd = new FormData();
    fd.set("emails", good.join(","));
    fd.set("role", role);
    start(async () => {
      const r = await inviteEmails(fd);
      if (r.ok) {
        setEmails([]);
        setSent(r.message ?? "Invited.");
      } else setError(r.error);
    });
  };

  return (
    <section>
      <h1 className="text-[22px] leading-7 font-bold">Invite your teammates</h1>
      <p className="mt-0.5 text-[13px] text-text2">{orgName} is ready. Connect works best with your whole team. You only pay for people who are active.</p>
      {sent && <p role="status" className="mt-3 text-[13px] text-success">{sent}</p>}
      {csv ? (
        <div className="mt-5">
          <CsvImport onDone={(m) => { setSent(m); setCsv(false); }} />
          <button type="button" onClick={() => setCsv(false)} className="mt-3 text-[13px] font-semibold text-brand-text">Type emails instead</button>
        </div>
      ) : (
        <>
          <div className="mt-5 flex flex-col gap-1.5">
            <label htmlFor="inv" className="text-[13px] font-semibold">Email addresses</label>
            <div className="flex min-h-[84px] flex-wrap content-start gap-1.5 rounded-md border border-border2 bg-surface p-2 focus-within:border-brand focus-within:ring-[3px] focus-within:ring-tint" onClick={() => document.getElementById("inv")?.focus()}>
              {emails.map((e) => {
                const warn = !EMAIL_RE.test(e) || emailTypoHint(e);
                return (
                  <span key={e} className={`inline-flex h-7 items-center gap-1.5 rounded-full pr-1.5 pl-2.5 text-[13px] font-semibold ${warn ? "bg-danger-tint text-danger" : "bg-tint text-brand-text"}`}>
                    {e}
                    <button type="button" aria-label={`Remove ${e}`} onClick={() => setEmails((c) => c.filter((x) => x !== e))} className="flex hover:opacity-70"><Icon name="x" size={13} strokeWidth={2} /></button>
                  </span>
                );
              })}
              <input
                id="inv"
                value={draft}
                onChange={(e) => (/[\s,;]$/.test(e.target.value) ? commit(e.target.value) : setDraft(e.target.value))}
                onKeyDown={(e) => {
                  if (e.key === "Enter") { e.preventDefault(); commit(draft); }
                  if (e.key === "Backspace" && !draft && emails.length) setEmails((c) => c.slice(0, -1));
                }}
                onBlur={() => commit(draft)}
                onPaste={(e) => { e.preventDefault(); commit(draft + " " + e.clipboardData.getData("text")); }}
                placeholder={emails.length ? "Add more, separated by commas" : "priya@company.com, ravi@company.com"}
                className="h-7 min-w-[200px] flex-1 bg-transparent text-[14px] outline-none"
              />
            </div>
            {typos.map((t) => <span key={t.e} className="text-[12px] text-danger">“{t.e}” looks like a typo — did you mean {t.hint}?</span>)}
            {bad.filter((e) => !emailTypoHint(e)).map((e) => <span key={e} className="text-[12px] text-danger">“{e}” isn’t an email address.</span>)}
            <span className="text-[12px] text-text2">They’ll get an email with a link and sign in with a code — no password needed.</span>
          </div>
          <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:gap-2.5">
            <div className="flex flex-col gap-1.5 sm:w-[200px] sm:shrink-0">
              <label htmlFor="inv-role" className="text-[13px] font-semibold">Invite as</label>
              <select id="inv-role" value={role} onChange={(e) => setRole(e.target.value as Role)} className={`${fieldBase} h-10 text-sm`}>
                {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
              </select>
              <p className="text-[12px] text-text2">{ROLE_DESCRIPTIONS[role]}</p>
            </div>
            {/* Design OrgWizard3: "Or share a link" — off until the owner switches it on */}
            <div className="min-w-0 flex-1">
              <InviteLinkPanel initial={{ url: null, domains: [] }} compact />
            </div>
          </div>
          <div className="mt-[18px] flex flex-wrap items-center gap-3 rounded-xl border border-dashed border-border2 p-3.5">
            <Icon name="users" size={20} className="text-text2" />
            <span className="min-w-0 flex-1 text-[13px] text-text2">Adding a whole team? Upload a CSV with name, email, role and team.</span>
            <button type="button" onClick={() => setCsv(true)} className={`${btn.secondary} h-9 px-3.5 text-[13px]`}><Icon name="upload" size={16} />Upload CSV</button>
          </div>
        </>
      )}
      {error && <p role="alert" className="mt-3 text-[13px] text-danger">{error}</p>}
      <div className="mt-7 flex flex-wrap items-center gap-2 border-t border-border pt-5">
        <button type="button" onClick={onBack} className={`${btn.ghost} h-10 px-4 text-sm`}>Back</button>
        <span className="flex-1" />
        <button type="button" onClick={onNext} className={`${btn.ghost} h-10 px-4 text-sm`}>{sent ? "Continue" : "Skip for now"}</button>
        {!csv && (
          <button type="button" disabled={pending || !good.length} onClick={send} className={`${btn.primary} h-10 px-5 text-sm`}>
            {pending ? "Sending…" : `Send ${good.length || ""} invite${good.length === 1 ? "" : "s"}`}
          </button>
        )}
      </div>
    </section>
  );
}
