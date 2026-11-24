/**
 * CSV users import (Phase 6): name, email, role, team. Pure functions — no database — so they're easy to test.
 * The preview shows every row with its problems before anything is applied.
 */
import { isRole, ROLES, type Role } from "../roles";

/** Parse CSV text (commas, "quoted, values", "" escapes, CRLF/LF). Empty lines are dropped. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const s = text.replace(/^﻿/, ""); // Excel's byte-order mark
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
      continue;
    }
    if (c === '"' && cell === "") quoted = true;
    else if (c === "," || c === ";" || c === "\t") {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  row.push(cell);
  rows.push(row);
  return rows.map((r) => r.map((x) => x.trim())).filter((r) => r.some((x) => x !== ""));
}

export const EMAIL_RE = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[a-z]{2,}$/i;

/** Common typos in personal email domains, shown as a hint ("did you mean gmail.com?"). */
const TYPO_DOMAINS: Record<string, string> = {
  "gmial.com": "gmail.com", "gmal.com": "gmail.com", "gmai.com": "gmail.com", "gamil.com": "gmail.com", "gmail.co": "gmail.com", "gmail.con": "gmail.com",
  "yaho.com": "yahoo.com", "yahoo.co": "yahoo.com", "hotmial.com": "hotmail.com", "hotmail.co": "hotmail.com", "outlok.com": "outlook.com", "outlook.co": "outlook.com",
};
export function emailTypoHint(email: string): string | null {
  const d = email.split("@")[1]?.toLowerCase();
  return d && TYPO_DOMAINS[d] ? TYPO_DOMAINS[d]! : null;
}

export type CsvUserRow = {
  line: number; // 1-based line in the file (header = 1)
  name: string | null;
  email: string;
  role: Role;
  team: string | null; // team name as typed
  teamId: string | null;
  errors: string[]; // the row is skipped
  warnings: string[]; // the row is still imported
};

const HEADER_ALIASES: Record<string, "name" | "email" | "role" | "team"> = {
  name: "name", "full name": "name", "full_name": "name",
  email: "email", "e-mail": "email", "email address": "email", "work email": "email",
  role: "role", "access": "role",
  team: "team", department: "team", "team name": "team",
};

/**
 * Turn CSV text into rows ready to invite. `teams` = this org's teams (matched by name, case-insensitive);
 * `members` / `pending` = emails already in the org / already invited (case-insensitive).
 * Without a header row the columns are name, email, role, team.
 */
export function parseUsersCsv(
  text: string,
  ctx: { teams: { id: string; name: string }[]; members: string[]; pending: string[]; allowOwner?: boolean; maxRows?: number },
): { rows: CsvUserRow[]; error: string | null } {
  const all = parseCsv(text);
  if (!all.length) return { rows: [], error: "The file is empty." };
  const max = ctx.maxRows ?? 500;
  let cols: ("name" | "email" | "role" | "team" | null)[] = ["name", "email", "role", "team"];
  let start = 0;
  const head = all[0]!.map((h) => HEADER_ALIASES[h.toLowerCase()] ?? null);
  if (head.includes("email")) {
    cols = head;
    start = 1;
  } else if (!all[0]!.some((c) => EMAIL_RE.test(c))) {
    return { rows: [], error: "Add a header row with at least an “email” column (name, email, role, team)." };
  }
  const body = all.slice(start);
  if (body.length > max) return { rows: [], error: `Up to ${max} people per file — this one has ${body.length}. Split it into smaller files.` };

  const members = new Set(ctx.members.map((e) => e.toLowerCase()));
  const pending = new Set(ctx.pending.map((e) => e.toLowerCase()));
  const seen = new Map<string, number>();
  const rows: CsvUserRow[] = body.map((cells, i) => {
    const get = (k: "name" | "email" | "role" | "team") => {
      const idx = cols.indexOf(k);
      return idx >= 0 ? (cells[idx] ?? "").trim() : "";
    };
    const line = i + start + 1;
    const errors: string[] = [];
    const warnings: string[] = [];
    const email = get("email").toLowerCase().replace(/^mailto:/, "");
    const rawRole = get("role").toLowerCase();
    const teamName = get("team") || null;
    let role: Role = "member";
    if (!email) errors.push("Email is missing");
    else if (!EMAIL_RE.test(email)) errors.push("Email doesn’t look right");
    else {
      const hint = emailTypoHint(email);
      if (hint) warnings.push(`Looks like a typo — did you mean ${hint}?`);
      if (members.has(email)) errors.push("Already in the organisation");
      else if (pending.has(email)) warnings.push("Already invited — the invite will be sent again");
      const dup = seen.get(email);
      if (dup) errors.push(`Same email as line ${dup}`);
      else seen.set(email, line);
    }
    if (rawRole) {
      if (!isRole(rawRole)) errors.push(`Unknown role “${get("role")}” — use ${ROLES.filter((r) => ctx.allowOwner || r !== "owner").join(", ")}`);
      else if (rawRole === "owner" && !ctx.allowOwner) errors.push("Only an owner can invite owners");
      else role = rawRole;
    }
    let teamId: string | null = null;
    if (teamName) {
      const t = ctx.teams.find((x) => x.name.toLowerCase() === teamName.toLowerCase());
      if (t) teamId = t.id;
      else warnings.push(`No team called “${teamName}” — they’ll join without a team`);
    }
    return { line, name: get("name").slice(0, 80) || null, email, role, team: teamName, teamId, errors, warnings };
  });
  return { rows, error: null };
}
