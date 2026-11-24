import Link from "next/link";
import { and, eq } from "drizzle-orm";
import { getDb, isAdminRole, isFeatureOn, schema } from "@connect/db";
import { Logo } from "@/components/logo";
import { CommandPalette } from "@/components/command-palette";
import { NotificationBell } from "@/components/notification-bell";
import { OrgSwitcher } from "@/components/org-switcher";
import { RealtimeProvider } from "@/components/realtime-provider";
import { RegisterSW } from "@/components/register-sw";
import { ThemeSync } from "@/components/theme-control";
import { UserMenu } from "@/components/user-menu";
import { requireOrg } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, org, role } = await requireOrg();
  const leadsOn = role !== "guest" && (await isFeatureOn(getDb(), org.id, "leads"));
  const st = await getDb().query.memberStatus.findFirst({ where: and(eq(schema.memberStatus.organizationId, org.id), eq(schema.memberStatus.userId, user.id)) });
  const expired = st?.statusExpiresAt && st.statusExpiresAt.getTime() < Date.now();
  const status = { status: st?.status ?? "available", text: expired ? null : (st?.statusText ?? null), emoji: expired ? null : (st?.statusEmoji ?? null) };
  const theme = (await getDb().query.userPrefs.findFirst({ where: eq(schema.userPrefs.userId, user.id), columns: { theme: true } }))?.theme ?? "system";
  const nav = "rounded-md px-3 py-1.5 text-[14px] font-semibold text-text2 hover:bg-hover hover:text-text";
  return (
    <RealtimeProvider key={org.id} url={process.env.REALTIME_PUBLIC_URL ?? ""}>
      <ThemeSync saved={theme} />
      <header className="sticky top-0 z-10 border-b border-border bg-surface">
        <div className="mx-auto flex h-14 max-w-5xl items-center gap-2 px-4">
          <Link href="/" aria-label="Home"><Logo size={28} withName={false} /></Link>
          <OrgSwitcher current={{ id: org.id, name: org.name }} />
          <nav className="ml-2 hidden gap-1 sm:flex">
            <Link href="/chat" className={nav}>Chat</Link>
            {role !== "guest" && <Link href="/tasks" className={nav}>Tasks</Link>}
            <Link href="/" className={nav}>Home</Link>
            {leadsOn && <Link href="/leads" className={nav}>Leads</Link>}
            <Link href="/activity" className={nav}>Activity</Link>
            {["owner", "admin", "manager"].includes(role) && <Link href="/team" className={nav}>Team</Link>}
            {isAdminRole(role) && <Link href="/settings" className={nav}>Settings</Link>}
          </nav>
          <div className="ml-auto flex items-center gap-1">
            <NotificationBell />
            <UserMenu name={user.name || user.email} email={user.email} role={role} isAdmin={isAdminRole(role)} leadsOn={leadsOn} status={status} />
          </div>
        </div>
      </header>
      <RegisterSW />
      <CommandPalette meId={user.id} />
      <main className="mx-auto max-w-5xl p-4 sm:p-6">{children}</main>
    </RealtimeProvider>
  );
}
