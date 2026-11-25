import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { expo } from "@better-auth/expo";
import { emailOTP, organization, twoFactor } from "better-auth/plugins";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { sso } from "@better-auth/sso";
import { and, asc, eq } from "drizzle-orm";
import { audit, getDb, schema } from "@connect/db";
import { normalizeIp, officeAllowsSignIn, officeLockFor } from "@connect/db/access";
import { logError } from "@connect/shared";
import { passwordResetCodeEmail, sendMail, signInCodeEmail } from "./mail";
import { ac, roles } from "./permissions";

const db = getDb();

type SocialProviders = NonNullable<Parameters<typeof betterAuth>[0]["socialProviders"]>;

/** Google / Microsoft sign-in switch on only when their keys are in .env. */
export function enabledProviders() {
  return {
    google: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
    microsoft: Boolean(process.env.MICROSOFT_CLIENT_ID && process.env.MICROSOFT_CLIENT_SECRET),
  };
}

function socialProviders(): SocialProviders {
  const p: SocialProviders = {};
  const on = enabledProviders();
  if (on.google) p.google = { clientId: process.env.GOOGLE_CLIENT_ID!, clientSecret: process.env.GOOGLE_CLIENT_SECRET! };
  if (on.microsoft)
    p.microsoft = {
      clientId: process.env.MICROSOFT_CLIENT_ID!,
      clientSecret: process.env.MICROSOFT_CLIENT_SECRET!,
      tenantId: process.env.MICROSOFT_TENANT_ID ?? "common", // "common" = any work or personal Microsoft account
    };
  return p;
}

/** First organisation the user belongs to (oldest membership). */
async function firstOrgOf(userId: string): Promise<string | null> {
  const m = await db.query.members.findFirst({ where: eq(schema.members.userId, userId), orderBy: asc(schema.members.createdAt) });
  return m?.organizationId ?? null;
}

/** Staff whose email domain is registered to an org (jdfusion.in → JD Fusion) join it automatically. */
async function autoJoinByDomain(user: { id: string; email: string }) {
  const domain = user.email.split("@")[1]?.toLowerCase();
  if (!domain) return;
  const d = await db.query.organizationDomains.findFirst({ where: eq(schema.organizationDomains.domain, domain) });
  if (!d) return;
  const existing = await db.query.members.findFirst({
    where: and(eq(schema.members.organizationId, d.organizationId), eq(schema.members.userId, user.id)),
  });
  if (existing) return;
  // Someone an admin removed doesn't come back just by signing in again
  const removed = await db.query.auditLog.findFirst({
    where: and(eq(schema.auditLog.organizationId, d.organizationId), eq(schema.auditLog.action, "member.removed"), eq(schema.auditLog.targetId, user.id)),
  });
  if (removed) return;
  await db.insert(schema.members).values({ id: crypto.randomUUID(), organizationId: d.organizationId, userId: user.id, role: d.defaultRole });
  await audit(db, { organizationId: d.organizationId, actorUserId: user.id, action: "member.joined", data: { via: "email-domain", domain } });
}

/**
 * Two-step sign-in (Phase 6): authenticator app (TOTP) + 10 backup codes. Better Auth asks for the code after a
 * password sign-in; we also ask after an email-code sign-in (same hook, one more path). Google / Microsoft sign-ins
 * rely on that provider's own 2-step check. People without a password can turn it on too (allowPasswordless).
 */
function twoStep() {
  const tf = twoFactor({ issuer: "Connect", allowPasswordless: true });
  const hook = tf.hooks.after[0]!;
  const base = hook.matcher;
  hook.matcher = (ctx) => base(ctx) || ctx.path === "/sign-in/email-otp";
  return tf;
}

// ---------- Single sign-on (R2-8, @better-auth/sso) ----------

/** SSO provider ids, trusted for linking to an existing account with the same email. Only owners can add providers,
 *  only for their organisation's own domains (Settings → Single sign-on), so their email claims can be trusted. */
let ssoIdsCache: { at: number; ids: string[] } | null = null;
async function ssoProviderIds() {
  if (ssoIdsCache && Date.now() - ssoIdsCache.at < 60_000) return ssoIdsCache.ids;
  const rows = await db.select({ id: schema.ssoProviders.providerId }).from(schema.ssoProviders);
  ssoIdsCache = { at: Date.now(), ids: rows.map((r) => r.id) };
  return ssoIdsCache.ids;
}
export const clearSsoCache = () => void (ssoIdsCache = null);

