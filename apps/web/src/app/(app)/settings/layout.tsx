import { getDb, isAdminRole, isFeatureOn } from "@connect/db";
import { permissionsOf } from "@connect/db/people";
import { SettingsNav, type SettingsGroup } from "@/components/settings-nav";
import { settingsAccess } from "@/lib/permission-gates";
import { requireOrg } from "@/lib/session";
import { getT } from "@/lib/i18n/server";

/** Design boards "Settings · …": a 250px settings card + the page, full height beside the rail. */
export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  const { org, role, user } = await requireOrg();
  const admin = isAdminRole(role);
  const perms = await permissionsOf(getDb(), org.id, user.id); // Settings → Roles (built-in role changes + custom roles)
  const can = settingsAccess(perms, admin);
  const owner = role === "owner";
  const leads = admin && (await isFeatureOn(getDb(), org.id, "leads"));
  const t = await getT();
  const groups: SettingsGroup[] = [
    { label: t("settings.groups.account"), items: [
      { href: "/settings/profile", label: t("settings.items.profile"), icon: "users" },
      { href: "/settings/notifications", label: t("settings.items.notifications"), icon: "bell" },
      { href: "/settings/appearance", label: t("settings.items.appearance"), icon: "smile" },
      ...(can.invite ? [{ href: "/settings/invite", label: t("settings.items.invite"), icon: "userplus" as const }] : []),
      ...(!admin && can.export ? [{ href: "/settings/export", label: t("settings.items.export"), icon: "download" as const }] : []),
    ] },
    ...(admin
      ? [
          { label: t("settings.groups.org"), items: [
            { href: "/settings", label: t("settings.items.general"), icon: "building" },
            { href: "/settings/members", label: t("settings.items.members"), icon: "users" },
            { href: "/settings/roles", label: t("settings.items.roles"), icon: "tasks" },
            { href: "/settings/teams", label: t("settings.items.teams"), icon: "building" },
            { href: "/settings/chat", label: t("settings.items.chat"), icon: "chat" },
            { href: "/settings/tasks", label: t("settings.items.tasks"), icon: "checks" },
            ...(leads ? [{ href: "/settings/leads", label: t("settings.items.leads"), icon: "target" as const }] : []),
            ...(leads ? [{ href: "/settings/lead-access", label: t("settings.items.leadAccess"), icon: "lock" as const }] : []),
            { href: "/settings/export", label: t("settings.items.export"), icon: "download" },
          ] },
        ] as SettingsGroup[]
      : []),
    { label: t("settings.groups.security"), items: [
      { href: "/settings/security", label: t("settings.items.security"), icon: "alert" },
      ...(owner ? [{ href: "/settings/sso", label: t("settings.items.sso"), icon: "lock" as const }] : []),
      ...(admin ? [{ href: "/settings/access", label: t("settings.items.access"), icon: "monitor" as const }, { href: "/settings/audit", label: t("settings.items.audit"), icon: "list" as const }] : []),
    ] },
    // Integrations + API keys / webhooks: "Manage integrations"; Lead sources stays with owners and admins
    ...(can.integrations
      ? [
          { label: t("settings.groups.integrations"), items: [
            { href: "/settings/integrations", label: t("settings.items.integrations"), icon: "apps" },
            ...(leads ? [{ href: "/settings/lead-sources", label: t("settings.items.leadSources"), icon: "target" as const }] : []),
            { href: "/settings/api", label: t("settings.items.api"), icon: "code" },
          ] },
        ] as SettingsGroup[]
      : []),
    ...(admin ? ([{ label: t("settings.groups.billing"), items: [{ href: "/settings/billing", label: t("settings.items.billing"), icon: "file" }] }] as SettingsGroup[]) : []),
  ];
  return (
    <div className="fixed inset-x-0 top-14 bottom-[var(--tabbar-h)] z-0 flex flex-col bg-bg md:top-0 md:left-16 md:flex-row md:gap-3 md:py-3 md:pl-3">
      <SettingsNav groups={groups} />
      <main className="min-h-0 min-w-0 flex-1 overflow-y-auto px-4 py-5 md:px-6 md:pt-6 md:pb-10 lg:px-8">
        <div className="mx-auto max-w-[980px]">{children}</div>
      </main>
    </div>
  );
}
