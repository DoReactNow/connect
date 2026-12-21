import { APP_NAME } from "@/lib/brand";
import { useEffect, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { ORG_TEMPLATES, slugify, TEAM_SIZES, type OrgTemplate } from "@connect/db/org-templates";
import { fullNameProblem, hasFullName, joinName } from "@connect/shared";
import { Icon, type IconName } from "@/components/icon";
import { Button, Field, T } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { api } from "@/lib/api";
import { authClient } from "@/lib/auth-client";
import { API_URL } from "@/lib/config";

/**
 * New organisation on the phone (phone parity C6, 2026-12-09) — the website's create-organisation wizard (steps
 * "Organisation" and "Template") adapted to the phone: your full name if the account has none, organisation name, its
 * Connect address with a live check (rpc org.checkSlug), team size, industry, then a starting template → rpc
 * org.create, which also makes it the active organisation. Inviting people and the apps step stay on the website
 * (Settings → Members). Plain English like the Get started screen: it can show before the person's language is known.
 * Shown inside the Get started screen and on the /create-org screen.
 */
const TEMPLATE_ICON: Record<OrgTemplate, IconName> = { sales: "flag", support: "help", engineering: "code", hr: "users", general: "chat", empty: "plus" };
const INDUSTRIES = [
  "Auto parts & dealers", "Software & IT services", "Retail & e-commerce", "Manufacturing", "Healthcare", "Education", "Finance & insurance",
  "Real estate", "Logistics & transport", "Hospitality & travel", "Marketing & agencies", "Professional services", "Non-profit", "Other",
];
const HOST = API_URL.replace(/^https?:\/\//, "").replace(/\/.*$/, "");

type SlugState = { slug: string; ok: boolean; problem: string | null };
export type CreatedOrg = { id: string; name: string };

/** org.checkSlug answers { ok: false, problem } for a taken address — read it directly (rpc() would turn that into an error). */
async function checkSlug(slug: string): Promise<SlugState> {
  const r = await api<{ result: SlugState }>("/api/m/rpc", { method: "POST", body: JSON.stringify({ action: "org.checkSlug", args: [slug] }) });
  return r.result;
}

export function CreateOrgWizard({ onCancel, onCreated }: { onCancel: () => void; onCreated: (org: CreatedOrg) => Promise<void> | void }) {
  const c = useTheme();
  const { data: session } = authClient.useSession();
  const needsName = !hasFullName(session?.user.name);
  const [step, setStep] = useState<0 | 1>(0);
  const [myFirst, setMyFirst] = useState("");
  const [myLast, setMyLast] = useState("");
  const myName = joinName(myFirst, myLast);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugEdited, setSlugEdited] = useState(false);
  const [slugState, setSlugState] = useState<SlugState | null>(null);
  const [teamSize, setTeamSize] = useState<string | null>(null);
  const [industry, setIndustry] = useState<string | null>(null);
  const [template, setTemplate] = useState<OrgTemplate>("general");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // The address follows the name until it's edited; checked 350 ms after the last change (same as the website)
  const effectiveSlug = slugEdited ? slug : slugify(name);
  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    if (!effectiveSlug) return;
    timer.current = setTimeout(() => {
      void checkSlug(effectiveSlug)
        .then((r) => r.slug === effectiveSlug && setSlugState(r))
        .catch(() => setSlugState(null));
    }, 350);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [effectiveSlug]);
  const shownSlug = slugState && slugState.slug === effectiveSlug && effectiveSlug ? slugState : null;
  const step1ok = name.trim().length >= 2 && !!shownSlug?.ok && (!needsName || hasFullName(myName));

  const next = () => {
    if (needsName && !hasFullName(myName)) return setError(!myFirst.trim() ? "Enter your first name." : !myLast.trim() ? "Enter your last name." : fullNameProblem(myName));
    setError(null);
    setStep(1);
  };
  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ result: { ok: boolean; error?: string; id?: string; name?: string } }>("/api/m/rpc", {
        method: "POST",
        body: JSON.stringify({ action: "org.create", args: [{ name: name.trim(), slug: effectiveSlug, logo: null, template, teamSize, industry, myName: needsName ? myName : undefined }] }),
      });
      if (!r.result?.ok || !r.result.id) throw new Error(r.result?.error || "Couldn’t create the organisation — try again.");
      await onCreated({ id: r.result.id, name: r.result.name ?? name.trim() });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn’t create the organisation — try again.");
    } finally {
      setBusy(false);
    }
  };

  const label = (s: string, optional?: boolean) => (
    <T size={13} weight="600">{s}{optional ? <T size={13} tone="text2">{"  (optional)"}</T> : null}</T>
  );
  const pill = (text: string, on: boolean, onPress: () => void, a11y?: string) => (
    <Pressable key={text} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={a11y ?? text} onPress={onPress}
      style={({ pressed }) => ({ height: 36, paddingHorizontal: 14, borderRadius: 999, justifyContent: "center", backgroundColor: on ? c.tint : pressed ? c.hover : "transparent", borderWidth: on ? 0 : 1, borderColor: c.border })}>
      <Text style={{ color: on ? c.brandText : c.text2, fontSize: 14, fontWeight: "600" }}>{text}</Text>
    </Pressable>
  );

  return (
    <View style={{ gap: 14 }}>
      <T tone="text2" size={13}>Step {step + 1} of 2</T>
      {step === 0 ? (
        <>
          <T size={22} weight="700">Tell us about your organisation</T>
          <T tone="text2" size={13}>You can change all of this later in Settings.</T>
          {needsName ? (
            <View style={{ flexDirection: "row", gap: 10 }}>
              <View style={{ flex: 1, gap: 6 }}>
                {label("Your first name")}
                <Field value={myFirst} onChangeText={(v) => { setMyFirst(v); setError(null); }} placeholder="Amit" autoCapitalize="words" textContentType="givenName" autoComplete="name-given" maxLength={30} accessibilityLabel="Your first name" />
              </View>
              <View style={{ flex: 1, gap: 6 }}>
                {label("Last name")}
                <Field value={myLast} onChangeText={(v) => { setMyLast(v); setError(null); }} placeholder="Srivastav" autoCapitalize="words" textContentType="familyName" autoComplete="name-family" maxLength={30} accessibilityLabel="Last name" />
              </View>
            </View>
          ) : null}
          <View style={{ gap: 6 }}>
            {label("Organisation name")}
            <Field value={name} onChangeText={(v) => { setName(v); setError(null); }} placeholder="Acme Traders" maxLength={80} autoCapitalize="words" autoFocus={!needsName} accessibilityLabel="Organisation name" />
          </View>
          <View style={{ gap: 6 }}>
            {label(`Your ${APP_NAME} address`)}
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6, height: 48, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: c.border2, backgroundColor: c.well }}>
              <Icon name="link" size={15} color={c.muted} />
              <Text style={{ color: c.text2, fontSize: 14 }} numberOfLines={1}>{HOST}/</Text>
              <Field
                value={effectiveSlug}
                onChangeText={(v) => { setSlugEdited(true); setSlug(v.toLowerCase().replace(/[^a-z0-9-]/g, "")); }}
                maxLength={40}
                autoCapitalize="none"
                autoCorrect={false}
                accessibilityLabel={`Your ${APP_NAME} address`}
                style={{ flex: 1, minWidth: 0, height: 46, borderWidth: 0, backgroundColor: "transparent", paddingHorizontal: 0, fontWeight: "700" }}
              />
              {shownSlug?.ok ? (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 3, paddingHorizontal: 8, height: 22, borderRadius: 999, backgroundColor: c.successTint }}>
                  <Icon name="check" size={11} color={c.success} strokeWidth={3} />
                  <Text style={{ color: c.success, fontSize: 12, fontWeight: "700" }}>Available</Text>
                </View>
              ) : null}
            </View>
            {shownSlug && !shownSlug.ok ? <T tone="danger" size={12} accessibilityLiveRegion="polite">{shownSlug.problem}</T> : null}
          </View>
          <View style={{ gap: 8 }}>
            {label("Team size")}
            <View accessibilityRole="radiogroup" accessibilityLabel="Team size" style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {TEAM_SIZES.map((s) => pill(s, teamSize === s, () => setTeamSize(s)))}
            </View>
          </View>
          <View style={{ gap: 8 }}>
            {label("Industry", true)}
            <View accessibilityRole="radiogroup" accessibilityLabel="Industry" style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {INDUSTRIES.map((i) => pill(i, industry === i, () => setIndustry(industry === i ? null : i)))}
            </View>
          </View>
          {error ? <T tone="danger" accessibilityRole="alert">{error}</T> : null}
          <Button label="Continue" disabled={!step1ok} onPress={next} />
          <Button kind="secondary" label="Cancel" onPress={onCancel} />
        </>
      ) : (
        <>
          <T size={22} weight="700">Pick a starting template</T>
          <T tone="text2" size={13}>We’ll create these channels and projects. Delete or rename anything later.</T>
          <View accessibilityRole="radiogroup" accessibilityLabel="Template" style={{ gap: 10 }}>
            {(Object.keys(ORG_TEMPLATES) as OrgTemplate[]).map((k) => {
              const tpl = ORG_TEMPLATES[k];
              const on = template === k;
              const detail = k === "empty"
                ? tpl.description
                : `${tpl.channels.map((ch) => `#${ch}`).join(", ")}${tpl.projects.length ? ` · ${tpl.projects.length === 1 ? "Project" : "Projects"}: ${tpl.projects.join(", ")}` : ""}`;
              return (
                <Pressable key={k} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={`${tpl.label}. ${detail}`} onPress={() => setTemplate(k)}
                  style={({ pressed }) => ({ flexDirection: "row", gap: 12, padding: 14, borderRadius: 14, backgroundColor: on ? c.tint : pressed ? c.hover : c.surface, borderWidth: on ? 2 : 1, borderColor: on ? c.brand : c.border, borderStyle: k === "empty" && !on ? "dashed" : "solid" })}>
                  <View style={{ width: 36, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: on ? c.surface : c.hover }}>
                    <Icon name={TEMPLATE_ICON[k]} size={18} color={on ? c.brandText : c.text2} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                    <Text style={{ color: c.text, fontSize: 15, fontWeight: "700" }}>{tpl.label}</Text>
                    <Text style={{ color: c.text2, fontSize: 12, lineHeight: 17 }}>{detail}</Text>
                  </View>
                  {on ? <Icon name="circlecheck" size={20} color={c.brandText} strokeWidth={2} /> : null}
                </Pressable>
              );
            })}
          </View>
          {error ? <T tone="danger" accessibilityRole="alert">{error}</T> : null}
          <Button label={busy ? "Creating…" : "Create organisation"} busy={busy} onPress={() => void create()} />
          <Button kind="secondary" label="Back" disabled={busy} onPress={() => { setError(null); setStep(0); }} />
        </>
      )}
    </View>
  );
}

/** Make the new organisation the active one on this phone's session too (so the phone's cache keys follow it). */
export async function activateOrg(id: string) {
  await authClient.organization.setActive({ organizationId: id }).catch(() => {});
}
