/**
 * Organisation structure and access (Phase 3): teams, locations, people's profile in the org, personal time zone,
 * IP access rules, org-wide settings.
 */
import { sql } from "drizzle-orm";
import { boolean, index, integer, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { organizations, users } from "./auth";

const ts = (name: string) => timestamp(name, { withTimezone: true });
const createdAt = () => ts("created_at").notNull().defaultNow();
const orgId = () =>
  text("organization_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" });

/** Personal settings that follow the person across organisations. */
export const userPrefs = pgTable("user_prefs", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  timezone: text("timezone").notNull().default("Asia/Kolkata"), // shown + entered dates, reminders
  theme: text("theme").$type<"system" | "light" | "dark">().notNull().default("light"), // web + phone app; light unless the person picks another
  clock: text("clock").$type<"12h" | "24h">().notNull().default("12h"), // Settings → Appearance → Clock
  weekStart: text("week_start").$type<"mon" | "sun">().notNull().default("mon"), // Settings → Appearance → Week starts on
  // Round 2 (R2-10) Settings → Appearance: web + phone
  density: text("density").$type<"comfortable" | "compact">().notNull().default("comfortable"),
  textSize: text("text_size").$type<"small" | "default" | "large">().notNull().default("default"),
  accent: text("accent").$type<"indigo" | "blue" | "green" | "amber" | "rose">().notNull().default("indigo"),
  language: text("language").$type<"en" | "hi">().notNull().default("en"), // R2-11: app language (web + phone)
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const locations = pgTable(
  "locations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: orgId(),
    name: text("name").notNull(), // "Noida office"
    timezone: text("timezone").notNull().default("Asia/Kolkata"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("locations_org_name_uniq").on(t.organizationId, t.name)],
);

export const teams = pgTable(
  "teams",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: orgId(),
    name: text("name").notNull(), // "Sales – Night shift"
    description: text("description"),
    locationId: uuid("location_id").references(() => locations.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("teams_org_name_uniq").on(t.organizationId, t.name)],
);

export const teamMembers = pgTable(
  "team_members",
  {
    organizationId: orgId(),
    teamId: uuid("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text("role").notNull().default("member"), // "member" | "manager"
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.teamId, t.userId] }), index("team_members_user_idx").on(t.organizationId, t.userId)],
);

/** A person inside one organisation: job title, location. */
export const memberProfiles = pgTable(
  "member_profiles",
  {
    organizationId: orgId(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: text("title"),
    locationId: uuid("location_id").references(() => locations.id, { onDelete: "set null" }),
    // Office profile (2026-11-25): what colleagues see on your profile. Visibility: "everyone" | "admins" | "me"
    department: text("department"),
    workPhone: text("work_phone"),
    workPhoneVisibility: text("work_phone_visibility").notNull().default("everyone"),
    mobilePhone: text("mobile_phone"),
    mobilePhoneVisibility: text("mobile_phone_visibility").notNull().default("admins"),
    emailVisibility: text("email_visibility").notNull().default("everyone"),
    pronouns: text("pronouns"),
    about: text("about"), // "About me", up to 300 characters
    birthday: text("birthday"), // "MM-DD" (no year)
    birthdayVisibility: text("birthday_visibility").notNull().default("everyone"),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.organizationId, t.userId] })],
);

