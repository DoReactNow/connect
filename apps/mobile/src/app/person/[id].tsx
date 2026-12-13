import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, Linking, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { Icon, type IconName } from "@/components/icon";
import { PersonTasks } from "@/components/insights/person-tasks";
import { Avatar, Pill } from "@/components/kit";
import { DetailSkeleton, Empty, Screen, T } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { setPhoto } from "@/lib/avatars";
import { fmtTime } from "@/lib/dates";
import { useT } from "@/lib/i18n";
import { usePeople, useCan, useMe } from "@/lib/me";
import { birthdayLabel, type PersonProfile } from "@/lib/profile";
import { presenceDetailLabel, useOoo, usePresence, usePresenceDetail } from "@/lib/realtime";
import { rpc } from "@/lib/rpc";
import { reportMenu } from "@/lib/report";
import { blockMenu } from "@/lib/block";
import { showSheet } from "@/lib/sheet";
import { useApi } from "@/lib/use-api";

const ROLE_KEYS = ["owner", "admin", "manager", "member", "guest"];

/**
 * Someone's profile (like Slack's / Zoho Cliq's phone profile): big photo with presence, name and pronouns, job title ·
 * department, status / out of office, office and local time, About, contact details (tap to open, long-press to copy),
 * Message / Call / Email buttons and the channels you share. Opened from chat avatars and names, the DM header,
 * mentions and Activity. Phone parity C7 (2026-12-09): their tasks you can see and "Create task for them" (not for
 * guests, nor for a deactivated or guest person — tasks can't be given to them).
 */
