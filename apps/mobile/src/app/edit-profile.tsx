import { TIMEZONES, tzLabel } from "@connect/shared";
import { Stack, router, usePreventRemove, useNavigation } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type ScrollViewInstance, type TextInputProps } from "react-native";
import { Icon } from "@/components/icon";
import { KeyboardLift } from "@/components/keyboard-lift";
import { Avatar } from "@/components/kit";
import { SheetFrame } from "@/components/sheet-frame";
import { DetailSkeleton, Empty, Screen, T } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { api } from "@/lib/api";
import { setPhoto } from "@/lib/avatars";
import { fmtDate } from "@/lib/dates";
import { useT } from "@/lib/i18n";
import { useMe } from "@/lib/me";
import { birthdayLabel, pickProfilePhoto, removeProfilePhoto, saveProfile, VISIBILITIES, type MyProfile, type Visibility } from "@/lib/profile";
import { rpc } from "@/lib/rpc";
import { showSheet } from "@/lib/sheet";

const ABOUT_MAX = 300;
/** The fields this screen edits (name goes to "me.name", the rest to POST /api/me/profile). */
type Draft = {
  name: string;
  title: string;
  department: string;
  locationId: string | null;
  pronouns: string;
  about: string;
  emailVisibility: Visibility;
  workPhone: string;
  workPhoneVisibility: Visibility;
  mobilePhone: string;
  mobilePhoneVisibility: Visibility;
  birthday: string | null;
  birthdayVisibility: Visibility;
};
const toDraft = (p: MyProfile): Draft => ({
  name: p.name ?? "",
  title: p.title ?? "",
  department: p.department ?? "",
  locationId: p.locationId ?? null,
  pronouns: p.pronouns ?? "",
  about: p.about ?? "",
  emailVisibility: p.emailVisibility ?? "everyone",
  workPhone: p.workPhone ?? "",
  workPhoneVisibility: p.workPhoneVisibility ?? "everyone",
  mobilePhone: p.mobilePhone ?? "",
  mobilePhoneVisibility: p.mobilePhoneVisibility ?? "everyone",
  birthday: p.birthday ?? null,
  birthdayVisibility: p.birthdayVisibility ?? "everyone",
});
const TEXT_KEYS = ["title", "department", "pronouns", "about", "workPhone", "mobilePhone"] as const;
const pad = (n: number) => String(n).padStart(2, "0");
const DAYS_IN = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/**
 * You → Edit profile (like Slack's / Zoho Cliq's phone profile): photo, name, job title, department, office, pronouns,
 * about, and the contact details with "Who can see" for each. Save (top right) sends only what changed.
 */
