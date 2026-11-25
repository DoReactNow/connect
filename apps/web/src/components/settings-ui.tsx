/**
 * Building blocks for the settings pages, copied from the design boards (design/generator/p5.py):
 * the page title row, a section card (sec), a label + control row (srow) and status pills.
 * Server-safe (no hooks) — use them from server and client components.
 */
export type Tone = "brand" | "success" | "warning" | "danger" | "info" | "neutral";

const TONE: Record<Tone, string> = {
  brand: "bg-tint text-brand-text",
  success: "bg-success-tint text-success",
  warning: "bg-warn-tint text-warning",
  danger: "bg-danger-tint text-danger",
  info: "bg-info-tint text-info",
  neutral: "bg-hover text-text2",
};

export function Pill({ tone = "neutral", small, children, className = "" }: { tone?: Tone; small?: boolean; children: React.ReactNode; className?: string }) {
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 font-semibold whitespace-nowrap ${small ? "h-5 text-[11px]" : "h-[22px] text-[12px]"} ${TONE[tone]} ${className}`}>
      {children}
    </span>
  );
}

/** h1 + subtitle on the left, buttons on the right (board: settings(title, subtitle, …, actions)). */
export function PageHead({ title, subtitle, actions }: { title: string; subtitle?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="mb-1 flex flex-wrap items-end gap-2.5">
      <div className="min-w-0 flex-1">
        <h1 className="text-[22px] leading-7 font-bold">{title}</h1>
        {subtitle && <p className="mt-0.5 text-[13px] text-text2">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

/** A section card: title, optional description, optional control on the right (board: sec()). */
export function Section({ title, desc, right, children, className = "", id }: { title: React.ReactNode; desc?: React.ReactNode; right?: React.ReactNode; children?: React.ReactNode; className?: string; id?: string }) {
  return (
    <section id={id} className={`min-w-0 rounded-2xl border border-border bg-surface p-[22px] ${className}`}>
      <div className="mb-1.5 flex flex-wrap items-start gap-2.5">
        <div className="min-w-0 flex-1">
          <h2 className="text-[16px] leading-[22px] font-bold">{title}</h2>
          {desc && <p className="mt-0.5 text-[13px] text-text2">{desc}</p>}
        </div>
        {right}
      </div>
      {children}
    </section>
  );
}

/** Label + description on the left, a control on the right, a line under it (board: srow()). */
export function SRow({ label, desc, children, last, htmlFor }: { label: React.ReactNode; desc?: React.ReactNode; children?: React.ReactNode; last?: boolean; htmlFor?: string }) {
  return (
    <div className={`flex flex-wrap items-center gap-x-4 gap-y-2 py-3.5 sm:flex-nowrap ${last ? "" : "border-b border-border"}`}>
      <div className="min-w-0 flex-1">
        {htmlFor ? <label htmlFor={htmlFor} className="text-[14px] font-semibold">{label}</label> : <div className="text-[14px] font-semibold">{label}</div>}
        {desc && <div className="mt-0.5 text-[13px] text-text2">{desc}</div>}
      </div>
      {children}
    </div>
  );
}

/** Small uppercase label used inside drawers and cards. */
export function Eyebrow({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={`text-[12px] font-bold tracking-[.04em] text-text2 uppercase ${className}`}>{children}</div>;
}

/** Initials avatar (tint circle) used across the settings and leads screens. */
export function Avatar({ name, size = 28, image }: { name: string; size?: number; image?: string | null }) {
  // eslint-disable-next-line @next/next/no-img-element -- signed-in avatar route, already small
  if (image) return <img src={image} alt="" loading="lazy" referrerPolicy="no-referrer" draggable={false} className="flex-none rounded-full bg-well object-cover" style={{ width: size, height: size }} />;
  const ini = (name || "?").split(/[\s@.]+/).filter(Boolean).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  return (
    <span aria-hidden className="inline-flex flex-none items-center justify-center rounded-full bg-tint font-bold text-brand-text" style={{ width: size, height: size, fontSize: Math.max(9, Math.round(size * 0.38)) }}>
      {ini}
    </span>
  );
}
