import "server-only";
import { headers } from "next/headers";
import { and, eq, isNull } from "drizzle-orm";
import { getDb, schema } from "@connect/db";
import { auth } from "./auth";
import { expireIfIdle } from "@/lib/session-timeout";

/** Signed-in owner (or admin, for reading) of the invoice's organisation, or null. */
export async function invoiceForViewer(invoiceId: string, opts: { ownerOnly?: boolean } = {}) {
  if (!/^[0-9a-f-]{36}$/i.test(invoiceId)) return null;
  const h = await headers();
  await expireIfIdle(h);
  const s = await auth.api.getSession({ headers: h });
  if (!s) return null;
  const db = getDb();
  const inv = await db.query.invoices.findFirst({ where: eq(schema.invoices.id, invoiceId) });
  if (!inv) return null;
  // Deactivated owners / admins are switched off: no viewing or paying invoices either
  const m = await db.query.members.findFirst({ where: and(eq(schema.members.organizationId, inv.organizationId), eq(schema.members.userId, s.user.id), isNull(schema.members.deactivatedAt)) });
  if (!m) return null;
  if (opts.ownerOnly ? m.role !== "owner" : m.role !== "owner" && m.role !== "admin") return null;
  return { inv, user: s.user };
}
