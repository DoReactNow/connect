import type { SheetItem } from "./sheet";

/** Member record from GET /api/leads/[id] (backend returns `userId`; legacy/mapped shapes may include `id`). */
export type AssignableMember = {
  userId?: string | null;
  id?: string | null;
  name?: string | null;
  email?: string | null;
};

/** Resolve the assignable user's ID, returning null for missing/blank entries so `undefined` is never sent via RPC. */
export function memberUserId(member: AssignableMember): string | null {
  const raw = member.userId ?? member.id;
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/** Build the "Assign to" action sheet items with deduplication, name fallbacks, checked state, and Unassign. */
export function buildAssignItems(
  members: AssignableMember[],
  assignedTo: string | null,
  opts: {
    unassignLabel: string;
    fallbackLabel?: string;
    onSelect: (userId: string | null) => void;
  },
): SheetItem[] {
  const seen = new Set<string>();
  const items: SheetItem[] = [];
  for (const m of members) {
    const uid = memberUserId(m);
    if (!uid || seen.has(uid)) continue;
    seen.add(uid);
    const label = m.name?.trim() || m.email?.trim() || opts.fallbackLabel || "Member";
    items.push({
      label,
      checked: uid === assignedTo,
      onPress: () => opts.onSelect(uid),
    });
  }
  items.push({
    label: opts.unassignLabel,
    destructive: true,
    onPress: () => opts.onSelect(null),
  });
  return items;
}

