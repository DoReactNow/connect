import Link from "next/link";
import { Icon, type IconName } from "@/components/icons";

/** Section heading block: small label, h2, lead paragraph. */
export function SectionHead({ id, eyebrow, title, lead, center }: { id?: string; eyebrow: string; title: React.ReactNode; lead?: React.ReactNode; center?: boolean }) {
  return (
    <div className={center ? "mx-auto max-w-[680px] text-center" : "max-w-[620px]"}>
      <p className="text-[13px] font-bold uppercase tracking-[.08em] text-brand-text">{eyebrow}</p>
      <h2 id={id} className="mt-3 text-balance text-[32px] font-extrabold leading-[1.12] tracking-[-.02em] sm:text-[40px]">{title}</h2>
      {lead && <p className="mt-4 text-pretty text-[17px] leading-7 text-text2">{lead}</p>}
    </div>
  );
}

/** A short feature list: icon, bold name, one line. */
export function FeatureList({ items }: { items: { icon: IconName; name: string; text: string }[] }) {
  return (
    <ul className="mt-8 grid gap-5 sm:grid-cols-2">
      {items.map((f) => (
        <li key={f.name} className="flex gap-3">
          <span className="mt-0.5 inline-flex size-9 flex-none items-center justify-center rounded-lg bg-tint text-brand-text"><Icon name={f.icon} size={18} /></span>
          <span>
            <span className="block text-[15px] font-bold">{f.name}</span>
            <span className="block text-[14.5px] leading-6 text-text2">{f.text}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

export function TextLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="inline-flex min-h-11 items-center gap-1.5 text-[15px] font-semibold text-brand-text">
      <span className="site-link">{children}</span><Icon name="right" size={16} />
    </Link>
  );
}
