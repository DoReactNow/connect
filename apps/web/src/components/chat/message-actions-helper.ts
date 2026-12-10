/** Positioning & formatting helpers for web message actions (Node-testable). */

export function toolbarHorizontalClass(_mine: boolean): string {
  return "right-3";
}

export function toolbarTopClass(nearTop: boolean): string {
  return nearTop ? "top-1" : "-top-[18px]";
}

export function toolbarPlacement(opts: { mine: boolean; besideFits: boolean; nearTop: boolean }): {
  positionClass: string;
  menuAlignClass: string;
} {
  if (opts.besideFits) {
    return opts.mine
      ? { positionClass: "right-full top-0 mr-2", menuAlignClass: "right-0" }
      : { positionClass: "left-full top-0 ml-2", menuAlignClass: "left-0" };
  }
  return {
    positionClass: `right-2 ${toolbarTopClass(opts.nearTop)}`,
    menuAlignClass: "right-0",
  };
}

export function shouldOpenMenuUpward(spaceBelow: number, spaceAbove: number, preferredHeight = 460): boolean {
  return spaceBelow < preferredHeight && spaceAbove > spaceBelow;
}

export function clampContextMenuPosition(
  clientX: number,
  clientY: number,
  viewportW: number,
  viewportH: number,
  menuW: number,
  menuH: number,
  margin = 12,
  zoom = 1,
): { left: number; top: number } {
  const z = zoom > 0 ? zoom : 1;
  const maxLeft = Math.max(margin, viewportW - menuW - margin);
  const maxTop = Math.max(margin, viewportH - menuH - margin);
  return {
    left: Math.min(Math.max(margin, clientX), maxLeft) / z,
    top: Math.min(Math.max(margin, clientY), maxTop) / z,
  };
}

export function canQuoteWebMessage(m: { kind: string; body: string; deletedAt?: unknown; attachments?: { name: string }[]; data?: Record<string, unknown> | null }): boolean {
  if (m.deletedAt) return false;
  if (m.kind === "text") return m.body.trim().length > 0 || (m.attachments?.length ?? 0) > 0;
  if (m.kind === "card") {
    const type = m.data?.type;
    return type === "task" || type === "poll";
  }
  return false;
}

export function quotePreviewForWeb(
  m: { kind: string; body: string; attachments?: { name: string }[]; data?: Record<string, unknown> | null },
  names?: ReadonlyMap<string, string>,
): string {
  const body = m.body
    .replace(/```[\s\S]*?```/g, "[code]")
    .replace(/<@([^>]+)>/g, (_, id: string) => `@${names?.get(id) ?? id}`)
    .replace(/\s+/g, " ")
    .trim();
  if (body) return body;
  if (m.attachments?.length) return `📎 ${m.attachments.map((a) => a.name).join(", ")}`;
  if (m.kind === "card" && m.data) {
    if (m.data.type === "task") {
      return [m.data.key, m.data.title].filter((v): v is string => typeof v === "string" && v.length > 0).join(" · ");
    }
    if (m.data.type === "poll" && typeof m.data.question === "string") {
      return m.data.question;
    }
  }
  return "";
}

