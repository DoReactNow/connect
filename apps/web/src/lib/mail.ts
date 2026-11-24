import nodemailer from "nodemailer";

/** True when real SMTP settings are present (Gmail app password set). */
export function smtpConfigured(): boolean {
  const pass = process.env.SMTP_PASS;
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && pass && pass !== "replace-with-app-password");
}

let transport: nodemailer.Transporter | null = null;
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
  await getTransport().sendMail({ from: process.env.EMAIL_FROM ?? process.env.SMTP_USER, ...msg });
}

export function signInCodeEmail(code: string) {
  const text = `Your Connect sign-in code is ${code}\n\nIt expires in 10 minutes. If you didn't ask for it, you can ignore this email.`;
  const html = `<div style="font-family:system-ui,sans-serif;font-size:14px;color:#141824">
  <p>Your Connect sign-in code is</p>
  <p style="font-size:28px;font-weight:700;letter-spacing:6px;margin:12px 0">${code}</p>
  <p style="color:#5A6275">It expires in 10 minutes. If you didn't ask for it, you can ignore this email.</p>
</div>`;
  return { subject: `${code} is your Connect sign-in code`, text, html, devNote: `CODE: ${code}` };
}

export function passwordResetCodeEmail(code: string) {
  const text = `Your Connect password code is ${code}\n\nEnter it with your new password. It expires in 10 minutes. If you didn't ask for it, you can ignore this email — your password stays the same.`;
  const html = `<div style="font-family:system-ui,sans-serif;font-size:14px;color:#141824">
  <p>Use this code to set your Connect password</p>
  <p style="font-size:28px;font-weight:700;letter-spacing:6px;margin:12px 0">${code}</p>
  <p style="color:#5A6275">It expires in 10 minutes. If you didn't ask for it, you can ignore this email — your password stays the same.</p>
</div>`;
  return { subject: `${code} is your Connect password code`, text, html, devNote: `CODE: ${code}` };
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Public address of the web app, for links in emails. */
export function appUrl(path: string) {
  return `${(process.env.BETTER_AUTH_URL ?? "http://localhost:3000").replace(/\/$/, "")}${path}`;
}

/** Invite to an organisation (Phase 6). The link is /invite/<id>; they sign in with an email code to accept. */
export function inviteEmail(p: { orgName: string; inviter: string; role: string; url: string; expiresAt: Date }) {
  const until = p.expiresAt.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
  const text = `${p.inviter} invited you to join ${p.orgName} on Connect as ${p.role}.\n\nAccept the invite: ${p.url}\n\nThe link works until ${until}. You'll sign in with a code we email you — no password needed.`;
  const html = `<div style="font-family:system-ui,sans-serif;font-size:14px;color:#141824">
  <p><strong>${esc(p.inviter)}</strong> invited you to join <strong>${esc(p.orgName)}</strong> on Connect as ${esc(p.role)}.</p>
  <p style="margin:20px 0"><a href="${esc(p.url)}" style="background:#5B4FE9;color:#fff;padding:10px 18px;border-radius:10px;text-decoration:none;font-weight:600">Accept invite</a></p>
  <p style="color:#5A6275">The link works until ${until}. You’ll sign in with a code we email you — no password needed.</p>
</div>`;
  return { subject: `${p.inviter} invited you to ${p.orgName} on Connect`, text, html, devNote: `INVITE LINK: ${p.url}` };
}

