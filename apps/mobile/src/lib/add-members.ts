import type { Person } from "./me";

/** Whether the current user can add people to this conversation (matches server `addMembersAction` rules). */
export function canAddMembersToConversation(opts: {
  kind: string | null | undefined;
  joined: boolean;
  orgRole: string | null | undefined;
  channelRole: string | null | undefined;
}): boolean {
  if (!opts.joined || !opts.kind || opts.kind === "dm") return false;
  if (opts.kind === "private") {
    return opts.orgRole === "owner" || opts.orgRole === "admin" || opts.channelRole === "admin";
  }
  return opts.kind === "group" || opts.kind === "channel";
}

/** People in the org who are not yet in this conversation (excluding guests), filtered by search query and sorted by name. */
export function availablePeopleToAdd<T extends Pick<Person, "id" | "name" | "email" | "role">>(
  people: readonly T[],
  excludeMemberIds: readonly string[],
  query: string,
): T[] {
  const excluded = new Set(excludeMemberIds);
  const q = query.trim().toLowerCase();
  return people
    .filter((p) => {
      if (!p.id || excluded.has(p.id) || p.role === "guest") return false;
      if (!q) return true;
      return `${p.name} ${p.email}`.toLowerCase().includes(q);
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Toggle `userId` in a selection array without mutating it, respecting `max` selection limit. */
export function toggleMemberSelection(selected: readonly string[], userId: string, max = 50): string[] {
  if (selected.includes(userId)) return selected.filter((id) => id !== userId);
  if (selected.length >= max) return [...selected];
  return [...selected, userId];
}