/** Is there any SSO provider at all (shows "Continue with SSO" on the sign-in page)? */
export async function ssoAvailable() {
  return (await ssoProviderIds()).length > 0;
}

const domainOf = (email: unknown) => (typeof email === "string" ? email.trim().toLowerCase().split("@")[1] ?? "" : "");

/**
 * "Require SSO for this domain": people with that email domain can't sign in with a code or a password — except
 * the organisation's owners, so a broken identity provider can't lock everyone out (same idea as D09).
 */
async function ssoRequiredFor(email: unknown): Promise<boolean> {
  const domain = domainOf(email);
  if (!domain) return false;
  const rows = await db.select({ orgId: schema.ssoProviders.organizationId, domain: schema.ssoProviders.domain }).from(schema.ssoProviders).where(eq(schema.ssoProviders.requireSso, true));
  const hit = rows.find((r) => r.domain.split(",").map((d) => d.trim().toLowerCase()).includes(domain));
  if (!hit?.orgId) return false;
  const u = await db.query.users.findFirst({ where: eq(schema.users.email, String(email).trim().toLowerCase()), columns: { id: true } });
  if (u) {
    const m = await db.query.members.findFirst({ where: and(eq(schema.members.organizationId, hit.orgId), eq(schema.members.userId, u.id)), columns: { role: true } });
    if (m?.role === "owner") return false;
  }
  return true;
}

const CODE_OR_PASSWORD = new Set(["/sign-in/email", "/sign-in/email-otp", "/email-otp/send-verification-otp", "/email-otp/request-password-reset", "/email-otp/reset-password"]);
// Provider set-up goes only through Settings → Single sign-on (server code checks owner + verified domain first).
const SSO_ADMIN_PATHS = ["/sso/register", "/sso/update-provider", "/sso/delete-provider", "/sso/request-domain-verification", "/sso/verify-domain"];

