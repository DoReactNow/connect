import Link from "next/link";
import { getDb, isFeatureOn, withOrg } from "@connect/db";
import { ACTIVITY_TYPES, activityTypesFor, activityUnread, listActivity, type ActivityType } from "@connect/db/home";
import { card } from "@/components/ui";
import { requireOrg } from "@/lib/session";
import { userTimezone } from "@/lib/tasks";
import { MarkAllRead } from "./mark-all-read";
import { MarkOneRead, MarkShownRead } from "./mark-read";

export const dynamic = "force-dynamic";

const ICON = (k: string) =>
  k.startsWith("lead.") ? "📋" : k.startsWith("task.") ? "☑" : k === "chat.mention" || k === "task.mention" ? "@" : k === "chat.thread" ? "💬" : k === "chat.dm" ? "✉" : k === "chat.keyword" ? "🔎" : "🔔";

export default async function Activity({ searchParams }: { searchParams: Promise<{ tab?: string; unread?: string; before?: string }> }) {
  const sp = await searchParams;
  const { org, user, role } = await requireOrg();
  const db = getDb();
  const [leadsOn, tasksOn] = await Promise.all([isFeatureOn(db, org.id, "leads"), isFeatureOn(db, org.id, "tasks")]);
  const types = activityTypesFor(role, { leadsOn, tasksOn });
  // old links used ?tab=mentions|threads|leads — still work
  const tab = (sp.tab && types.includes(sp.tab as ActivityType) ? sp.tab : "all") as ActivityType;
  const unreadOnly = sp.unread === "1";
  const before = sp.before && !Number.isNaN(Date.parse(sp.before)) ? new Date(sp.before) : undefined;
  const { list, counts, tz } = await withOrg(org.id, async (tx) => ({
    list: await listActivity(tx, org.id, user.id, { type: tab, unreadOnly, before }),
    counts: await activityUnread(tx, org.id, user.id),
    tz: await userTimezone(tx, user.id),
  }));
  const href = (p: { tab?: ActivityType; unread?: boolean; before?: string }) => {
    const q = new URLSearchParams();
    const t = p.tab ?? tab;
    if (t !== "all") q.set("tab", t);
    if (p.unread ?? unreadOnly) q.set("unread", "1");
    if (p.before) q.set("before", p.before);
    const s = q.toString();
    return `/activity${s ? `?${s}` : ""}`;
  };
  const dayKey = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  const today = dayKey(new Date());
  const yesterday = dayKey(new Date(Date.now() - 86400000));
  const dayLabel = (d: Date) => {
    const k = dayKey(d);
    return k === today ? "Today" : k === yesterday ? "Yesterday" : new Intl.DateTimeFormat("en-IN", { timeZone: tz, weekday: "long", day: "numeric", month: "short" }).format(d);
  };
  const groups: { label: string; items: typeof list.rows }[] = [];
  for (const n of list.rows) {
    const label = dayLabel(n.createdAt);
    if (groups.at(-1)?.label !== label) groups.push({ label, items: [] });
    groups.at(-1)!.items.push(n);
  }
  const unreadShown = list.rows.filter((n) => !n.readAt).map((n) => n.id);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-2 text-[22px] font-bold">Activity</h1>
        <span className="ml-auto flex items-center gap-1">
          {tab !== "all" || unreadOnly ? <MarkShownRead ids={unreadShown} /> : null}
          <MarkAllRead />
        </span>
      </div>
      <nav aria-label="Filter activity" className="flex flex-wrap items-center gap-1.5">
        {types.map((k) => (
          <Link key={k} href={href({ tab: k })} aria-current={tab === k ? "page" : undefined} className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold ${tab === k ? "bg-tint text-brand-text" : "text-text2 shadow-[inset_0_0_0_1px_var(--c-border)] hover:bg-hover"}`}>
            {ACTIVITY_TYPES[k]}
            {counts[k] > 0 && <span className="rounded-full bg-brand px-1.5 text-[11px] font-bold text-on-brand tnum">{counts[k]}</span>}
          </Link>
        ))}
        <Link href={href({ unread: !unreadOnly })} role="switch" aria-checked={unreadOnly} className="ml-auto inline-flex h-8 items-center gap-2 rounded-md px-2 text-[13px] font-semibold text-text2 hover:bg-hover">
          <span className={`relative h-5 w-9 rounded-full transition-colors ${unreadOnly ? "bg-brand" : "bg-border2"}`}>
            <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow ${unreadOnly ? "left-[18px]" : "left-0.5"}`} />
          </span>
          Unread only
        </Link>
      </nav>
      <section className={`${card} overflow-hidden`}>
        {groups.map((g) => (
          <div key={g.label}>
            <h2 className="bg-well px-4 py-1.5 text-[12px] font-semibold text-muted">{g.label}</h2>
            <ul>
              {g.items.map((n) => (
                <li key={n.id} className={`group flex items-center border-t border-border ${n.readAt ? "" : "bg-tint/40"}`}>
                  <a href={`/activity/open/${n.id}`} className="flex min-w-0 flex-1 gap-3 px-4 py-3 hover:bg-hover">
                    <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-well text-[14px]" aria-hidden>{ICON(n.kind)}</span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className={`truncate text-[14px] ${n.readAt ? "font-medium" : "font-semibold"}`}>{!n.readAt && <span className="sr-only">Unread: </span>}{n.title}</span>
                        <span className="shrink-0 text-[12px] text-muted">{new Intl.DateTimeFormat("en-IN", { timeZone: tz, hour: "numeric", minute: "2-digit" }).format(n.createdAt)}</span>
                      </div>
                      {n.body && <p className="truncate text-[13px] text-text2">{n.body}</p>}
                    </div>
                  </a>
                  {!n.readAt && <span className="pr-3"><MarkOneRead id={n.id} /></span>}
                </li>
              ))}
            </ul>
          </div>
        ))}
        {!list.rows.length && <p className="p-8 text-center text-[13px] text-muted">{unreadOnly ? "No unread activity. " : ""}You’re all caught up.</p>}
      </section>
      {list.more && (
        <Link href={href({ before: list.rows.at(-1)!.createdAt.toISOString() })} className="self-center text-[13px] font-semibold text-brand-text">
          Older activity →
        </Link>
      )}
    </div>
  );
}
