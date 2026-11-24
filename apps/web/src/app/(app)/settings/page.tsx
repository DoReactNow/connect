import { redirect } from "next/navigation";
import { asc, desc, eq } from "drizzle-orm";
import { FEATURE_KEYS, FEATURES, getDb, isAdminRole, isFeatureOn, ROLE_LABELS, schema, type Role } from "@connect/db";
import { card } from "@/components/ui";
import { requireOrg } from "@/lib/session";
import { FeatureToggle } from "./feature-toggle";
import { getTimePrefs } from "@/lib/time-prefs";
import { fmtDateTime } from "@/lib/time-format";

export default async function SettingsPage() {
  const { org, role, user } = await requireOrg();
  const { clock } = await getTimePrefs(user.id);
  if (!isAdminRole(role)) redirect("/settings/profile");
  const db = getDb();

  const members = await db
    .select({ id: schema.members.id, role: schema.members.role, name: schema.users.name, email: schema.users.email, joined: schema.members.createdAt })
    .from(schema.members)
    .innerJoin(schema.users, eq(schema.users.id, schema.members.userId))
    .where(eq(schema.members.organizationId, org.id))
    .orderBy(asc(schema.members.createdAt));

  const features = await Promise.all(FEATURE_KEYS.map(async (k) => ({ key: k, ...FEATURES[k], on: await isFeatureOn(db, org.id, k) })));

  const log = await db
    .select({ id: schema.auditLog.id, action: schema.auditLog.action, at: schema.auditLog.createdAt, targetId: schema.auditLog.targetId, actor: schema.users.email })
    .from(schema.auditLog)
    .leftJoin(schema.users, eq(schema.users.id, schema.auditLog.actorUserId))
    .where(eq(schema.auditLog.organizationId, org.id))
    .orderBy(desc(schema.auditLog.createdAt))
    .limit(30);

  const th = "px-4 py-2 text-left text-[12px] font-semibold text-muted";
  const td = "px-4 py-2.5 border-t border-border";

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-[22px] leading-7 font-bold">Settings · {org.name}</h1>

      <section className={`${card} overflow-hidden`}>
        <h2 className="px-4 pt-4 pb-2 text-[18px] font-bold">Members ({members.length})</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-[14px]">
            <thead><tr><th className={th}>Name</th><th className={th}>Email</th><th className={th}>Role</th></tr></thead>
            <tbody>
              {members.map((m) => (
                <tr key={m.id}><td className={td}>{m.name || "—"}</td><td className={`${td} text-text2`}>{m.email}</td><td className={td}>{ROLE_LABELS[m.role as Role] ?? m.role}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className={`${card} p-4`}>
        <h2 className="pb-2 text-[18px] font-bold">Features</h2>
        <ul className="flex flex-col">
          {features.map((f) => (
            <li key={f.key} className="flex items-center justify-between gap-4 border-t border-border py-3 first:border-0">
              <div>
                <div className="font-semibold">{f.label}</div>
                <div className="text-[13px] text-text2">{f.description}</div>
                {f.key === "ai_summaries" && !process.env.ANTHROPIC_API_KEY?.trim() && (
                  <div className="mt-1 text-[12px] font-semibold text-warning">Not set up on the server yet — ANTHROPIC_API_KEY is missing, so people will see “not set up” instead of a summary.</div>
                )}
              </div>
              <FeatureToggle feature={f.key} on={f.on} locked={f.key === "calls"} />
            </li>
          ))}
        </ul>
      </section>

      <section className={`${card} overflow-hidden`}>
        <h2 className="px-4 pt-4 pb-2 text-[18px] font-bold">Audit log</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-[14px]">
            <thead><tr><th className={th}>When</th><th className={th}>Who</th><th className={th}>What</th></tr></thead>
            <tbody>
              {log.map((l) => (
                <tr key={l.id}>
                  <td className={`${td} whitespace-nowrap text-text2 tnum`}>{fmtDateTime(l.at, clock, { day: "numeric", month: "numeric", year: "numeric", second: "2-digit" }, "Asia/Kolkata")}</td>
                  <td className={`${td} text-text2`}>{l.actor ?? "system"}</td>
                  <td className={`${td} font-mono text-[13px]`}>{l.action}{l.targetId ? ` · ${l.targetId.slice(0, 12)}` : ""}</td>
                </tr>
              ))}
              {log.length === 0 && <tr><td className={`${td} text-muted`} colSpan={3}>Nothing yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