export const auth = betterAuth({
  appName: "Connect",
  baseURL: process.env.BETTER_AUTH_URL,
  secret: process.env.BETTER_AUTH_SECRET,
  // Web origin + the phone app's scheme (Phase 4). Expo's exp:// dev links only in development.
  trustedOrigins: [
    ...(process.env.BETTER_AUTH_URL ? [process.env.BETTER_AUTH_URL] : []),
    "connect://",
    ...(process.env.NODE_ENV === "development" ? ["exp://", "exp://**"] : []),
  ],
  telemetry: { enabled: false },
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: {
      user: schema.users,
      session: schema.sessions,
      account: schema.accounts,
      verification: schema.verifications,
      organization: schema.organizations,
      member: schema.members,
      invitation: schema.invitations,
      twoFactor: schema.twoFactors,
      ssoProvider: schema.ssoProviders,
    },
  }),
  session: { expiresIn: 60 * 60 * 24 * 30, updateAge: 60 * 60 }, // 30 days unused; "last used" refreshed hourly (Settings → Security → Session timeout reads it)
  // Password sign-in (2026-11-24, Amit): for people who don't want a code every time. No sign-up with a password —
  // people still join by invite / company domain with an email code; anyone can then set a password with
  // "Forgot / set password" (email code → new password).
  emailAndPassword: { enabled: true, disableSignUp: true, minPasswordLength: 8, maxPasswordLength: 128, revokeSessionsOnPasswordReset: true },
  account: { accountLinking: { enabled: true, trustedProviders: async () => ["google", "microsoft", "email-otp", ...(await ssoProviderIds())] } },
  socialProviders: socialProviders(),
  rateLimit: {
    enabled: true,
    window: 60,
    max: 100,
    customRules: {
      "/email-otp/send-verification-otp": { window: 60, max: 3 },
      "/email-otp/request-password-reset": { window: 60, max: 3 },
      "/sign-in/email": { window: 60, max: 5 }, // slow down password guessing
    },
  },
  plugins: [
    twoStep(),
    expo(), // phone app: session cookie kept in the device's secure storage
    emailOTP({
      otpLength: 6,
      expiresIn: 600, // 10 minutes
      allowedAttempts: 5,
      storeOTP: "hashed",
      async sendVerificationOTP({ email, otp, type }) {
        try {
          await sendMail({ to: email, ...(type === "forget-password" ? passwordResetCodeEmail(otp) : signInCodeEmail(otp)) });
          console.log(JSON.stringify({ level: "info", service: "web", message: "sign-in code emailed", to: email, time: new Date().toISOString() }));
        } catch (err) {
          // Sent in the background, so the browser can't show this — it must be visible in `docker logs connect-app-web`.
          logError("web", "sign-in code email FAILED", err, { to: email, smtpUser: process.env.SMTP_USER ? "set" : "MISSING" });
          throw err;
        }
      },
    }),
    organization({
      ac,
      roles,
      allowUserToCreateOrganization: false, // orgs are created by seed/admin until self-serve sign-up (Phase 6)
    }),
    // SAML / OIDC single sign-on (R2-8). New people join their org through autoJoinByDomain (organization_domains),
    // not the plugin's own provisioning, so the default role and audit log stay the same as for email sign-ups.
    sso({ organizationProvisioning: { disabled: true }, providersLimit: 20 }),
    nextCookies(), // must be last
  ],
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      const path = ctx.path ?? "";
      if (ctx.request && SSO_ADMIN_PATHS.some((p) => path.startsWith(p))) throw new APIError("FORBIDDEN", { message: "Set up single sign-on in Connect → Settings → Single sign-on" });
      if (CODE_OR_PASSWORD.has(path) && (await ssoRequiredFor((ctx.body as { email?: unknown } | undefined)?.email)))
        throw new APIError("FORBIDDEN", { message: "Your company signs in with single sign-on. Use “Continue with SSO”." });
      // Office network lock: on a company's office network only that company's people can sign in (Settings → Access)
      if (CODE_OR_PASSWORD.has(path)) {
        const email = String((ctx.body as { email?: unknown } | undefined)?.email ?? "").trim().toLowerCase();
        const h = ctx.headers ?? ctx.request?.headers;
        const ip = normalizeIp(h?.get("x-real-ip") ?? h?.get("x-forwarded-for")?.split(",")[0]) ?? (process.env.NODE_ENV === "production" ? null : "127.0.0.1");
        const lock = email ? await officeLockFor(db, ip, { email }) : ({ locked: false } as const);
        if (!officeAllowsSignIn(lock)) {
          if (lock.locked)
            for (const orgId of lock.lockOrgIds)
              await audit(db, { organizationId: orgId, action: "access.office_lock_blocked", ipAddress: ip, data: { what: "sign_in", email } }).catch(() => {});
          throw new APIError("FORBIDDEN", { message: "On this office network only your company’s Connect accounts can sign in. Use your work email." });
        }
      }
    }),
  },
  databaseHooks: {
    user: {
      create: {
        after: async (user) => {
          try {
            await autoJoinByDomain(user);
          } catch (err) {
            logError("web", "auto-join failed", err, { userId: user.id });
          }
        },
      },
    },
    session: {
      create: {
        before: async (session) => {
          const s = session as typeof session & { activeOrganizationId?: string | null };
          if (s.activeOrganizationId) return;
          let orgId = await firstOrgOf(session.userId);
          // Not in any organisation yet (e.g. signed in before their company domain was added): join by domain now
          if (!orgId) {
            const u = await db.query.users.findFirst({ where: eq(schema.users.id, session.userId), columns: { id: true, email: true } });
            if (u) await autoJoinByDomain(u).catch((err) => logError("web", "auto-join failed", err, { userId: u.id }));
            orgId = await firstOrgOf(session.userId);
          }
          return { data: { ...session, activeOrganizationId: orgId } };
        },
        after: async (session) => {
          const s = session as typeof session & { activeOrganizationId?: string | null };
          await audit(db, {
            organizationId: s.activeOrganizationId ?? null,
            actorUserId: session.userId,
            action: "auth.sign_in",
            ipAddress: session.ipAddress ?? null,
            data: { userAgent: session.userAgent ?? null },
          }).catch((err) => logError("web", "audit failed", err));
        },
      },
    },
  },
});

export type Session = typeof auth.$Infer.Session;
