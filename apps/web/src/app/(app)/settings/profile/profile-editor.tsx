"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Icon, type IconName } from "@/components/icons";
import { btn, card, field } from "@/components/ui";
import { toast } from "@/components/toast";
import { confirmDialog } from "@/components/dialog";
import { Avatar, StatusDot, type Dot } from "@/components/chat/chat-shell";
import { ProfilePanel } from "@/components/chat/profile-panel";
import type { MyStatus } from "@/components/status-menu";
import { profilePhoto } from "@/lib/shrink-image";
import { useT, useLang } from "@/lib/i18n/client";
import { dateLocale } from "@/lib/i18n/core";
import { saveProfile, saveTimezone } from "../../../profile-actions";

type Visibility = "everyone" | "admins" | "me";
export type ProfileValues = {
  name: string;
  timezone: string;
  title: string;
  department: string;
  locationId: string;
  pronouns: string;
  workPhone: string;
  workPhoneVisibility: Visibility;
  mobilePhone: string;
  mobilePhoneVisibility: Visibility;
  emailVisibility: Visibility;
  about: string;
  birthday: string; // "MM-DD" or ""
  birthdayVisibility: Visibility;
};
/** Fields saved through /api/me/profile (name and time zone have their own actions). */
const OFFICE_KEYS = ["title", "department", "locationId", "pronouns", "workPhone", "workPhoneVisibility", "mobilePhone", "mobilePhoneVisibility", "emailVisibility", "about", "birthday", "birthdayVisibility"] as const;
const MAX_PHOTO = 2 * 1024 * 1024;
const MAX_ABOUT = 300;

const VIS_ICON: Record<Visibility, IconName> = { everyone: "globe", admins: "users", me: "lock" };

/**
 * Settings → Profile (office profile, 2026-11-25): a header card (photo, name, title · department, status, preview) and
 * Work / Contact / About sections with one "Save changes" that sends only what changed. Photo changes save at once.
 */
