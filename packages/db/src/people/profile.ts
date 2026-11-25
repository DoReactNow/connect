/**
 * Office profile (2026-11-25): job title, department, office location, phones, email, pronouns, birthday, "About me"
 * and a photo. People choose who sees their phones / email / birthday: everyone in the organisation, admins only,
 * or only themselves. Used by the website (Settings → Profile, the profile panel) and the phone app (Edit profile,
 * person screen) so both show the same thing.
 */
import { and, eq, inArray, sql } from "drizzle-orm";
import * as schema from "../schema/index";
import type { Tx } from "../leads/core";

export const VISIBILITIES = ["everyone", "admins", "me"] as const;
export type Visibility = (typeof VISIBILITIES)[number];

export type ProfileInput = {
  title?: string | null;
  department?: string | null;
  locationId?: string | null;
  workPhone?: string | null;
  workPhoneVisibility?: Visibility;
  mobilePhone?: string | null;
  mobilePhoneVisibility?: Visibility;
  emailVisibility?: Visibility;
  pronouns?: string | null;
  about?: string | null;
  birthday?: string | null; // "MM-DD"
  birthdayVisibility?: Visibility;
};

export class ProfileError extends Error {}

const clean = (v: unknown, max: number) => {
  if (v == null) return null;
  const s = String(v).replace(/\s+/g, " ").trim();
  return s ? s.slice(0, max) : null;
};
const vis = (v: unknown): Visibility | undefined => (VISIBILITIES as readonly unknown[]).includes(v) ? (v as Visibility) : undefined;
/** Phone numbers: digits, spaces, + - ( ) . only; 6–20 digits. */
export function cleanPhone(v: unknown): string | null {
  const s = clean(v, 32);
  if (!s) return null;
  if (!/^[+\d\s().-]+$/.test(s)) throw new ProfileError("Phone numbers can only have digits, spaces and + - ( )");
  const digits = s.replace(/\D/g, "").length;
  if (digits < 6 || digits > 20) throw new ProfileError("That phone number looks too short or too long");
  return s;
}
/** Birthday as "MM-DD" (accepts "MM-DD" or "YYYY-MM-DD" from a date picker; the year is dropped). */
export function cleanBirthday(v: unknown): string | null {
  const s = clean(v, 10);
  if (!s) return null;
  const m = s.match(/^(?:\d{4}-)?(\d{2})-(\d{2})$/);
  if (!m) throw new ProfileError("Pick a day and month for your birthday");
  const mm = Number(m[1]), dd = Number(m[2]);
  const days = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mm - 1];
  if (!days || dd < 1 || dd > days) throw new ProfileError("That date doesn't exist");
  return `${m[1]}-${m[2]}`;
}

/** Save your own profile in one organisation. Only the fields present in `input` change. */
export async function saveOfficeProfile(tx: Tx, organizationId: string, userId: string, input: ProfileInput) {
  const set: Partial<typeof schema.memberProfiles.$inferInsert> = {};
  if ("title" in input) set.title = clean(input.title, 80);
  if ("department" in input) set.department = clean(input.department, 80);
  if ("pronouns" in input) set.pronouns = clean(input.pronouns, 30);
  if ("about" in input) {
    const a = input.about == null ? null : String(input.about).trim();
    if (a && a.length > 300) throw new ProfileError("Keep “About me” under 300 characters");
    set.about = a || null;
  }
  if ("workPhone" in input) set.workPhone = cleanPhone(input.workPhone);
  if ("mobilePhone" in input) set.mobilePhone = cleanPhone(input.mobilePhone);
  if ("birthday" in input) set.birthday = cleanBirthday(input.birthday);
  if ("locationId" in input) {
    if (input.locationId) {
      const loc = await tx.query.locations.findFirst({ where: and(eq(schema.locations.id, input.locationId), eq(schema.locations.organizationId, organizationId)) });
      if (!loc) throw new ProfileError("Pick an office from the list");
    }
    set.locationId = input.locationId || null;
  }
  for (const k of ["workPhoneVisibility", "mobilePhoneVisibility", "emailVisibility", "birthdayVisibility"] as const) {
    if (k in input) {
      const v = vis(input[k]);
      if (!v) throw new ProfileError("Pick who can see it");
      set[k] = v;
    }
  }
  await tx
    .insert(schema.memberProfiles)
    .values({ organizationId, userId, ...set })
    .onConflictDoUpdate({ target: [schema.memberProfiles.organizationId, schema.memberProfiles.userId], set: { ...set, updatedAt: new Date() } });
}

