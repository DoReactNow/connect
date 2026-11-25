"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { and, eq } from "drizzle-orm";
import { audit, getDb, schema } from "@connect/db";
import { logError } from "@connect/shared";
import { clientIp } from "@/lib/access";
import { auth, clearSsoCache } from "@/lib/auth";
import { requireOrg } from "@/lib/session";
import { assertPublicHttps, discoverOidc, fetchSamlMetadata, parseSamlMetadata, pemFromBase64, spDetails } from "@/lib/sso";

type R = { ok: true; message?: string } | { ok: false; error: string };

/** Owners only (R2-8): SSO decides who can get into the whole organisation. */
async function ownerCtx() {
  const ctx = await requireOrg();
  if (ctx.role !== "owner") throw new Error("Only owners can set up single sign-on");
  return ctx;
}

/** Plain message for the owner; never includes the secret or the raw config. */
function friendly(err: unknown) {
  const m = (err as { body?: { message?: string }; message?: string })?.body?.message ?? (err as Error)?.message ?? "";
  return m && m.length < 300 ? m : "Couldn’t save — check the details and try again";
}

async function orgProvider(orgId: string, providerId: string) {
  return getDb().query.ssoProviders.findFirst({ where: and(eq(schema.ssoProviders.organizationId, orgId), eq(schema.ssoProviders.providerId, providerId)) });
}

