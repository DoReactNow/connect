/**
 * Website → Connect events (docs/LEAD_SYNC_API.md). Signature checking and idempotency happen in the HTTP route;
 * this file turns a verified event into database changes and collects side effects.
 */
import { and, desc, eq, gte, isNull, or, sql } from "drizzle-orm";
import * as schema from "../schema/index";
import { LEAD_KINDS, LEAD_STATUSES } from "../schema/leads";
import type { Db } from "../index";
import { queueOutgoing } from "../integrations/outbox";
import { filterCanSee } from "./access";
import {
  addEvent,
  adminIds,
  assignLead,
  createNotification,
  deleteLead,
  getLeadSettings,
  leadLabel,
  leadSummary,
  leadUrl,
  markReplied,
  newEffects,
  nextLeadNumber,
  pickNext,
  repeatCustomerAgent,
  type Effects,
  type Lead,
  type LeadSource,
  syncFollowUpTask,
  type Tx,
} from "./core";
import { customerTexted } from "./ai-texts";
import { stateFromZip, timezoneForState } from "./location";
import { clip, normalizeEmail, normalizePhone, scrubCardData, stripCardKeys } from "./normalize";

export const SITE_EVENTS = ["lead.created", "lead.updated", "lead.replied", "lead.message", "lead.deleted"] as const;
export type SiteEventName = (typeof SITE_EVENTS)[number];

export interface IntakeResult {
  status: number;
  body: Record<string, unknown>;
  fx: Effects;
}

