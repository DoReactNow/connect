/**
 * Sign-in and organisation tables used by Better Auth (email code, Google, Microsoft, organisations).
 * Field names (the JS keys) must match what Better Auth expects; column names are snake_case.
 */
import { boolean, index, integer, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

export const users = pgTable("users", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  twoFactorEnabled: boolean("two_factor_enabled").default(false), // Better Auth two-factor plugin (Phase 6)
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const sessions = pgTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    token: text("token").notNull().unique(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    activeOrganizationId: text("active_organization_id"),
  },
  (t) => [index("sessions_user_id_idx").on(t.userId)],
);

export const accounts = pgTable(
  "accounts",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
    scope: text("scope"),
    password: text("password"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("accounts_user_id_idx").on(t.userId)],
);

export const verifications = pgTable(
  "verifications",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("verifications_identifier_idx").on(t.identifier)],
);

/** An organisation = one company (tenant). Every app table carries organization_id. */
export const organizations = pgTable("organizations", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  logo: text("logo"),
  createdAt: createdAt(),
  metadata: text("metadata"),
});

/** Membership of a user in an organisation, with their role (see ROLES in ../roles.ts). */
export const members = pgTable(
  "members",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text("role").notNull().default("member"),
    createdAt: createdAt(),
    // Phase 6: an admin can switch someone off without deleting their messages/tasks. Deactivated = no access.
    deactivatedAt: timestamp("deactivated_at", { withTimezone: true }),
    deactivatedBy: text("deactivated_by"),
    lastActiveAt: timestamp("last_active_at", { withTimezone: true }), // updated at most every few minutes
    // Round 2 (R2-6): a client = an outside customer invited as a guest. Everyone sees an "External" badge.
    external: boolean("external").notNull().default(false),
  },
  (t) => [
    index("members_organization_id_idx").on(t.organizationId),
    index("members_user_id_idx").on(t.userId),
    uniqueIndex("members_org_user_uniq").on(t.organizationId, t.userId),
  ],
);

export const invitations = pgTable(
  "invitations",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    role: text("role"),
    status: text("status").notNull().default("pending"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
    inviterId: text("inviter_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    // Phase 6: invite links (status: pending | accepted | revoked; "expired" = pending past expiresAt)
    name: text("name"), // from the CSV import, used as their display name if they have none yet
    teamId: text("team_id"), // team (org.ts teams.id) to add them to when they accept
    lastSentAt: timestamp("last_sent_at", { withTimezone: true }),
    sendCount: integer("send_count").notNull().default(0),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    acceptedUserId: text("accepted_user_id"),
    external: boolean("external").notNull().default(false), // "Client" invite (R2-6): they join as a guest marked external
  },
  (t) => [index("invitations_organization_id_idx").on(t.organizationId), index("invitations_email_idx").on(t.email)],
);

/** TOTP secret + hashed backup codes for two-step sign-in (Better Auth two-factor plugin). */
export const twoFactors = pgTable(
  "two_factors",
  {
    id: text("id").primaryKey(),
    secret: text("secret").notNull(),
    backupCodes: text("backup_codes").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    verified: boolean("verified").default(true),
    failedVerificationCount: integer("failed_verification_count").default(0),
    lockedUntil: timestamp("locked_until", { withTimezone: true }),
  },
  (t) => [index("two_factors_user_id_idx").on(t.userId), index("two_factors_secret_idx").on(t.secret)],
);

/**
 * Single sign-on (R2-8): one row per company identity provider (SAML or OIDC), managed by Better Auth's SSO plugin
 * (@better-auth/sso). The JS keys are the plugin's field names. oidc_config / saml_config hold JSON written by the
 * plugin (including the OIDC client secret) — never log or send them to the browser. Not readable by connect_app.
 */
export const ssoProviders = pgTable(
  "sso_providers",
  {
    id: text("id").primaryKey(),
    issuer: text("issuer").notNull(),
    oidcConfig: text("oidc_config"),
    samlConfig: text("saml_config"),
    userId: text("user_id").references(() => users.id, { onDelete: "set null" }), // who set it up
    providerId: text("provider_id").notNull().unique(), // in the callback URL: /api/auth/sso/callback/<providerId>
    organizationId: text("organization_id").references(() => organizations.id, { onDelete: "cascade" }),
    domain: text("domain").notNull(), // must be one of the organisation's domains (organization_domains)
    // Ours (the plugin leaves these alone):
    requireSso: boolean("require_sso").notNull().default(false), // people with this email domain can't use a code or password (owners still can)
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("sso_providers_org_idx").on(t.organizationId), index("sso_providers_domain_idx").on(t.domain)],
);

/**
 * Desktop sign-in hand-off (Google / Microsoft / SSO open in the normal browser, because Google blocks sign-in
 * inside Electron). The browser, once signed in, gets a one-time code (~60 s) bound to the desktop's challenge
 * (sha256 of a secret only the desktop app knows) and to the browser's session; the desktop trades code + secret
 * for a session of its own (apps/web/src/app/api/desktop/exchange). Only the sha256 of the code is stored.
 * System table (no organisation, not readable by connect_app), like sessions.
 */
export const desktopHandoffs = pgTable(
  "desktop_handoffs",
  {
    codeHash: text("code_hash").primaryKey(),
    challenge: text("challenge").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    sessionId: text("session_id")
      .notNull()
      .references(() => sessions.id, { onDelete: "cascade" }), // signing out in the browser cancels the hand-off
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("desktop_handoffs_expires_idx").on(t.expiresAt)],
);
