import { eq } from "drizzle-orm";
import { isAdminRole, schema, withOrg } from "@connect/db";
import { blockedIdsOf, ensureDefaultChannels, listDrafts, listMyConversations, listSections } from "@connect/db/chat";
import { listPins } from "@connect/db/pins";
import { ChatShell, type ConvRow } from "@/components/chat/chat-shell";
import { orgDirectory, statusesOf } from "@/lib/chat";
import { requireOrg } from "@/lib/session";
import { permissionsOf } from "@connect/db/people";

export const dynamic = "force-dynamic";

export default async function ChatLayout({ children }: { children: React.ReactNode }) {
  const { org, user, role } = await requireOrg();
  const data = await withOrg(org.id, async (tx) => {
    const perms = await permissionsOf(tx, org.id, user.id); // Settings → Roles
    await ensureDefaultChannels(tx, org.id, user.id);
    const settings = await tx.query.chatSettings.findFirst({ where: eq(schema.chatSettings.organizationId, org.id) });
    return {
      conversations: await listMyConversations(tx, org.id, user.id),
      pinned: await listPins(tx, org.id, user.id, "conversation"),
      sections: await listSections(tx, org.id, user.id),
      drafts: (await listDrafts(tx, org.id, user.id)).map((d) => ({ target: d.target, body: d.body })),
      people: await orgDirectory(tx, org.id, user.id, role), // guests / clients see only people they share a chat with
      blocked: await blockedIdsOf(tx, org.id, user.id),
      statuses: await statusesOf(tx, org.id, user.id),
      canCreate: role !== "guest" && (settings?.whoCanCreateChannels !== "admins" || isAdminRole(role)) && perms.has("create_channels"),
      can: { pin: perms.has("pin_messages"), deleteAny: perms.has("delete_any_message"), tasks: perms.has("use_tasks") },
    };
  });
  const me = data.people.find((p) => p.id === user.id) ?? { id: user.id, name: user.name || user.email, email: user.email, image: null, role };
  return (
    // Full-width below the top bar
    <div className="fixed inset-x-0 top-14 bottom-[var(--tabbar-h)] z-0 bg-bg md:top-0 md:left-16">
      <ChatShell me={me} people={data.people} statuses={data.statuses} blocked={data.blocked} conversations={data.conversations as unknown as ConvRow[]} pinned={data.pinned} sections={data.sections} drafts={data.drafts} canCreateChannels={data.canCreate} isOrgAdmin={isAdminRole(role)} can={data.can}>
        {children}
      </ChatShell>
    </div>
  );
}
