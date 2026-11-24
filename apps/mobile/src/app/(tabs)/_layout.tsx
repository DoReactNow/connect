import { NativeTabs } from "expo-router/native-tabs";
import { useTheme } from "@/hooks/use-theme";
import { useMe } from "@/lib/me";

/**
 * Tabs (design boards "Mobile · …"): Home, Chats, Tasks, Activity, You. Phones fit five tabs, so when the Leads
 * module is on (sales teams) Leads takes Activity's place and Activity opens from the bell on Home.
 */
export default function Tabs() {
  const c = useTheme();
  const { me } = useMe();
  const leads = Boolean(me?.features.leads);
  return (
    <NativeTabs tintColor={c.brand} backgroundColor={c.surface}>
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>Home</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="house.fill" md="home" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="chats">
        <NativeTabs.Trigger.Label>Chats</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="bubble.left.and.bubble.right.fill" md="chat" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="leads" hidden={!leads}>
        <NativeTabs.Trigger.Label>Leads</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="phone.bubble.fill" md="support_agent" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="tasks" hidden={me?.role === "guest"}>
        <NativeTabs.Trigger.Label>Tasks</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="checkmark.circle.fill" md="task_alt" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="activity" hidden={leads}>
        <NativeTabs.Trigger.Label>Activity</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="bell.fill" md="notifications" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="you">
        <NativeTabs.Trigger.Label>You</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="person.crop.circle.fill" md="account_circle" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
