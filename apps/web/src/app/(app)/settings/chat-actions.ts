"use server";

import { revalidatePath } from "next/cache";
import { audit, getDb, isAdminRole, schema, withOrg } from "@connect/db";
import { requireOrg } from "@/lib/session";

export async function saveChatSettings(form: FormData): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  const { org, user, role } = await requireOrg();
  if (!isAdminRole(role)) return { ok: false, error: "Only owners and admins can change chat settings" };
  const who = form.get("whoCanCreateChannels") === "admins" ? "admins" : "everyone";
  await withOrg(org.id, (tx) =>
    tx
      .insert(schema.chatSettings)
      .values({ organizationId: org.id, whoCanCreateChannels: who })
      .onConflictDoUpdate({ target: schema.chatSettings.organizationId, set: { whoCanCreateChannels: who, updatedAt: new Date() } }),
  );
  await audit(getDb(), { organizationId: org.id, actorUserId: user.id, action: "chat.settings_updated", data: { whoCanCreateChannels: who } });
  revalidatePath("/settings/chat");
  return { ok: true, message: "Saved." };
}
