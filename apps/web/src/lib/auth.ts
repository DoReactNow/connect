import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { expo } from "@better-auth/expo";
import { emailOTP, organization, twoFactor } from "better-auth/plugins";
import { APIError, createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import { sso } from "@better-auth/sso";
import { and, asc, eq, gt, isNull } from "drizzle-orm";
import { audit, getDb, schema } from "@connect/db";
import { normalizeIp, officeAllowsSignIn, officeLockFor } from "@connect/db/access";
import { dropOrphanPushDevices } from "@connect/db/people";
import { FREE_EMAIL_MESSAGE, isFreeEmail, logError } from "@connect/shared";
import { passwordResetCodeEmail, sendMail, signInCodeEmail } from "./mail";
import { ac, roles } from "./permissions";
import { microsoftEmailVerified } from "./microsoft-email";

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
      // Any Microsoft tenant can put any address in the `email` claim ("nOAuth"), so it only counts when Microsoft
      // says the address is verified. Otherwise drop it: sign-in stops with "no email" instead of opening the account
      // that owns that address. Needs the optional claims xms_edov / verified_primary_email in the Entra app.
      mapProfileToUser: (p: Record<string, unknown>) => {
        const verified = microsoftEmailVerified(p);
        return verified ? { emailVerified: true } : { email: undefined as unknown as string, emailVerified: false };
      },
    };
  return p;
}

/**
 * Work emails only for NEW accounts (Amit 2026-11-26): free / throwaway providers (Gmail, Yahoo, Outlook…) can't
 * create an account unless that address has a pending invite. Existing accounts keep signing in.
 */
async function freeEmailBlocked(email: string): Promise<boolean> {
  const e = email.trim().toLowerCase();
  if (!isFreeEmail(e)) return false;
  if (await db.query.users.findFirst({ where: eq(schema.users.email, e), columns: { id: true } })) return false;
  const inv = await db.query.invitations.findFirst({ where: and(eq(schema.invitations.email, e), eq(schema.invitations.status, "pending"), gt(schema.invitations.expiresAt, new Date())), columns: { id: true } });
  return !inv;
}

/** First organisation the user belongs to (oldest membership). */
async function firstOrgOf(userId: string): Promise<string | null> {
  const m = await db.query.members.findFirst({ where: eq(schema.members.userId, userId), orderBy: asc(schema.members.createdAt) });
  return m?.organizationId ?? null;
}

/**
 * Two-step sign-in (Phase 6): authenticator app (TOTP) + 10 backup codes. Better Auth asks for the code after a
 * password sign-in; we also ask after an email-code sign-in (same hook, one more path). Google / Microsoft sign-ins
 * rely on that provider's own 2-step check. People without a password can turn it on too (allowPasswordless).
 */
