import Link from "next/link";
import { getDb } from "@connect/db";
import { listErrorGroups } from "@connect/db/client-errors";
import { CLIENT_ERROR_SOURCES } from "@connect/shared/client-errors";
import { requirePlatformAdmin } from "@/lib/platform";

export const dynamic = "force-dynamic";
export const metadata = { title: "Errors · JD Connect platform", robots: { index: false, follow: false } };

const PERIODS = { "24h": { label: "Last 24 hours", hours: 24 }, "7d": { label: "7 days", hours: 24 * 7 }, "30d": { label: "30 days", hours: 24 * 30 } } as const;
type Period = keyof typeof PERIODS;
const SOURCE_LABEL: Record<string, string> = { web: "Website", phone: "Phone", desktop: "Desktop", server: "Server" };
const SOURCE_CLS: Record<string, string> = { web: "bg-info-tint text-info", phone: "bg-success-tint text-success", desktop: "bg-tint text-brand-text", server: "bg-danger-tint text-danger" };
const fmtN = (n: number) => n.toLocaleString("en-IN");
const ago = (d: Date) => {
  const m = Math.round((Date.now() - d.getTime()) / 60000);
  return m < 1 ? "just now" : m < 60 ? `${m}m ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`;
};
const when = (d: Date) => d.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });

/** Crash / error reports from the website, phone, desktop and server, grouped by fingerprint. Read-only. */
export default async function PlatformErrorsPage({ searchParams }: { searchParams: Promise<{ source?: string; period?: string }> }) {
  await requirePlatformAdmin();
  const sp = await searchParams;
  const source = sp.source && (CLIENT_ERROR_SOURCES as readonly string[]).includes(sp.source) ? sp.source : null;
  const period: Period = sp.period && sp.period in PERIODS ? (sp.period as Period) : "7d";
  const groups = await listErrorGroups(getDb(), { source, sinceHours: PERIODS[period].hours });
  const total = groups.reduce((n, g) => n + g.total, 0);
  const qs = (patch: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ source: source ?? undefined, period: period === "7d" ? undefined : period, ...patch })) if (v) p.set(k, v);
    return `/platform/errors${p.size ? `?${p}` : ""}`;
  };
  const chip = (on: boolean) => `inline-flex h-8 items-center rounded-full px-3 text-[13px] font-semibold ${on ? "bg-brand text-on-brand" : "border border-border2 bg-surface text-text hover:bg-hover"}`;

  return (
    <div className="flex flex-col gap-4">
      <Link href="/platform" className="text-[13px] font-semibold text-brand-text hover:underline">← All companies</Link>
      <div>
        <h1 className="text-[24px] leading-[30px] font-bold">Errors</h1>
        <p className="mt-0.5 text-[13px] text-text2">
          Crashes and errors from the website, phone and desktop apps and the server. The same error is grouped; tokens, codes, passwords and email names are removed before saving. Kept 30 days.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Link href={qs({ source: undefined })} className={chip(!source)}>All</Link>
        {CLIENT_ERROR_SOURCES.map((s) => <Link key={s} href={qs({ source: s })} className={chip(source === s)}>{SOURCE_LABEL[s]}</Link>)}
        <span className="mx-1 h-5 w-px bg-border" aria-hidden />
        {(Object.keys(PERIODS) as Period[]).map((p) => <Link key={p} href={qs({ period: p === "7d" ? undefined : p })} className={chip(period === p)}>{PERIODS[p].label}</Link>)}
        <span className="ml-auto text-[13px] text-text2"><strong className="tnum text-text">{fmtN(groups.length)}</strong> different errors · <strong className="tnum text-text">{fmtN(total)}</strong> times</span>
      </div>

      <section className="rounded-2xl border border-border bg-surface">
        <ul className="divide-y divide-border">
          {groups.map((g) => (
            <li key={g.fingerprint} className="p-4">
              <div className="flex flex-wrap items-start gap-3">
                <span className={`inline-flex h-6 shrink-0 items-center rounded-full px-2 text-[12px] font-semibold ${SOURCE_CLS[g.source] ?? "bg-hover text-text2"}`}>{SOURCE_LABEL[g.source] ?? g.source}</span>
                <div className="min-w-0 flex-1">
                  <p className="font-mono text-[13px] leading-5 font-semibold break-words text-text">{g.message}</p>
                  <p className="mt-1 text-[12px] text-text2">
                    Last seen <span title={when(g.lastSeen)}>{ago(g.lastSeen)}</span> · first {when(g.firstSeen)}
                    {" · "}{g.orgName ?? (g.orgs ? "—" : "no company (signed out or server)")}{g.orgs > 1 ? ` +${g.orgs - 1} more` : ""}
                    {g.users ? ` · ${g.users} ${g.users === 1 ? "person" : "people"}` : ""}
                  </p>
                  <p className="mt-0.5 text-[12px] break-all text-muted">
                    {g.release ? <>Release <span className="font-mono">{g.release.length > 20 && /^[0-9a-f]+$/.test(g.release) ? g.release.slice(0, 7) : g.release}</span> · </> : null}
                    {g.platform ?? "unknown platform"}
                    {g.url ? <> · <span className="font-mono">{g.url}</span></> : null}
                  </p>
                  {g.stack ? (
                    <details className="mt-2">
                      <summary className="cursor-pointer text-[12px] font-semibold text-brand-text select-none">Stack trace</summary>
                      <pre className="mt-2 max-h-[360px] overflow-auto rounded-[10px] border border-border bg-well p-3 font-mono text-[12px] leading-[18px] whitespace-pre-wrap text-text2">{g.stack}</pre>
                    </details>
                  ) : null}
                </div>
                <div className="shrink-0 text-right">
                  <div className="tnum text-[20px] leading-6 font-bold">{fmtN(g.total)}</div>
                  <div className="text-[11px] text-text2">{g.total === 1 ? "time" : "times"}</div>
                </div>
              </div>
            </li>
          ))}
          {!groups.length && <li className="px-4 py-10 text-center text-[13px] text-text2">No errors in this period.</li>}
        </ul>
      </section>
    </div>
  );
}
