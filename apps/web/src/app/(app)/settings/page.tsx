import Link from "next/link";
import { redirect } from "next/navigation";
import { and, count, eq, isNull } from "drizzle-orm";
import { FEATURE_KEYS, getDb, isAdminRole, isFeatureOn, schema, type FeatureKey } from "@connect/db";
import { Icon } from "@/components/icons";
import { PageHead, Pill, Section, SRow } from "@/components/settings-ui";
import { aiConfigured } from "@/lib/ai";
import { requireOrg } from "@/lib/session";
import { FeatureToggle } from "./feature-toggle";
import { getUserTz } from "./user-tz";

export const dynamic = "force-dynamic";

/** What each feature is called here and what it does, in one line. Calls are out of scope (decision R15), so not listed. */
const FEATURE_COPY: Partial<Record<FeatureKey, { label: string; desc: string }>> = {
  leads: { label: "Leads", desc: "Collect enquiries from your websites and share them fairly between the sales team on shift." },
  tasks: { label: "Tasks", desc: "Assign work, set due dates and track progress on a board or a list." },
  ai_summaries: { label: "AI summaries", desc: "Short catch-up summaries of unread channels and threads on Home. Never used for direct messages." },
};

export default async function SettingsPage() {
  const { org, role, user } = await requireOrg();
  if (!isAdminRole(role)) redirect("/settings/profile");
  const db = getDb();
  const tz = await getUserTz(user.id);

  const [[active], features] = await Promise.all([
    db.select({ n: count() }).from(schema.members).where(and(eq(schema.members.organizationId, org.id), isNull(schema.members.deactivatedAt))),
    Promise.all(
      FEATURE_KEYS.filter((k) => FEATURE_COPY[k]).map(async (k) => ({ key: k, ...FEATURE_COPY[k]!, on: await isFeatureOn(db, org.id, k) })),
    ),
  ]);
  const aiReady = aiConfigured();
  const since = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: tz }).format(org.createdAt);
  const linkCard = "flex items-center gap-3 rounded-2xl border border-border bg-surface p-[18px] transition-colors hover:bg-hover";

  return (
    <div className="flex flex-col gap-4">
      <PageHead title="General" subtitle="Your organisation’s details and the features your team can use." />

      <Section title="Organisation">
        <SRow label="Name">
          <span className="text-[14px] font-semibold">{org.name}</span>
        </SRow>
        <SRow label="Members" desc="People who can sign in to this organisation.">
          <Link href="/settings/members" className="text-[14px] font-semibold text-brand-text hover:underline">{active?.n ?? 0} active · Manage</Link>
        </SRow>
        <SRow label="Created" last>
          <span className="tnum text-[14px] text-text2">{since}</span>
        </SRow>
      </Section>

      <Section title="Features" desc="Switch features on or off for everyone in the organisation.">
        {features.map((f, i) => {
          const needsSetup = f.key === "ai_summaries" && !aiReady;
          return (
            <SRow
              key={f.key}
              last={i === features.length - 1}
              label={<span className="inline-flex items-center gap-2">{f.label}{needsSetup && <Pill small tone="warning">Needs set-up by JD Connect support</Pill>}</span>}
              desc={needsSetup ? `${f.desc} Until then, people see a short note instead of a summary.` : f.desc}
            >
              <FeatureToggle feature={f.key} label={f.label} on={f.on} />
            </SRow>
          );
        })}
      </Section>

      <div className="grid gap-3 sm:grid-cols-2">
        <Link href="/settings/billing" className={linkCard}>
          <span className="grid size-9 flex-none place-items-center rounded-xl bg-tint text-brand-text"><Icon name="file" size={18} /></span>
          <span className="min-w-0 flex-1">
            <span className="block text-[14px] font-semibold">Plan & billing</span>
            <span className="block text-[13px] text-text2">See your plan, invoices and who’s billed this month.</span>
          </span>
          <Icon name="right" size={16} />
        </Link>
        <Link href="/settings/audit" className={linkCard}>
          <span className="grid size-9 flex-none place-items-center rounded-xl bg-tint text-brand-text"><Icon name="list" size={18} /></span>
          <span className="min-w-0 flex-1">
            <span className="block text-[14px] font-semibold">Recent activity</span>
            <span className="block text-[13px] text-text2">Every admin and security change, with who made it and when.</span>
          </span>
          <Icon name="right" size={16} />
        </Link>
      </div>
    </div>
  );
}