function parseDate(v: unknown): Date | null {
  if (typeof v !== "string" && typeof v !== "number") return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

interface CleanLead {
  externalId: string;
  ref: string | null;
  kind: (typeof LEAD_KINDS)[number];
  status: (typeof LEAD_STATUSES)[number] | null;
  name: string | null;
  phone: string | null;
  email: string | null;
  partType: string | null;
  vehicle: string | null;
  vin: string | null;
  zip: string | null;
  city: string | null;
  state: string | null;
  message: string | null;
  assignedTo: string | null;
  followUpAt: Date | null;
  productUrl: string | null;
  adminUrl: string | null;
  createdAt: Date | null;
}

/** Accept safe https/http product URLs or resolve site-relative paths (e.g. "/parts/...") against sourceDomain. */
function normalizeProductUrl(raw: unknown, sourceDomain?: string | null): string | null {
  const s = clip(raw, 500);
  if (!s || s.startsWith("//")) return null;
  try {
    const candidate = s.startsWith("/") && sourceDomain ? `https://${sourceDomain.replace(/^https?:\/\//i, "").replace(/\/+$/, "")}${s}` : s;
    const u = new URL(candidate);
    if ((u.protocol !== "https:" && u.protocol !== "http:") || u.username || u.password) return null;
    return u.toString().slice(0, 500);
  } catch {
    return null;
  }
}

function clean(raw: unknown, sourceDomain?: string | null): CleanLead | null {
  if (!raw || typeof raw !== "object") return null;
  const l = stripCardKeys(raw as Record<string, unknown>);
  const id = l.id;
  if ((typeof id !== "string" && typeof id !== "number") || String(id).trim() === "") return null;
  const kind = LEAD_KINDS.includes(l.kind as never) ? (l.kind as CleanLead["kind"]) : "other";
  const status = LEAD_STATUSES.includes(l.status as never) ? (l.status as CleanLead["status"]) : null;
  const zip = clip(l.zip, 10);
  const state = clip(l.state, 2)?.toUpperCase() ?? stateFromZip(zip);
  const adminUrl = clip(l.adminUrl, 500);
  return {
    externalId: String(id).slice(0, 120),
    ref: clip(l.ref, 40),
    kind,
    status,
    name: clip(l.name, 120),
    phone: normalizePhone(l.phone) ?? clip(l.phone, 40),
    email: normalizeEmail(l.email),
    partType: clip(l.partType, 60),
    vehicle: scrubCardData(clip(l.vehicle, 200)),
    vin: clip(l.vin, 20),
    zip,
    city: clip(l.city, 80),
    state,
    message: scrubCardData(clip(l.message, 4000)),
    assignedTo: clip(l.assignedTo, 120),
    followUpAt: parseDate(l.followUpAt),
    productUrl: normalizeProductUrl(l.productUrl, sourceDomain),
    adminUrl: adminUrl && /^https:\/\//.test(adminUrl) ? adminUrl : null,
    createdAt: parseDate(l.createdAt),
  };
}

async function createLead(tx: Tx, fx: Effects, source: LeadSource, c: CleanLead, now: Date, opts: { test?: boolean } = {}) {
  const settings = await getLeadSettings(tx, source.organizationId);
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"leadnum:" + source.organizationId}))`);
  const number = await nextLeadNumber(tx, source.organizationId);
  const receivedAt = c.createdAt && c.createdAt.getTime() <= now.getTime() + 60_000 ? c.createdAt : now;
  const status = c.status ?? "new";
  const timed = settings.timedKinds.includes(c.kind) && status === "new";
  const replyDueAt = timed ? new Date(receivedAt.getTime() + settings.replyLimitMinutes * 60_000) : null;

  // Same customer (phone or email) in the last 24 h → shown as linked ("Same customer as …"). Who gets it is below.
  const since = new Date(receivedAt.getTime() - 24 * 3600_000);
  const sameCustomer = [c.phone ? eq(schema.leads.phone, c.phone) : null, c.email ? eq(schema.leads.email, c.email) : null].filter(Boolean);
  const dup = sameCustomer.length
    ? await tx.query.leads.findFirst({
        where: and(eq(schema.leads.organizationId, source.organizationId), isNull(schema.leads.deletedAt), gte(schema.leads.receivedAt, since), or(...(sameCustomer as never[]))),
        orderBy: desc(schema.leads.receivedAt),
      })
    : undefined;

  const [lead] = await tx
    .insert(schema.leads)
    .values({
      organizationId: source.organizationId,
      sourceId: source.id,
      externalId: c.externalId,
      ref: c.ref,
      number,
      kind: c.kind,
      status,
      statusSource: "site",
      name: c.name,
      phone: c.phone,
      email: c.email,
      partType: c.partType,
      vehicle: c.vehicle,
      vin: c.vin,
      zip: c.zip,
      city: c.city,
      state: c.state,
      customerTimezone: timezoneForState(c.state),
      message: c.message,
      productUrl: c.productUrl,
      adminUrl: c.adminUrl,
      siteAssignedTo: c.assignedTo,
      duplicateOfId: dup?.id ?? null,
      timed,
      replyDueAt,
      nextMissCheckAt: replyDueAt,
      followUpAt: c.followUpAt,
      test: Boolean(opts.test),
      receivedAt,
    })
    .returning();

  await addEvent(tx, lead!, "received", { actorLabel: source.name, data: { kind: c.kind, ref: c.ref, test: opts.test || undefined } });
  if (dup) await addEvent(tx, lead!, "duplicate", { actorLabel: "system", data: { of: dup.id, label: leadLabel(dup) } });

  // Who gets it (decisions D03, D06): nobody, unless this website is set to round-robin. Then a customer who already
  // has an agent on this website (same phone number, any earlier lead) goes back to that agent — even off shift —
  // without moving the rotation; everyone else gets the next person in the rotation. Names typed on the website
  // never assign the lead. Two leads from one phone arriving together are safe: the lead-number lock above makes
  // the second wait until the first is saved with its agent.
  let assignee: string | null = null;
  let reason: "manual" | "round_robin" | "repeat_customer" = "manual";
  if (source.assignmentMode === "round_robin") {
    assignee = await repeatCustomerAgent(tx, source, c.phone, lead!.id);
    if (assignee) reason = "repeat_customer";
    else {
      assignee = await pickNext(tx, source, settings, null, now);
      reason = "round_robin";
    }
  }
  let current = lead!;
  if (assignee) current = await assignLead(tx, fx, current, assignee, { label: reason === "round_robin" ? "Round-robin" : reason === "repeat_customer" ? "Same customer" : "system", reason });

  if (settings.notifyAdminsOnNew && !opts.test) {
    for (const uid of await filterCanSee(tx, source.organizationId, await adminIds(tx, source.organizationId), current)) {
      if (uid === assignee) continue;
      fx.notifications.push(
        await createNotification(tx, {
          organizationId: source.organizationId,
          userId: uid,
          kind: "lead.new",
          priority: timed && !assignee ? "high" : "normal",
          title: `New lead · ${source.name}${assignee ? "" : " · Unassigned"}`,
          body: `${leadSummary(current)}${timed ? ` — reply within ${settings.replyLimitMinutes} min` : ""}`,
          url: leadUrl(current),
        }),
      );
    }
  }
  await tx.update(schema.leadSources).set({ lastReceivedAt: now }).where(eq(schema.leadSources.id, source.id));
  fx.changed.push({ orgId: source.organizationId, leadId: current.id });
  // Outgoing webhooks (Settings → Integrations). Test leads are not sent.
  if (!opts.test)
    await queueOutgoing(tx, source.organizationId, "lead.created", {
      lead: { id: current.id, label: leadLabel(current), kind: current.kind, status: current.status, name: current.name, phone: current.phone, email: current.email, partType: current.partType, vehicle: current.vehicle, state: current.state, productUrl: current.productUrl, assignedTo: current.assignedTo, receivedAt: current.receivedAt.toISOString() },
      source: { id: source.id, name: source.name, domain: source.domain },
    });
  return current;
}

async function applySiteUpdate(tx: Tx, fx: Effects, source: LeadSource, lead: Lead, c: CleanLead, occurredAt: Date) {
  const patch: Partial<typeof schema.leads.$inferInsert> = {};
  const changes: Record<string, unknown> = {};
  for (const k of ["name", "phone", "email", "partType", "vehicle", "vin", "zip", "city", "state", "message", "ref", "productUrl", "adminUrl"] as const) {
    if (c[k] && c[k] !== lead[k]) {
      (patch as Record<string, unknown>)[k] = c[k];
      changes[k] = true;
    }
  }
  if (patch.state) patch.customerTimezone = timezoneForState(patch.state);
  if (c.assignedTo !== lead.siteAssignedTo) patch.siteAssignedTo = c.assignedTo;
  // Status: Connect wins if a Connect user changed it after this site event happened.
  if (c.status && c.status !== lead.status) {
    const connectNewer = lead.statusSource === "connect" && lead.statusUpdatedAt.getTime() > occurredAt.getTime();
    if (!connectNewer) {
      patch.status = c.status;
      patch.statusSource = "site";
      patch.statusUpdatedAt = occurredAt;
      changes.status = { from: lead.status, to: c.status };
    } else {
      changes.statusIgnored = c.status;
      fx.sync.push(lead.id); // push Connect's value back
    }
  }
  if (c.followUpAt && c.followUpAt.getTime() !== lead.followUpAt?.getTime()) {
    patch.followUpAt = c.followUpAt;
    patch.followUpNotifiedAt = null;
    changes.followUpAt = c.followUpAt.toISOString();
  }
  let current = lead;
  if (Object.keys(patch).length) {
    [current] = (await tx.update(schema.leads).set(patch).where(eq(schema.leads.id, lead.id)).returning()) as [Lead];
    await addEvent(tx, lead, "site_update", { actorLabel: `${source.name} (site)`, data: changes });
  }
  fx.changed.push({ orgId: lead.organizationId, leadId: lead.id });
  if (patch.followUpAt !== undefined || (patch.status && ["won", "lost"].includes(patch.status))) await syncFollowUpTask(tx, fx, lead.id, { id: null, label: `${source.name} (site)` });
  return current;
}

/** Process one verified site event. */
export async function handleSiteEvent(db: Db, source: LeadSource, payload: unknown, now = new Date(), opts: { test?: boolean } = {}): Promise<IntakeResult> {
  const fx = newEffects();
  const body = (payload ?? {}) as Record<string, unknown>;
  const event = body.event as SiteEventName;
  if (!SITE_EVENTS.includes(event)) return { status: 422, body: { ok: false, error: "unknown event" }, fx };
  const c = clean(body.lead, source.domain);
  if (!c) return { status: 422, body: { ok: false, error: "lead.id is required" }, fx };
  const occurredAt = parseDate(body.occurredAt) ?? now;

  const lead = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${source.id + ":" + c.externalId}))`);
    const existing = await tx.query.leads.findFirst({
      where: and(eq(schema.leads.sourceId, source.id), eq(schema.leads.externalId, c.externalId)),
    });

    if (event === "lead.deleted") {
      if (!existing || existing.deletedAt) return existing ?? null;
      return deleteLead(tx, fx, existing, { userId: null, label: `${source.name} (site)` }, now);
    }

    const m = (body.message ?? {}) as Record<string, unknown>;
    const textedAt = parseDate(m.at) ?? occurredAt;
    if (existing?.deletedAt) {
      // Deleted stays deleted, whatever the website retries or changes. Only a customer who texts again afterwards brings
      // it back: the website adds that text to the same lead, so it would otherwise reach nobody.
      if (event !== "lead.message" || textedAt <= existing.deletedAt) return existing;
      await tx.update(schema.leads).set({ deletedAt: null }).where(eq(schema.leads.id, existing.id));
      existing.deletedAt = null;
      await addEvent(tx, existing, "site_update", { actorLabel: `${source.name} (site)`, data: { restored: true } });
    }

    let current = existing ?? (await createLead(tx, fx, source, c, now, opts));
    if (existing && (event === "lead.created" || event === "lead.updated")) current = await applySiteUpdate(tx, fx, source, existing, c, occurredAt);

    if (event === "lead.message") {
      current = await customerTexted(tx, fx, current, { at: textedAt > now ? now : textedAt, pictures: typeof m.pictures === "number" && m.pictures > 0 ? Math.min(m.pictures, 10) : 0 }, now);
    }

    if (event === "lead.replied") {
      const r = (body.reply ?? {}) as Record<string, unknown>;
      const channel = ["sms", "call", "email"].includes(r.channel as string) ? (r.channel as "sms" | "call" | "email") : "other";
      current = await markReplied(tx, fx, current, {
        at: parseDate(r.at) ?? occurredAt,
        by: clip(r.by, 120),
        channel,
        fromSite: true,
      });
      // A reply means the customer was contacted: "New" moves on (QA 2026-12-09 — it stayed "New" with "Replied in 5m").
      if (current.status === "new") {
        const [moved] = await tx.update(schema.leads).set({ status: "contacted", statusUpdatedAt: new Date(), statusSource: "site" }).where(eq(schema.leads.id, current.id)).returning();
        current = moved!;
        await addEvent(tx, current, "site_update", { actorLabel: `${source.name} (site)`, data: { status: { from: "new", to: "contacted" } } });
      }
    }
    return current;
  });

  return { status: 200, body: { ok: true, leadId: lead?.id ?? null }, fx };
}

/** "Send test lead" button: goes through the same path as a real site event. */
export function testLeadPayload(source: Pick<LeadSource, "name" | "domain">) {
  const id = `test-${Date.now()}`;
  return {
    event: "lead.created",
    occurredAt: new Date().toISOString(),
    lead: {
      id,
      ref: "TEST",
      kind: "quote",
      status: "new",
      name: "Test Customer",
      phone: "+16145550123",
      email: null,
      partType: "Transmission",
      vehicle: "2015 Honda Accord 2.4L",
      zip: "43215",
      message: `Test lead from Settings → Lead sources (${source.domain}). Safe to ignore.`,
      createdAt: new Date().toISOString(),
    },
  };
}

