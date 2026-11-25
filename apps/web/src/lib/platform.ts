import "server-only";
import { notFound } from "next/navigation";
import { isPlatformAdmin } from "@connect/db/platform";
import { requireSession } from "./session";

/** Signed in with a verified email listed in PLATFORM_ADMIN_EMAILS (or SEED_OWNER_EMAIL) — otherwise a plain 404. */
export async function requirePlatformAdmin() {
  const s = await requireSession();
  if (!s.user.emailVerified || !isPlatformAdmin(s.user.email)) notFound();
  return s;
}
