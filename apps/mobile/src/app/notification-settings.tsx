import { Stack } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, Linking, Platform, ScrollView, Switch, View } from "react-native";
import { Btn } from "@/components/kit";
import { Card, Screen, T } from "@/components/ui";
import { useTheme } from "@/hooks/use-theme";
import { useMe, type Alerts } from "@/lib/me";
import { registerForPush, type PushHealth } from "@/lib/push";
import { rpc } from "@/lib/rpc";

/** You → Notifications: whether this phone gets push, and which chat / task alerts to send (same settings as the website). */
export default function NotificationSettings() {
  const c = useTheme();
  const { me, reload } = useMe();
  const [health, setHealth] = useState<PushHealth | null>(null);
  useEffect(() => {
    void registerForPush().then(setHealth);
  }, []);
  if (!me) return <Screen />;
  const setAlert = (k: keyof Alerts, v: boolean) => {
    const a = { ...me.alerts, [k]: v };
    const task = k.startsWith("task");
    void (task ? rpc("me.taskAlerts", { taskAssigned: a.taskAssigned, taskDueSoon: a.taskDueSoon, taskOverdue: a.taskOverdue, taskComments: a.taskComments, taskReview: a.taskReview }) : rpc("me.chatAlerts", { ...a, keywords: a.keywords.join(", "), dndDays: a.dndDays }))
      .then(() => reload())
      .catch((e: unknown) => Alert.alert("Couldn't save", e instanceof Error ? e.message : "Try again"));
  };
  const sw = (label: string, k: keyof Alerts, hint?: string, last?: boolean) => (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 52, paddingVertical: 6, borderBottomWidth: last ? 0 : 1, borderBottomColor: c.border }}>
      <View style={{ flex: 1 }}>
        <T size={16}>{label}</T>
        {hint ? <T tone="text2" size={12}>{hint}</T> : null}
      </View>
      <Switch accessibilityLabel={label} value={Boolean(me.alerts[k])} onValueChange={(v) => setAlert(k, v)} trackColor={{ true: c.brand }} />
    </View>
  );
  return (
    <Screen>
      <Stack.Screen options={{ headerShown: true, title: "Notifications", headerBackTitle: "You" }} />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 48 }}>
        <Card style={{ gap: 10 }}>
          <T size={16} weight="700">This phone</T>
          {health && <T tone={health.registered ? "success" : "danger"} size={14}>{health.registered ? "✓ This phone gets push notifications" : `Not receiving push: ${health.reason ?? health.permission}`}</T>}
          {health && !health.registered && health.permission !== "granted" && <Btn label="Open Settings" onPress={() => void Linking.openSettings()} />}
          {Platform.OS === "android" && (
            <>
              <T tone="text2" size={13}>Xiaomi, Oppo, Vivo, Realme: allow Connect to run in the background, or lead alerts can arrive late. Settings → Apps → Connect → Battery → No restrictions / Allow background activity.</T>
              <Btn label="Open app settings" onPress={() => void Linking.openSettings()} />
            </>
          )}
        </Card>
        <Card style={{ paddingVertical: 4 }}>
          <T size={13} weight="700" tone="text2" style={{ paddingTop: 10, letterSpacing: 0.5 }}>CHAT</T>
          {sw("Direct messages", "dms")}
          {sw("Mentions", "mentions", "@you, @here, @channel")}
          {sw("Thread replies", "threadReplies", undefined, true)}
        </Card>
        <Card style={{ paddingVertical: 4 }}>
          <T size={13} weight="700" tone="text2" style={{ paddingTop: 10, letterSpacing: 0.5 }}>TASKS</T>
          {sw("Tasks assigned to me", "taskAssigned")}
          {sw("Task due in 1 hour", "taskDueSoon")}
          {sw("Overdue tasks", "taskOverdue")}
          {sw("Task comments", "taskComments")}
          {sw("Reviews", "taskReview", undefined, true)}
        </Card>
        <T tone="muted" size={12}>Lead alerts always come through. Quiet hours are set on the website (Settings → Notifications); You → Pause notifications pauses them for a while.</T>
      </ScrollView>
    </Screen>
  );
}
