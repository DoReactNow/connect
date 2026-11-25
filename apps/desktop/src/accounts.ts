/**
 * Several Connect accounts side by side (like Zoho Cliq's "Manage accounts"). Pure list operations —
 * tested in test/accounts.test.cjs. main.ts keeps one WebContentsView per account, each in its own session.
 *
 * The first account uses Electron's default session (partition ""), so people who were already signed in
 * before this feature stay signed in. Every added account gets its own "persist:account-<n>" partition.
 */
export type Account = {
  id: string;
  /** Electron session partition: "" = default session, otherwise "persist:account-<n>". */
  partition: string;
  /** Name the person gave it (right-click → Rename). */
  name?: string;
  /** Organisation name the page last reported (connect:context), used when there's no custom name. */
  org?: string;
};

export const MAIN_ACCOUNT: Account = { id: "main", partition: "" };
export const MAX_ACCOUNTS = 9; // ⌘1 … ⌘9

const validPartition = (p: unknown): p is string => p === "" || (typeof p === "string" && /^persist:account-\d{1,4}$/.test(p));

/** Whatever was in settings.json → a clean list: at least one account, unique ids and partitions, at most 9. */
export function normalizeAccounts(raw: unknown): Account[] {
  const out: Account[] = [];
  if (Array.isArray(raw)) {
    for (const r of raw) {
      if (!r || typeof r !== "object") continue;
      const a = r as Record<string, unknown>;
      if (typeof a.id !== "string" || !/^[a-z0-9-]{1,40}$/.test(a.id) || !validPartition(a.partition)) continue;
      if (out.some((x) => x.id === a.id || x.partition === a.partition)) continue;
      const acc: Account = { id: a.id, partition: a.partition };
      if (typeof a.name === "string" && a.name.trim()) acc.name = a.name.trim().slice(0, 40);
      if (typeof a.org === "string" && a.org.trim()) acc.org = a.org.trim().slice(0, 80);
      out.push(acc);
      if (out.length >= MAX_ACCOUNTS) break;
    }
  }
  return out.length ? out : [{ ...MAIN_ACCOUNT }];
}

/** A new account with the next free "persist:account-<n>" partition (null when 9 already exist). */
export function addAccount(list: Account[]): { list: Account[]; account: Account } | null {
  if (list.length >= MAX_ACCOUNTS) return null;
  let n = 1;
  const used = new Set(list.map((a) => a.partition));
  while (used.has(`persist:account-${n}`) || list.some((a) => a.id === `account-${n}`)) n++;
  const account: Account = { id: `account-${n}`, partition: `persist:account-${n}` };
  return { list: [...list, account], account };
}

/** Remove an account. The last one can't be removed (there is always one). */
export function removeAccount(list: Account[], id: string): Account[] {
  if (list.length <= 1) return list;
  const next = list.filter((a) => a.id !== id);
  return next.length ? next : list;
}

export function renameAccount(list: Account[], id: string, name: string): Account[] {
  const clean = name.trim().slice(0, 40);
  return list.map((a) => {
    if (a.id !== id) return a;
    const { name: _old, ...rest } = a;
    return clean ? { ...rest, name: clean } : rest;
  });
}

/** Remember the organisation name the page reported. Returns the same list when nothing changed. */
export function setAccountOrg(list: Account[], id: string, org: string | null): Account[] {
  const clean = (org ?? "").trim().slice(0, 80) || undefined;
  const cur = list.find((a) => a.id === id);
  if (!cur || cur.org === clean) return list;
  return list.map((a) => {
    if (a.id !== id) return a;
    const { org: _old, ...rest } = a;
    return clean ? { ...rest, org: clean } : rest;
  });
}

/** Move an account one place up (-1) or down (+1) in the strip. */
export function moveAccount(list: Account[], id: string, by: -1 | 1): Account[] {
  const i = list.findIndex((a) => a.id === id);
  const j = i + by;
  if (i < 0 || j < 0 || j >= list.length) return list;
  const next = [...list];
  [next[i], next[j]] = [next[j]!, next[i]!];
  return next;
}

/** What the strip / menus call it: the custom name, else the organisation, else "Account 2". */
export function accountLabel(list: Account[], id: string): string {
  const i = list.findIndex((a) => a.id === id);
  const a = list[i];
  if (!a) return "Account";
  return a.name || a.org || `Account ${i + 1}`;
}

/** "JD Fusion" → "JF", "Tagore" → "TA", "" → "?" (letters and digits only, any script). */
export function initials(label: string): string {
  const words = label.trim().split(/[\s\-_.&/]+/).map((w) => w.replace(/[^\p{L}\p{N}]/gu, "")).filter(Boolean);
  if (!words.length) return "?";
  const pick = words.length === 1 ? Array.from(words[0]!).slice(0, 2).join("") : Array.from(words[0]!)[0]! + Array.from(words[1]!)[0]!;
  return pick.toUpperCase();
}

/** Dock / taskbar / tray count = every account's unread added up. */
export function badgeSum(counts: Iterable<number>): number {
  let n = 0;
  for (const c of counts) n += Number.isFinite(c) && c > 0 ? Math.floor(c) : 0;
  return n;
}

/** The account a new active id should fall back to (the previous one in the list, else the first). */
export function pickActive(list: Account[], wanted: string | undefined, removedIndex = -1): string {
  if (wanted && list.some((a) => a.id === wanted)) return wanted;
  if (removedIndex > 0) return list[Math.min(removedIndex - 1, list.length - 1)]!.id;
  return list[0]!.id;
}
