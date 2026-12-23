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
import { useT } from "@/lib/i18n/client";
import { APPS, SITE_URL } from "@/lib/site/config";
import { SITE_HOST } from "@/lib/site/hosts";

const STEPS = ["org", "template", "invite", "apps"] as const;
const TEMPLATE_ICON: Record<OrgTemplate, IconName> = { sales: "flag", support: "help", engineering: "code", hr: "users", general: "chat", empty: "plus" };
// [saved value (English), label key]
const INDUSTRIES = [
  ["Auto parts & dealers", "autoParts"], ["Software & IT services", "software"], ["Retail & e-commerce", "retail"], ["Manufacturing", "manufacturing"],
  ["Healthcare", "healthcare"], ["Education", "education"], ["Finance & insurance", "finance"], ["Real estate", "realEstate"],
  ["Logistics & transport", "logistics"], ["Hospitality & travel", "hospitality"], ["Marketing & agencies", "marketing"],
  ["Professional services", "professional"], ["Non-profit", "nonProfit"], ["Other", "other"],
] as const;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Board OrgWizard: brand circles with a ring on the current step, lines between them. */
function Stepper({ step }: { step: number }) {
  const tr = useT();
  return (
    <ol className="mb-8 flex items-center" aria-label={tr("auth.org.stepOf", { n: step + 1 })}>
      {STEPS.map((s, i) => {
        const done = i < step;
        const cur = i === step;
        return (
          <li key={s} aria-current={cur ? "step" : undefined} className={`flex items-center gap-2.5 ${i === STEPS.length - 1 ? "flex-none" : "flex-1"}`}>
            <span aria-hidden className={`flex h-7 w-7 flex-none items-center justify-center rounded-full text-[13px] font-bold ${done || cur ? "bg-brand text-on-brand" : "bg-hover text-text2"} ${cur ? "shadow-[0_0_0_4px_var(--c-tint)]" : ""}`}>
              {done ? <Icon name="check" size={14} strokeWidth={3} /> : i + 1}
            </span>
            <span className={`hidden text-[13px] whitespace-nowrap sm:inline ${cur ? "font-bold text-text" : done ? "font-semibold text-text" : "font-semibold text-text2"}`}>{tr(`auth.org.steps.${s}`)}</span>
            {i < STEPS.length - 1 && <span aria-hidden className={`mx-2 h-0.5 flex-1 rounded ${done ? "bg-brand" : "bg-border"}`} />}
          </li>
        );
      })}
    </ol>
  );
}

type Created = { id: string; slug: string; name: string; generalChannelId: string };