function twoStep() {
  const tf = twoFactor({ issuer: "JD Connect", allowPasswordless: true });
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
/**
 * The organization plugin's own endpoints skip Connect's rules (deactivated people, platform owner, seats, audit log,
 * office lock). Connect does invites, roles and removals through its own actions, so from the web only these two
 * stay open: switching org (checked below) and listing your orgs.
 */
const ORG_PATHS_ALLOWED = new Set(["/organization/set-active", "/organization/list"]);

/** Switching org: by id only (or null), and only to an org where you're still an active member. */
async function assertCanSwitchTo(ctx: Parameters<typeof getSessionFromCtx>[0]) {
  const body = (ctx.body ?? {}) as { organizationId?: unknown; organizationSlug?: unknown };
  if (body.organizationSlug !== undefined) throw new APIError("BAD_REQUEST", { message: "Choose the organisation by id" });
  if (body.organizationId === null) return;
  if (typeof body.organizationId !== "string") throw new APIError("BAD_REQUEST", { message: "Choose an organisation" });
  const s = await getSessionFromCtx(ctx);
  if (!s) throw new APIError("UNAUTHORIZED");
  const m = await db.query.members.findFirst({
    where: and(eq(schema.members.organizationId, body.organizationId), eq(schema.members.userId, s.user.id), isNull(schema.members.deactivatedAt)),
    columns: { id: true },
  });
  if (!m) throw new APIError("FORBIDDEN", { message: "You’re not an active member of that organisation" });
}
const SSO_ADMIN_PATHS = ["/sso/register", "/sso/update-provider", "/sso/delete-provider", "/sso/request-domain-verification", "/sso/verify-domain"];

export const auth = betterAuth({
  appName: "JD Connect",
  baseURL: process.env.BETTER_AUTH_URL,
  secret: process.env.BETTER_AUTH_SECRET,
  // Web origin + the phone app's scheme (Phase 4). Expo's exp:// dev links only in development.
  trustedOrigins: [
    ...(process.env.BETTER_AUTH_URL ? [process.env.BETTER_AUTH_URL] : []),
    "connect://",
    "in.jdconnect.app://", // phone build 1.1.0+ returns from Google / Microsoft here (a scheme only Connect uses)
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
  account: { accountLinking: { enabled: true, trustedProviders: async () => ["google", "email-otp", ...(await ssoProviderIds())] } },
  socialProviders: socialProviders(),
  // Client IP for rate limits and "where you're signed in": Traefik sets X-Real-IP to the real address (replacing any
  // client value). The default (x-forwarded-for) could make the whole office one shared bucket, or be spoofed.
  advanced: { ipAddress: { ipAddressHeaders: ["x-real-ip"] } },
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
    // SAML / OIDC single sign-on (R2-8). New people join their org on /start (company domain → "Join", organization_domains),
    // not the plugin's own provisioning, so the default role and audit log stay the same as for email sign-ups.
    sso({ organizationProvisioning: { disabled: true }, providersLimit: 20 }),
    nextCookies(), // must be last
  ],
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      const path = ctx.path ?? "";
      if (ctx.request && SSO_ADMIN_PATHS.some((p) => path.startsWith(p))) throw new APIError("FORBIDDEN", { message: "Set up single sign-on in JD Connect → Settings → Single sign-on" });
      if (ctx.request && path.startsWith("/organization/")) {
        if (!ORG_PATHS_ALLOWED.has(path)) throw new APIError("FORBIDDEN", { message: "Not available" });
        if (path === "/organization/set-active") await assertCanSwitchTo(ctx);
      }
      if (CODE_OR_PASSWORD.has(path) && (await ssoRequiredFor((ctx.body as { email?: unknown } | undefined)?.email)))
        throw new APIError("FORBIDDEN", { message: "Your company signs in with single sign-on. Use “Continue with SSO”." });
      // Work emails only for new accounts: stop before sending a code to a free address with no account / invite
      if ((path === "/email-otp/send-verification-otp" || path === "/sign-in/email-otp") && (await freeEmailBlocked(String((ctx.body as { email?: unknown } | undefined)?.email ?? ""))))
        throw new APIError("FORBIDDEN", { message: FREE_EMAIL_MESSAGE });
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
          throw new APIError("FORBIDDEN", { message: "On this office network only your company’s JD Connect accounts can sign in. Use your work email." });
        }
      }
    }),
  },
  databaseHooks: {
    user: {
      create: {
        // Same rule for Google / Microsoft / single sign-on: no new account on a free email without an invite
        before: async (user) => {
          if (await freeEmailBlocked(user.email)) throw new APIError("FORBIDDEN", { message: FREE_EMAIL_MESSAGE });
        },
      },
    },
    session: {
      create: {
        before: async (session, ctx) => {
          // "Require SSO" also covers Google / Microsoft: a leaver switched off in the company's identity provider
          // mustn't get back in with a Google account on the same email. (SSO itself returns on /sso/callback/…)
          const path = ctx?.path ?? "";
          if (path === "/sign-in/social" || path.startsWith("/callback/")) {
            const u = await db.query.users.findFirst({ where: eq(schema.users.id, session.userId), columns: { email: true } });
            if (u && (await ssoRequiredFor(u.email))) throw new APIError("FORBIDDEN", { message: "Your company signs in with single sign-on. Use “Continue with SSO”." });
          }
          const s = session as typeof session & { activeOrganizationId?: string | null };
          if (s.activeOrganizationId) return;
          // Not in an organisation yet → the app sends them to /start ("Join JD Fusion" / create one)
          return { data: { ...session, activeOrganizationId: await firstOrgOf(session.userId) } };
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
      // Sign-out, "sign out other devices", password reset, expiry: the phone registered with that session stops
      // getting pushes (its mobile_devices row cascades with the session; older rows without one are cleaned here).
      delete: {
        after: async (session) => {
          await dropOrphanPushDevices(db, session.userId).catch((err) => logError("web", "push device cleanup failed", err));
        },
      },
    },
  },
});

export type Session = typeof auth.$Infer.Session;