export async function addSsoProvider(input: {
  type: "oidc" | "saml";
  domain: string;
  issuer?: string;
  clientId?: string;
  clientSecret?: string;
  metadataUrl?: string;
  metadataXml?: string;
}): Promise<R> {
  const ctx = await ownerCtx();
  const db = getDb();
  const domain = String(input.domain ?? "").trim().toLowerCase();
  const own = await db.query.organizationDomains.findFirst({ where: eq(schema.organizationDomains.domain, domain) });
  if (!own || own.organizationId !== ctx.org.id) return { ok: false, error: "Pick one of your organisation’s verified email domains" };
  const taken = (await db.select({ domain: schema.ssoProviders.domain }).from(schema.ssoProviders)).some((p) => p.domain.split(",").map((d) => d.trim()).includes(domain));
  if (taken) return { ok: false, error: `Single sign-on is already set up for ${domain} — remove it first` };
  let providerId = `sso-${ctx.org.slug}`.replace(/[^a-z0-9-]/gi, "-").slice(0, 40);
  for (let i = 2; await db.query.ssoProviders.findFirst({ where: eq(schema.ssoProviders.providerId, providerId) }); i++) providerId = `sso-${ctx.org.slug}-${i}`.slice(0, 44);
  try {
    if (input.type === "oidc") {
      const issuer = String(input.issuer ?? "").trim().replace(/\/$/, "");
      const clientId = String(input.clientId ?? "").trim();
      const clientSecret = String(input.clientSecret ?? "").trim();
      if (!issuer || !clientId || !clientSecret) return { ok: false, error: "Enter the issuer URL, client ID and client secret" };
      const ep = await discoverOidc(issuer);
      await auth.api.registerSSOProvider({
        headers: await headers(),
        body: { providerId, issuer, domain, organizationId: ctx.org.id, oidcConfig: { clientId, clientSecret, skipDiscovery: true, pkce: true, ...ep, scopes: ["openid", "email", "profile"] } },
      });
    } else {
      const xml = input.metadataXml?.trim() || (input.metadataUrl?.trim() ? await fetchSamlMetadata(input.metadataUrl.trim()) : "");
      if (!xml) return { ok: false, error: "Paste the IdP metadata XML or its URL" };
      const md = parseSamlMetadata(xml);
      if (!md.entityId || !md.ssoUrl) return { ok: false, error: "That metadata has no entity ID or sign-in URL (SingleSignOnService)" };
      if (!/^https?:\/\//.test(md.entityId)) return { ok: false, error: "The identity provider’s entity ID must be a URL" };
      await auth.api.registerSSOProvider({
        headers: await headers(),
        body: {
          providerId,
          issuer: md.entityId,
          domain,
          organizationId: ctx.org.id,
          samlConfig: {
            entryPoint: md.ssoUrl,
            ...(md.cert ? { cert: pemFromBase64(md.cert) } : {}),
            callbackUrl: "/",
            audience: spDetails(providerId).samlEntityId, // what Settings shows as "Entity ID (audience)"
            idpMetadata: { metadata: xml },
            spMetadata: { entityID: spDetails(providerId).samlEntityId },
            wantAssertionsSigned: true,
            identifierFormat: "urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress",
            mapping: { email: "email", name: "displayName" },
          },
        },
      });
    }
  } catch (err) {
    logError("web", "sso provider setup failed", err instanceof Error ? new Error(friendly(err)) : err, { orgId: ctx.org.id, type: input.type }); // no secrets
    return { ok: false, error: friendly(err) };
  }
  clearSsoCache();
  await audit(db, { organizationId: ctx.org.id, actorUserId: ctx.user.id, action: "security.sso_added", targetType: "sso", targetId: providerId, ipAddress: await clientIp(), data: { type: input.type, domain } });
  revalidatePath("/settings/sso");
  return { ok: true, message: "Single sign-on added. Test it, then switch on “Require SSO” when everyone can sign in." };
}

export async function setRequireSso(providerId: string, on: boolean): Promise<R> {
  const ctx = await ownerCtx();
  const p = await orgProvider(ctx.org.id, String(providerId));
  if (!p) return { ok: false, error: "Not found" };
  await getDb().update(schema.ssoProviders).set({ requireSso: Boolean(on) }).where(eq(schema.ssoProviders.id, p.id));
  await audit(getDb(), { organizationId: ctx.org.id, actorUserId: ctx.user.id, action: on ? "security.sso_required" : "security.sso_optional", targetType: "sso", targetId: p.providerId, ipAddress: await clientIp(), data: { domain: p.domain } });
  revalidatePath("/settings/sso");
  return { ok: true, message: on ? `Everyone at ${p.domain} now signs in with SSO (owners can still use a code).` : "Codes and passwords work again." };
}

export async function removeSsoProvider(providerId: string): Promise<R> {
  const ctx = await ownerCtx();
  const p = await orgProvider(ctx.org.id, String(providerId));
  if (!p) return { ok: false, error: "Not found" };
  await getDb().delete(schema.ssoProviders).where(eq(schema.ssoProviders.id, p.id));
  clearSsoCache();
  await audit(getDb(), { organizationId: ctx.org.id, actorUserId: ctx.user.id, action: "security.sso_removed", targetType: "sso", targetId: p.providerId, ipAddress: await clientIp(), data: { domain: p.domain } });
  revalidatePath("/settings/sso");
  return { ok: true, message: "Single sign-on removed. People sign in with a code or password again." };
}

/** "Test" — checks the identity provider answers and the saved settings are complete (no sign-in happens). */
export async function testSsoProvider(providerId: string): Promise<R> {
  const ctx = await ownerCtx();
  const p = await orgProvider(ctx.org.id, String(providerId));
  if (!p) return { ok: false, error: "Not found" };
  try {
    if (p.oidcConfig) {
      const cfg = JSON.parse(p.oidcConfig) as { authorizationEndpoint?: string; tokenEndpoint?: string; jwksEndpoint?: string; clientId?: string };
      if (!cfg.clientId || !cfg.authorizationEndpoint || !cfg.tokenEndpoint) return { ok: false, error: "Settings are incomplete — remove and add the provider again" };
      await discoverOidc(p.issuer);
      return { ok: true, message: "The identity provider answered and the settings look complete. Now try “Continue with SSO” on the sign-in page in a private window." };
    }
    const cfg = JSON.parse(p.samlConfig ?? "{}") as { entryPoint?: string; cert?: unknown; idpMetadata?: { metadata?: string } };
    if (!cfg.entryPoint) return { ok: false, error: "No sign-in URL saved — remove and add the provider again" };
    await assertPublicHttps(cfg.entryPoint);
    const res = await fetch(cfg.entryPoint, { method: "GET", redirect: "manual", signal: AbortSignal.timeout(8000) }).catch(() => null);
    if (!res) return { ok: false, error: "Couldn’t reach the identity provider’s sign-in URL" };
    if (!cfg.cert && !/X509Certificate/.test(cfg.idpMetadata?.metadata ?? "")) return { ok: false, error: "No signing certificate in the metadata" };
    return { ok: true, message: "The sign-in URL answers and a signing certificate is saved. Now try “Continue with SSO” on the sign-in page in a private window." };
  } catch (err) {
    return { ok: false, error: friendly(err) };
  }
}
