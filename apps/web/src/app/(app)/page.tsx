import { and, count, eq } from "drizzle-orm";
import { getDb, isFeatureOn, ROLE_LABELS, schema } from "@connect/db";
import { PushControls } from "@/components/push-controls";
import { card } from "@/components/ui";
import { requireOrg } from "@/lib/session";
import { sendTestNotification } from "./actions";

export default async function Home() {
  const { user, org, role } = await requireOrg();
  const db = getDb();
  const leadsOn = await isFeatureOn(db, org.id, "leads");
  const [leadCount] = leadsOn
    ? await db
        .select({ n: count() })
        .from(schema.leads)
        .where(and(eq(schema.leads.organizationId, org.id), ["owner", "admin", "manager"].includes(role) ? undefined : eq(schema.leads.assignedTo, user.id)))
    : [{ n: 0 }];
  const [memberCount] = await db.select({ n: count() }).from(schema.members).where(eq(schema.members.organizationId, org.id));

  return (
    <div className="flex flex-col gap-4">
      <section className={`${card} p-6`}>
        <h1 className="text-[22px] leading-7 font-bold">Welcome, {user.name?.split(" ")[0] || user.email}</h1>
        <p className="mt-1 text-text2">
          You’re signed in to <strong className="text-text">{org.name}</strong> as <strong className="text-text">{ROLE_LABELS[role] ?? role}</strong>.
        </p>
        <dl className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
          <div className="rounded-md bg-well p-3"><dt className="text-[12px] font-semibold text-muted">Members</dt><dd className="text-[20px] font-bold tnum">{memberCount?.n ?? 0}</dd></div>
          <div className="rounded-md bg-well p-3">
            <dt className="text-[12px] font-semibold text-muted">Leads module</dt>
            <dd className="text-[20px] font-bold">{leadsOn ? <span className="tnum">{leadCount?.n ?? 0} leads</span> : <span className="text-muted">Off</span>}</dd>
          </div>
        </dl>
      </section>

      <section className={`${card} p-6`}>
        <h2 className="text-[18px] leading-6 font-bold">Notifications</h2>
        <p className="mt-1 mb-4 text-[13px] text-text2">Turn on desktop notifications for this device, then send yourself a test.</p>
        <PushControls vapidPublicKey={process.env.VAPID_PUBLIC_KEY ?? ""} sendTest={sendTestNotification} />
      </section>
    </div>
  );
}
