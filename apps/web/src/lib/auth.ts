import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { expo } from "@better-auth/expo";
import { emailOTP, organization, twoFactor } from "better-auth/plugins";
import { and, asc, eq } from "drizzle-orm";
import { audit, getDb, schema } from "@connect/db";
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
    },
  }),
  session: { expiresIn: 60 * 60 * 24 * 30, updateAge: 60 * 60 }, // 30 days unused; "last used" refreshed hourly (Settings → Security → Session timeout reads it)
  // Password sign-in (2026-11-24, Amit): for people who don't want a code every time. No sign-up with a password —
  // people still join by invite / company domain with an email code; anyone can then set a password with
  // "Forgot / set password" (email code → new password).
  emailAndPassword: { enabled: true, disableSignUp: true, minPasswordLength: 8, maxPasswordLength: 128, revokeSessionsOnPasswordReset: true },
  account: { accountLinking: { enabled: true, trustedProviders: ["google", "microsoft", "email-otp"] } },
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
    nextCookies(), // must be last
  ],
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
    },
  },
});

export type Session = typeof auth.$Infer.Session;
