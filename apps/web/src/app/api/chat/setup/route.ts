import { and, eq, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import { getDb, isAdminRole, schema, withOrg } from "@connect/db";
import { apiAuth } from "@/lib/access";

export const dynamic = "force-dynamic";

/**
 * "Set up Connect · N of 5" card in the chat list (design Main board). Every step is read from real data:
 * teammates invited, a channel created, a message sent, a task created, the phone app installed.
 * Only owners and admins see it (they set the organisation up).
 */
export async function GET() {
  const a = await apiAuth();
  if (a instanceof Response) return a;
  if (!isAdminRole(a.role)) return Response.json({ show: false, steps: [] });
  const uid = a.s.user.id;
  const one = <T,>(rows: T[]) => rows.length > 0;
  const steps = await withOrg(a.orgId, async (tx) => {
    const [others, channel, message, task] = await Promise.all([
      tx.select({ id: schema.members.id }).from(schema.members).where(and(eq(schema.members.organizationId, a.orgId), ne(schema.members.userId, uid))).limit(1),
      tx
        .select({ id: schema.conversations.id })
        .from(schema.conversations)
        .where(and(eq(schema.conversations.organizationId, a.orgId), or(eq(schema.conversations.kind, "channel"), eq(schema.conversations.kind, "private")), eq(schema.conversations.isDefault, false), isNotNull(schema.conversations.createdBy)))
        .limit(1),
      tx.select({ id: schema.messages.id }).from(schema.messages).where(and(eq(schema.messages.organizationId, a.orgId), eq(schema.messages.authorId, uid), eq(schema.messages.kind, "text"))).limit(1),
      tx.select({ id: schema.tasks.id }).from(schema.tasks).where(and(eq(schema.tasks.organizationId, a.orgId), isNull(schema.tasks.deletedAt))).limit(1),
    ]);
    return { invited: one(others), channel: one(channel), message: one(message), task: one(task) };
  });
  // Invitations are a sign-in table the tenant-guarded role can't read (that made this whole checklist fail): check
  // it outside withOrg, filtered to this organisation, like the phone check below
  const invites = one(await getDb().select({ id: schema.invitations.id }).from(schema.invitations).where(eq(schema.invitations.organizationId, a.orgId)).limit(1));
  if (invites) steps.invited = true;
  const phone = one(await getDb().select({ id: schema.mobileDevices.id }).from(schema.mobileDevices).where(sql`${schema.mobileDevices.userId} = ${uid}`).limit(1));
  const list = [
    { key: "invite", label: "Invite your teammates", done: steps.invited, action: "Invite", href: "/settings/members" },
    { key: "channel", label: "Create a channel", done: steps.channel, action: "Create", href: "#new-channel" },
    { key: "message", label: "Send your first message", done: steps.message, action: "Open", href: "/chat" },
    { key: "task", label: "Create a task", done: steps.task, action: "Create", href: "/tasks?new=1" },
    { key: "phone", label: "Get the phone app", done: phone, action: "How", href: "/support" },
  ];
  return Response.json({ show: list.some((s) => !s.done), steps: list });
}
