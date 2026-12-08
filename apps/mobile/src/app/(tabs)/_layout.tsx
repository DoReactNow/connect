import { RealtimeEvent } from "@connect/shared";
import { NativeTabs } from "expo-router/native-tabs";
import { useEffect } from "react";
import { AppState } from "react-native";
import { dismissConversationPush, dismissReadChatsPush, setAppBadge } from "@/lib/push";
import { loadChatExtras, loadDrafts } from "@/lib/chat-extras";
import { onBadgesChanged } from "@/lib/badges";
import { useTheme } from "@/hooks/use-theme";
import { useCan, useMe } from "@/lib/me";
import { useRealtime } from "@/lib/realtime";
import { useApi } from "@/lib/use-api";
import { useDebounced } from "@/lib/debounce";
import { useT } from "@/lib/i18n";

/**
 * Tabs (design boards "Mobile · …"): Home, Chats, Tasks, Activity, You, with red counts on Chats (conversations with
 * unread messages) and Activity (unread items). Phones fit five tabs, so when the Leads module is on (sales teams)
 * Leads takes Activity's place and Activity opens from the bell on Home.
 */
export default function Tabs() {
  const c = useTheme();
  const { me } = useMe();
  const can = useCan(); // Settings → Roles: "Use tasks" (2026-12-09)
  const t = useT();
  const leads = Boolean(me?.features.leads);
  const convs = useApi<{ conversations: { id: string; unread: number; muted: boolean; mentions?: number }[] }>("/api/chat/conversations");
  const activity = useApi<{ counts: { all: number; bell?: number } }>("/api/m/activity?type=all");
  // Leads tab badge = "New for you" (leads I haven't opened yet), same number the website shows on its Leads icon
  const leadCounts = useApi<{ counts: { new?: number } }>(leads ? "/api/leads?view=new" : null);
  const soonLeads = useDebounced(leadCounts.refresh);
  useRealtime(RealtimeEvent.LeadChanged, soonLeads);
  // Live events come in bursts (message + read + conversation): each count reloads once, 400 ms after the last event
  const soonConvs = useDebounced(convs.refresh);
  const soonActivity = useDebounced(activity.refresh);
  useRealtime(RealtimeEvent.ChatMessage, soonConvs);
  useRealtime<{ conversationId?: string; userId?: string }>(RealtimeEvent.ChatRead, (p) => {
    soonConvs();
    if (p?.conversationId && p.userId && p.userId === me?.user.id) void dismissConversationPush(p.conversationId);
  });
  useRealtime<{ draft?: boolean }>(RealtimeEvent.ChatConversation, (p) => void (p?.draft ? loadDrafts() : soonConvs()));
  useRealtime(RealtimeEvent.NotificationNew, soonActivity);
  const refreshActivity = activity.refresh;
  const refreshLeads = leadCounts.refresh;
  useEffect(() => onBadgesChanged(() => {
    void refreshActivity();
    if (leads) void refreshLeads(); // e.g. a lead was opened (opened = seen)
  }), [refreshActivity, refreshLeads, leads]);
  // App-icon number (unread DMs + @mentions across my organisations), refreshed on new/read messages and on return to the app
  const orgs = useApi<{ orgs: { unread: number }[] }>("/api/chat/orgs");
  const soonOrgs = useDebounced(orgs.refresh);
  useRealtime(RealtimeEvent.NotificationRead, () => { soonActivity(); soonConvs(); soonOrgs(); }); // read here, on the website or desktop
  useRealtime(RealtimeEvent.ChatMessage, soonOrgs);
  useRealtime(RealtimeEvent.ChatRead, soonOrgs);
  const refreshOrgs = orgs.refresh;
  const refreshConvs = convs.refresh;
  useEffect(() => {
    const sub = AppState.addEventListener("change", (st) => {
      if (st === "active") {
        void refreshOrgs();
        void refreshConvs();
      }
    });
    return () => sub.remove();
  }, [refreshOrgs, refreshConvs]);
  useEffect(() => {
    if (convs.data?.conversations) void dismissReadChatsPush(convs.data.conversations);
  }, [convs.data?.conversations]);
  useEffect(() => {
    void loadChatExtras(); // @group teams + saved messages
  }, []);
  const iconCount = orgs.data ? orgs.data.orgs.reduce((n, o) => n + (o.unread ?? 0), 0) : null;
  useEffect(() => {
    if (iconCount != null) void setAppBadge(iconCount);
  }, [iconCount]);
  const unreadChats = (convs.data?.conversations ?? []).filter((cv) => (cv.unread > 0 && !cv.muted) || (cv.mentions ?? 0) > 0).length;
  // Activity badge = everything except messages (those count on Chats); older servers send only "all"
  const unreadActivity = activity.data?.counts.bell ?? activity.data?.counts.all ?? 0;
  // No number at all when it's 0: the tab bar shows any text it's given (even "0"), so pass nothing to hide the badge
  const newLeads = leadCounts.data?.counts?.new ?? 0;
  const badge = (n: number) => (n <= 0 ? undefined : n > 99 ? "99+" : String(n));
  return (
    <NativeTabs tintColor={c.brand} backgroundColor={c.surface} badgeBackgroundColor={c.danger} badgeTextColor="#FFFFFF">
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>{t("tabs.home")}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="house.fill" md="home" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="chats">
        <NativeTabs.Trigger.Label>{t("tabs.chats")}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="bubble.left.and.bubble.right.fill" md="chat" />
        <NativeTabs.Trigger.Badge hidden={!unreadChats}>{badge(unreadChats)}</NativeTabs.Trigger.Badge>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="leads" hidden={!leads}>
        <NativeTabs.Trigger.Label>{t("tabs.leads")}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="phone.bubble.fill" md="support_agent" />
        <NativeTabs.Trigger.Badge hidden={!newLeads}>{badge(newLeads)}</NativeTabs.Trigger.Badge>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="tasks" hidden={!can("use_tasks")}>
        <NativeTabs.Trigger.Label>{t("tabs.tasks")}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="checkmark.circle.fill" md="task_alt" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="activity" hidden={leads}>
        <NativeTabs.Trigger.Label>{t("tabs.activity")}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="bell.fill" md="notifications" />
        <NativeTabs.Trigger.Badge hidden={!unreadActivity}>{badge(unreadActivity)}</NativeTabs.Trigger.Badge>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="you">
        <NativeTabs.Trigger.Label>{t("tabs.you")}</NativeTabs.Trigger.Label>

        <NativeTabs.Trigger.Icon sf="person.crop.circle.fill" md="account_circle" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