/** Organisation-wide settings that aren't module-specific. */
export const orgSettings = pgTable("org_settings", {
  organizationId: text("organization_id")
    .primaryKey()
    .references(() => organizations.id, { onDelete: "cascade" }),
  taskPrefix: text("task_prefix").notNull().default("T"), // "JD" → JD-1
  // IP access control
  ipMode: text("ip_mode").notNull().default("off"), // "off" | "allowlist" (block rules always apply)
  ipExemptRoles: text("ip_exempt_roles").array().notNull().default(sql`'{owner}'::text[]`),
  ipExemptUserIds: text("ip_exempt_user_ids").array().notNull().default(sql`'{}'::text[]`),
  // Office network lock (2026-11-26): from our allow-listed office addresses only this organisation can be used
  officeLock: boolean("office_lock").notNull().default(false),
  appLock: text("app_lock").$type<"allowed" | "off">().notNull().default("allowed"), // phone app fingerprint/face/PIN lock
  require2fa: boolean("require_2fa").notNull().default(false), // Phase 6: everyone must set up two-step sign-in
  sessionTimeoutDays: integer("session_timeout_days"), // sign out after this many days unused (null = 30, Better Auth's limit)
  // Phase 6: reusable invite link /join/<token> (null = switched off). Domains: who may join with it ([] = anyone with the link)
  inviteLinkToken: text("invite_link_token").unique(),
  inviteLinkDomains: text("invite_link_domains").array().notNull().default(sql`'{}'::text[]`),
  updatedAt: ts("updated_at").notNull().defaultNow(),
  updatedBy: text("updated_by").references(() => users.id, { onDelete: "set null" }),
});

/** IP rules. location_id null = whole organisation; set = only people at that location. */
export const ipRules = pgTable(
  "ip_rules",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: orgId(),
    kind: text("kind").notNull(), // "allow" | "block"
    cidr: text("cidr").notNull(), // "203.0.113.7/32", "2405:201::/32"
    label: text("label"), // "Noida office fibre"
    locationId: uuid("location_id").references(() => locations.id, { onDelete: "cascade" }),
    enabled: boolean("enabled").notNull().default(true),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("ip_rules_org_idx").on(t.organizationId)],
);

// ───────────── Custom roles (Step 5, 2026-11-25) ─────────────

/**
 * An organisation's own role on top of the built-in ones (owner/admin/manager/member/guest/client), e.g.
 * "Sales lead": starts from a built-in role and adds or removes named permissions (packages/db/src/people/permissions.ts).
 */
export const orgRoles = pgTable(
  "org_roles",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description"),
    baseRole: text("base_role").notNull().default("member"),
    grants: text("grants").array().notNull().default(sql`'{}'::text[]`),
    revokes: text("revokes").array().notNull().default(sql`'{}'::text[]`),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("org_roles_org_name_uniq").on(t.organizationId, t.name)],
);

/** Which custom role a person has in an organisation (at most one; none = just their built-in role). */
export const memberCustomRoles = pgTable(
  "member_custom_roles",
  {
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    roleId: uuid("role_id")
      .notNull()
      .references(() => orgRoles.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.organizationId, t.userId] })],
);

/**
 * An organisation's own permissions for the built-in roles Manager, Member and Guest (Settings → Roles, 2026-12-09):
 * changes against the code's defaults (BUILTIN_PERMISSIONS) — turned on (grants) or off (revokes). No row = the
 * defaults. Custom roles starting from that role follow it too. Owners and admins always have everything.
 */
export const orgRoleDefaults = pgTable(
  "org_role_defaults",
  {
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    role: text("role").notNull(),
    grants: text("grants").array().notNull().default(sql`'{}'::text[]`),
    revokes: text("revokes").array().notNull().default(sql`'{}'::text[]`),
    updatedBy: text("updated_by"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.organizationId, t.role] })],
);

// ───────────── Workspace export (R2-7) ─────────────

/**
 * "Export everything" (Settings → Export). The worker builds a ZIP into file storage (FILES_DIR/exports/…); the
 * download link works for 7 days. status: queued | running | done | failed | expired.
 */
export const exportJobs = pgTable(
  "export_jobs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    requestedBy: text("requested_by").references(() => users.id, { onDelete: "set null" }),
    allDms: boolean("all_dms").notNull().default(false), // owners: every DM; others: only DMs they're in
    status: text("status").notNull().default("queued"),
    fileKey: text("file_key"),
    sizeBytes: integer("size_bytes"),
    counts: text("counts"), // JSON summary: { channels, dms, messages, files, tasks, leads, members }
    error: text("error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
  },
  (t) => [index("export_jobs_org_idx").on(t.organizationId, t.createdAt)],
);
