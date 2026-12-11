import nodemailer from "nodemailer";
import { emailFrom, escapeHtml, renderEmail } from "@connect/shared/email";

/** True when real SMTP settings are present (Gmail app password set). */
export function smtpConfigured(): boolean {
  const pass = process.env.SMTP_PASS;
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && pass && pass !== "replace-with-app-password");
}

let transport: ReturnType<typeof nodemailer.createTransport> | null = null;
function getTransport() {
  if (!transport) {
    const port = Number(process.env.SMTP_PORT ?? 465);
    transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    });
  }
  return transport;
}

export async function sendMail(msg: { to: string; subject: string; text: string; html?: string; devNote?: string }) {
  if (!smtpConfigured()) {
    if (process.env.NODE_ENV === "production") throw new Error("SMTP is not configured (SMTP_HOST/SMTP_USER/SMTP_PASS)");
    // Local development without a Gmail app password: print instead of sending.
    console.log(`\n[mail] NOT SENT (SMTP not configured) → ${msg.to}\n[mail] ${msg.subject}\n[mail] ${msg.devNote ?? msg.text}\n`);
    return;
  }
  // Always "Connect <address>" — the name shows in the inbox even if EMAIL_FROM is only an address
  await getTransport().sendMail({ from: emailFrom(), replyTo: process.env.SUPPORT_EMAIL || undefined, ...msg });
}

export function signInCodeEmail(code: string) {
  const text = `Your JD Connect sign-in code is ${code}\n\nEnter it on the sign-in screen. It expires in 10 minutes.\n\nIf you didn't try to sign in, you can ignore this email — nobody can get in without this code.\n\nJD Connect · ${appUrl("")}`;
  const html = renderEmail({
    preheader: `${code} is your sign-in code. It expires in 10 minutes.`,
    heading: "Your sign-in code",
    intro: "Enter this code on the JD Connect sign-in screen to continue.",
    code,
    note: "It expires in 10 minutes. If you didn’t try to sign in, you can ignore this email — nobody can get in without this code.",
    reason: "You’re getting this because someone asked to sign in to JD Connect with this email address.",
  }, appUrl(""));
  return { subject: `${code} is your JD Connect sign-in code`, text, html, devNote: `CODE: ${code}` };
}

export function passwordResetCodeEmail(code: string) {
  const text = `Your JD Connect password code is ${code}\n\nEnter it with your new password. It expires in 10 minutes. If you didn't ask for it, you can ignore this email — your password stays the same.\n\nJD Connect · ${appUrl("")}`;
  const html = renderEmail({
    preheader: `${code} — use it to set your JD Connect password.`,
    heading: "Set your password",
    intro: "Enter this code together with your new password.",
    code,
    note: "It expires in 10 minutes. If you didn’t ask for it, you can ignore this email — your password stays the same.",
    reason: "You’re getting this because someone asked to set a password for this email address on JD Connect.",
  }, appUrl(""));
  return { subject: `${code} is your JD Connect password code`, text, html, devNote: `CODE: ${code}` };
}

const esc = escapeHtml;

/** Public address of the web app, for links in emails. */
export function appUrl(path: string) {
  return `${(process.env.BETTER_AUTH_URL ?? "http://localhost:3000").replace(/\/$/, "")}${path}`;
}

/** Invite to an organisation (Phase 6). The link is /invite/<id>; they sign in with an email code to accept. */
export function inviteEmail(p: { orgName: string; inviter: string; role: string; url: string; expiresAt: Date }) {
  const until = p.expiresAt.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
  const text = `${p.inviter} invited you to join ${p.orgName} on JD Connect as ${p.role}.\n\nAccept the invite: ${p.url}\n\nThe link works until ${until}. You'll sign in with a code we email you — no password needed.`;
  const html = renderEmail({
    preheader: `${p.inviter} invited you to ${p.orgName} on JD Connect.`,
    heading: `Join ${p.orgName} on JD Connect`,
    intro: `<strong>${esc(p.inviter)}</strong> invited you to join <strong>${esc(p.orgName)}</strong> as ${esc(p.role)} — team chat, tasks and leads in one place.`,
    button: { label: "Accept invite", url: p.url },
    note: `The invite works until ${until}. You’ll sign in with a code we email you — no password needed.`,
    reason: "You’re getting this because someone invited this email address to JD Connect.",
  }, appUrl(""));
  return { subject: `${p.inviter} invited you to ${p.orgName} on JD Connect`, text, html, devNote: `INVITE LINK: ${p.url}` };
}


/** Report a message / person → support inbox (SUPPORT_EMAIL). Text from users is escaped. */
export function reportEmail(r: { orgName: string; reporterName: string; targetName: string | null; reasonLabel: string; where: string | null; excerpt: string | null; note: string | null; url: string }) {
  const what = r.excerpt ? `a message from ${r.targetName ?? "someone"}` : (r.targetName ?? "someone");
  const lines = [
    `Organisation: ${r.orgName}`,
    `Reported by: ${r.reporterName}`,
    `Reported: ${what}${r.where ? ` in ${r.where}` : ""}`,
    `Reason: ${r.reasonLabel}`,
    r.excerpt ? `Message: “${r.excerpt}”` : null,
    r.note ? `Note: ${r.note}` : null,
  ].filter(Boolean) as string[];
  const link = appUrl(r.url);
  const text = `A report was made in JD Connect.\n\n${lines.join("\n")}\n\nOpen it (organisation admins): ${link}\n\nJD Connect · ${appUrl("")}`;
  const html = renderEmail({
    preheader: `${r.reasonLabel} · ${r.orgName}`,
    heading: "New report",
    intro: lines.map((l) => escapeHtml(l)).join("<br>"),
    button: { label: "Open in JD Connect", url: link },
    note: "The organisation’s owners and admins were notified in the app and can remove the message or switch the person off.",
    reason: "You’re getting this because this address is the JD Connect support contact.",
  }, appUrl(""));
  return { subject: `Report: ${r.reasonLabel} · ${r.orgName}`, text, html };
}
