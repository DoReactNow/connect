import { router } from "expo-router";
import { useState } from "react";
import { Alert, Pressable, View } from "react-native";
import { Icon } from "@/components/icon";
import { Avatar } from "@/components/kit";
import { T } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { fmtListWhen } from "@/lib/dates";
import { useT } from "@/lib/i18n";
import { ApiError } from "@/lib/api";
import { rpc } from "@/lib/rpc";
import { CatchUpSummary } from "./catch-up-summary";

export type FollowedThread = { rootId: string; conversationId: string; conversationName: string; body: string; newCount: number; authors: { id: string; name: string }[]; lastReplyAt: string; url: string };

/**
 * Home → Threads you follow (phone parity C1, 2026-12-09; website page.tsx "Threads you follow"): threads with new
 * replies — channel, snippet, who replied, "N new replies", Mark read, tap to open the thread. AI summary for
 * threads in channels when AI summaries are on. `card` / `head` are Home's card style and title row.
 */
export function FollowedThreads({ threads, ai, tz, card, head, onChanged }: { threads: FollowedThread[]; ai: boolean; tz: string; card: object; head: React.ReactNode; onChanged: () => void }) {
  const c = useTheme();
  const t = useT();
  // Marked read here: hidden straight away (the server catches up a moment later)
  const [gone, setGone] = useState<Set<string>>(new Set());
  const shown = threads.filter((th) => !gone.has(th.rootId));
  const where = (th: FollowedThread) => (th.conversationName === "direct message" ? t("home.actions.aDm") : th.conversationName);
  const markRead = (rootId: string) => {
    setGone((s) => new Set(s).add(rootId));
    void rpc("home.threadRead", rootId).then(onChanged, (e: unknown) => {
      setGone((s) => { const n = new Set(s); n.delete(rootId); return n; });
      if (e instanceof ApiError && e.status === 0) return; // no connection: it just comes back to the list
      Alert.alert(t("homeExtras.couldntMarkRead"), e instanceof Error ? e.message : t("common.tryAgain"));
    });
  };
  return (
    <View style={card}>
      {head}
      {shown.map((th, i) => {
        const text = th.body || t("homeExtras.attachment");
        const replies = t("homeExtras.newReplies", { count: th.newCount });
        return (
          <View key={th.rootId} style={{ paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderTopColor: c.border }}>
            <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
              <Pressable onPress={() => router.push({ pathname: "/thread/[id]", params: { id: th.rootId } })} accessibilityRole="button" accessibilityLabel={t("homeExtras.openThreadA11y", { where: where(th), text, replies })}
                style={{ flex: 1, minWidth: 0, flexDirection: "row", gap: 10 }}>
                <View style={{ paddingTop: 2 }}><Icon name="thread" size={18} color={c.text2} strokeWidth={2} /></View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <T size={13} tone="text2" numberOfLines={1}>{`${where(th)} · ${fmtListWhen(th.lastReplyAt, tz)}`}</T>
                  <T size={15} weight="600" numberOfLines={2} style={{ marginTop: 2 }}>{text}</T>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 8 }}>
                    <View style={{ flexDirection: "row" }}>
                      {th.authors.slice(0, 3).map((a, j) => <View key={a.id} style={{ marginLeft: j ? -6 : 0 }}><Avatar id={a.id} name={a.name} size={22} ring={c.surface} /></View>)}
                    </View>
                    <View style={{ borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2, backgroundColor: c.tint }}>
                      <T size={12} weight="700" tone="brandText">{replies}</T>
                    </View>
                  </View>
                </View>
              </Pressable>
              <Pressable onPress={() => markRead(th.rootId)} accessibilityRole="button" accessibilityLabel={t("homeExtras.markReadA11y", { where: where(th) })} hitSlop={10}>
                <T size={13} weight="700" tone="text2">{t("homeExtras.markRead")}</T>
              </Pressable>
            </View>
            {ai && th.conversationName.startsWith("#") ? (
              <View style={{ paddingLeft: 28 }}><CatchUpSummary conversationId={th.conversationId} threadRootId={th.rootId} version={`${th.newCount}:${th.lastReplyAt}`} name={th.conversationName} /></View>
            ) : null}
          </View>
        );
      })}
      {!shown.length ? <T tone="muted" style={{ textAlign: "center", paddingVertical: 20, paddingHorizontal: 16 }}>{t("homeExtras.noThreadReplies")}</T> : null}
      <View style={{ height: 6 }} />
    </View>
  );
}
