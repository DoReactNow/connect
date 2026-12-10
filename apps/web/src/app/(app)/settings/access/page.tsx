import { asc, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { getDb, isAdminRole, ROLE_LABELS, schema, withOrg } from "@connect/db";
import { checkIpAccess, locksAt } from "@connect/db/access";
import { ActionForm } from "@/components/action-form";
import { card, fieldBase } from "@/components/ui";
import { clientIp } from "@/lib/access";
import { requireOrg } from "@/lib/session";
import { teamsAndPeople } from "@/lib/tasks";
import { addIpRule, saveAppLockPolicy, saveIpPolicy, saveOfficeLock } from "../org-actions";
import { and, desc } from "drizzle-orm";
import { IpRuleRow } from "./rule-row";

const REASONS: Record<string, string> = {
  off: "IP restriction is off — everyone can sign in from anywhere.",
  exempt: "You are exempt, so you can sign in from anywhere.",
  allowed: "Your current network is on the allow list.",
  "no-rules-for-location": "There are no allow rules for your location, so you're let in.",
  blocked: "Your current network is blocked.",
  "not-allowed": "Your current network is not on the allow list.",
  "unknown-ip": "JD Connect can't tell your network address.",
};

export default async function AccessSettings() {
  const { org, role, user } = await requireOrg();
  if (!isAdminRole(role)) redirect("/settings/profile");
  const ip = await clientIp();
  const me = await checkIpAccess(getDb(), org.id, user.id, role, ip);
  const { s, rules, people, locations } = await withOrg(org.id, async (tx) => ({
    s: await tx.query.orgSettings.findFirst({ where: eq(schema.orgSettings.organizationId, org.id) }),
    rules: await tx.select().from(schema.ipRules).where(eq(schema.ipRules.organizationId, org.id)).orderBy(asc(schema.ipRules.kind), asc(schema.ipRules.createdAt)),
    people: (await teamsAndPeople(tx, org.id)).people,
    locations: await tx.select().from(schema.locations).where(eq(schema.locations.organizationId, org.id)).orderBy(asc(schema.locations.name)),
  }));
  // Office network lock: the latest refused attempts (sign-ins with other accounts, other organisations, new ones)
  const refused = await getDb()
    .select({ at: schema.auditLog.createdAt, ip: schema.auditLog.ipAddress, data: schema.auditLog.data, name: schema.users.name, email: schema.users.email })
    .from(schema.auditLog)
    .leftJoin(schema.users, eq(schema.users.id, schema.auditLog.actorUserId))
    .where(and(eq(schema.auditLog.organizationId, org.id), eq(schema.auditLog.action, "access.office_lock_blocked")))
    .orderBy(desc(schema.auditLog.createdAt))
    .limit(10);
  const WHAT: Record<string, string> = { sign_in: "tried to sign in with an outside account", open_other_org: "tried to open another organisation", no_org: "signed in without a company account", create_org: "tried to create an organisation", join_other_org: "tried to join another organisation" };
  const lockedHere = (await locksAt(getDb(), ip)).includes(org.id);
  const allowRules = rules.filter((r) => r.kind === "allow" && r.enabled).length;
  const mode = s?.ipMode ?? "off";
  const exRoles = s?.ipExemptRoles ?? ["owner"];
  const exPeople = s?.ipExemptUserIds ?? [];
  const box = "h-4 w-4 accent-[var(--c-brand)]";
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
      <section className={`${card} p-5`}>
        <h1 className="text-[20px] font-bold">Access by network (IP)</h1>
        <p className="mt-1 text-[13px] text-text2">Limit where people can use JD Connect — for example, only from the office Wi-Fi. Block rules always apply; allow rules only matter when “Only allowed networks” is on.</p>
        <div className={`mt-4 rounded-lg border p-3 text-[14px] ${me.allowed ? "border-border2" : "border-danger text-danger"}`}>
          Your address right now: <strong className="font-mono">{ip ?? "unknown"}</strong> — {REASONS[me.reason] ?? me.reason}
          <br />
          Office network lock: <strong className={s?.officeLock ? "text-success" : "text-text2"}>{s?.officeLock ? "On" : "Off"}</strong>
          {s?.officeLock ? (lockedHere ? " — this address is one of your office networks, so only " + org.name + " can be used from it." : " — but this address isn’t one of your Allow networks, so the lock doesn’t apply here.") : " — people at the office can still create or use other organisations."}
        </div>
        <ActionForm action={saveIpPolicy} submitLabel="Save access settings" className="mt-5 flex flex-col gap-5">
          <fieldset className="flex flex-col gap-2 text-[14px]">
            <legend className="mb-1 text-[16px] font-bold">Who can sign in</legend>
            <label className="flex items-start gap-3"><input type="radio" name="ipMode" value="off" defaultChecked={mode === "off"} className={box} /><span><strong>From anywhere</strong> <span className="text-text2">(blocked networks are still refused)</span></span></label>
            <label className="flex items-start gap-3"><input type="radio" name="ipMode" value="allowlist" defaultChecked={mode === "allowlist"} className={box} /><span><strong>Only from allowed networks</strong><br /><span className="text-[13px] text-text2">People outside the allow list see a “not available on this network” page. If a rule is tied to a location, it applies only to people at that location.</span></span></label>
          </fieldset>
          <fieldset className="flex flex-col gap-2 text-[14px]">
            <legend className="mb-1 text-[16px] font-bold">Can sign in from anywhere</legend>
            <div className="flex flex-wrap gap-4">
              {(["owner", "admin", "manager", "member", "guest"] as const).map((r) => (
                <label key={r} className="flex items-center gap-1.5"><input type="checkbox" name="exemptRoles" value={r} defaultChecked={exRoles.includes(r)} disabled={r === "owner"} className={box} />{ROLE_LABELS[r] ?? r}{r === "owner" && " (always)"}</label>
              ))}
            </div>
            <p className="text-[13px] text-text2">And these people (e.g. someone who works from home):</p>
            <div className="grid max-h-[220px] grid-cols-1 gap-1 overflow-y-auto sm:grid-cols-2">
              {people.map((p) => <label key={p.id} className="flex items-center gap-1.5"><input type="checkbox" name="exemptUserIds" value={p.id} defaultChecked={exPeople.includes(p.id)} className={box} />{p.name}</label>)}
            </div>
          </fieldset>
        </ActionForm>
      </section>

      <section className={`${card} p-5`}>
        <h2 className="text-[16px] font-bold">Networks</h2>
        <ul className="mt-3 flex flex-col">
          {rules.length === 0 && <li className="text-[14px] text-muted">No networks added yet.</li>}
          {rules.map((r) => <IpRuleRow key={r.id} rule={{ id: r.id, kind: r.kind, cidr: r.cidr, label: r.label, enabled: r.enabled, location: locations.find((l) => l.id === r.locationId)?.name ?? null }} />)}
        </ul>
        <ActionForm action={addIpRule} submitLabel="Add network" className="mt-4 flex flex-wrap items-end gap-2 text-[14px]">
          <label className="flex flex-col gap-1"><span className="text-[12px] font-semibold">Rule</span>
            <select name="kind" className={`${fieldBase} h-9`}><option value="allow">Allow</option><option value="block">Block</option></select>
          </label>
          <label className="flex flex-col gap-1"><span className="text-[12px] font-semibold">IP address or range</span>
            <input name="cidr" required defaultValue={ip ?? ""} placeholder="203.0.113.7 or 203.0.113.0/24" className={`${fieldBase} h-9 w-[220px] font-mono`} />
          </label>
          <label className="flex flex-col gap-1"><span className="text-[12px] font-semibold">Name</span>
            <input name="label" placeholder="e.g. Office Wi-Fi" className={`${fieldBase} h-9 w-[160px]`} />
          </label>
          <label className="flex flex-col gap-1"><span className="text-[12px] font-semibold">Location</span>
            <select name="locationId" className={`${fieldBase} h-9`}><option value="">Everyone</option>{locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select>
          </label>
        </ActionForm>
        <p className="mt-3 text-[12px] text-muted">Tip: open this page from the office and add the address shown above — that’s the office’s internet address. Changes apply within 30 seconds.</p>
      </section>
      <section className={`${card} p-5`}>
        <h2 className="flex items-center gap-2 text-[16px] font-bold">Only {org.name} on our office network <span className={`rounded-full px-2 py-0.5 text-[12px] font-bold ${s?.officeLock ? "bg-success-tint text-success" : "bg-hover text-text2"}`}>{s?.officeLock ? "On" : "Off"}</span></h2>
        <p className="mt-1 text-[13px] text-text2">
          Stops people at the office from using JD Connect with a personal account or another company’s organisation. From your <strong>Allow</strong> networks
          ({allowRules ? `${allowRules} added` : "none added yet"}): only {org.name}’s people can sign in, they can only open {org.name}, and nobody can create or join another organisation.
          Everywhere else nothing changes. Owners are never blocked. It can’t stop phones on mobile data or other apps like WhatsApp.
        </p>
        <ActionForm action={saveOfficeLock} submitLabel="Save" className="mt-4 flex flex-col gap-2 text-[14px]">
          <label className="flex items-center gap-3"><input type="radio" name="officeLock" value="off" defaultChecked={!s?.officeLock} className={box} />Off</label>
          <label className="flex items-center gap-3"><input type="radio" name="officeLock" value="on" defaultChecked={Boolean(s?.officeLock)} className={box} />On — only {org.name} from our office networks</label>
        </ActionForm>
        {refused.length > 0 && (
          <div className="mt-4">
            <h3 className="text-[13px] font-bold">Refused lately</h3>
            <ul className="mt-1 flex flex-col gap-1 text-[13px] text-text2">
              {refused.map((x, i) => {
                const d = (x.data ?? {}) as { what?: string; email?: string };
                return <li key={i}><strong className="text-text">{x.name || x.email || d.email || "Someone"}</strong>{d.email && d.email !== x.email ? ` (${d.email})` : ""} {WHAT[d.what ?? ""] ?? d.what} · <span className="font-mono">{x.ip}</span> · {x.at.toLocaleString("en-GB", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} IST</li>;
              })}
            </ul>
          </div>
        )}
      </section>
      <section className={`${card} p-5`}>
        <h2 className="text-[16px] font-bold">Phone app lock</h2>
        <p className="mt-1 text-[13px] text-text2">App lock asks for Face ID, fingerprint or the phone’s PIN when JD Connect opens. It’s optional — each person switches it on in the app (You → App lock).</p>
        <ActionForm action={saveAppLockPolicy} submitLabel="Save" className="mt-4 flex flex-col gap-2 text-[14px]">
          <label className="flex items-center gap-3"><input type="radio" name="appLock" value="allowed" defaultChecked={(s?.appLock ?? "allowed") === "allowed"} className={box} />Let people switch on App lock</label>
          <label className="flex items-center gap-3"><input type="radio" name="appLock" value="off" defaultChecked={s?.appLock === "off"} className={box} />Switch App lock off for everyone</label>
        </ActionForm>
      </section>
      <p className="text-[12px] text-muted">Locked yourself out? Contact JD Connect support and we’ll turn the rules off for you.</p>
    </div>
  );
}