/** Your own profile, every field (for the edit screens), plus the organisation's offices to pick from. */
export async function myOfficeProfile(tx: Tx, organizationId: string, userId: string) {
  const p = await tx.query.memberProfiles.findFirst({ where: and(eq(schema.memberProfiles.organizationId, organizationId), eq(schema.memberProfiles.userId, userId)) });
  const locations = await tx.select({ id: schema.locations.id, name: schema.locations.name }).from(schema.locations).where(eq(schema.locations.organizationId, organizationId)).orderBy(schema.locations.name);
  return {
    title: p?.title ?? "",
    department: p?.department ?? "",
    locationId: p?.locationId ?? "",
    workPhone: p?.workPhone ?? "",
    workPhoneVisibility: (p?.workPhoneVisibility ?? "everyone") as Visibility,
    mobilePhone: p?.mobilePhone ?? "",
    mobilePhoneVisibility: (p?.mobilePhoneVisibility ?? "admins") as Visibility,
    emailVisibility: (p?.emailVisibility ?? "everyone") as Visibility,
    pronouns: p?.pronouns ?? "",
    about: p?.about ?? "",
    birthday: p?.birthday ?? "",
    birthdayVisibility: (p?.birthdayVisibility ?? "everyone") as Visibility,
    locations,
  };
}

/**
 * Someone's profile as `viewer` may see it: everyone sees title, department, office, pronouns, about; phones, email
 * and birthday follow the person's choice (admins = owners/admins of the organisation; you always see your own).
 * Guests and clients only see people they share a conversation with — callers check that before calling.
 */
export async function officeProfileFor(tx: Tx, organizationId: string, personId: string, viewer: { userId: string; role: string }) {
  const p = await tx.query.memberProfiles.findFirst({ where: and(eq(schema.memberProfiles.organizationId, organizationId), eq(schema.memberProfiles.userId, personId)) });
  const self = viewer.userId === personId;
  const admin = viewer.role === "owner" || viewer.role === "admin";
  const may = (v: string | null | undefined, d: Visibility) => {
    const x = (v ?? d) as Visibility;
    return self || x === "everyone" || (x === "admins" && admin);
  };
  const location = p?.locationId ? await tx.query.locations.findFirst({ where: eq(schema.locations.id, p.locationId) }) : null;
  const user = await tx.query.users.findFirst({ where: eq(schema.users.id, personId), columns: { email: true, image: true } });
  return {
    title: p?.title ?? null,
    department: p?.department ?? null,
    location: location?.name ?? null,
    locationTimezone: location?.timezone ?? null,
    pronouns: p?.pronouns ?? null,
    about: p?.about ?? null,
    image: user?.image ?? null,
    email: may(p?.emailVisibility, "everyone") ? (user?.email ?? null) : null,
    workPhone: may(p?.workPhoneVisibility, "everyone") ? (p?.workPhone ?? null) : null,
    mobilePhone: may(p?.mobilePhoneVisibility, "admins") ? (p?.mobilePhone ?? null) : null,
    birthday: may(p?.birthdayVisibility, "everyone") ? (p?.birthday ?? null) : null,
  };
}

/** Departments already used in the organisation (suggestions while typing). */
export async function departmentsIn(tx: Tx, organizationId: string) {
  const rows = await tx.execute<{ d: string }>(sql`select distinct department as d from member_profiles where organization_id = ${organizationId} and department is not null order by 1 limit 50`);
  return [...rows].map((r) => r.d);
}


/**
 * People whose email `viewer` may NOT see (they chose "Admins only" or "Only me"). Owners/admins see every email;
 * you always see your own. Used to blank emails in people lists (chat directory, tasks, search, People page).
 */
export async function hiddenEmailIds(tx: Tx, organizationId: string, viewer: { userId: string; role?: string | null }) {
  let role = viewer.role;
  if (role == null) role = (await tx.query.members.findFirst({ where: and(eq(schema.members.organizationId, organizationId), eq(schema.members.userId, viewer.userId)), columns: { role: true } }))?.role ?? "member";
  if (role === "owner" || role === "admin") return new Set<string>();
  const rows = await tx
    .select({ id: schema.memberProfiles.userId })
    .from(schema.memberProfiles)
    .where(and(eq(schema.memberProfiles.organizationId, organizationId), inArray(schema.memberProfiles.emailVisibility, ["admins", "me"])));
  return new Set(rows.map((r) => r.id).filter((id) => id !== viewer.userId));
}

/** Title, department and office for many people at once (people lists). Everyone in the organisation may see these. */
export async function officeCards(tx: Tx, organizationId: string, userIds: string[]) {
  const out = new Map<string, { title: string | null; department: string | null; location: string | null }>();
  if (!userIds.length) return out;
  const rows = await tx
    .select({ userId: schema.memberProfiles.userId, title: schema.memberProfiles.title, department: schema.memberProfiles.department, location: schema.locations.name })
    .from(schema.memberProfiles)
    .leftJoin(schema.locations, eq(schema.locations.id, schema.memberProfiles.locationId))
    .where(and(eq(schema.memberProfiles.organizationId, organizationId), inArray(schema.memberProfiles.userId, userIds)));
  for (const r of rows) out.set(r.userId, { title: r.title, department: r.department, location: r.location ?? null });
  return out;
}