export function Wizard({ needsName, appUrl }: { needsName: boolean; appUrl: string }) {
  const tr = useT();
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
    if (!/^image\/(png|jpeg|webp)$/.test(f.type)) return setError(tr("auth.org.logoType"));
    if (f.size > 200_000) return setError(tr("auth.org.logoSize"));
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
          <span className="tnum text-[13px] text-text2">{tr("auth.org.stepOf", { n: step + 1 })}</span>
        </div>
        <Stepper step={step} />

        {step === 0 && (
          <section>
            <h1 className="text-[22px] leading-7 font-bold">{tr("auth.org.s1Title")}</h1>
            <p className="mt-0.5 text-[13px] text-text2">{tr("auth.org.s1Sub")}</p>
            <div className="mt-6 flex flex-col gap-6 sm:flex-row">
              <div className="flex flex-none flex-col items-center gap-2 sm:w-[120px]">
                <label className="flex h-24 w-24 cursor-pointer flex-col items-center justify-center gap-1.5 overflow-hidden rounded-[22px] border-2 border-dashed border-border2 bg-well text-[12px] font-semibold text-text2 hover:border-brand focus-within:border-brand">
                  {logo ? <img src={logo} alt={tr("auth.org.logoPreview")} className="h-full w-full object-cover" /> : <><Icon name="image" size={22} />{tr("auth.org.uploadLogo")}</>}
                  <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => pickLogo(e.target.files?.[0])} aria-label={logo ? tr("auth.org.changeLogo") : tr("auth.org.uploadLogo")} />
                </label>
                <span className="text-center text-[11px] text-muted">{tr("auth.org.logoHint")}</span>
                {logo && <button type="button" onClick={() => setLogo(null)} className="text-[12px] font-semibold text-text2 hover:text-text">{tr("common.remove")}</button>}
              </div>
              <div className="flex min-w-0 flex-1 flex-col gap-4">
                {needsName && (
                  <div className="grid grid-cols-2 gap-3">
                    <label className="flex flex-col gap-1.5 text-[13px] font-semibold">
                      {tr("auth.org.yourFirstName")}
                      <input value={myFirst} onChange={(e) => setMyFirst(e.target.value)} autoComplete="given-name" placeholder="Amit" maxLength={30} className={`${field} h-10 text-sm font-normal`} />
                    </label>
                    <label className="flex flex-col gap-1.5 text-[13px] font-semibold">
                      {tr("auth.welcome.lastName")}
                      <input value={myLast} onChange={(e) => setMyLast(e.target.value)} autoComplete="family-name" placeholder="Srivastav" maxLength={30} className={`${field} h-10 text-sm font-normal`} />
                    </label>
                  </div>
                )}
                <label className="flex flex-col gap-1.5 text-[13px] font-semibold">
                  {tr("auth.org.orgName")}
                  <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="Acme Traders" className={`${field} h-10 text-sm font-normal`} autoFocus={!needsName} />
                </label>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="slug" className="text-[13px] font-semibold">{tr("auth.org.address")}</label>
                  <div className="flex h-10 items-center gap-2 rounded-[10px] border border-border bg-well px-3 text-[14px] focus-within:border-brand">
                    <Icon name="link" size={15} className="text-muted" />
                    <span className="text-text2">{host}/</span>
                    <input id="slug" value={effectiveSlug} onChange={(e) => { setSlugEdited(true); setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "")); }} maxLength={40} className="h-full min-w-0 flex-1 bg-transparent font-bold outline-none" aria-describedby="slug-state" />
                    {slugState?.ok && <Pill tone="success" small><Icon name="check" size={11} strokeWidth={3} />{tr("auth.org.available")}</Pill>}
                  </div>
                  <p id="slug-state" className="min-h-4 text-[12px] text-danger">{slugState && !slugState.ok ? slugState.problem : ""}</p>
                </div>
                <fieldset className="flex flex-col gap-2">
                  <legend className="mb-2 text-[13px] font-semibold">{tr("auth.org.teamSize")}</legend>
                  <div role="group" aria-label={tr("auth.org.teamSize")} className="flex flex-wrap gap-2">
                    {TEAM_SIZES.map((t) => (
                      <button key={t} type="button" aria-pressed={teamSize === t} onClick={() => setTeamSize(t)} className={`h-[34px] rounded-full px-3.5 text-[13px] font-semibold ${teamSize === t ? "bg-tint text-brand-text" : "text-text2 shadow-[inset_0_0_0_1px_var(--c-border)] hover:bg-hover"}`}>{t}</button>
                    ))}
                  </div>
                </fieldset>
                <label className="flex flex-col gap-1.5 text-[13px] font-semibold">
                  <span>{tr("auth.org.industry")} <span className="font-normal text-text2">({tr("common.optional")})</span></span>
                  <select value={industry} onChange={(e) => setIndustry(e.target.value)} className={`${field} h-10 text-sm font-normal`}>
                    <option value="">{tr("auth.org.choose")}</option>
                    {INDUSTRIES.map(([v, k]) => <option key={v} value={v}>{tr(`auth.org.industries.${k}`)}</option>)}
                  </select>
                </label>
              </div>
            </div>
            {error && <p role="alert" className="mt-3 text-[13px] text-danger">{error}</p>}
            {foot(<Link href="/" className={`${btn.ghost} h-10 px-4 text-sm`}>{tr("common.cancel")}</Link>, <button type="button" disabled={!step1ok} onClick={() => setStep(1)} className={`${btn.primary} h-10 px-5 text-sm`}>{tr("auth.signIn.continue")}</button>)}
          </section>
        )}

        {step === 1 && (
          <section>
            <h1 className="text-[22px] leading-7 font-bold">{tr("auth.org.s2Title")}</h1>
            <p className="mt-0.5 text-[13px] text-text2">{created ? tr("auth.org.s2Created", { org: created.name, template: ORG_TEMPLATES[template].label }) : tr("auth.org.s2Sub")}</p>
            <div role="radiogroup" aria-label={tr("auth.org.template")} className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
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
                      {t.projects.length > 0 && <> · {tr("auth.org.projects", { count: t.projects.length })}: {t.projects.join(", ")}</>}
                    </span>
                  </button>
                );
              })}
            </div>
            {error && <p role="alert" className="mt-3 text-[13px] text-danger">{error}</p>}
            {foot(
              <button type="button" disabled={Boolean(created)} onClick={() => setStep(0)} className={`${btn.ghost} h-10 px-4 text-sm`}>{tr("common.back")}</button>,
              created ? (
                <button type="button" onClick={() => setStep(2)} className={`${btn.primary} h-10 px-5 text-sm`}>{tr("auth.signIn.continue")}</button>
              ) : (
                <button type="button" disabled={pending} onClick={create} className={`${btn.primary} h-10 px-5 text-sm`}>{pending ? tr("auth.org.creating") : tr("auth.org.createOrg")}</button>
              ),
            )}
          </section>
        )}

        {step === 2 && created && <InviteStep orgName={created.name} onBack={() => setStep(1)} onNext={() => setStep(3)} />}

        {step === 3 && created && (
          <section>
            <h1 className="text-[22px] leading-7 font-bold">{tr("auth.org.s4Title")}</h1>
            <p className="mt-0.5 text-[13px] text-text2">{tr("auth.org.s4Sub")}</p>
            <div className="mt-5 flex flex-col gap-5 md:flex-row">
              <div className="grid flex-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <div className="flex flex-col justify-center gap-1.5 rounded-[14px] bg-tint p-4">
                  <strong className="text-[14px] text-brand-text">{tr("auth.org.web")}</strong>
                  <span className="text-[12px] text-text2">{tr("auth.org.webSub", { host })}</span>
                </div>
                <AppCard name="Android" sub="Google Play" icon="phone" note={tr("auth.org.storesLive")} tone="info" href={APPS.android.href} />
                <AppCard name="iPhone" sub="App Store" icon="phone" note={tr("auth.org.storesLive")} tone="info" href={APPS.iphone.href} />
                <AppCard name="Windows" sub="Microsoft Store" icon="monitor" note={tr("auth.org.storesLive")} tone="info" href={APPS.microsoftStore.href} />
                <AppCard name="Mac" sub={APPS.mac.detail} icon="monitor" note={tr("auth.org.storesLive")} tone="info" href={APPS.mac.href} />
                <AppCard name="Linux" sub={tr("auth.org.linuxSub")} icon="monitor" note={tr("auth.org.beta")} tone="info" />
              </div>
              <div className="flex flex-none flex-col items-center gap-2.5 rounded-[14px] border border-border p-[18px] text-center md:w-[200px]">
                <div className="rounded-[10px] border border-border p-2.5" style={{ background: tokens.color.light.surface }}>
                  <QRCodeSVG value={`${SITE_URL}/download`} size={120} fgColor={tokens.color.light.text} bgColor={tokens.color.light.surface} title={tr("auth.org.qrTitle")} />
                </div>
                <span className="text-[13px] font-semibold">{tr("auth.org.scan")}</span>
                <span className="text-[12px] text-text2">{tr("auth.org.opens", { host: `${SITE_HOST}/download` })}</span>
              </div>
            </div>
            {foot(
              <button type="button" onClick={() => setStep(2)} className={`${btn.ghost} h-10 px-4 text-sm`}>{tr("common.back")}</button>,
              <button type="button" onClick={() => { router.push(`/chat/${created.generalChannelId}`); router.refresh(); }} className={`${btn.primary} h-10 px-5 text-sm`}>{tr("common.goToConnect")}</button>,
            )}
          </section>
        )}
      </div>
    </div>
  );
}

