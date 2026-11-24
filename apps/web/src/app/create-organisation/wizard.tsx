"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { ORG_TEMPLATES, slugify, TEAM_SIZES, type OrgTemplate } from "@connect/db/org-templates";
import { ROLES } from "@connect/db/roles";
import { Logo } from "@/components/logo";
import { btn, field, fieldBase } from "@/components/ui";
import { CsvImport } from "../(app)/settings/members/csv-import";
import { InviteForm } from "../(app)/settings/members/invite-form";
import { checkSlug, createOrgAction } from "./actions";

const STEPS = ["Organisation", "Template", "Invite", "Get the apps"] as const;

function Stepper({ step }: { step: number }) {
  return (
    <ol className="mt-6 flex flex-wrap items-center gap-2 text-[13px]" aria-label={`Step ${step + 1} of 4`}>
      {STEPS.map((s, i) => (
        <li key={s} className="flex items-center gap-2">
          <span aria-hidden className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-[12px] font-bold ${i < step ? "bg-success text-on-brand" : i === step ? "bg-brand text-on-brand" : "bg-well text-text2"}`}>{i < step ? "✓" : i + 1}</span>
          <span className={i === step ? "font-semibold" : "text-text2"} aria-current={i === step ? "step" : undefined}>{s}</span>
          {i < STEPS.length - 1 && <span aria-hidden className="h-px w-5 bg-border2" />}
        </li>
      ))}
    </ol>
  );
}

type Created = { id: string; slug: string; name: string; generalChannelId: string };

export function Wizard({ needsName, appUrl }: { needsName: boolean; appUrl: string }) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  useEffect(() => { window.scrollTo(0, 0); }, [step]); // each step starts at the top on phones
  const [myName, setMyName] = useState("");
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugEdited, setSlugEdited] = useState(false);
  const [slugState, setSlugState] = useState<{ ok: boolean; problem: string | null } | null>(null);
  const [logo, setLogo] = useState<string | null>(null);
  const [teamSize, setTeamSize] = useState<string | null>(null);
  const [industry, setIndustry] = useState("");
  const [template, setTemplate] = useState<OrgTemplate>("general");
  const [created, setCreated] = useState<Created | null>(null);
  const [invited, setInvited] = useState<string | null>(null);
  const [csv, setCsv] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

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

  const step1ok = name.trim().length >= 2 && slugState?.ok && (!needsName || myName.trim().length > 0);

  const create = () =>
    start(async () => {
      setError(null);
      const r = await createOrgAction({ name, slug: effectiveSlug, logo, template, teamSize, industry: industry || null, myName: needsName ? myName : undefined });
      if (!r.ok) return setError(r.error);
      setCreated(r);
      setStep(2);
    });

  return (
    <div className="flex min-h-screen items-start justify-center p-4 sm:items-center sm:p-10">
      <div className="w-[640px] max-w-full rounded-[20px] border border-border bg-surface p-7 sm:p-9">
        <div className="flex items-center justify-between">
          <Logo size={32} />
          <span className="text-[13px] text-text2">Step {step + 1} of 4</span>
        </div>
        <Stepper step={step} />

        {step === 0 && (
          <section className="mt-7">
            <h1 className="mb-1 text-[22px] leading-[28px] font-bold">Tell us about your organisation</h1>
            <p className="mb-5 text-[13px] text-text2">You can change all of this later in Settings.</p>
            {needsName && (
              <label className="mb-4 block text-[13px] font-semibold">
                Your name
                <input value={myName} onChange={(e) => setMyName(e.target.value)} autoComplete="name" placeholder="Amit Srivastav" className={`${field} mt-1.5 h-10 text-sm font-normal`} />
              </label>
            )}
            <div className="mb-4 flex items-center gap-3">
              <span className="inline-flex h-14 w-14 items-center justify-center overflow-hidden rounded-xl bg-tint text-[18px] font-bold text-brand-text">
                {logo ? <img src={logo} alt="Logo preview" className="h-full w-full object-cover" /> : (name.trim()[0]?.toUpperCase() ?? "?")}
              </span>
              <div>
                <label className={`${btn.secondary} h-9 cursor-pointer px-3 text-[13px]`}>
                  {logo ? "Change logo" : "Upload logo"}
                  <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => pickLogo(e.target.files?.[0])} />
                </label>
                <p className="mt-1 text-[12px] text-text2">PNG, JPG or WebP, square, under 200 KB · optional</p>
              </div>
            </div>
            <label className="block text-[13px] font-semibold">
              Organisation name
              <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="Acme Traders" className={`${field} mt-1.5 h-10 text-sm font-normal`} autoFocus={!needsName} />
            </label>
            <label className="mt-4 block text-[13px] font-semibold" htmlFor="slug">Your Connect address</label>
            <div className="mt-1.5 flex items-center gap-1 text-sm">
              <span className="text-text2">{appUrl || "app.jdconnect.in"}/</span>
              <input id="slug" value={effectiveSlug} onChange={(e) => { setSlugEdited(true); setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "")); }} maxLength={40} className={`${fieldBase} h-10 min-w-0 flex-1 text-sm`} aria-describedby="slug-state" />
            </div>
            <p id="slug-state" className={`mt-1 text-[12px] ${slugState?.ok ? "text-success" : "text-danger"}`}>{slugState ? (slugState.ok ? "Available" : slugState.problem) : " "}</p>
            <fieldset className="mt-4">
              <legend className="text-[13px] font-semibold">Team size</legend>
              <div className="mt-1.5 flex flex-wrap gap-2">
                {TEAM_SIZES.map((t) => (
                  <button key={t} type="button" aria-pressed={teamSize === t} onClick={() => setTeamSize(t)} className={`h-8 rounded-full px-3 text-[13px] font-semibold ${teamSize === t ? "bg-tint text-brand-text" : "text-text2 shadow-[inset_0_0_0_1px_var(--c-border)] hover:bg-hover"}`}>{t}</button>
                ))}
              </div>
            </fieldset>
            <label className="mt-4 block text-[13px] font-semibold">
              Industry <span className="font-normal text-text2">(optional)</span>
              <input value={industry} onChange={(e) => setIndustry(e.target.value)} maxLength={80} placeholder="e.g. Auto parts, Software & IT services" className={`${field} mt-1.5 h-10 text-sm font-normal`} />
            </label>
            {error && <p role="alert" className="mt-3 text-[13px] text-danger">{error}</p>}
            <div className="mt-6 flex justify-between gap-2">
              <Link href="/" className={`${btn.ghost} h-10 px-4 text-sm`}>Cancel</Link>
              <button type="button" disabled={!step1ok} onClick={() => setStep(1)} className={`${btn.primary} h-10 px-5 text-sm`}>Continue</button>
            </div>
          </section>
        )}

        {step === 1 && (
          <section className="mt-7">
            <h1 className="mb-1 text-[22px] leading-[28px] font-bold">Pick a starting template</h1>
            <p className="mb-5 text-[13px] text-text2">We’ll create these channels and projects. Delete or rename anything later.</p>
            <div role="radiogroup" aria-label="Template" className="grid gap-2 sm:grid-cols-2">
              {(Object.keys(ORG_TEMPLATES) as OrgTemplate[]).map((k) => {
                const t = ORG_TEMPLATES[k];
                const on = template === k;
                return (
                  <button key={k} type="button" role="radio" aria-checked={on} onClick={() => setTemplate(k)} className={`rounded-xl p-3 text-left ${on ? "bg-tint shadow-[inset_0_0_0_2px_var(--c-brand)]" : "shadow-[inset_0_0_0_1px_var(--c-border)] hover:bg-hover"}`}>
                    <div className="font-semibold">{t.label}</div>
                    <div className="text-[12px] text-text2">{t.description}</div>
                    <div className="mt-1.5 text-[12px] text-text2">
                      {t.channels.map((c) => `#${c}`).join(", ")}
                      {t.projects.length > 0 && <> · {t.projects.length === 1 ? "Project" : "Projects"}: {t.projects.join(", ")}</>}
                    </div>
                  </button>
                );
              })}
            </div>
            {error && <p role="alert" className="mt-3 text-[13px] text-danger">{error}</p>}
            <div className="mt-6 flex justify-between gap-2">
              <button type="button" onClick={() => setStep(0)} className={`${btn.ghost} h-10 px-4 text-sm`}>Back</button>
              <button type="button" disabled={pending} onClick={create} className={`${btn.primary} h-10 px-5 text-sm`}>{pending ? "Creating…" : "Create organisation"}</button>
            </div>
          </section>
        )}

        {step === 2 && created && (
          <section className="mt-7">
            <h1 className="mb-1 text-[22px] leading-[28px] font-bold">Invite your teammates</h1>
            <p className="mb-5 text-[13px] text-text2">{created.name} is ready. Connect works best with your whole team.</p>
            {invited && <p role="status" className="mb-3 text-[13px] text-success">{invited}</p>}
            {csv ? (
              <CsvImport onDone={(m) => { setInvited(m); setCsv(false); }} />
            ) : (
              <InviteForm
                roles={ROLES}
                onDone={(m) => setInvited(m)}
                secondary={<button type="button" onClick={() => setStep(3)} className={`${invited ? btn.primary : btn.ghost} h-10 px-4 text-sm`}>{invited ? "Continue" : "Skip for now"}</button>}
              />
            )}
            <p className="mt-4 text-[13px] text-text2">
              Adding a whole team?{" "}
              <button type="button" onClick={() => setCsv((c) => !c)} className="font-semibold text-brand-text">{csv ? "Type emails instead" : "Upload a CSV with name, email, role and team"}</button>
            </p>
          </section>
        )}

        {step === 3 && created && (
          <section className="mt-7">
            <h1 className="mb-1 text-[22px] leading-[28px] font-bold">Get Connect everywhere</h1>
            <p className="mb-5 text-[13px] text-text2">The phone app keeps you reachable on the go.</p>
            <ul className="grid gap-2 sm:grid-cols-2">
              <li className="rounded-xl p-3 shadow-[inset_0_0_0_1px_var(--c-border)]"><div className="font-semibold">Web</div><div className="text-[12px] text-text2">{appUrl || "app.jdconnect.in"} — you’re using it now</div></li>
              <li className="rounded-xl p-3 shadow-[inset_0_0_0_1px_var(--c-border)]"><div className="font-semibold">Android &amp; iPhone</div><div className="text-[12px] text-text2">Coming to Google Play and the App Store soon. Until then, open {appUrl || "app.jdconnect.in"} in your phone’s browser and add it to your home screen.</div></li>
              <li className="rounded-xl p-3 shadow-[inset_0_0_0_1px_var(--c-border)]"><div className="font-semibold">Windows &amp; macOS</div><div className="text-[12px] text-text2">Desktop apps are coming soon. Until then, install the web app from your browser’s menu.</div></li>
            </ul>
            <div className="mt-6 flex justify-between gap-2">
              <button type="button" onClick={() => setStep(2)} className={`${btn.ghost} h-10 px-4 text-sm`}>Back</button>
              <button type="button" onClick={() => { router.push(`/chat/${created.generalChannelId}`); router.refresh(); }} className={`${btn.primary} h-10 px-5 text-sm`}>Go to Connect</button>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
