/**
 * Workspace export job (R2-7): builds the ZIP for Settings → Export → "Export everything".
 * packages/db/src/people/export.ts decides what goes in; this file zips it (fflate, streaming) into file storage
 * at FILES_DIR/exports/<org>/<job>.zip and tells the person who asked (notification + email).
 *
 * Production: the worker container needs the same files volume as the web container (docker-compose.prod.yml →
 * worker → volumes: - files:/data/files), otherwise the website can't find the ZIP to download.
 */
import { closeSync, mkdirSync, openSync, renameSync, rmSync, statSync, writeSync } from "node:fs";
import path from "node:path";
import { Queue, Worker, type ConnectionOptions } from "bullmq";
import { and, eq, lte } from "drizzle-orm";
import { Zip, ZipDeflate } from "fflate";
import nodemailer from "nodemailer";
import { getDb, schema } from "@connect/db";
import { collectExport, EXPORT_LINK_DAYS, EXPORT_QUEUE, exportFileKey, markExport, notifyExportReady } from "@connect/db/people";
import { logError } from "@connect/shared";
import { emailFrom, escapeHtml, renderEmail } from "@connect/shared/email";

// Same folder as the website's file storage. Dev: the web app runs in apps/web, so default to its .data/files.
const filesRoot = () => path.resolve(process.env.FILES_DIR ?? path.join(process.cwd(), "../web/.data/files"));

const mailer =
  process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS && process.env.SMTP_PASS !== "replace-with-app-password"
    ? nodemailer.createTransport({ host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT ?? 465), secure: Number(process.env.SMTP_PORT ?? 465) === 465, auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } })
    : null;

const enc = new TextEncoder();

async function buildExport(jobId: string, onNotification: (id: string) => Promise<void>) {
  const db = getDb();
  const job = await db.query.exportJobs.findFirst({ where: eq(schema.exportJobs.id, jobId) });
  if (!job || job.status === "done") return { skipped: true };
  await markExport(db, job, { status: "running", error: null });
  const appUrl = (process.env.BETTER_AUTH_URL ?? "http://localhost:3000").replace(/\/$/, "");
  const key = exportFileKey(job.organizationId, job.id);
  const final = path.join(filesRoot(), key);
  const tmp = `${final}.part`;
  mkdirSync(path.dirname(final), { recursive: true });
  const fd = openSync(tmp, "w");
  let zipError: Error | null = null;
  const zip = new Zip((err, chunk) => {
    if (err) zipError = err;
    else if (chunk.length) writeSync(fd, chunk);
  });
  try {
    const counts = await collectExport(db, job, appUrl, async (name, chunks) => {
      const file = new ZipDeflate(name, { level: 6 });
      zip.add(file);
      for await (const c of chunks) if (c) file.push(enc.encode(c));
      file.push(new Uint8Array(0), true);
      if (zipError) throw zipError;
    });
    zip.end();
    closeSync(fd);
    if (zipError) throw zipError;
    renameSync(tmp, final);
    const size = statSync(final).size;
    const expiresAt = new Date(Date.now() + EXPORT_LINK_DAYS * 864e5);
    await markExport(db, job, { status: "done", fileKey: key, sizeBytes: Math.min(size, 2_147_483_647), counts: JSON.stringify(counts), finishedAt: new Date(), expiresAt });
    const n = await notifyExportReady(db, job, true);
    if (n) await onNotification(n);
    await emailRequester(job.requestedBy, job.organizationId, `${appUrl}/settings/export`, true);
    console.log(JSON.stringify({ level: "info", service: "worker", message: "workspace export ready", jobId: job.id, bytes: size, ...counts }));
    return { ok: true, bytes: size };
  } catch (err) {
    try { closeSync(fd); } catch {}
    rmSync(tmp, { force: true });
    await markExport(db, job, { status: "failed", error: (err as Error).message.slice(0, 300), finishedAt: new Date() });
    const n = await notifyExportReady(db, job, false);
    if (n) await onNotification(n);
    await emailRequester(job.requestedBy, job.organizationId, `${appUrl}/settings/export`, false);
    throw err;
  }
}

