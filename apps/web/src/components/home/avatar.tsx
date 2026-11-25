/** Initials avatar for server-rendered pages (same colours as the chat Avatar). Shows the person's photo when they have one. */
const PALETTE = ["bg-brand-100 text-brand-800", "bg-success-tint text-success", "bg-warn-tint text-warning", "bg-info-tint text-info", "bg-danger-tint text-danger"];

export function initialsOf(name: string) {
  return name.split(/[\s@.]+/).filter(Boolean).map((w) => w[0]).join("").slice(0, 2).toUpperCase() || "?";
}

/** A profile photo in a circle (decorative: the name is always shown next to it). */
export function Photo({ src, size, className = "" }: { src: string; size: number; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element -- signed-in avatar route, already small (≤ 512 px)
  return <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" draggable={false} className={`shrink-0 rounded-full bg-well object-cover ${className}`} style={{ width: size, height: size }} />;
}

export function Initials({ id, name, size = 32, image }: { id: string; name: string; size?: number; image?: string | null }) {
  if (image) return <Photo src={image} size={size} />;
  const tone = PALETTE[id.split("").reduce((a, c) => a + c.charCodeAt(0), 0) % PALETTE.length];
  return (
    <span aria-hidden className={`inline-flex shrink-0 items-center justify-center rounded-full font-bold ${tone}`} style={{ width: size, height: size, fontSize: Math.max(9, size * 0.38) }}>
      {initialsOf(name)}
    </span>
  );
}
