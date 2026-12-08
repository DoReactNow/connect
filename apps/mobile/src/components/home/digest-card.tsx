import { useState } from "react";
import { Alert, Pressable, Switch, View } from "react-native";
import { Icon } from "@/components/icon";
import { T } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { useT } from "@/lib/i18n";
import { rpc } from "@/lib/rpc";

export type DigestPrefs = { dailyDigest: boolean; digestInApp: boolean; digestEmail: boolean };

/**
 * Home → Daily digest (phone parity C1, 2026-12-09; website DigestCard): switch + In app / Email chips. At least one
 * of In app / Email stays on. Saved straight away; put back if the server says no.
 */
export function DigestCard({ prefs, card }: { prefs: DigestPrefs; card: object }) {
  const c = useTheme();
  const t = useT();
  const [p, setP] = useState(prefs);
  const [busy, setBusy] = useState(false);
  // Changed on another device (Home reloaded with different values): follow the server
  const sig = `${prefs.dailyDigest}${prefs.digestInApp}${prefs.digestEmail}`;
  const [seen, setSeen] = useState(sig);
  if (seen !== sig) {
    setSeen(sig);
    setP(prefs);
  }
  const save = (patch: Partial<DigestPrefs>) => {
    const before = p;
    const next = { ...p, ...patch };
    if (!next.digestInApp && !next.digestEmail) return Alert.alert(t("homeExtras.digestKeepOne"));
    setP(next);
    setBusy(true);
    void rpc("home.digest", patch)
      .catch((e: unknown) => {
        setP(before);
        Alert.alert(t("homeExtras.couldntSaveDigest"), e instanceof Error ? e.message : t("common.tryAgain"));
      })
      .finally(() => setBusy(false));
  };
  const chip = (on: boolean, label: string, key: "digestInApp" | "digestEmail") => {
    const off = !p.dailyDigest || busy;
    return (
      <Pressable accessibilityRole="checkbox" accessibilityLabel={label} accessibilityState={{ checked: on, disabled: off }} disabled={off} onPress={() => save({ [key]: !on })} hitSlop={{ top: 6, bottom: 6 }}
        style={{ height: 32, paddingHorizontal: 12, borderRadius: 16, flexDirection: "row", alignItems: "center", gap: 6, opacity: !p.dailyDigest ? 0.5 : 1, backgroundColor: on ? c.tint : "transparent", borderWidth: on ? 0 : 1, borderColor: c.border }}>
        {on ? <Icon name="check" size={13} color={c.brandText} strokeWidth={2.4} /> : null}
        <T size={13} weight="600" style={{ color: on ? c.brandText : c.text2 }}>{label}</T>
      </Pressable>
    );
  };
  return (
    <View style={[card, { padding: 16 }]}>
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 12 }}>
        <View style={{ flex: 1 }}>
          <T size={17} weight="700">{t("homeExtras.dailyDigest")}</T>
          <T size={13} tone="text2" style={{ marginTop: 2 }}>{t("homeExtras.digestBody")}</T>
        </View>
        <Switch accessibilityLabel={t("homeExtras.dailyDigest")} value={p.dailyDigest} disabled={busy} trackColor={{ true: c.brand }} onValueChange={(v) => save({ dailyDigest: v })} />
      </View>
      <View style={{ flexDirection: "row", gap: 8, marginTop: 12 }}>
        {chip(p.digestInApp, t("homeExtras.inApp"), "digestInApp")}
        {chip(p.digestEmail, t("homeExtras.email"), "digestEmail")}
      </View>
    </View>
  );
}
