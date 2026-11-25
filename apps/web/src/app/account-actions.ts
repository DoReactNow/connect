"use server";

import { getDb } from "@connect/db";
import { PeopleError, requestAccountDeletion } from "@connect/db/people";
import { clientIp } from "@/lib/access";
import { requireSession } from "@/lib/session";

/**
 * "Delete my account" (website Settings → Profile, app.jdconnect.in/delete-account, phone You tab).
 * Signs the person out everywhere and switches them off; an admin finishes it (or it happens after 30 days).
 */
export async function requestAccountDeletionAction(reason?: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const s = await requireSession();
  try {
    await requestAccountDeletion(getDb(), s.user.id, { reason: reason ? String(reason) : null, ip: await clientIp() });
    return { ok: true };
  } catch (e) {
    if (e instanceof PeopleError) return { ok: false, error: e.message };
    throw e;
  }
}
