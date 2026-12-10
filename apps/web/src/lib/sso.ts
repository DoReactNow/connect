import "server-only";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { fetchDiscoveryDocument, validateDiscoveryDocument, computeDiscoveryUrl } from "@better-auth/sso";

/**
 * Helpers for Settings → Single sign-on (R2-8). Secrets (client secrets, private keys) never pass through here
 * into logs or error messages.
 */

const appBase = () => (process.env.BETTER_AUTH_URL ?? "http://localhost:3000").replace(/\/$/, "");

/** What the owner pastes into their identity provider (Okta, Azure AD / Entra, Google Workspace, …). */
export function spDetails(providerId: string) {
  const b = appBase();
  return {
    oidcRedirectUri: `${b}/api/auth/sso/callback/${providerId}`,
    samlAcsUrl: `${b}/api/auth/sso/saml2/sp/acs/${providerId}`,
    samlEntityId: `${b}/api/auth/sso/saml2/sp/metadata?providerId=${encodeURIComponent(providerId)}`,
    samlMetadataUrl: `${b}/api/auth/sso/saml2/sp/metadata?providerId=${encodeURIComponent(providerId)}`,
  };
}

function privateIp(ip: string) {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split(".").map(Number) as [number, number];
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const v = ip.toLowerCase();
  return v === "::1" || v === "::" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe80") || v.startsWith("::ffff:127.") || v.startsWith("::ffff:10.") || v.startsWith("::ffff:192.168.");
}

/** Only public https addresses (stops the server being used to reach internal machines). */
export async function assertPublicHttps(raw: string) {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new Error("That isn’t a valid web address");
  }
  if (u.protocol !== "https:") throw new Error("The address must start with https://");
  const host = u.hostname.replace(/^\[|\]$/g, "");
  const ips = isIP(host) ? [host] : (await lookup(host, { all: true }).catch(() => [])).map((r) => r.address);
  if (!ips.length) throw new Error(`Couldn’t find ${host} — check the address`);
  if (ips.some(privateIp)) throw new Error(`${host} is on a private network — JD Connect can only reach public identity providers`);
  return u;
}

/** OIDC: read the provider's discovery document (issuer/.well-known/openid-configuration). */
export async function discoverOidc(issuer: string) {
  await assertPublicHttps(issuer);
  const url = computeDiscoveryUrl(issuer);
  const doc = await fetchDiscoveryDocument(url, 8000);
  validateDiscoveryDocument(doc, issuer);
  return {
    discoveryEndpoint: url,
    authorizationEndpoint: doc.authorization_endpoint,
    tokenEndpoint: doc.token_endpoint,
    jwksEndpoint: doc.jwks_uri,
    userInfoEndpoint: doc.userinfo_endpoint,
  };
}

/** SAML: download IdP metadata XML from a URL (max 200 KB). */
export async function fetchSamlMetadata(url: string) {
  await assertPublicHttps(url);
  const res = await fetch(url, { signal: AbortSignal.timeout(8000), redirect: "error", headers: { accept: "application/samlmetadata+xml, application/xml, text/xml" } });
  if (!res.ok) throw new Error(`The metadata address answered ${res.status}`);
  const text = await res.text();
  if (text.length > 200_000) throw new Error("The metadata file is too big");
  return text;
}

/** The parts of IdP metadata the SSO plugin needs: entity ID, sign-in URL, signing certificate. */
export function parseSamlMetadata(xml: string) {
  const entityId = /entityID\s*=\s*"([^"]+)"/.exec(xml)?.[1] ?? null;
  const sso =
    /<(?:\w+:)?SingleSignOnService[^>]*Binding="urn:oasis:names:tc:SAML:2\.0:bindings:HTTP-Redirect"[^>]*Location="([^"]+)"/.exec(xml)?.[1] ??
    /<(?:\w+:)?SingleSignOnService[^>]*Location="([^"]+)"/.exec(xml)?.[1] ??
    null;
  const cert = /<(?:\w+:)?X509Certificate>\s*([A-Za-z0-9+/=\s]+?)\s*<\/(?:\w+:)?X509Certificate>/.exec(xml)?.[1]?.replace(/\s+/g, "") ?? null;
  return { entityId, ssoUrl: sso, cert };
}

export const pemFromBase64 = (b64: string) => `-----BEGIN CERTIFICATE-----\n${b64.match(/.{1,64}/g)?.join("\n") ?? b64}\n-----END CERTIFICATE-----`;
