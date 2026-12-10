import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@connect/db";
import { PageHead, Section } from "@/components/settings-ui";
import { requireOrg } from "@/lib/session";
import { spDetails } from "@/lib/sso";
import { AddProvider, ProviderCard } from "./sso-admin";

export const dynamic = "force-dynamic";

/** Settings → Security → Single sign-on (R2-8). Owners only. Secrets stay on the server. */
export default async function SsoPage() {
  const { org, role } = await requireOrg();
  if (role !== "owner") redirect("/settings/security");
  const db = getDb();
  const [providers, domains] = await Promise.all([
    db.select().from(schema.ssoProviders).where(eq(schema.ssoProviders.organizationId, org.id)),
    db.select({ domain: schema.organizationDomains.domain }).from(schema.organizationDomains).where(eq(schema.organizationDomains.organizationId, org.id)),
  ]);
  const used = new Set(providers.flatMap((p) => p.domain.split(",").map((d) => d.trim())));
  return (
    <div className="flex flex-col gap-4">
      <PageHead title="Single sign-on" subtitle="Let people sign in with your company’s identity provider (Okta, Microsoft Entra ID, Google Workspace, OneLogin…) using SAML or OIDC." />
      {providers.map((p) => {
        const sp = spDetails(p.providerId);
        return (
          <ProviderCard
            key={p.id}
            p={{ providerId: p.providerId, type: p.oidcConfig ? "oidc" : "saml", domain: p.domain, issuer: p.issuer, requireSso: p.requireSso, createdAt: p.createdAt.toISOString() }}
            sp={sp}
          />
        );
      })}
      <Section title={providers.length ? "Add another identity provider" : "Set up single sign-on"} desc="Only for your organisation’s own email domains. Owners can always sign in with a code too, so a broken set-up can’t lock you out.">
        {domains.filter((d) => !used.has(d.domain)).length ? (
          <AddProvider domains={domains.map((d) => d.domain).filter((d) => !used.has(d))} redirectUri={spDetails(`sso-${org.slug}`).oidcRedirectUri} acsUrl={spDetails(`sso-${org.slug}`).samlAcsUrl} entityId={spDetails(`sso-${org.slug}`).samlEntityId} />
        ) : (
          <p className="mt-2 text-[13px] text-text2">{domains.length ? "Every one of your domains already has single sign-on." : "Your organisation has no verified email domain yet. Ask JD Connect support to add your company domain (for example yourcompany.com) first."}</p>
        )}
      </Section>
    </div>
  );
}