export default function EditProfile() {
  const c = useTheme();
  const t = useT();
  const { me, reload } = useMe();
  const navigation = useNavigation();
  const [profile, setProfile] = useState<MyProfile | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [orig, setOrig] = useState<Draft | null>(null);
  const [d, setD] = useState<Draft | null>(null);
  const [image, setImage] = useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nameError, setNameError] = useState(false);
  const [birthdayOpen, setBirthdayOpen] = useState(false);
  const [done, setDone] = useState(false); // saved: leave without the "Discard changes?" question
  const scroll = useRef<ScrollViewInstance>(null);

  useEffect(() => {
    let live = true;
    api<MyProfile>("/api/me/profile")
      .then((p) => {
        if (!live) return;
        setProfile(p);
        setOrig(toDraft(p));
        setD(toDraft(p));
        setImage(p.image ?? null);
      })
      .catch((e: unknown) => live && setLoadError(e instanceof Error ? e.message : t("common.tryAgain")));
    return () => {
      live = false;
    };
  }, [attempt, t]);

  useEffect(() => {
    if (done) router.back();
  }, [done]);

  const changes = useMemo(() => {
    if (!d || !orig) return {} as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(d) as (keyof Draft)[]) {
      if (k === "name") continue;
      const a = d[k];
      const b = orig[k];
      const norm = (v: unknown) => (typeof v === "string" ? v.trim() : v);
      if (norm(a) !== norm(b)) out[k] = (TEXT_KEYS as readonly string[]).includes(k) ? (String(a).trim() || null) : a;
    }
    return out;
  }, [d, orig]);
  const nameChanged = !!d && !!orig && d.name.trim() !== orig.name.trim();
  const dirty = nameChanged || Object.keys(changes).length > 0;

  // Back with unsaved changes → ask first (not after Save)
  usePreventRemove(dirty && !done, ({ data }) => {
    Alert.alert(t("profile.discardTitle"), t("profile.discardBody"), [
      { text: t("profile.keepEditing"), style: "cancel" },
      { text: t("profile.discard"), style: "destructive", onPress: () => navigation.dispatch(data.action) },
    ]);
  });

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => {
    setD((x) => (x ? { ...x, [k]: v } : x));
    setError(null);
    if (k === "name") setNameError(false);
  };

  const save = async () => {
    if (!d || saving) return;
    if (!d.name.trim()) {
      setNameError(true);
      scroll.current?.scrollTo({ y: 0, animated: true });
      return;
    }
    setSaving(true);
    setError(null);
    try {
      if (nameChanged) await rpc("me.name", { name: d.name.trim() });
      if (Object.keys(changes).length) await saveProfile(changes);
      void reload();
      setDone(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("common.tryAgain"));
      scroll.current?.scrollTo({ y: 0, animated: true });
      setSaving(false);
    }
  };

  const photoDone = (img: string | null) => {
    setImage(img);
    if (me) setPhoto(me.user.id, img);
    void reload();
  };
  const runPhoto = (fn: () => Promise<void>, failTitle: string) => {
    setPhotoBusy(true);
    void fn()
      .catch((e: unknown) => Alert.alert(failTitle, e instanceof Error ? e.message : t("common.tryAgain")))
      .finally(() => setPhotoBusy(false));
  };
  const photoSheet = () =>
    showSheet(image ? t("profile.changePhoto") : t("profile.addPhoto"), [
      { label: t("profile.takePhoto"), icon: "camera", onPress: () => runPhoto(async () => { const img = await pickProfilePhoto("camera"); if (img) photoDone(img); }, t("profile.couldntUpload")) },
      { label: t("profile.choosePhoto"), icon: "image", onPress: () => runPhoto(async () => { const img = await pickProfilePhoto("library"); if (img) photoDone(img); }, t("profile.couldntUpload")) },
      ...(image ? [{ label: t("profile.removePhoto"), icon: "x" as const, destructive: true, onPress: () => runPhoto(async () => { await removeProfilePhoto(); photoDone(null); }, t("profile.couldntRemove")) }] : []),
    ], { subtitle: t("profile.photoSubtitle") });

  const visLabel = (v: Visibility) => (v === "everyone" ? t("profile.vis.everyone", { org: me?.org.name ?? "" }) : t(`profile.vis.${v}`));
  const visSheet = (field: string, key: "emailVisibility" | "workPhoneVisibility" | "mobilePhoneVisibility" | "birthdayVisibility") =>
    d &&
    showSheet(t("profile.whoCanSeeTitle", { field: field.toLowerCase() }), VISIBILITIES.map((v) => ({
      label: visLabel(v),
      icon: v === "everyone" ? ("users" as const) : v === "admins" ? ("shield" as const) : ("lock" as const),
      checked: d[key] === v,
      onPress: () => set(key, v),
    })));
  const officeSheet = () =>
    profile &&
    d &&
    showSheet(t("profile.office"), [
      ...profile.locations.map((l) => ({ label: l.name, icon: "building" as const, checked: d.locationId === l.id, onPress: () => set("locationId", l.id) })),
      { label: t("profile.officeNone"), icon: "x" as const, checked: !d.locationId, onPress: () => set("locationId", null) },
    ]);
  const tzSheet = () =>
    me &&
    showSheet(t("settings.timeZone"), TIMEZONES.map((z) => ({
      label: z.label,
      checked: z.id === me.timezone,
      onPress: () => void rpc("me.personal", { timezone: z.id }).then(() => reload()).catch((e: unknown) => Alert.alert(t("common.couldntSave"), e instanceof Error ? e.message : t("common.tryAgain"))),
    })), { subtitle: t("settings.timeZoneHint") });

  const header = (
    <Stack.Screen
      options={{
        headerShown: true,
        title: t("profile.edit"),
        headerBackTitle: t("tabs.you"),
        headerRight: () =>
          saving ? (
            <ActivityIndicator color={c.brandText} />
          ) : (
            <Pressable accessibilityRole="button" accessibilityLabel={t("common.save")} accessibilityState={{ disabled: !dirty }} disabled={!dirty} hitSlop={10} onPress={() => void save()}>
              <Text style={{ color: dirty ? c.brandText : c.muted, fontSize: 17, fontWeight: "700" }}>{t("common.save")}</Text>
            </Pressable>
          ),
      }}
    />
  );

  if (!d || !profile) {
    return (
      <Screen style={{ backgroundColor: c.well }}>
        {header}
        {loadError ? <Empty title={t("common.couldntLoad")} body={loadError} action={{ label: t("common.tryAgain"), onPress: () => { setLoadError(null); setAttempt((n) => n + 1); } }} /> : <DetailSkeleton />}
      </Screen>
    );
  }

  const deptQ = d.department.trim().toLowerCase();
  const deptSuggestions = profile.departments.filter((x) => x.toLowerCase() !== deptQ && (!deptQ || x.toLowerCase().includes(deptQ))).slice(0, 8);
  const officeName = profile.locations.find((l) => l.id === d.locationId)?.name ?? null;

  return (
    <Screen style={{ backgroundColor: c.well }}>
      {header}
      <KeyboardLift iosOffset={100}>
        <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" contentContainerStyle={{ paddingBottom: 48 }}>
          {/* Photo */}
          <View style={{ alignItems: "center", paddingTop: 24, paddingBottom: 12 }}>
            <Pressable accessibilityRole="button" accessibilityLabel={t("profile.photoA11y")} onPress={photoSheet} disabled={photoBusy}>
              <Avatar id={me?.user.id} name={d.name || profile.email} size={104} image={image} />
              <View style={{ position: "absolute", right: 0, bottom: 0, width: 34, height: 34, borderRadius: 17, backgroundColor: c.brand, borderWidth: 3, borderColor: c.well, alignItems: "center", justifyContent: "center" }}>
                <Icon name="camera" size={16} color={c.onBrand} strokeWidth={2} />
              </View>
              {photoBusy ? (
                <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, borderRadius: 52, backgroundColor: "rgba(0,0,0,0.35)", alignItems: "center", justifyContent: "center" }}>
                  <ActivityIndicator color="#fff" />
                </View>
              ) : null}
            </Pressable>
            <Pressable accessibilityRole="button" onPress={photoSheet} hitSlop={8} style={{ marginTop: 10 }}>
              <T weight="600" tone="brandText">{image ? t("profile.changePhoto") : t("profile.addPhoto")}</T>
            </Pressable>
          </View>

          {error ? (
            <View accessibilityLiveRegion="polite" style={{ flexDirection: "row", gap: 10, alignItems: "flex-start", marginHorizontal: 16, marginBottom: 12, padding: 12, borderRadius: 12, backgroundColor: c.dangerTint }}>
              <Icon name="alert" size={18} color={c.danger} strokeWidth={2} />
              <T size={14} tone="danger" style={{ flex: 1 }}>{error}</T>
            </View>
          ) : null}

          <Section title={t("profile.basics")}>
            <Field label={t("profile.fullName")} value={d.name} onChangeText={(v) => set("name", v)} placeholder={t("profile.namePlaceholder")} autoCapitalize="words" textContentType="name" autoComplete="name" maxLength={80} error={nameError ? t("profile.nameRequired") : undefined} />
            <Field label={t("profile.pronouns")} value={d.pronouns} onChangeText={(v) => set("pronouns", v)} placeholder={t("profile.pronounsPlaceholder")} autoCapitalize="none" maxLength={40} />
            <Field label={t("profile.aboutMe")} value={d.about} onChangeText={(v) => set("about", v.slice(0, ABOUT_MAX))} placeholder={t("profile.aboutPlaceholder")} multiline maxLength={ABOUT_MAX}
              counter={t("profile.counter", { n: d.about.length, max: ABOUT_MAX })} last />
          </Section>

          <Section title={t("profile.work")}>
            <Field label={t("profile.jobTitle")} value={d.title} onChangeText={(v) => set("title", v)} placeholder={t("profile.jobTitlePlaceholder")} autoCapitalize="sentences" textContentType="jobTitle" maxLength={80} />
            <Field label={t("profile.department")} value={d.department} onChangeText={(v) => set("department", v)} placeholder={t("profile.departmentPlaceholder")} autoCapitalize="words" maxLength={60}
              last={!profile.locations.length && !me}
              extra={deptSuggestions.length ? (
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
                  {deptSuggestions.map((x) => (
                    <Pressable key={x} accessibilityRole="button" accessibilityLabel={x} onPress={() => set("department", x)}
                      style={({ pressed }) => ({ height: 30, paddingHorizontal: 12, borderRadius: 15, justifyContent: "center", backgroundColor: pressed ? c.border : c.tint })}>
                      <Text style={{ color: c.brandText, fontSize: 13, fontWeight: "600" }}>{x}</Text>
                    </Pressable>
                  ))}
                </View>
              ) : null} />
            {profile.locations.length ? <PickRow label={t("profile.office")} value={officeName ?? t("profile.notSet")} muted={!officeName} onPress={officeSheet} /> : null}
            {me ? <PickRow label={t("settings.timeZone")} value={tzLabel(me.timezone)} onPress={tzSheet} last /> : null}
          </Section>

          <Section title={t("profile.contact")}>
            <View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: c.border }}>
              <T size={12} weight="600" tone="text2">{t("profile.email")}</T>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 4 }}>
                <T size={16} tone="text2" style={{ flex: 1 }} numberOfLines={1} selectable>{profile.email}</T>
                <Icon name="lock" size={15} color={c.muted} />
              </View>
              <T size={12} tone="muted" style={{ marginTop: 4 }}>{t("profile.emailHint")}</T>
            </View>
            <VisRow label={t("profile.whoCanSee")} value={visLabel(d.emailVisibility)} onPress={() => visSheet(t("profile.email"), "emailVisibility")} />
            <Field label={t("profile.workPhone")} value={d.workPhone} onChangeText={(v) => set("workPhone", v)} placeholder={t("profile.phonePlaceholder")} keyboardType="phone-pad" textContentType="telephoneNumber" autoComplete="tel" maxLength={30} />
            <VisRow label={t("profile.whoCanSee")} value={visLabel(d.workPhoneVisibility)} onPress={() => visSheet(t("profile.workPhone"), "workPhoneVisibility")} />
            <Field label={t("profile.mobile")} value={d.mobilePhone} onChangeText={(v) => set("mobilePhone", v)} placeholder={t("profile.phonePlaceholder")} keyboardType="phone-pad" textContentType="telephoneNumber" autoComplete="tel" maxLength={30} />
            <VisRow label={t("profile.whoCanSee")} value={visLabel(d.mobilePhoneVisibility)} onPress={() => visSheet(t("profile.mobile"), "mobilePhoneVisibility")} last />
          </Section>

          <Section title={t("profile.personal")}>
            <PickRow label={t("profile.birthday")} value={birthdayLabel(d.birthday) ?? t("profile.notSet")} muted={!d.birthday} hint={t("profile.birthdayHint")} onPress={() => setBirthdayOpen(true)} />
            <VisRow label={t("profile.whoCanSee")} value={visLabel(d.birthdayVisibility)} onPress={() => visSheet(t("profile.birthday"), "birthdayVisibility")} last />
          </Section>
        </ScrollView>
      </KeyboardLift>

      {birthdayOpen ? (
        <View style={StyleSheet.absoluteFill}>
          <BirthdayPicker value={d.birthday} onClose={() => setBirthdayOpen(false)} onPick={(v) => { set("birthday", v); setBirthdayOpen(false); }} />
        </View>
      ) : null}
    </Screen>
  );
}

