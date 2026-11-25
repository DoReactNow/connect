import Link from "next/link";
import { and, count, eq, isNull, lte, notInArray, or, sql } from "drizzle-orm";
import { getDb, isAdminRole, isFeatureOn, schema, withOrg } from "@connect/db";
import { myStatus } from "@connect/db/people";
import { AppRail } from "@/components/app-rail";
import { Logo } from "@/components/logo";
import { CommandPalette } from "@/components/command-palette";
import { DesktopChrome } from "@/components/desktop/desktop-chrome";
import { OfflineBanner } from "@/components/desktop/offline-banner";
import { UpdateCard } from "@/components/desktop/update-card";
import { NotificationBell } from "@/components/notification-bell";
import { OrgSwitcher } from "@/components/org-switcher";
import { RealtimeProvider } from "@/components/realtime-provider";
import { RegisterSW } from "@/components/register-sw";
import { ThemeSync } from "@/components/theme-control";
import { TimePrefsProvider } from "@/components/time-prefs";
import { UserMenu } from "@/components/user-menu";
import { requireOrg } from "@/lib/session";
import { getTimePrefs } from "@/lib/time-prefs";
import { I18nProvider } from "@/lib/i18n/client";
import { getLang, getT } from "@/lib/i18n/server";

import { leadScopeOf, leadScopeWhere, type LeadScope } from "@connect/db/leads";
import { DocTitle } from "@/components/doc-title";

export const dynamic = "force-dynamic";

/**
 * Rail badges: your open tasks due by the end of today (or overdue), and open leads still waiting for a first reply —
 * yours, plus unassigned ones if Lead access lets you see unassigned leads (so a new lead shows up straight away).
 */
async function railBadges(orgId: string, userId: string, leadsOn: boolean, scope: LeadScope | null) {
  return withOrg(orgId, async (tx) => {
    const tz = (await tx.query.userPrefs.findFirst({ where: eq(schema.userPrefs.userId, userId), columns: { timezone: true } }))?.timezone ?? "Asia/Kolkata";
    const endOfToday = sql`((date_trunc('day', now() at time zone ${tz}) + interval '1 day') at time zone ${tz})`;
    const [t] = await tx
      .select({ n: count() })
      .from(schema.tasks)
      .innerJoin(schema.taskAssignees, eq(schema.taskAssignees.taskId, schema.tasks.id))
      .where(and(eq(schema.tasks.organizationId, orgId), eq(schema.taskAssignees.userId, userId), isNull(schema.tasks.completedAt), isNull(schema.tasks.deletedAt), lte(schema.tasks.dueAt, endOfToday)));
    let leads = 0;
    if (leadsOn) {
      const [l] = await tx
        .select({ n: count() })
        .from(schema.leads)
        .where(
          and(
            eq(schema.leads.organizationId, orgId),
            scope?.unassigned ? or(eq(schema.leads.assignedTo, userId), isNull(schema.leads.assignedTo)) : eq(schema.leads.assignedTo, userId),
            scope ? leadScopeWhere(scope) : undefined,
            isNull(schema.leads.firstReplyAt),
            isNull(schema.leads.deletedAt),
            eq(schema.leads.test, false),
            notInArray(schema.leads.status, ["won", "lost"]),
          ),
        );
      leads = l?.n ?? 0;
    }
    return { tasks: t?.n ?? 0, leads };
  });
}

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, org, role } = await requireOrg();
  // Lead access "No access" hides the Leads tab
  const leadScope = role !== "guest" && (await isFeatureOn(getDb(), org.id, "leads")) ? await leadScopeOf(getDb(), org.id, user.id) : null;
  const leadsOn = Boolean(leadScope && leadScope.level !== "none");
  // My own status as I see it (expired → Available; Invisible stays Invisible; out of office while it runs)
  const status = await withOrg(org.id, (tx) => myStatus(tx, org.id, user.id));
  const theme = (await getDb().query.userPrefs.findFirst({ where: eq(schema.userPrefs.userId, user.id), columns: { theme: true } }))?.theme ?? "system";
  const timePrefs = await getTimePrefs(user.id);
  const badges = await railBadges(org.id, user.id, leadsOn, leadScope).catch(() => ({ tasks: 0, leads: 0 }));
  const isManager = ["owner", "admin", "manager"].includes(role);
  const name = user.name || user.email;
  const lang = await getLang();
  const t = await getT();
  return (
    <I18nProvider lang={lang}>
      <DocTitle />
    <RealtimeProvider key={org.id} url={process.env.REALTIME_PUBLIC_URL ?? ""}>
      <ThemeSync saved={theme} />
      <TimePrefsProvider value={timePrefs}>
      <div data-app-root className="flex h-dvh bg-bg">
        <AppRail org={{ id: org.id, name: org.name }} user={{ name, email: user.email, image: user.image ?? null }} role={role} isAdmin={isAdminRole(role)} isManager={isManager} leadsOn={leadsOn} status={status} badges={badges} />
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Phones: the rail is hidden (as in the design), so a compact top bar takes its place. */}
          <header className="sticky top-0 z-10 flex h-14 flex-none items-center gap-2 border-b border-border bg-surface px-3 md:hidden">
            <Link href="/" aria-label={t("nav.home")}><Logo size={28} withName={false} /></Link>
            <OrgSwitcher current={{ id: org.id, name: org.name }} />
            <div className="ml-auto flex items-center gap-1">
              <NotificationBell />
              <UserMenu name={name} email={user.email} image={user.image ?? null} role={role} isAdmin={isAdminRole(role)} leadsOn={leadsOn} status={status} />
            </div>
          </header>
          <main className="min-h-0 flex-1 overflow-y-auto">
            <div className="mx-auto w-full max-w-[1440px] p-4 sm:p-6">{children}</div>
          </main>
        </div>
      </div>
      <RegisterSW />
      <CommandPalette meId={user.id} />
      {/* Desktop app chrome (title bar, pop-out, tray bridge) + offline banner + update card — components/desktop */}
      <DesktopChrome meId={user.id} org={{ id: org.id, name: org.name }} />
      <OfflineBanner />
      <UpdateCard />
      </TimePrefsProvider>
    </RealtimeProvider>
    </I18nProvider>
  );
}
