import { useState } from "react";
import { View } from "react-native";
import { Icon } from "@/components/icon";
import { Btn } from "@/components/kit";
import { T } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { useT } from "@/lib/i18n";
import { rpc } from "@/lib/rpc";

type Summary = { ok: true; text: string } | { ok: false; reason?: string; message: string };

/**
 * Summaries already asked for while the app is open, per channel / thread and "version" (unread count + last message),
 * so going back to Home doesn't ask Claude again until there are new messages — like the website's per-tab cache.
 */
const cache = new Map<string, string>();

/**
 * "AI summary" on a Catch up channel or a followed thread (phone parity C1, 2026-12-09): tap to ask for a summary of
 * the unread messages, shown in place (design board "Mobile · Home": tint card with the AI summary pill).
 * Only shown when AI summaries are switched on and set up (`ai` from /api/m/home).
 */
export function CatchUpSummary({ conversationId, threadRootId, version, name }: { conversationId: string; threadRootId?: string; version: string; name: string }) {
  const c = useTheme();
  const t = useT();
  const key = `${conversationId}:${threadRootId ?? ""}:${version}`;
  const [res, setRes] = useState<{ ok: boolean; text: string } | null>(() => (cache.has(key) ? { ok: true, text: cache.get(key)! } : null));
  const [busy, setBusy] = useState(false);
  const ask = async () => {
    setBusy(true);
    try {
      const r = await rpc<Summary>("home.catchUp", conversationId, threadRootId);
      if (r.ok) cache.set(key, r.text);
      setRes(r.ok ? { ok: true, text: r.text } : { ok: false, text: r.message });
    } catch (e) {
      setRes({ ok: false, text: e instanceof Error ? e.message : t("common.tryAgain") });
    } finally {
      setBusy(false);
    }
  };
  if (!res)
    return (
      <View style={{ flexDirection: "row", marginTop: 8 }}>
        <Btn label={busy ? t("homeExtras.summarising") : t("homeExtras.aiSummary")} icon="star" height={32} size={13} busy={busy} onPress={() => void ask()} />
      </View>
    );
  return (
    <View accessible accessibilityLabel={res.ok ? `${t("homeExtras.aiSummaryOf", { name })}: ${res.text}` : res.text} accessibilityLiveRegion="polite"
      style={{ marginTop: 8, padding: 12, borderRadius: 14, backgroundColor: res.ok ? c.tint : c.warnTint }}>
      {res.ok ? (
        <View style={{ flexDirection: "row", alignSelf: "flex-start", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10, backgroundColor: c.surface, marginBottom: 6 }}>
          <Icon name="star" size={11} color={c.brandText} strokeWidth={2} />
          <T size={11} weight="700" tone="brandText" numberOfLines={1}>{t("homeExtras.aiSummaryCheck")}</T>
        </View>
      ) : null}
      <T size={14} style={{ lineHeight: 20, color: res.ok ? c.text : c.warning }}>{res.text}</T>
    </View>
  );
}