/** Grouped card with a small heading above it (iOS settings style). */
function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const c = useTheme();
  return (
    <View style={{ marginBottom: 18 }}>
      <Text accessibilityRole="header" style={{ color: c.text2, fontSize: 12, fontWeight: "700", letterSpacing: 0.6, textTransform: "uppercase", paddingHorizontal: 32, paddingBottom: 6 }}>{title}</Text>
      <View style={{ marginHorizontal: 16, borderRadius: 16, overflow: "hidden", backgroundColor: c.surface, borderWidth: 1, borderColor: c.border }}>{children}</View>
    </View>
  );
}

/** Label on top, text box under it (Slack's edit profile). */
function Field({ label, error, counter, extra, last, multiline, ...p }: TextInputProps & { label: string; error?: string; counter?: string; extra?: React.ReactNode; last?: boolean }) {
  const c = useTheme();
  return (
    <View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 10, borderBottomWidth: last ? 0 : 1, borderBottomColor: c.border }}>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <T size={12} weight="600" tone={error ? "danger" : "text2"} style={{ flex: 1 }}>{label}</T>
        {counter ? <T size={12} tone="muted">{counter}</T> : null}
      </View>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={c.muted}
        multiline={multiline}
        textAlignVertical={multiline ? "top" : "center"}
        {...p}
        style={{ color: c.text, fontSize: 16, paddingVertical: 6, paddingHorizontal: 0, minHeight: multiline ? 72 : 36 }}
      />
      {error ? <T size={12} tone="danger">{error}</T> : null}
      {extra}
    </View>
  );
}

