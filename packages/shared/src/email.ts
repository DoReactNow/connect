/**
 * Connect's emails (2026-11-27, Amit: "look professional"): one branded layout for every email — sign-in and
 * password codes, invites, digests, exports. Table-based with inline styles so Gmail, Outlook, Apple Mail and
 * Zoho show it the same; a plain-text version is always sent alongside.
 */

const BRAND = "#5B4FE9";
const TEXT = "#141824";
const MUTED = "#5A6275";
const BG = "#F4F5F9";
const BORDER = "#E6E8EF";

/** "JD Connect <x@y.com>" — always with the name (an old "Connect" name in EMAIL_FROM becomes "JD Connect"), even when EMAIL_FROM is only an address. */
export function emailFrom(env: Record<string, string | undefined> = process.env): { name: string; address: string } {
  const raw = (env.EMAIL_FROM ?? env.SMTP_USER ?? "").trim();
  const m = raw.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
  const address = (m?.[2] ?? raw).trim();
  const given = (m?.[1] ?? "").trim();
  const name = !given || given === "Connect" ? "JD Connect" : given;
  return { name, address };
}

export const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export type EmailParts = {
  /** Grey line many inboxes show after the subject. */
  preheader: string;
  heading: string;
  /** Trusted HTML (escape anything from users with escapeHtml). */
  intro: string;
  /** A one-time code shown big and spaced. */
  code?: string;
  button?: { label: string; url: string };
  /** Small grey text under the code / button. */
  note?: string;
  /** Why they got this email (footer). */
  reason?: string;
};

/** The whole HTML email. `appUrl` = https://app.jdconnect.in (for the logo and links). */
export function renderEmail(p: EmailParts, appUrl = process.env.BETTER_AUTH_URL ?? "https://app.jdconnect.in"): string {
  const base = appUrl.replace(/\/$/, "");
  const host = base.replace(/^https?:\/\//, "");
  const code = p.code
    ? `<tr><td style="padding:8px 32px 4px">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="background:#F1EFFF;border:1px solid #DDD8FF;border-radius:14px;padding:18px 12px">
          <div style="font-family:'SF Mono',Menlo,Consolas,'Courier New',monospace;font-size:34px;line-height:40px;font-weight:700;letter-spacing:10px;color:${TEXT};padding-left:10px">${escapeHtml(p.code)}</div>
        </td></tr></table>
      </td></tr>`
    : "";
  const button = p.button
    ? `<tr><td style="padding:12px 32px 4px">
        <table role="presentation" cellspacing="0" cellpadding="0"><tr><td style="border-radius:10px;background:${BRAND}">
          <a href="${escapeHtml(p.button.url)}" style="display:inline-block;padding:12px 22px;font-family:Arial,Helvetica,sans-serif;font-size:15px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:10px">${escapeHtml(p.button.label)}</a>
        </td></tr></table>
        <p style="margin:12px 0 0;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:18px;color:${MUTED}">Or open this link: <a href="${escapeHtml(p.button.url)}" style="color:${BRAND};word-break:break-all">${escapeHtml(p.button.url)}</a></p>
      </td></tr>`
    : "";
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><title>${escapeHtml(p.heading)}</title></head>
<body style="margin:0;padding:0;background:${BG}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${escapeHtml(p.preheader)}</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:${BG}"><tr><td align="center" style="padding:32px 16px">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px">
    <tr><td style="padding:0 4px 18px">
      <table role="presentation" cellspacing="0" cellpadding="0"><tr>
        <td style="vertical-align:middle"><img src="${base}/icon-192.png" width="32" height="32" alt="" style="display:block;border:0;border-radius:8px"></td>
        <td style="vertical-align:middle;padding-left:10px;font-family:Arial,Helvetica,sans-serif;font-size:18px;font-weight:700;color:${TEXT}">JD Connect</td>
      </tr></table>
    </td></tr>
    <tr><td style="background:#ffffff;border:1px solid ${BORDER};border-radius:16px">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
        <tr><td style="padding:30px 32px 6px;font-family:Arial,Helvetica,sans-serif;font-size:22px;line-height:28px;font-weight:700;color:${TEXT}">${escapeHtml(p.heading)}</td></tr>
        <tr><td style="padding:6px 32px 10px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:23px;color:${TEXT}">${p.intro}</td></tr>
        ${code}${button}
        ${p.note ? `<tr><td style="padding:14px 32px 0;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:20px;color:${MUTED}">${escapeHtml(p.note)}</td></tr>` : ""}
        <tr><td style="padding:26px 32px 0"><div style="border-top:1px solid ${BORDER}"></div></td></tr>
        <tr><td style="padding:14px 32px 26px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:18px;color:${MUTED}">${p.reason ? escapeHtml(p.reason) + " " : ""}Need help? <a href="${base}/support" style="color:${BRAND};text-decoration:none">Contact support</a>.</td></tr>
      </table>
    </td></tr>
    <tr><td align="center" style="padding:18px 8px 0;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:18px;color:#8A90A2">
      JD Connect — team chat, tasks and leads · <a href="${base}" style="color:#8A90A2;text-decoration:underline">${escapeHtml(host)}</a><br>
      <a href="${base}/privacy" style="color:#8A90A2;text-decoration:underline">Privacy</a> · <a href="${base}/terms" style="color:#8A90A2;text-decoration:underline">Terms</a>
    </td></tr>
  </table>
</td></tr></table>
</body></html>`;
}