/** With `href` the whole card opens the store / download page in a new tab, so this step stays where it is. */
function AppCard({ name, sub, icon, note, tone, href }: { name: string; sub: string; icon: IconName; note: string; tone?: "info"; href?: string }) {
  const body = (
    <>
      <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-hover text-text2"><Icon name={icon} size={18} /></span>
      <div>
        <strong className="block text-[14px]">{name}</strong>
        <span className="text-[12px] text-text2">{sub}</span>
      </div>
      <Pill small tone={tone} className="self-start">{note}</Pill>
    </>
  );
  const box = "flex flex-col gap-2.5 rounded-[14px] border border-border p-4";
  return href ? <a href={href} target="_blank" rel="noopener noreferrer" className={`${box} hover:border-brand`}>{body}</a> : <div className={box}>{body}</div>;
}

/** Step 3 (board OrgWizard3): email chips with typo warnings, role, a dashed CSV card. */
function InviteStep({ orgName, onBack, onNext }: { orgName: string; onBack: () => void; onNext: () => void }) {
  const tr = useT();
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
        setSent(r.message ?? tr("admin.invite.invited"));
      } else setError(r.error);
    });
  };

  return (
    <section>
      <h1 className="text-[22px] leading-7 font-bold">{tr("auth.org.s3Title")}</h1>
      <p className="mt-0.5 text-[13px] text-text2">{tr("auth.org.s3Sub", { org: orgName })}</p>
      {sent && <p role="status" className="mt-3 text-[13px] text-success">{sent}</p>}
      {csv ? (
        <div className="mt-5">
          <CsvImport onDone={(m) => { setSent(m); setCsv(false); }} />
          <button type="button" onClick={() => setCsv(false)} className="mt-3 text-[13px] font-semibold text-brand-text">{tr("auth.org.typeEmails")}</button>
        </div>
      ) : (
        <>
          <div className="mt-5 flex flex-col gap-1.5">
            <label htmlFor="inv" className="text-[13px] font-semibold">{tr("admin.invite.emails")}</label>
            <div className="flex min-h-[84px] flex-wrap content-start gap-1.5 rounded-md border border-border2 bg-surface p-2 focus-within:border-brand focus-within:ring-[3px] focus-within:ring-tint" onClick={() => document.getElementById("inv")?.focus()}>
              {emails.map((e) => {
                const warn = !EMAIL_RE.test(e) || emailTypoHint(e);
                return (
                  <span key={e} className={`inline-flex h-7 items-center gap-1.5 rounded-full pr-1.5 pl-2.5 text-[13px] font-semibold ${warn ? "bg-danger-tint text-danger" : "bg-tint text-brand-text"}`}>
                    {e}
                    <button type="button" aria-label={tr("auth.org.removeEmail", { email: e })} onClick={() => setEmails((c) => c.filter((x) => x !== e))} className="flex hover:opacity-70"><Icon name="x" size={13} strokeWidth={2} /></button>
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
                placeholder={emails.length ? tr("auth.org.addMore") : "priya@company.com, ravi@company.com"}
                className="h-7 min-w-[200px] flex-1 bg-transparent text-[14px] outline-none"
              />
            </div>
            {typos.map((t) => <span key={t.e} className="text-[12px] text-danger">{tr("admin.invite.typo", { email: t.e, hint: t.hint })}</span>)}
            {bad.filter((e) => !emailTypoHint(e)).map((e) => <span key={e} className="text-[12px] text-danger">{tr("auth.org.notEmail", { email: e })}</span>)}
            <span className="text-[12px] text-text2">{tr("auth.org.codeNote")}</span>
          </div>
          <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:gap-2.5">
            <div className="flex flex-col gap-1.5 sm:w-[200px] sm:shrink-0">
              <label htmlFor="inv-role" className="text-[13px] font-semibold">{tr("admin.invite.inviteAs")}</label>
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
            <span className="min-w-0 flex-1 text-[13px] text-text2">{tr("auth.org.csvCard")}</span>
            <button type="button" onClick={() => setCsv(true)} className={`${btn.secondary} h-9 px-3.5 text-[13px]`}><Icon name="upload" size={16} />{tr("auth.org.uploadCsv")}</button>
          </div>
        </>
      )}
      {error && <p role="alert" className="mt-3 text-[13px] text-danger">{error}</p>}
      <div className="mt-7 flex flex-wrap items-center gap-2 border-t border-border pt-5">
        <button type="button" onClick={onBack} className={`${btn.ghost} h-10 px-4 text-sm`}>{tr("common.back")}</button>
        <span className="flex-1" />
        <button type="button" onClick={onNext} className={`${btn.ghost} h-10 px-4 text-sm`}>{sent ? tr("auth.signIn.continue") : tr("auth.org.skip")}</button>
        {!csv && (
          <button type="button" disabled={pending || !good.length} onClick={send} className={`${btn.primary} h-10 px-5 text-sm`}>
            {pending ? tr("admin.invite.sending") : good.length ? tr("admin.invite.send", { count: good.length }) : tr("admin.invite.sendNone")}
          </button>
        )}
      </div>
    </section>
  );
}
