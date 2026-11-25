import { getDb, isAdminRole, isFeatureOn } from "@connect/db";
import { SettingsNav, type SettingsGroup } from "@/components/settings-nav";
import { requireOrg } from "@/lib/session";

/** Design boards "Settings · …": a 250px settings card + the page, full height beside the rail. */
export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  const { org, role } = await requireOrg();
  const admin = isAdminRole(role);
  const leads = admin && (await isFeatureOn(getDb(), org.id, "leads"));
  const groups: SettingsGroup[] = [
    { label: "My account", items: [
      { href: "/settings/profile", label: "Profile", icon: "users" },
      { href: "/settings/notifications", label: "Notifications", icon: "bell" },
      { href: "/settings/appearance", label: "Appearance", icon: "smile" },
    ] },
    ...(admin
      ? [
          { label: "Organisation", items: [
            { href: "/settings", label: "General", icon: "building" },
            { href: "/settings/members", label: "Members", icon: "users" },
            { href: "/settings/roles", label: "Roles & permissions", icon: "tasks" },
            { href: "/settings/teams", label: "Teams & locations", icon: "building" },
            { href: "/settings/chat", label: "Chat", icon: "chat" },
            { href: "/settings/tasks", label: "Tasks", icon: "checks" },
            ...(leads ? [{ href: "/settings/leads", label: "Leads", icon: "target" as const }] : []),
          ] },
        ] as SettingsGroup[]
      : []),
    { label: "Security", items: [
      { href: "/settings/security", label: "Security & 2FA", icon: "alert" },
      ...(admin ? [{ href: "/settings/access", label: "Access (IP)", icon: "monitor" as const }, { href: "/settings/audit", label: "Audit log", icon: "list" as const }] : []),
    ] },
    ...(admin
      ? [
          { label: "Integrations", items: [
            { href: "/settings/integrations", label: "Apps & integrations", icon: "apps" },
            ...(leads ? [{ href: "/settings/lead-sources", label: "Lead sources", icon: "target" as const }] : []),
            { href: "/settings/api", label: "API & webhooks", icon: "code" },
          ] },
          { label: "Billing", items: [{ href: "/settings/billing", label: "Plan & billing", icon: "file" }] },
        ] as SettingsGroup[]
      : []),
  ];
  return (
    <div className="fixed inset-x-0 top-14 bottom-0 z-0 flex flex-col bg-bg md:top-0 md:left-16 md:flex-row md:gap-3 md:py-3 md:pl-3">
      <SettingsNav groups={groups} />
      <main className="min-h-0 min-w-0 flex-1 overflow-y-auto px-4 py-5 md:px-6 md:pt-6 md:pb-10 lg:px-8">
        <div className="max-w-[980px]">{children}</div>
      </main>
    </div>
  );
}
