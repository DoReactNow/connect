import Link from "next/link";

/** Installed / Directory / Build your own (boards SetIntegrations and SetBuild share this tab row). */
export function IntegrationTabs({ active, installed }: { active: "installed" | "directory" | "build"; installed: number }) {
  const tab = (key: typeof active, href: string, label: string, n?: number) => (
    <Link
      href={href}
      role="tab"
      aria-selected={active === key}
      className={`-mb-px inline-flex h-10 items-center gap-1.5 border-b-2 text-[14px] font-semibold ${active === key ? "border-brand text-text" : "border-transparent text-text2 hover:text-text"}`}
    >
      {label}
      {n ? <span className="tnum inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-tint px-[5px] text-[11px] font-bold text-brand-text">{n}</span> : null}
    </Link>
  );
  return (
    <div role="tablist" aria-label="Integrations" className="flex gap-6 border-b border-border">
      {tab("installed", "/settings/integrations?tab=installed", "Installed", installed)}
      {tab("directory", "/settings/integrations", "Directory")}
      {tab("build", "/settings/api", "Build your own")}
    </div>
  );
}