async function emailRequester(userId: string | null, orgId: string, url: string, ok: boolean) {
  if (!mailer || !userId) return;
  const db = getDb();
  const [u, org] = await Promise.all([
    db.query.users.findFirst({ where: eq(schema.users.id, userId), columns: { email: true, name: true } }),
    db.query.organizations.findFirst({ where: eq(schema.organizations.id, orgId), columns: { name: true } }),
  ]);
  if (!u) return;
  try {
    const base = (process.env.BETTER_AUTH_URL ?? "").replace(/\/$/, "");
    const orgName = org?.name ?? "your workspace";
    await mailer.sendMail({
      from: emailFrom(),
      to: u.email,
      subject: ok ? `Your ${org?.name ?? "Connect"} export is ready` : `Your ${org?.name ?? "Connect"} export failed`,
      text: ok
        ? `Hi ${u.name || ""},\n\nThe full export of ${orgName} is ready. Download it here (sign in first) within ${EXPORT_LINK_DAYS} days:\n\n${url}\n\nIt contains every channel, the direct messages you can see, tasks, leads and members. Keep it somewhere safe — it holds private company data.`
        : `Hi ${u.name || ""},\n\nThe export of ${orgName} didn't finish. Try again from ${url}.`,
      html: ok
        ? renderEmail({ preheader: `Your ${orgName} export is ready to download.`, heading: "Your export is ready", intro: `The full export of <strong>${escapeHtml(orgName)}</strong> is ready — every channel, the direct messages you can see, tasks, leads and members.`, button: { label: "Download export", url }, note: `The link works for ${EXPORT_LINK_DAYS} days (sign in first). Keep the file somewhere safe — it holds private company data.`, reason: "You asked for this export in Settings → Export data." }, base || undefined)
        : renderEmail({ preheader: `Your ${orgName} export didn't finish.`, heading: "Your export didn’t finish", intro: `The export of <strong>${escapeHtml(orgName)}</strong> didn’t finish. Please try again.`, button: { label: "Try again", url }, reason: "You asked for this export in Settings → Export data." }, base || undefined),
    });
  } catch (err) {
    logError("worker", "export email failed", err);
  }
}

/** Exports past their 7 days: delete the ZIP, mark "expired". */
async function cleanupExports() {
  const db = getDb();
  const old = await db.select().from(schema.exportJobs).where(and(eq(schema.exportJobs.status, "done"), lte(schema.exportJobs.expiresAt, new Date())));
  for (const j of old) {
    if (j.fileKey && !j.fileKey.includes("..")) rmSync(path.join(filesRoot(), j.fileKey), { force: true });
    await db.update(schema.exportJobs).set({ status: "expired" }).where(eq(schema.exportJobs.id, j.id));
  }
  return { removed: old.length };
}

/** Start the "exports" queue worker (+ a daily clean-up). index.ts passes how to deliver a notification. */
export function startExportWorker(connection: ConnectionOptions, onNotification: (notificationId: string) => Promise<void>) {
  const w = new Worker(
    EXPORT_QUEUE,
    async (job) => {
      if (job.name === "build") return buildExport((job.data as { exportId: string }).exportId, onNotification);
      if (job.name === "cleanup") return cleanupExports();
      return null;
    },
    { connection, concurrency: 1, lockDuration: 10 * 60_000 },
  );
  w.on("failed", (job, err) => logError("worker", "export job failed", err, { jobId: job?.id }));
  void new Queue(EXPORT_QUEUE, { connection }).upsertJobScheduler("exports-cleanup", { pattern: "15 4 * * *", tz: "Asia/Kolkata" }, { name: "cleanup", data: {}, opts: { removeOnComplete: 10, removeOnFail: 50 } });
  return w;
}
