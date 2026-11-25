"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { audit, getDb, schema } from "@connect/db";
import { requirePlatformAdmin } from "@/lib/platform";

type R = { ok: true; message: string } | { ok: false; error: string };

/** Free email providers can never be a company domain (anyone could sign up and join). */
const PUBLIC = new Set(["gmail.com", "googlemail.com", "yahoo.com", "yahoo.in", "yahoo.co.in", "outlook.com", "hotmail.com", "live.com", "msn.com", "icloud.com", "me.com", "mac.com", "aol.com", "proton.me", "protonmail.com", "zoho.com", "zohomail.in", "rediffmail.com", "gmx.com", "yandex.com", "mail.com"]);

/**
 * Company email domains (platform admin only): everyone signing in with an address at this domain joins the
 * organisation as a Member. Only the platform owner adds them, because single sign-on trusts these domains too.
 */
export async function addOrgDomainAction(orgId: string, raw: string): Promise<R> {
  const s = await requirePlatformAdmin();
  const domain = String(raw ?? "").trim().toLowerCase().replace(/^@/, "");
  if (!/^(?!-)[a-z0-9-]{1,63}(\.[a-z0-9-]{1,63})+$/.test(domain)) return { ok: false, error: "Enter a domain like tagoreautoparts.com" };
  if (PUBLIC.has(domain)) return { ok: false, error: `${domain} is a free email provider — anyone could join. Invite those people one by one instead.` };
  const db = getDb();
  const org = await db.query.organizations.findFirst({ where: eq(schema.organizations.id, orgId) });
  if (!org) return { ok: false, error: "Organisation not found" };
  const taken = await db.query.organizationDomains.findFirst({ where: eq(schema.organizationDomains.domain, domain) });
  if (taken) return { ok: false, error: taken.organizationId === orgId ? "Already added" : "That domain belongs to another organisation" };
  await db.insert(schema.organizationDomains).values({ domain, organizationId: orgId, defaultRole: "member" });
  await audit(db, { organizationId: orgId, actorUserId: s.user.id, action: "org.domain_added", data: { domain, by: "platform" } });
  revalidatePath(`/platform/${orgId}`);
  return { ok: true, message: `${domain} added — people with that email now join ${org.name} when they sign in` };
}

export async function removeOrgDomainAction(orgId: string, domain: string): Promise<R> {
  const s = await requirePlatformAdmin();
  const db = getDb();
  await db.delete(schema.organizationDomains).where(and(eq(schema.organizationDomains.organizationId, orgId), eq(schema.organizationDomains.domain, String(domain))));
  await audit(db, { organizationId: orgId, actorUserId: s.user.id, action: "org.domain_removed", data: { domain, by: "platform" } });
  revalidatePath(`/platform/${orgId}`);
  return { ok: true, message: `${domain} removed — people already in stay; new ones need an invite` };
}
