import Link from "next/link";
import { redirect } from "next/navigation";
import { and, asc, count, eq, inArray } from "drizzle-orm";
import { isAdminRole, schema, withOrg } from "@connect/db";
import { ActionForm } from "@/components/action-form";
import { card } from "@/components/ui";
import { requireOrg } from "@/lib/session";
import { saveChatSettings } from "../chat-actions";
import { ChannelAdminRow } from "./channel-row";

export default async function ChatSettings() {
  const { org, role } = await requireOrg();
  if (!isAdminRole(role)) redirect("/settings/profile");
  const { settings, channels } = await withOrg(org.id, async (tx) => ({
    settings: await tx.query.chatSettings.findFirst({ where: eq(schema.chatSettings.organizationId, org.id) }),
    channels: await tx
      .select({ id: schema.conversations.id, name: schema.conversations.name, kind: schema.conversations.kind, isDefault: schema.conversations.isDefault, archivedAt: schema.conversations.archivedAt, members: count(schema.conversationMembers.userId) })
      .from(schema.conversations)
      .leftJoin(schema.conversationMembers, eq(schema.conversationMembers.conversationId, schema.conversations.id))
      .where(and(eq(schema.conversations.organizationId, org.id), inArray(schema.conversations.kind, ["channel", "private"])))
      .groupBy(schema.conversations.id)
      .orderBy(asc(schema.conversations.name)),
  }));
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
      <section className={`${card} p-5`}>
        <h1 className="text-[20px] font-bold">Chat · {org.name}</h1>
        <ActionForm action={saveChatSettings} submitLabel="Save" className="mt-4 flex flex-col gap-2">
          <div className="text-[14px] font-bold">Who can create channels</div>
          <label className="flex items-center gap-2 text-[14px]"><input type="radio" name="whoCanCreateChannels" value="everyone" defaultChecked={settings?.whoCanCreateChannels !== "admins"} className="accent-[var(--c-brand)]" />Everyone except guests</label>
          <label className="flex items-center gap-2 text-[14px]"><input type="radio" name="whoCanCreateChannels" value="admins" defaultChecked={settings?.whoCanCreateChannels === "admins"} className="accent-[var(--c-brand)]" />Only owners and admins</label>
          <p className="text-[12px] text-muted">Message history is kept forever. Files can be up to 2 MB each.</p>
        </ActionForm>
      </section>
      <section className={`${card} overflow-hidden`}>
        <div className="px-4 pt-4 pb-2">
          <h2 className="text-[16px] font-bold">Channels</h2>
          <p className="text-[13px] text-text2">Default channels: every current and new member joins them automatically.</p>
        </div>
        <ul>
          {channels.map((c) => (
            <ChannelAdminRow key={c.id} c={{ id: c.id, name: c.name ?? "", kind: c.kind, isDefault: c.isDefault, archived: Boolean(c.archivedAt), members: c.members }} />
          ))}
        </ul>
        <p className="px-4 py-3 text-[12px] text-muted">Create channels from <Link href="/chat" className="text-brand-text">Chat</Link> → ＃.</p>
      </section>
    </div>
  );
}
