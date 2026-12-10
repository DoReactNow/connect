"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { confirmDialog } from "@/components/dialog";
import { Pill, Section, SRow } from "@/components/settings-ui";
import { SaveSwitch } from "@/components/switch";
import { toast } from "@/components/toast";
import { btn, field, fieldBase } from "@/components/ui";
import { addSsoProvider, removeSsoProvider, setRequireSso, testSsoProvider } from "./actions";

type Sp = { oidcRedirectUri: string; samlAcsUrl: string; samlEntityId: string; samlMetadataUrl: string };
type P = { providerId: string; type: "oidc" | "saml"; domain: string; issuer: string; requireSso: boolean; createdAt: string };

function Copy({ label, value }: { label: string; value: string }) {
  return (
    <SRow label={label}>
      <span className="flex min-w-0 items-center gap-2">
        <code className="max-w-[420px] truncate rounded-md bg-code px-2 py-1 font-mono text-[12px]" title={value}>{value}</code>
        <button type="button" className={`${btn.ghost} h-7 px-2 text-[12px]`} onClick={() => { void navigator.clipboard?.writeText(value); toast("Copied.", { tone: "success" }); }}>Copy</button>
      </span>
    </SRow>
  );
}

export function ProviderCard({ p, sp }: { p: P; sp: Sp }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ ok: boolean; message?: string; error?: string }>) =>
    start(async () => {
      const r = await fn();
      if (r.ok) toast(r.message ?? "Done.", { tone: "success" });
      else toast.error(r.error);
      router.refresh();
    });
  return (
    <Section
      title={<span className="flex items-center gap-2">{p.domain}<Pill tone="brand" small>{p.type === "oidc" ? "OIDC" : "SAML"}</Pill>{p.requireSso && <Pill tone="success" small>Required</Pill>}</span>}
      desc={`Identity provider: ${p.issuer}`}
      right={<span className="flex gap-1.5">
        <button type="button" disabled={pending} onClick={() => run(() => testSsoProvider(p.providerId))} className={`${btn.secondary} h-8 px-3 text-[13px]`}>Test</button>
        <button type="button" disabled={pending} onClick={async () => { if (await confirmDialog({ title: `Remove single sign-on for ${p.domain}?`, body: "People go back to signing in with a code or password.", confirmLabel: "Remove", danger: true })) run(() => removeSsoProvider(p.providerId)); }} className={`${btn.ghost} h-8 px-2.5 text-[13px] text-danger`}>Remove</button>
      </span>}
    >
      <SRow label="Require SSO for this domain" desc={`Everyone with an @${p.domain} email must use “Continue with SSO” — codes and passwords stop working for them. Owners can still use a code.`}>
        <SaveSwitch on={p.requireSso} label="Require SSO" action={(v) => setRequireSso(p.providerId, v)} confirmOn={`Require SSO for everyone at ${p.domain}? Test it first — people who can’t sign in with your identity provider will be locked out (owners excepted).`} />
      </SRow>
      {p.type === "oidc" ? <Copy label="Redirect URI" value={sp.oidcRedirectUri} /> : (<><Copy label="ACS URL (reply URL)" value={sp.samlAcsUrl} /><Copy label="SP entity ID / metadata" value={sp.samlMetadataUrl} /></>)}
    </Section>
  );
}

export function AddProvider({ domains, redirectUri, acsUrl, entityId }: { domains: string[]; redirectUri: string; acsUrl: string; entityId: string }) {
  const router = useRouter();
  const [type, setType] = useState<"oidc" | "saml">("saml");
  const [domain, setDomain] = useState(domains[0] ?? "");
  const [issuer, setIssuer] = useState("");
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [metadataUrl, setMetadataUrl] = useState("");
  const [metadataXml, setMetadataXml] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const lbl = "flex flex-col gap-1 text-[13px] font-semibold";
  return (
    <form
      className="mt-3 flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        start(async () => {
          const r = await addSsoProvider({ type, domain, issuer, clientId, clientSecret, metadataUrl, metadataXml });
          if (r.ok) { setClientSecret(""); toast(r.message ?? "Saved.", { tone: "success" }); router.refresh(); }
          else setError(r.error);
        });
      }}
    >
      <div className="flex flex-wrap gap-3">
        <label className={lbl}>
          Type
          <select value={type} onChange={(e) => setType(e.target.value as "oidc" | "saml")} className={`${fieldBase} h-10 text-sm font-normal`}>
            <option value="saml">SAML 2.0</option>
            <option value="oidc">OpenID JD Connect (OIDC)</option>
          </select>
        </label>
        <label className={lbl}>
          Email domain
          <select value={domain} onChange={(e) => setDomain(e.target.value)} className={`${fieldBase} h-10 text-sm font-normal`}>
            {domains.map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
        </label>
      </div>
      <div className="rounded-xl bg-well p-3 text-[13px] text-text2">
        <p className="font-semibold text-text">1. In your identity provider, create an app for JD Connect with:</p>
        {type === "oidc" ? (
          <p className="mt-1">Redirect URI: <code className="font-mono text-[12px] text-text">{redirectUri}</code> · scopes <code className="font-mono text-[12px]">openid email profile</code></p>
        ) : (
          <p className="mt-1">ACS (reply) URL: <code className="font-mono text-[12px] text-text">{acsUrl}</code><br />Entity ID (audience): <code className="font-mono text-[12px] text-text">{entityId}</code><br />Name ID: the person’s email address. Also send an <code className="font-mono text-[12px]">email</code> attribute if you can.</p>
        )}
        <p className="mt-2 font-semibold text-text">2. Copy its details here:</p>
      </div>
      {type === "oidc" ? (
        <>
          <label className={lbl}>Issuer URL<input value={issuer} onChange={(e) => setIssuer(e.target.value)} placeholder="https://login.microsoftonline.com/<tenant>/v2.0" className={`${field} h-10 text-sm font-normal`} /></label>
          <label className={lbl}>Client ID<input value={clientId} onChange={(e) => setClientId(e.target.value)} autoComplete="off" className={`${field} h-10 text-sm font-normal`} /></label>
          <label className={lbl}>Client secret<input type="password" value={clientSecret} onChange={(e) => setClientSecret(e.target.value)} autoComplete="new-password" className={`${field} h-10 text-sm font-normal`} /><span className="text-[12px] font-normal text-text2">Stored on the server only; it’s never shown again.</span></label>
        </>
      ) : (
        <>
          <label className={lbl}>IdP metadata URL<input value={metadataUrl} onChange={(e) => setMetadataUrl(e.target.value)} placeholder="https://idp.example.com/app/…/sso/saml/metadata" className={`${field} h-10 text-sm font-normal`} /></label>
          <label className={lbl}>…or paste the metadata XML<textarea rows={4} value={metadataXml} onChange={(e) => setMetadataXml(e.target.value)} placeholder="<EntityDescriptor …>" className={`${field} py-2 font-mono text-[12px] font-normal`} /></label>
        </>
      )}
      {error && <p role="alert" className="text-[13px] text-danger">{error}</p>}
      <div className="flex justify-end">
        <button type="submit" disabled={pending || !domain} className={`${btn.primary} h-10 px-4 text-sm`}>{pending ? "Checking…" : "Save and check"}</button>
      </div>
    </form>
  );
}
