import type { ChatMessagePayload } from "@connect/shared";
import * as Haptics from "expo-haptics";
import { useEffect, useState } from "react";
import { Alert, Pressable, Text, View } from "react-native";
import { Icon } from "@/components/icon";
import { Avatar } from "@/components/kit";
import { useTheme } from "@/hooks/use-theme";
import { fmtDateTime } from "@/lib/dates";
import { useMe } from "@/lib/me";
import { rpc } from "@/lib/rpc";
import { useT } from "@/lib/i18n";

/** Poll results as they travel in the message (same as the website's PollData). */
type PollData = {
  id: string;
  question: string;
  options: { id: string; text: string; count: number; voters?: string[] }[];
  multiple: boolean;
  anonymous: boolean;
  closesAt: string | null;
  closedAt: string | null;
  createdBy: string | null;
  voters: number;
};

/**
 * Poll inside a chat (decision R2-2): tap an answer to vote, tap again to take it back (several answers when the poll
 * allows it). Bars, counts and %, who voted (unless anonymous), Close poll for its creator or an admin.
 */
export function PollCard({ m, me, name, own, onLongPress }: { m: ChatMessagePayload; me?: string; name: (id: string) => string; own: boolean; onLongPress?: () => void }) {
  const c = useTheme();
  const t = useT();
  const { me: meInfo } = useMe();
  const p = (m.data as { poll?: PollData } | null)?.poll;
  const [mineAnon, setMineAnon] = useState<string[] | null>(null);
  // My tap before the server answers; dropped as soon as new results arrive (their key changes)
  const [pendingVote, setOptimistic] = useState<{ key: string; ids: string[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [now] = useState(Date.now);
  useEffect(() => {
    if (!p?.anonymous) return;
    let live = true;
    void rpc<{ myVotes: string[] }>("chat.pollMine", p.id).then((r) => live && setMineAnon(r.myVotes)).catch(() => {});
    return () => {
      live = false;
    };
  }, [p?.id, p?.anonymous, p?.voters]);
  if (!p) return <Text style={{ color: c.muted, fontStyle: "italic", fontSize: 14 }}>{t("chat.pollGone")}</Text>;
  const key = `${p.voters}:${p.options.map((o) => o.count).join(",")}`;
  const optimistic = pendingVote?.key === key ? pendingVote.ids : null;
  const closed = Boolean(p.closedAt) || Boolean(p.closesAt && new Date(p.closesAt).getTime() <= now);
  const server = p.anonymous ? (mineAnon ?? []) : p.options.filter((o) => !!me && o.voters?.includes(me)).map((o) => o.id);
  const mine = optimistic ?? server;
  const countOf = (o: PollData["options"][number]) => Math.max(0, o.count - (server.includes(o.id) ? 1 : 0) + (mine.includes(o.id) ? 1 : 0));
  const total = p.options.reduce((n, o) => n + countOf(o), 0);
  const isAdmin = ["owner", "admin"].includes(meInfo?.role ?? "");
  const canClose = !closed && (p.createdBy === me || isAdmin);
  const vote = (id: string) => {
    if (closed || busy) return;
    void Haptics.selectionAsync();
    const next = p.multiple ? (mine.includes(id) ? mine.filter((x) => x !== id) : [...mine, id]) : mine.includes(id) ? [] : [id];
    setOptimistic({ key, ids: next });
    setBusy(true);
    rpc<{ myVotes: string[] }>("chat.pollVote", p.id, next)
      .then((r) => p.anonymous && setMineAnon(r.myVotes))
      .catch((e: unknown) => {
        setOptimistic(null);
        Alert.alert(t("chat.voteNotSaved"), e instanceof Error ? e.message : t("common.tryAgain"));
      })
      .finally(() => setBusy(false));
  };
  const close = () =>
    Alert.alert(t("chat.closePollAsk"), t("chat.closePollBody"), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("chat.closePoll"), onPress: () => void rpc("chat.pollClose", p.id).catch((e: unknown) => Alert.alert(t("chat.couldntClose"), e instanceof Error ? e.message : t("common.tryAgain"))) },
    ]);
  return (
    <View style={{ alignSelf: own ? "flex-end" : "flex-start", width: 300, maxWidth: "100%", borderRadius: 14, borderWidth: 1, borderColor: c.border, backgroundColor: c.raised, padding: 12, gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <Icon name="list" size={13} color={c.text2} />
        <Text style={{ fontSize: 11, fontWeight: "700", letterSpacing: 0.5, color: c.text2, flexShrink: 1 }} numberOfLines={1}>{t("chat.pollTag")}{p.anonymous ? t("chat.anonymousTag") : ""}{p.multiple ? t("chat.severalTag") : ""}</Text>
      </View>
      <Text style={{ fontSize: 16, fontWeight: "700", color: c.text, lineHeight: 21 }}>{p.question}</Text>
      {p.options.map((o) => {
        const on = mine.includes(o.id);
        const count = countOf(o);
        const pct = total ? Math.round((count / total) * 100) : 0;
        return (
          <Pressable
            key={o.id}
            accessibilityRole={p.multiple ? "checkbox" : "radio"}
            accessibilityState={{ checked: on, disabled: closed }}
            accessibilityLabel={t("chat.voteA11y", { text: o.text, count, pct })}
            onPress={() => vote(o.id)}
            onLongPress={onLongPress}
            delayLongPress={300}
            disabled={closed}
            style={({ pressed }) => ({ minHeight: 42, borderRadius: 10, borderWidth: on ? 1.5 : 1, borderColor: on ? c.brand : c.border, overflow: "hidden", justifyContent: "center", opacity: pressed ? 0.85 : 1 })}
          >
            <View style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: `${pct}%`, backgroundColor: on ? c.tint : c.well }} />
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 10, paddingVertical: 8 }}>
              <View style={{ width: 18, height: 18, borderRadius: p.multiple ? 5 : 9, alignItems: "center", justifyContent: "center", backgroundColor: on ? c.brand : "transparent", borderWidth: on ? 0 : 1.5, borderColor: c.border2 }}>
                {on ? <Icon name="check" size={12} color={c.onBrand} strokeWidth={3} /> : null}
              </View>
              <Text style={{ flex: 1, fontSize: 14, fontWeight: "600", color: c.text }}>{o.text}</Text>
              {!p.anonymous && o.voters?.length ? (
                <View style={{ flexDirection: "row" }}>
                  {o.voters.slice(0, 3).map((u, i) => (
                    <View key={u} style={{ marginLeft: i ? -6 : 0 }}><Avatar id={u} name={name(u)} size={20} ring={c.raised} /></View>
                  ))}
                </View>
              ) : null}
              <Text style={{ fontSize: 12, color: c.text2, minWidth: 54, textAlign: "right" }}>{count} · {pct}%</Text>
            </View>
          </Pressable>
        );
      })}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <Text style={{ flex: 1, fontSize: 12, color: c.muted }}>
          {t("chat.voted", { count: p.voters })}
          {closed ? <Text style={{ fontWeight: "700", color: c.text2 }}>{t("chat.closed")}</Text> : p.closesAt ? t("chat.closes", { when: fmtDateTime(p.closesAt, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) }) : p.multiple ? t("chat.pickOneOrMore") : t("chat.pickOne")}
        </Text>
        {canClose ? (
          <Pressable accessibilityRole="button" onPress={close} hitSlop={8}>
            <Text style={{ fontSize: 13, fontWeight: "700", color: c.brandText }}>{t("chat.closePoll")}</Text>

          </Pressable>
        ) : null}
      </View>
    </View>
  );
}
