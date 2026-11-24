/** Initials avatar for server-rendered pages (same colours as the chat Avatar). */
const PALETTE = ["bg-brand-100 text-brand-800", "bg-success-tint text-success", "bg-warn-tint text-warning", "bg-info-tint text-info", "bg-danger-tint text-danger"];

export function initialsOf(name: string) {
  return name.split(/[\s@.]+/).filter(Boolean).map((w) => w[0]).join("").slice(0, 2).toUpperCase() || "?";
}

export function Initials({ id, name, size = 32 }: { id: string; name: string; size?: number }) {
  const tone = PALETTE[id.split("").reduce((a, c) => a + c.charCodeAt(0), 0) % PALETTE.length];
  return (
    <span aria-hidden className={`inline-flex shrink-0 items-center justify-center rounded-full font-bold ${tone}`} style={{ width: size, height: size, fontSize: Math.max(9, size * 0.38) }}>
      {initialsOf(name)}
    </span>
  );
}
