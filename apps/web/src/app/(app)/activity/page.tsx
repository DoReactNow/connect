import Link from "next/link";
import { and, desc, eq, like, or } from "drizzle-orm";
import { schema, withOrg } from "@connect/db";
import { card } from "@/components/ui";
import { requireOrg } from "@/lib/session";
import { MarkAllRead } from "./mark-all-read";

export const dynamic = "force-dynamic";

const TABS = { all: "All", mentions: "Mentions", threads: "Threads", leads: "Leads" } as const;
type Tab = keyof typeof TABS;

export default async function Activity({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab: t } = await searchParams;
  const tab = (t && t in TABS ? t : "all") as Tab;
  const { org, user } = await requireOrg();
  const kindFilter =
    tab === "mentions" ? or(eq(schema.notifications.kind, "chat.mention"), eq(schema.notifications.kind, "chat.keyword"))
    : tab === "threads" ? eq(schema.notifications.kind, "chat.thread")
    : tab === "leads" ? like(schema.notifications.kind, "lead.%")
    : undefined;
  const rows = await withOrg(org.id, (tx) =>
    tx.select().from(schema.notifications).where(and(eq(schema.notifications.userId, user.id), eq(schema.notifications.organizationId, org.id), kindFilter)).orderBy(desc(schema.notifications.createdAt)).limit(100),
  );
  const day = (d: Date) => {
    const s = d.toDateString();
    if (s === new Date().toDateString()) return "Today";
    if (s === new Date(Date.now() - 86400000).toDateString()) return "Yesterday";
    return d.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "short" });
  };
  let last = "";
  const icon = (k: string) => (k.startsWith("lead.") ? "📋" : k === "chat.mention" ? "@" : k === "chat.thread" ? "💬" : k === "chat.dm" ? "✉️" : k === "chat.keyword" ? "🔎" : "🔔");
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-2 text-[22px] font-bold">Activity</h1>
        {(Object.keys(TABS) as Tab[]).map((k) => (
          <Link key={k} href={`/activity${k === "all" ? "" : `?tab=${k}`}`} className={`rounded-md px-3 py-1.5 text-[14px] font-semibold ${tab === k ? "bg-tint text-brand-text" : "text-text2 hover:bg-hover"}`}>{TABS[k]}</Link>
        ))}
        <span className="ml-auto"><MarkAllRead /></span>
      </div>
      <section className={`${card} overflow-hidden`}>
        <ul>
          {rows.map((n) => {
            const d = day(n.createdAt);
            const header = d !== last ? ((last = d), <li key={`h-${n.id}`} className="bg-well px-4 py-1.5 text-[12px] font-semibold text-muted">{d}</li>) : null;
            return [
              header,
              <li key={n.id} className="border-t border-border">
                <Link href={n.url ?? "/"} className={`flex gap-3 px-4 py-3 hover:bg-hover ${n.readAt ? "" : "bg-tint/40"}`}>
                  <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-well text-[14px]">{icon(n.kind)}</span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-[14px] font-semibold">{n.title}</span>
                      <span className="shrink-0 text-[12px] text-muted">{n.createdAt.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}</span>
                    </div>
                    {n.body && <p className="truncate text-[13px] text-text2">{n.body}</p>}
                  </div>
                </Link>
              </li>,
            ];
          })}
          {!rows.length && <li className="p-8 text-center text-[13px] text-muted">You’re all caught up.</li>}
        </ul>
      </section>
    </div>
  );
}