/** Tappable row: label + value + chevron (Office, Time zone, Birthday). */
function PickRow({ label, value, onPress, muted, hint, last }: { label: string; value: string; onPress: () => void; muted?: boolean; hint?: string; last?: boolean }) {
  const c = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${label}, ${value}`} onPress={onPress}
      style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 56, paddingHorizontal: 16, paddingVertical: 10, backgroundColor: pressed ? c.hover : "transparent", borderBottomWidth: last ? 0 : 1, borderBottomColor: c.border })}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T size={12} weight="600" tone="text2">{label}</T>
        <T size={16} tone={muted ? "muted" : "text"} numberOfLines={1} style={{ marginTop: 3 }}>{value}</T>
        {hint ? <T size={12} tone="muted" style={{ marginTop: 2 }}>{hint}</T> : null}
      </View>
      <Icon name="right" size={17} color={c.muted} />
    </Pressable>
  );
}

/** "Who can see · Everyone in JD Fusion" under a contact field. */
function VisRow({ label, value, onPress, last }: { label: string; value: string; onPress: () => void; last?: boolean }) {
  const c = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${value}`} onPress={onPress}
      style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44, paddingHorizontal: 16, backgroundColor: pressed ? c.hover : c.raised, borderBottomWidth: last ? 0 : 1, borderBottomColor: c.border })}>
      <Icon name="lock" size={14} color={c.muted} />
      <T size={13} tone="text2">{label}</T>
      <T size={13} weight="600" tone="brandText" style={{ flex: 1, textAlign: "right" }} numberOfLines={1}>{value}</T>
      <Icon name="down" size={14} color={c.brandText} strokeWidth={2} />
    </Pressable>
  );
}