export default function PersonScreen() {
  const c = useTheme();
  const t = useT();
  const { id, name: nameParam } = useLocalSearchParams<{ id: string; name?: string }>();
  const { me, reload: reloadMe } = useMe();
  const can = useCan(); // Settings → Roles: "Use tasks" (2026-12-09)
  const people = usePeople();
  const presenceOf = usePresence();
  const detailOf = usePresenceDetail();
  const ooo = useOoo();
  const { data, error, reload } = useApi<PersonProfile>(id ? `/api/chat/people/${id}` : null);
  const [refreshing, setRefreshing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [opening, setOpening] = useState(false);
  const [, tick] = useState(0);
  useEffect(() => {
    const h = setInterval(() => tick((n) => n + 1), 30_000); // keep the local time fresh
    return () => clearInterval(h);
  }, []);
  useEffect(() => {
    if (data && id) setPhoto(id, data.image ?? null);
  }, [data, id]);

  const isMe = !!me && id === me.user.id;
  const isBlocked = !!id && !!me?.blocked?.includes(id);
  const person = people.list.find((p) => p.id === id);
  const name = (isMe ? me?.user.name : null) || person?.name || nameParam || t("common.someone");
  const roleName = (r: string) => (ROLE_KEYS.includes(r) ? t(`you.roles.${r as "owner"}`) : r);
  const detail = detailOf(id);
  const dot = presenceOf(id);
  const oooDate = id ? ooo[id] : undefined;
  const showTasks = !!id && !!me && can("use_tasks");

  const copy = (v: string) => {
    void Clipboard.setStringAsync(v);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };
  const open = (url: string) => void Linking.openURL(url).catch(() => Alert.alert(t("common.couldntDoThat"), url));
  const tel = (n: string) => `tel:${n.replace(/[^\d+]/g, "")}`;
  const message = async () => {
    if (!id || opening) return;
    setOpening(true);
    try {
      const r = await rpc<{ id: string }>("chat.openDirect", [id]);
      router.push({ pathname: "/chat/[id]", params: { id: r.id, title: name, other: id } });
    } catch (e) {
      Alert.alert(t("chats.couldntStart"), e instanceof Error ? e.message : t("common.tryAgain"));
    } finally {
      setOpening(false);
    }
  };
  const phones = data ? ([data.mobilePhone ? { label: t("profile.mobile"), v: data.mobilePhone } : null, data.workPhone ? { label: t("profile.workPhone"), v: data.workPhone } : null].filter(Boolean) as { label: string; v: string }[]) : [];
  const call = () => {
    if (phones.length === 1) open(tel(phones[0]!.v));
    else if (phones.length > 1) showSheet(t("profile.callWhich", { name }), phones.map((p) => ({ label: p.v, hint: p.label, icon: "phone" as const, onPress: () => open(tel(p.v)) })));
  };

  const header = <Stack.Screen options={{ headerShown: true, title: t("profile.title"), headerBackTitle: t("common.back") }} />;
  if (!data) {
    return (
      <Screen style={{ backgroundColor: c.well }}>
        {header}
        {error ? <Empty title={t("profile.couldntLoad")} body={error} action={{ label: t("common.tryAgain"), onPress: () => void reload() }} /> : <DetailSkeleton />}
      </Screen>
    );
  }

  const localTime = data.timezone && !isMe ? t("profile.localTime", { time: fmtTime(new Date(), data.timezone) }) : null;
  const subtitle = [data.title, data.department].filter(Boolean).join(" · ");
  const statusTone = detail === "online" ? "success" : detail === "away" ? "warning" : detail === "busy" || detail === "dnd" ? "danger" : "neutral";
  const contact: { icon: IconName; label: string; value: string; url?: string }[] = [
    ...(data.email ? [{ icon: "mail" as const, label: t("profile.email"), value: data.email, url: `mailto:${data.email}` }] : []),
    ...(data.mobilePhone ? [{ icon: "phone" as const, label: t("profile.mobile"), value: data.mobilePhone, url: tel(data.mobilePhone) }] : []),
    ...(data.workPhone ? [{ icon: "phone" as const, label: t("profile.workPhone"), value: data.workPhone, url: tel(data.workPhone) }] : []),
    ...(birthdayLabel(data.birthday) ? [{ icon: "calendar" as const, label: t("profile.birthday"), value: birthdayLabel(data.birthday)! }] : []),
  ];

  return (
    <Screen style={{ backgroundColor: c.well }}>
      {header}
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 48 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void reload().finally(() => setRefreshing(false)); }} />}>
        {/* Photo, name, title */}
        <View style={{ alignItems: "center", paddingTop: 24, paddingHorizontal: 24, paddingBottom: 16 }}>
          <Avatar id={id} name={name} size={112} image={data.image} presence={data.deactivated ? null : dot} ring={c.well} />
          <View style={{ flexDirection: "row", alignItems: "baseline", flexWrap: "wrap", justifyContent: "center", gap: 6, marginTop: 14 }}>
            <Text accessibilityRole="header" style={{ color: c.text, fontSize: 24, fontWeight: "800", textAlign: "center" }}>{name}</Text>
            {data.pronouns ? <T size={15} tone="text2">{data.pronouns}</T> : null}
            {isMe ? <T size={15} tone="muted">{t("profile.youTag")}</T> : null}
          </View>
          {subtitle ? <T size={15} tone="text2" style={{ marginTop: 4, textAlign: "center" }}>{subtitle}</T> : null}
          <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 6, marginTop: 10 }}>
            {data.deactivated ? <Pill label={t("profile.deactivated")} tone="danger" /> : detail ? <Pill label={presenceDetailLabel(detail) ?? ""} tone={statusTone} /> : null}
            {oooDate ? <Pill label={t("profile.ooo", { date: oooDate })} tone="warning" icon="calendar" /> : null}
            <Pill label={roleName(data.role)} />
          </View>
          {data.location || localTime ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 10 }}>
              <Icon name={data.location ? "building" : "clock"} size={15} color={c.text2} />
              <T size={14} tone="text2">{[data.location, localTime].filter(Boolean).join(" · ")}</T>
            </View>
          ) : null}
        </View>

        {/* Message / Call / Email (or Edit profile for yourself) */}
        <View style={{ flexDirection: "row", justifyContent: "center", gap: 12, paddingHorizontal: 16, marginBottom: 18 }}>
          {isMe ? (
            <Action icon="edit" label={t("profile.edit")} onPress={() => router.push("/edit-profile" as never)} wide />
          ) : (
            <>
              {!data.deactivated && !isBlocked ? <Action icon="chat" label={t("profile.message")} onPress={() => void message()} busy={opening} primary /> : null}
              {phones.length ? <Action icon="phone" label={t("profile.call")} onPress={call} /> : null}
              {data.email ? <Action icon="mail" label={t("profile.emailAction")} onPress={() => open(`mailto:${data.email}`)} /> : null}
            </>
          )}
        </View>

        {copied ? (
          <View accessibilityLiveRegion="polite" style={{ alignSelf: "center", flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14, height: 32, borderRadius: 16, backgroundColor: c.successTint, marginBottom: 12 }}>
            <Icon name="check" size={15} color={c.success} strokeWidth={2.2} />
            <T size={13} weight="600" tone="success">{t("profile.copied")}</T>
          </View>
        ) : null}

        {isBlocked ? <T size={14} tone="text2" style={{ textAlign: "center", paddingHorizontal: 24, marginBottom: 16 }}>{t("block.note")}</T> : null}

        {data.about ? (
          <Card title={t("profile.aboutHeading")}>
            <T size={15} style={{ paddingHorizontal: 16, paddingVertical: 12, lineHeight: 21 }} selectable>{data.about}</T>
          </Card>
        ) : null}

        {contact.length ? (
          <Card title={t("profile.contact")}>
            {contact.map((r, i) => (
              <Pressable key={r.label} accessibilityRole={r.url ? "link" : "text"} accessibilityLabel={`${r.label}, ${r.value}`} accessibilityHint={t("profile.copyHint")}
                onPress={r.url ? () => open(r.url!) : () => copy(r.value)} onLongPress={() => copy(r.value)} delayLongPress={350}
                style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 14, minHeight: 60, paddingHorizontal: 16, paddingVertical: 10, backgroundColor: pressed ? c.hover : "transparent", borderBottomWidth: i === contact.length - 1 ? 0 : 1, borderBottomColor: c.border })}>
                <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: c.tint, alignItems: "center", justifyContent: "center" }}>
                  <Icon name={r.icon} size={18} color={c.brandText} strokeWidth={2} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <T size={12} tone="text2">{r.label}</T>
                  <T size={16} tone={r.url ? "brandText" : "text"} numberOfLines={1}>{r.value}</T>
                </View>
                <Icon name="copy" size={16} color={c.muted} />
              </Pressable>
            ))}
          </Card>
        ) : null}

        {data.teams.length ? (
          <Card title={t("profile.teams")}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, padding: 14 }}>
              {data.teams.map((x) => <Pill key={x} label={x} icon="users" />)}
            </View>
          </Card>
        ) : null}

        {showTasks ? <PersonTasks userId={id} name={name} isMe={isMe} canCreate={!data.deactivated && data.role !== "guest"} /> : null}

        {data.sharedChannels.length ? (
          <Card title={t("profile.sharedChannels")}>
            {data.sharedChannels.map((ch, i) => (
              <Pressable key={ch.id} accessibilityRole="button" accessibilityLabel={`# ${ch.name ?? ""}`}
                onPress={() => router.push({ pathname: "/chat/[id]", params: { id: ch.id, title: `# ${ch.name ?? t("common.channel")}` } })}
                style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 50, paddingHorizontal: 16, backgroundColor: pressed ? c.hover : "transparent", borderBottomWidth: i === data.sharedChannels.length - 1 ? 0 : 1, borderBottomColor: c.border })}>
                <Icon name={ch.kind === "private" ? "lock" : "hash"} size={18} color={c.text2} />
                <T size={16} style={{ flex: 1 }} numberOfLines={1}>{ch.name ?? t("common.channel")}</T>
                <Icon name="right" size={16} color={c.muted} />
              </Pressable>
            ))}
          </Card>
        ) : null}

        {!isMe ? (
          <Pressable accessibilityRole="button" onPress={() => reportMenu({ userId: id, name })} hitSlop={8} style={{ alignSelf: "center", flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 12, paddingHorizontal: 16, marginTop: 4 }}>
            <Icon name="flag" size={15} color={c.muted} />
            <T size={14} tone="muted">{t("report.person", { name })}</T>
          </Pressable>
        ) : null}
        {!isMe && id ? (
          <Pressable accessibilityRole="button" onPress={() => blockMenu({ userId: id, name }, isBlocked, reloadMe)} hitSlop={4} style={{ alignSelf: "center", flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 12, paddingHorizontal: 16 }}>
            <Icon name="slash" size={15} color={c.danger} />
            <T size={14} weight="600" tone="danger">{isBlocked ? t("block.unblockName", { name }) : t("block.blockName", { name })}</T>
          </Pressable>
        ) : null}

        {!showTasks && !data.about && !contact.length && !data.teams.length && !data.sharedChannels.length ? <T tone="muted" style={{ textAlign: "center", padding: 16 }}>{t("profile.nothingShared")}</T> : null}
      </ScrollView>
    </Screen>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  const c = useTheme();
  return (
    <View style={{ marginBottom: 18 }}>
      <Text accessibilityRole="header" style={{ color: c.text2, fontSize: 12, fontWeight: "700", letterSpacing: 0.6, textTransform: "uppercase", paddingHorizontal: 32, paddingBottom: 6 }}>{title}</Text>
      <View style={{ marginHorizontal: 16, borderRadius: 16, overflow: "hidden", backgroundColor: c.surface, borderWidth: 1, borderColor: c.border }}>{children}</View>
    </View>
  );
}

/** Round icon + label under it (Message / Call / Email). */
function Action({ icon, label, onPress, primary, busy, wide }: { icon: IconName; label: string; onPress: () => void; primary?: boolean; busy?: boolean; wide?: boolean }) {
  const c = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ busy: !!busy }} disabled={busy} onPress={onPress}
      style={({ pressed }) => ({ flex: wide ? undefined : 1, maxWidth: wide ? undefined : 120, minWidth: wide ? 180 : undefined, height: 64, borderRadius: 16, alignItems: "center", justifyContent: "center", gap: 4, paddingHorizontal: 12, opacity: busy ? 0.6 : 1,
        backgroundColor: primary ? (pressed ? c.brandHover : c.brand) : pressed ? c.hover : c.surface, borderWidth: primary ? 0 : 1, borderColor: c.border })}>
      <Icon name={icon} size={20} color={primary ? c.onBrand : c.brandText} strokeWidth={2} />
      <Text style={{ color: primary ? c.onBrand : c.text, fontSize: 13, fontWeight: "700" }} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}