export function ProfileEditor(props: {
  userId: string;
  email: string;
  image: string | null;
  orgName: string;
  roleLabel: string;
  status: MyStatus;
  initial: ProfileValues;
  locations: { id: string; name: string }[];
  departments: string[];
  timezones: { id: string; label: string }[];
}) {
  const t = useT();
  const lang = useLang();
  const router = useRouter();
  const [saved, setSaved] = useState<ProfileValues>(props.initial);
  const [v, setV] = useState<ProfileValues>(props.initial);
  const [bDay, setBDay] = useState(props.initial.birthday.slice(3, 5));
  const [bMonth, setBMonth] = useState(props.initial.birthday.slice(0, 2));
  const [image, setImage] = useState<string | null>(props.image);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, startSave] = useTransition();
  const [preview, setPreview] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const set = <K extends keyof ProfileValues>(k: K, val: ProfileValues[K]) => {
    setV((x) => ({ ...x, [k]: val }));
    setError(null);
  };
  // Birthday from the two selects: both or neither
  const birthdayHalf = Boolean(bDay) !== Boolean(bMonth);
  const birthday = bDay && bMonth ? `${bMonth}-${bDay}` : "";
  const current = useMemo(() => ({ ...v, birthday: birthdayHalf ? saved.birthday : birthday }), [v, birthday, birthdayHalf, saved.birthday]);
  const changed = (Object.keys(current) as (keyof ProfileValues)[]).filter((k) => current[k] !== saved[k]);
  const dirty = changed.length > 0 || birthdayHalf;

  // Warn before leaving with unsaved changes
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  useEffect(() => {
    if (!preview) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setPreview(false);
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [preview]);

  function discard() {
    setV(saved);
    setBDay(saved.birthday.slice(3, 5));
    setBMonth(saved.birthday.slice(0, 2));
    setError(null);
  }

  function save() {
    if (birthdayHalf) {
      setError(t("settings.profile.birthdayBoth"));
      return;
    }
    if (!changed.length) return;
    startSave(async () => {
      setError(null);
      if (changed.includes("name")) {
        const fd = new FormData();
        fd.set("name", current.name);
        const r = await saveProfile(fd);
        if (!r.ok) return setError(r.error);
      }
      if (changed.includes("timezone")) {
        const r = await saveTimezone(current.timezone);
        if (!r.ok) return setError(r.error);
      }
      const body: Record<string, string | null> = {};
      for (const k of OFFICE_KEYS) if (changed.includes(k)) body[k] = current[k] === "" ? null : current[k];
      if (Object.keys(body).length) {
        const res = await fetch("/api/me/profile", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
        const data = (await res?.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
        if (!res || !res.ok || !data?.ok) return setError(data?.error || t("settings.form.couldntSave"));
      }
      const clean = { ...current, name: current.name.replace(/\s+/g, " ").trim() };
      setSaved(clean);
      setV(clean);
      toast(t("settings.profile.saved"), { tone: "success" });
      router.refresh();
    });
  }

  async function pickPhoto(f: File | undefined) {
    if (!f) return;
    setPhotoBusy(true);
    try {
      const small = await profilePhoto(f);
      if (small.size > MAX_PHOTO) {
        toast.error(null, t("settings.profile.photoFailed"));
        return;
      }
      const fd = new FormData();
      fd.set("photo", small);
      const res = await fetch("/api/me/photo", { method: "POST", body: fd }).catch(() => null);
      const data = (await res?.json().catch(() => null)) as { image?: string; error?: string } | null;
      if (!res?.ok || !data?.image) {
        toast.error(data?.error, t("settings.profile.photoFailed"));
        return;
      }
      setImage(data.image);
      toast(t("settings.profile.photoSaved"), { tone: "success" });
      router.refresh();
    } finally {
      setPhotoBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function removePhoto() {
    if (!(await confirmDialog({ title: t("settings.profile.removePhotoTitle"), body: t("settings.profile.removePhotoBody"), confirmLabel: t("settings.profile.removePhoto"), danger: true }))) return;
    setPhotoBusy(true);
    const res = await fetch("/api/me/photo", { method: "DELETE" }).catch(() => null);
    setPhotoBusy(false);
    if (!res?.ok) return toast.error(null, t("settings.form.couldntSave"));
    setImage(null);
    toast(t("settings.profile.photoRemoved"), { tone: "success" });
    router.refresh();
  }

  // ---- small building blocks ----
  const L = dateLocale(lang);
  const months = useMemo(() => Array.from({ length: 12 }, (_, i) => ({ v: String(i + 1).padStart(2, "0"), label: new Intl.DateTimeFormat(L, { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2000, i, 1))) })), [L]);
  const daysIn = bMonth ? [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][Number(bMonth) - 1]! : 31;
  const sub = [v.title.trim(), v.department.trim()].filter(Boolean).join(" · ");
  const statusKey = (["available", "away", "busy", "dnd", "invisible"] as const).find((s) => s === props.status.status);
  const statusDot: Dot = props.status.status === "away" ? "idle" : props.status.status === "busy" ? "busy" : props.status.status === "dnd" ? "dnd" : props.status.status === "invisible" ? "invisible" : "online";
  const visLabel = (x: Visibility) => (x === "everyone" ? t("settings.profile.visEveryone", { org: props.orgName }) : x === "admins" ? t("settings.profile.visAdmins") : t("settings.profile.visMe"));
  const labelCls = "text-[13px] font-semibold text-text";
  const input = `${field} h-10 text-[14px]`;
  const selectCls = `${field} h-10 appearance-none pr-9 text-[14px]`;

  const fieldBox = ({ id, label, hint, optional, children, wide }: { id: string; label: string; hint?: React.ReactNode; optional?: boolean; children: React.ReactNode; wide?: boolean }) => (
    <div className={`flex min-w-0 flex-col gap-1.5 ${wide ? "@[540px]:col-span-2" : ""}`}>
      <label htmlFor={id} className={labelCls}>{label}{optional && <span className="ml-1 font-normal text-muted">({t("common.optional")})</span>}</label>
      {children}
      {hint && <p className="text-[12px] leading-[16px] text-muted">{hint}</p>}
    </div>
  );
  const Chevron = () => <Icon name="down" size={15} className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-muted" />;
  const visSelect = ({ id, value, onChange }: { id: string; value: Visibility; onChange: (x: Visibility) => void }) => (
    <div className="relative">
      <Icon name={VIS_ICON[value]} size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-text2" />
      <select id={id} aria-label={t("settings.profile.whoCanSee")} value={value} onChange={(e) => onChange(e.target.value as Visibility)}
        className="h-10 w-full appearance-none rounded-md border border-border2 bg-well pr-8 pl-9 text-[13px] font-semibold text-text focus:border-brand focus:ring-[3px] focus:ring-tint focus:outline-none">
        {(["everyone", "admins", "me"] as const).map((x) => <option key={x} value={x}>{visLabel(x)}</option>)}
      </select>
      <Chevron />
    </div>
  );
  const section = ({ icon, title, intro, children }: { icon: IconName; title: string; intro: string; children: React.ReactNode }) => (
    <section className={`${card} @container rounded-2xl p-5 sm:p-6`}>
      <div className="mb-5 flex items-start gap-3">
        <span aria-hidden className="inline-flex h-9 w-9 flex-none items-center justify-center rounded-[10px] bg-tint text-brand-text"><Icon name={icon} size={18} /></span>
        <div className="min-w-0">
          <h2 className="text-[16px] leading-[22px] font-bold">{title}</h2>
          <p className="mt-0.5 text-[13px] text-text2">{intro}</p>
        </div>
      </div>
      {children}
    </section>
  );
  /** Contact row: value (input or read-only) on the left, "Who can see it" on the right. */
  const contactRow = ({ id, icon, label, children, vis, onVis, note }: { id: string; icon: IconName; label: string; children: React.ReactNode; vis: Visibility; onVis: (x: Visibility) => void; note?: string }) => (
    <div className="grid gap-x-3 gap-y-1.5 @[540px]:grid-cols-[minmax(0,1fr)_220px]">
      <label htmlFor={id} className={`${labelCls} flex items-center gap-1.5`}><Icon name={icon} size={14} className="text-muted" />{label}</label>
      <span className="hidden text-[12px] font-semibold text-muted @[540px]:block">{t("settings.profile.whoCanSee")}</span>
      <div className="min-w-0">{children}</div>
      {visSelect({ id: `${id}-vis`, value: vis, onChange: onVis })}
      {note && <p className="text-[12px] text-muted @[540px]:col-span-2">{note}</p>}
    </div>
  );

  // NB: the helpers above are plain functions returning JSX (not components with state), so inputs keep focus.
  return (
    <div className="flex flex-col gap-4">
      {/* Header card */}
      <section className={`${card} overflow-hidden rounded-2xl`}>
        <div className="h-[92px] bg-[linear-gradient(120deg,var(--brand-100),var(--brand-200))] dark:bg-[linear-gradient(120deg,var(--brand-900),var(--brand-800))]" />
        <div className="-mt-12 flex flex-col gap-4 px-5 pb-5 sm:flex-row sm:items-end sm:px-6">
          <div className="relative w-fit flex-none">
            <span className="inline-flex rounded-full ring-4 ring-surface"><Avatar person={{ id: props.userId, name: v.name || props.email, image }} size={104} /></span>
            <button type="button" onClick={() => fileRef.current?.click()} disabled={photoBusy} aria-label={image ? t("settings.profile.changePhoto") : t("settings.profile.addPhoto")} title={image ? t("settings.profile.changePhoto") : t("settings.profile.addPhoto")}
              className="absolute right-0 bottom-0 inline-flex h-9 w-9 items-center justify-center rounded-full bg-surface text-text shadow-[0_0_0_1px_var(--c-border2),0_2px_6px_rgb(0_0_0/.12)] hover:bg-hover disabled:opacity-60">
              <Icon name={photoBusy ? "loader" : "image"} size={16} className={photoBusy ? "animate-spin" : ""} />
            </button>
            <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" className="hidden" onChange={(e) => void pickPhoto(e.target.files?.[0])} />
          </div>
          <div className="min-w-0 flex-1 sm:pb-1">
            <input aria-label={t("settings.profile.nameAria")} value={v.name} onChange={(e) => set("name", e.target.value)} maxLength={60} autoComplete="name"
              className="-mx-1.5 w-full rounded-md border border-transparent bg-transparent px-1.5 py-0.5 text-[22px] leading-[30px] font-bold text-text hover:border-border2 focus:border-brand focus:ring-[3px] focus:ring-tint focus:outline-none" />
            <p className={`mt-0.5 truncate text-[14px] ${sub ? "text-text2" : "text-muted"}`}>{sub || t("settings.profile.headerEmpty")}</p>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <span className="inline-flex h-[26px] items-center gap-1.5 rounded-full bg-hover px-2.5 text-[12px] font-bold text-text2">
                <StatusDot dot={statusDot} size={9} ring="border-transparent" />
                {statusKey ? t(`nav.status.${statusKey}`) : props.status.status}
                {props.status.text && <span className="font-semibold text-text">· {props.status.emoji} {props.status.text}</span>}
              </span>
              <span className="inline-flex h-[26px] items-center rounded-full bg-tint px-2.5 text-[12px] font-bold text-brand-text">{props.roleLabel}</span>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t border-border px-5 py-3 sm:px-6">
          <button type="button" onClick={() => fileRef.current?.click()} disabled={photoBusy} className={`${btn.secondary} h-8 px-3 text-[13px]`}>
            <Icon name="upload" size={14} />{photoBusy ? t("settings.profile.uploading") : image ? t("settings.profile.changePhoto") : t("settings.profile.addPhoto")}
          </button>
          {image && <button type="button" onClick={() => void removePhoto()} disabled={photoBusy} className={`${btn.ghost} h-8 px-3 text-[13px] text-text2`}>{t("settings.profile.removePhoto")}</button>}
          <span className="hidden text-[12px] text-muted lg:inline">{t("settings.profile.photoHint")}</span>
          <button type="button" onClick={() => setPreview(true)} className="ml-auto inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-[13px] font-semibold text-brand-text hover:bg-tint">
            <Icon name="users" size={15} />{t("settings.profile.viewAsOthers")}
          </button>
        </div>
      </section>

      <form onSubmit={(e) => { e.preventDefault(); save(); }} className="flex flex-col gap-4">
        {/* Work */}
        {section({
          icon: "building",
          title: t("settings.profile.work"),
          intro: t("settings.profile.workIntro", { org: props.orgName }),
          children: (
            <div className="grid gap-4 @[540px]:grid-cols-2">
              {fieldBox({ id: "pf-name", label: t("settings.profile.fullName"), children: <input id="pf-name" value={v.name} onChange={(e) => set("name", e.target.value)} maxLength={60} autoComplete="name" className={input} /> })}
              {fieldBox({ id: "pf-title", label: t("settings.profile.jobTitle"), children: <input id="pf-title" value={v.title} onChange={(e) => set("title", e.target.value)} maxLength={80} placeholder={t("settings.profile.jobTitlePlaceholder")} autoComplete="organization-title" className={input} /> })}
              {fieldBox({
                id: "pf-dept", label: t("settings.profile.department"),
                children: <>
                  <input id="pf-dept" list="pf-dept-list" value={v.department} onChange={(e) => set("department", e.target.value)} maxLength={80} placeholder={t("settings.profile.departmentPlaceholder")} className={input} />
                  <datalist id="pf-dept-list">{props.departments.map((d) => <option key={d} value={d} />)}</datalist>
                </>,
              })}
              {props.locations.length > 0 && fieldBox({
                id: "pf-office", label: t("settings.profile.office"),
                children: (
                  <div className="relative">
                    <select id="pf-office" value={v.locationId} onChange={(e) => set("locationId", e.target.value)} className={selectCls}>
                      <option value="">{t("settings.profile.noOffice")}</option>
                      {props.locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                    </select>
                    <Chevron />
                  </div>
                ),
              })}
              {fieldBox({
                id: "pf-tz", label: t("settings.profile.timezone"), hint: t("settings.profile.timezoneHint"),
                children: (
                  <div className="relative">
                    <select id="pf-tz" value={v.timezone} onChange={(e) => set("timezone", e.target.value)} className={selectCls}>
                      {!props.timezones.some((z) => z.id === v.timezone) && <option value={v.timezone}>{v.timezone}</option>}
                      {props.timezones.map((z) => <option key={z.id} value={z.id}>{z.label}</option>)}
                    </select>
                    <Chevron />
                  </div>
                ),
              })}
              {fieldBox({
                id: "pf-pronouns", label: t("settings.profile.pronouns"), optional: true,
                children: <>
                  <input id="pf-pronouns" list="pf-pronoun-list" value={v.pronouns} onChange={(e) => set("pronouns", e.target.value)} maxLength={30} placeholder={t("settings.profile.pronounsPlaceholder")} className={input} />
                  <datalist id="pf-pronoun-list"><option value="she/her" /><option value="he/him" /><option value="they/them" /></datalist>
                </>,
              })}
            </div>
          ),
        })}

        {/* Contact */}
        {section({
          icon: "phone",
          title: t("settings.profile.contact"),
          intro: t("settings.profile.contactIntro"),
          children: (
            <div className="flex flex-col gap-5">
              {contactRow({
                id: "pf-email", icon: "mail", label: t("settings.profile.signInEmail"), vis: v.emailVisibility, onVis: (x) => set("emailVisibility", x), note: t("settings.profile.emailNote"),
                children: (
                  <div id="pf-email" className="flex h-10 items-center gap-2 rounded-md border border-border bg-well px-3 text-[14px] text-text2">
                    <span className="min-w-0 flex-1 truncate">{props.email}</span>
                    <Icon name="lock" size={14} className="text-muted" />
                  </div>
                ),
              })}
              {contactRow({
                id: "pf-work", icon: "phone", label: t("settings.profile.workPhone"), vis: v.workPhoneVisibility, onVis: (x) => set("workPhoneVisibility", x),
                children: <input id="pf-work" type="tel" inputMode="tel" autoComplete="tel-national" value={v.workPhone} onChange={(e) => set("workPhone", e.target.value)} maxLength={32} placeholder={t("settings.profile.phonePlaceholder")} className={`${input} tnum`} />,
              })}
              {contactRow({
                id: "pf-mobile", icon: "phone", label: t("settings.profile.mobile"), vis: v.mobilePhoneVisibility, onVis: (x) => set("mobilePhoneVisibility", x),
                children: <input id="pf-mobile" type="tel" inputMode="tel" autoComplete="tel" value={v.mobilePhone} onChange={(e) => set("mobilePhone", e.target.value)} maxLength={32} placeholder={t("settings.profile.phonePlaceholder")} className={`${input} tnum`} />,
              })}
            </div>
          ),
        })}

        {/* About */}
        {section({
          icon: "smile",
          title: t("settings.profile.about"),
          intro: t("settings.profile.aboutIntro"),
          children: (
            <div className="flex flex-col gap-5">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="pf-about" className={labelCls}>{t("settings.profile.aboutMe")}</label>
                <div className="relative">
                  <textarea id="pf-about" value={v.about} onChange={(e) => set("about", e.target.value.slice(0, MAX_ABOUT))} maxLength={MAX_ABOUT} rows={4} placeholder={t("settings.profile.aboutPlaceholder")}
                    className={`${field} resize-y py-2.5 pb-7 text-[14px] leading-[20px]`} />
                  <span aria-live="polite" className={`tnum pointer-events-none absolute right-3 bottom-2 text-[12px] font-semibold ${v.about.length >= MAX_ABOUT ? "text-danger" : v.about.length > MAX_ABOUT - 30 ? "text-warning" : "text-muted"}`}>
                    {t("settings.profile.charCount", { count: v.about.length })}
                  </span>
                </div>
              </div>
              <div className="grid gap-x-3 gap-y-1.5 @[540px]:grid-cols-[minmax(0,1fr)_220px]">
                <span id="pf-bday-label" className={`${labelCls} flex items-center gap-1.5`}><Icon name="calendar" size={14} className="text-muted" />{t("settings.profile.birthday")}</span>
                <span className="hidden text-[12px] font-semibold text-muted @[540px]:block">{t("settings.profile.whoCanSee")}</span>
                <div role="group" aria-labelledby="pf-bday-label" className="grid grid-cols-[96px_minmax(0,1fr)] gap-2">
                  <div className="relative">
                    <select aria-label={t("settings.profile.day")} value={bDay} onChange={(e) => { setBDay(e.target.value); setError(null); }} className={`${selectCls} tnum`}>
                      <option value="">{t("settings.profile.day")}</option>
                      {Array.from({ length: daysIn }, (_, i) => String(i + 1).padStart(2, "0")).map((d) => <option key={d} value={d}>{Number(d)}</option>)}
                    </select>
                    <Chevron />
                  </div>
                  <div className="relative">
                    <select aria-label={t("settings.profile.month")} value={bMonth} onChange={(e) => { const m = e.target.value; setBMonth(m); setError(null); const max = m ? [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][Number(m) - 1]! : 31; if (Number(bDay) > max) setBDay(String(max).padStart(2, "0")); }} className={selectCls}>
                      <option value="">{t("settings.profile.month")}</option>
                      {months.map((m) => <option key={m.v} value={m.v}>{m.label}</option>)}
                    </select>
                    <Chevron />
                  </div>
                </div>
                {visSelect({ id: "pf-bday-vis", value: v.birthdayVisibility, onChange: (x) => set("birthdayVisibility", x) })}
                <p className="text-[12px] text-muted @[540px]:col-span-2">{t("settings.profile.birthdayNote")}</p>
              </div>
            </div>
          ),
        })}

        {/* Save bar — sticks to the bottom of the screen on narrow screens */}
        <div className={`${card} flex flex-wrap items-center gap-3 rounded-2xl px-5 py-3 max-[899px]:sticky max-[899px]:bottom-2 max-[899px]:z-10 max-[899px]:shadow-overlay`}>
          <p role={error ? "alert" : undefined} className={`min-w-0 flex-1 text-[13px] ${error ? "font-semibold text-danger" : dirty ? "font-semibold text-text" : "text-muted"}`}>
            {error ?? (dirty ? t("settings.profile.unsaved") : t("settings.profile.noChanges"))}
          </p>
          {dirty && <button type="button" onClick={discard} disabled={saving} className={`${btn.ghost} h-9 px-3 text-[13px]`}>{t("settings.profile.discard")}</button>}
          <button type="submit" disabled={!dirty || saving} className={`${btn.primary} h-9 px-4 text-[13px]`}>
            {saving ? t("settings.form.saving") : t("settings.profile.saveChanges")}
          </button>
        </div>
      </form>

      {preview && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/30 p-4" onMouseDown={(e) => e.target === e.currentTarget && setPreview(false)}>
          <div role="dialog" aria-modal="true" aria-label={t("chat.profile.previewTitle")} className="flex w-full justify-center">
            <ProfilePanel userId={props.userId} onClose={() => setPreview(false)} preview={{ name: saved.name || props.email, image }} />
          </div>
        </div>
      )}
    </div>
  );
}