/** Day and month only (never the year): month chips, then a grid of days. */
function BirthdayPicker({ value, onPick, onClose }: { value: string | null; onPick: (v: string | null) => void; onClose: () => void }) {
  const c = useTheme();
  const t = useT();
  const m0 = /^(\d{2})-(\d{2})$/.exec(value ?? "");
  const [month, setMonth] = useState(m0 ? Number(m0[1]) : new Date().getMonth() + 1);
  const [day, setDay] = useState<number | null>(m0 ? Number(m0[2]) : null);
  const days = DAYS_IN[month - 1]!;
  const monthName = (m: number) => fmtDate(new Date(2000, m - 1, 1, 12), { month: "short" });
  const cell = (key: string | number, text: string, on: boolean, onPress: () => void, style: object) => (
    <Pressable key={key} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={text} onPress={onPress}
      style={({ pressed }) => ({ height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: on ? c.brand : pressed ? c.hover : c.surface, borderWidth: 1, borderColor: on ? c.brand : c.border, ...style })}>
      <Text style={{ color: on ? c.onBrand : c.text, fontSize: 14, fontWeight: "600" }}>{text}</Text>
    </Pressable>
  );
  return (
    <SheetFrame title={t("profile.birthday")} subtitle={t("profile.birthdayHint")} onClose={onClose}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 8 }}>
        <T size={12} weight="600" tone="text2" style={{ marginBottom: 6 }}>{t("profile.month")}</T>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => cell(`m${m}`, monthName(m), m === month, () => { setMonth(m); if (day && day > DAYS_IN[m - 1]!) setDay(null); }, { width: "23.5%" }))}
        </View>
        <T size={12} weight="600" tone="text2" style={{ marginTop: 14, marginBottom: 6 }}>{t("profile.day")}</T>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {Array.from({ length: days }, (_, i) => i + 1).map((n) => cell(`d${n}`, String(n), n === day, () => setDay(n), { width: "12.6%" }))}
        </View>
        <View style={{ flexDirection: "row", gap: 10, marginTop: 16 }}>
          {value ? (
            <Pressable accessibilityRole="button" onPress={() => onPick(null)} style={({ pressed }) => ({ flex: 1, height: 46, borderRadius: 12, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: c.border2, backgroundColor: pressed ? c.hover : c.surface })}>
              <Text style={{ color: c.danger, fontWeight: "700", fontSize: 15 }}>{t("profile.clearBirthday")}</Text>
            </Pressable>
          ) : null}
          <Pressable accessibilityRole="button" disabled={!day} onPress={() => day && onPick(`${pad(month)}-${pad(day)}`)}
            style={({ pressed }) => ({ flex: 1, height: 46, borderRadius: 12, alignItems: "center", justifyContent: "center", opacity: day ? 1 : 0.5, backgroundColor: pressed ? c.brandHover : c.brand })}>
            <Text style={{ color: c.onBrand, fontWeight: "700", fontSize: 15 }}>{t("common.done")}</Text>
          </Pressable>
        </View>
      </ScrollView>
    </SheetFrame>
  );
}
