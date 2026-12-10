/**
 * Product pictures for the public website, rebuilt from the app's own markup and tokens (app-rail, chat list,
 * message list, task board, lead card) so they follow light / dark like the app. Sample people and text only.
 */
import { Icon, type IconName } from "@/components/icons";

const TONES = {
  brand: "bg-tint text-brand-text",
  green: "bg-success-tint text-success",
  amber: "bg-warn-tint text-warning",
  blue: "bg-info-tint text-info",
  red: "bg-danger-tint text-danger",
};
type Tone = keyof typeof TONES;

function Av({ i, tone, size = 32, dot }: { i: string; tone: Tone; size?: number; dot?: "online" | "away" | "busy" }) {
  return (
    <span className={`relative inline-flex shrink-0 items-center justify-center rounded-full font-bold ${TONES[tone]}`} style={{ width: size, height: size, fontSize: Math.max(9, size * 0.36) }}>
      {i}
      {dot && <span className={`absolute -bottom-0.5 -right-0.5 size-2.5 rounded-full ring-2 ring-surface ${dot === "online" ? "bg-online" : dot === "away" ? "bg-away" : "bg-busy"}`} />}
    </span>
  );
}

function Rail() {
  const items: [IconName, string, boolean, number?][] = [
    ["home", "Home", false],
    ["chat", "Chat", true],
    ["tasks", "Tasks", false, 2],
    ["target", "Leads", false, 3],
    ["bell", "Activity", false],
    ["users", "Team", false],
  ];
  return (
    <div className="hidden w-[68px] flex-none flex-col items-center gap-1 border-r border-border bg-surface py-3 sm:flex">
      <span className="mb-2 inline-flex size-9 items-center justify-center rounded-lg bg-brand text-[13px] font-bold text-on-brand">YC</span>
      {items.map(([icon, label, on, badge]) => (
        <span key={label} className={`rail ${on ? "rail-on" : ""}`}>
          <Icon name={icon} size={19} />
          <span className="rail-label">{label}</span>
          {badge ? <span className="absolute right-2 top-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-bold text-on-brand">{badge}</span> : null}
        </span>
      ))}
    </div>
  );
}

function ChatList() {
  const channels: [string, boolean, boolean, number?][] = [
    ["general", true, false],
    ["sales", false, false, 2],
    ["managers", false, true],
    ["parts-sourcing", false, false],
    ["night-shift", false, false],
  ];
  return (
    <div className="hidden w-[248px] flex-none flex-col border-r border-border bg-surface md:flex">
      <div className="flex items-center justify-between px-4 pb-2 pt-4">
        <span className="text-[17px] font-bold">Chats</span>
        <span className="text-muted"><Icon name="compose" size={18} /></span>
      </div>
      <div className="mx-3 flex h-9 items-center gap-2 rounded-md border border-border bg-well px-2.5 text-[13px] text-muted">
        <Icon name="search" size={15} /> Search or jump to…
        <span className="ml-auto rounded border border-border px-1 text-[11px]">⌘K</span>
      </div>
      <div className="mt-4 px-4 text-[11px] font-bold uppercase tracking-[.06em] text-muted">Channels</div>
      <div className="mt-1 flex flex-col gap-0.5 px-2">
        {channels.map(([name, on, priv, badge]) => (
          <span key={name} className={`flex h-[34px] items-center gap-2 rounded-md px-2 text-[14px] ${on ? "bg-tint font-semibold text-brand-text" : badge ? "font-semibold text-text" : "text-text2"}`}>
            <span className="text-muted">{priv ? <Icon name="lock" size={14} /> : <Icon name="hash" size={15} />}</span>
            {name}
            {badge ? <span className="ml-auto inline-flex size-5 items-center justify-center rounded-full bg-brand text-[11px] font-bold text-on-brand">{badge}</span> : null}
          </span>
        ))}
      </div>
      <div className="mt-4 px-4 text-[11px] font-bold uppercase tracking-[.06em] text-muted">Direct messages</div>
      <div className="mt-1 flex flex-col gap-0.5 px-2">
        {([["KM", "Karan Mehta", "amber", "Can we sync on the hiring plan?", "busy"], ["RK", "Ravi Kumar", "green", "You: Can you take the follow-ups tonight?", "online"]] as const).map(([i, n, tone, last, dot]) => (
          <span key={n} className="flex items-center gap-2.5 rounded-md px-2 py-1.5">
            <Av i={i} tone={tone} size={30} dot={dot} />
            <span className="min-w-0">
              <span className="block text-[13px] font-semibold text-text">{n}</span>
              <span className="block truncate text-[12px] text-muted">{last}</span>
            </span>
          </span>
        ))}
      </div>
    </div>
  );
}

function Msg({ i, tone, name, time, children, dot }: { i: string; tone: Tone; name: string; time: string; children: React.ReactNode; dot?: "online" | "away" | "busy" }) {
  return (
    <div className="flex gap-3">
      <Av i={i} tone={tone} size={34} dot={dot} />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2"><span className="text-[14px] font-bold text-text">{name}</span><span className="text-[12px] text-muted">{time}</span></div>
        <div className="mt-1 text-[14px] leading-[21px] text-text">{children}</div>
      </div>
    </div>
  );
}

/** The desktop / web app: rail, chat list and #general. */
export function ChatWindow() {
  return (
    <div role="img" aria-label="JD Connect on the computer: the #general channel with messages, a thread and the chat list" className="overflow-hidden rounded-[18px] border border-border bg-bg shadow-[0_30px_80px_-20px_rgba(20,24,36,.28)]">
      <div aria-hidden className="flex h-[460px] sm:h-[580px]">
        <Rail />
        <ChatList />
        <div className="flex min-w-0 flex-1 flex-col bg-surface">
          <div className="flex items-start justify-between border-b border-border px-5 pt-4">
            <div>
              <div className="flex items-center gap-1.5 text-[17px] font-bold"><span className="text-muted"><Icon name="hash" size={17} /></span>general</div>
              <div className="text-[13px] text-text2">Company-wide announcements and chat</div>
              <div className="mt-2.5 flex gap-5 text-[13px] font-semibold">
                <span className="border-b-2 border-brand pb-2 text-text">Messages</span>
                <span className="pb-2 text-text2">Tasks <span className="ml-0.5 rounded-full bg-hover px-1.5 text-[11px]">1</span></span>
                <span className="pb-2 text-text2">Files</span>
                <span className="hidden pb-2 text-text2 sm:inline">Pins</span>
              </div>
            </div>
            <div className="hidden items-center gap-3 text-text2 lg:flex">
              <span className="flex -space-x-1.5"><Av i="AS" tone="green" size={24} /><Av i="NG" tone="red" size={24} /><Av i="RK" tone="blue" size={24} /></span>
              <span className="text-[13px] font-semibold">24</span>
              <Icon name="search" size={18} /><Icon name="pin" size={18} />
            </div>
          </div>
          <div className="flex flex-1 flex-col justify-end gap-4 overflow-hidden px-5 py-4">
            <Msg i="FS" tone="blue" name="Fatima Sheikh" time="9:02 PM" dot="online">
              Reminder: reply to every website lead within <b>15 minutes</b>. This applies on weekends too. <span className="rounded bg-warn-tint px-1 font-semibold text-warning">@here</span>
              <div className="mt-1.5 flex gap-1.5"><span className="inline-flex items-center gap-1 rounded-full border border-brand bg-tint px-2 py-0.5 text-[12px] font-semibold text-brand-text">👍 6</span><span className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-[12px]">✅ 3</span></div>
            </Msg>
            <Msg i="AN" tone="green" name="Arjun Nair" time="9:06 PM" dot="away">
              Tracking format for the courier is <code className="rounded bg-code px-1 font-mono text-[13px]">1Z999AA10123456784</code>. Example reply:
              <div className="mt-1.5 rounded-md bg-code px-3 py-2 font-mono text-[12.5px] leading-5 text-text">Hi Linda, your order has shipped.<br />Tracking: 1Z999AA10123456784</div>
            </Msg>
            <Msg i="KM" tone="amber" name="Karan Mehta" time="9:11 PM" dot="busy">
              Who has the login for the supplier&apos;s parts portal?
              <div className="mt-1 flex items-center gap-2 text-[13px]"><span className="flex -space-x-1"><Av i="RK" tone="blue" size={18} /><Av i="FS" tone="green" size={18} /></span><span className="font-semibold text-brand-text">5 replies</span><span className="text-muted">Last reply 9:14 PM</span></div>
            </Msg>
          </div>
          <div className="mx-4 mb-4 rounded-xl border border-border2 bg-surface">
            <div className="hidden gap-3 border-b border-border px-3 py-2 text-muted sm:flex"><Icon name="bold" size={16} /><Icon name="italic" size={16} /><Icon name="strike" size={16} /><Icon name="link" size={16} /><Icon name="list" size={16} /><Icon name="code" size={16} /></div>
            <div className="flex items-center gap-3 px-3 py-2.5 text-[14px] text-muted">
              Message #general
              <span className="ml-auto inline-flex h-8 items-center gap-1.5 rounded-md bg-brand px-3 text-[13px] font-semibold text-on-brand"><Icon name="send" size={14} />Send</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** A thread panel: replies, a poll and a message turned into a task. */
export function ThreadPanel() {
  return (
    <div role="img" aria-label="A thread with replies, a poll and a task made from a message" className="rounded-[18px] border border-border bg-surface p-5 shadow-[0_24px_60px_-24px_rgba(20,24,36,.25)]">
      <div aria-hidden className="flex flex-col gap-4">
        <div className="flex items-center justify-between border-b border-border pb-3">
          <span className="text-[15px] font-bold">Thread <span className="font-medium text-muted">· #sales</span></span>
          <span className="text-muted"><Icon name="x" size={16} /></span>
        </div>
        <Msg i="RK" tone="blue" name="Ravi Kumar" time="8:40 PM">Which day works for the stock count?</Msg>
        <div className="ml-[46px] rounded-xl border border-border bg-well p-3">
          <div className="text-[13px] font-bold">Poll · 7 votes</div>
          {([["Friday", 5, 71], ["Saturday", 2, 29]] as const).map(([d, n, p]) => (
            <div key={d} className="mt-2">
              <div className="flex justify-between text-[13px]"><span>{d}</span><span className="text-muted">{n}</span></div>
              <div className="mt-1 h-1.5 rounded-full bg-hover"><div className="h-1.5 rounded-full bg-brand" style={{ width: `${p}%` }} /></div>
            </div>
          ))}
        </div>
        <Msg i="NG" tone="red" name="Neha Gupta" time="8:52 PM">Friday then. I&apos;ll make it a task for Arjun.</Msg>
        <div className="ml-[46px] flex items-center gap-3 rounded-xl border border-border p-3">
          <span className="text-success"><Icon name="circlecheck" size={20} /></span>
          <span className="min-w-0 flex-1">
            <span className="block text-[13.5px] font-semibold">Stock count, warehouse 2</span>
            <span className="block text-[12px] text-muted">Arjun Nair · Due Fri 6:00 PM</span>
          </span>
          <span className="rounded-full bg-warn-tint px-2 py-0.5 text-[11px] font-bold text-warning">High</span>
        </div>
      </div>
    </div>
  );
}

function TaskCard({ title, project, due, i, tone, late, review }: { title: string; project: string; due: string; i: string; tone: Tone; late?: boolean; review?: boolean }) {
  return (
    <div className="rounded-xl border border-border bg-surface p-3 shadow-[0_1px_2px_rgba(20,24,36,.05)]">
      <div className="text-[13.5px] font-semibold leading-5">{title}</div>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-[12px]">
        <span className="rounded-md bg-hover px-1.5 py-0.5 font-medium text-text2">{project}</span>
        <span className={`inline-flex items-center gap-1 ${late ? "font-semibold text-danger" : "text-muted"}`}><Icon name="calendar" size={12} />{due}</span>
        <span className="ml-auto"><Av i={i} tone={tone} size={22} /></span>
      </div>
      {review && (
        <div className="mt-3 flex gap-2">
          <span className="inline-flex h-7 flex-1 items-center justify-center rounded-md bg-brand text-[12px] font-semibold text-on-brand">Approve</span>
          <span className="inline-flex h-7 flex-1 items-center justify-center rounded-md text-[12px] font-semibold shadow-[inset_0_0_0_1px_var(--c-border2)]">Send back</span>
        </div>
      )}
    </div>
  );
}

/** Tasks: the board view of a project, with a task waiting for review. */
export function TaskBoard() {
  const cols: { name: string; n: number; dot: string; cards: React.ComponentProps<typeof TaskCard>[] }[] = [
    { name: "To do", n: 4, dot: "bg-offline", cards: [
      { title: "Call back the Pune showroom", project: "Sales", due: "Today 7:00 PM", i: "RK", tone: "blue" },
      { title: "Update the price list PDF", project: "Marketing", due: "Fri 4 Dec", i: "NG", tone: "red" },
    ] },
    { name: "In progress", n: 3, dot: "bg-info", cards: [
      { title: "Stock count, warehouse 2", project: "Operations", due: "Fri 6:00 PM", i: "AN", tone: "green" },
      { title: "GST invoices for November", project: "Accounts", due: "Overdue 1d", i: "FS", tone: "blue", late: true },
    ] },
    { name: "In review", n: 1, dot: "bg-away", cards: [{ title: "New quote template", project: "Sales", due: "Today", i: "KM", tone: "amber", review: true }] },
  ];
  return (
    <div role="img" aria-label="A project board in JD Connect: To do, In progress and In review, with a task waiting for approval" className="rounded-[18px] border border-border bg-well p-4 shadow-[0_24px_60px_-24px_rgba(20,24,36,.25)] sm:p-5">
      <div aria-hidden>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[16px] font-bold">Showroom launch</span>
          <span className="ml-auto flex rounded-lg border border-border bg-surface p-0.5 text-[12px] font-semibold">
            <span className="rounded-md bg-tint px-2.5 py-1 text-brand-text">Board</span>
            <span className="px-2.5 py-1 text-text2">List</span>
            <span className="px-2.5 py-1 text-text2">Calendar</span>
          </span>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          {cols.map((c, ci) => (
            <div key={c.name} className={`flex flex-col gap-2.5 ${ci === 2 ? "hidden sm:flex" : ""}`}>
              <div className="flex items-center gap-2 text-[13px] font-bold"><span className={`size-2 rounded-full ${c.dot}`} />{c.name}<span className="font-medium text-muted">{c.n}</span></div>
              {c.cards.map((t) => <TaskCard key={t.title} {...t} />)}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** A new website lead with its reply timer. */
export function LeadCard() {
  return (
    <div role="img" aria-label="A new website lead assigned to Ravi Kumar, with 12 minutes left to reply" className="rounded-[18px] border border-border bg-surface p-5 shadow-[0_24px_60px_-24px_rgba(20,24,36,.25)]">
      <div aria-hidden>
        <div className="flex items-center gap-2 text-[12px] font-semibold text-muted">
          <Icon name="globe" size={14} /> Website form · Quote request
          <span className="ml-auto rounded-full bg-info-tint px-2 py-0.5 font-bold text-info">New</span>
        </div>
        <div className="mt-3 flex items-center gap-3">
          <Av i="MK" tone="brand" size={40} />
          <div>
            <div className="text-[16px] font-bold">Meera Kulkarni <span className="text-[13px] font-medium text-muted">Pune</span></div>
            <div className="text-[13px] text-text2">40 office chairs, delivery in March</div>
          </div>
        </div>
        <div className="mt-4 flex items-center gap-3 rounded-xl bg-warn-tint px-3 py-2.5 text-warning">
          <Icon name="clock" size={18} />
          <span className="text-[14px] font-bold tnum">12 min left to reply</span>
          <span className="ml-auto text-[12px] font-semibold">limit 9:47 PM</span>
        </div>
        <div className="mt-3 flex items-center gap-2 text-[13px] text-text2">
          <Av i="RK" tone="blue" size={22} dot="online" /> With <b className="text-text">Ravi Kumar</b> · on shift
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2">
          <span className="inline-flex h-9 items-center justify-center gap-1.5 rounded-md bg-brand text-[13px] font-semibold text-on-brand"><Icon name="phone" size={15} />Call</span>
          <span className="inline-flex h-9 items-center justify-center gap-1.5 rounded-md text-[13px] font-semibold shadow-[inset_0_0_0_1px_var(--c-border2)]"><Icon name="check" size={15} />Log reply</span>
        </div>
      </div>
    </div>
  );
}

/** Round-robin: the website form → Connect → the next person on shift (Away is skipped). */
export function LeadFlow() {
  const people: [string, string, Tone, string, boolean][] = [
    ["RK", "Ravi Kumar", "blue", "On shift · gets this lead", true],
    ["FS", "Fatima Sheikh", "green", "On shift · next in line", false],
    ["KM", "Karan Mehta", "amber", "Away · skipped", false],
  ];
  return (
    <div role="img" aria-label="Round-robin: a lead from your website goes to the next person on shift; people who are away are skipped" className="rounded-[18px] border border-border bg-surface p-5">
      <div aria-hidden className="grid grid-cols-[auto_1fr_auto] items-center gap-3">
        <div className="flex flex-col items-center gap-1.5 text-center">
          <span className="inline-flex size-12 items-center justify-center rounded-xl bg-info-tint text-info"><Icon name="globe" size={22} /></span>
          <span className="text-[12px] font-semibold text-text2">Your website</span>
        </div>
        <div className="relative h-px bg-border2">
          <span className="site-pulse absolute -top-[3px] left-0 size-[7px] rounded-full bg-brand" />
        </div>
        <div className="flex flex-col gap-2">
          {people.map(([i, n, tone, s, on]) => (
            <div key={n} className={`flex items-center gap-2.5 rounded-xl border px-3 py-2 ${on ? "border-brand bg-tint" : "border-border"} ${s.startsWith("Away") ? "opacity-60" : ""}`}>
              <Av i={i} tone={tone} size={28} dot={s.startsWith("Away") ? "away" : "online"} />
              <span>
                <span className="block text-[13px] font-semibold">{n}</span>
                <span className={`block text-[11.5px] ${on ? "font-semibold text-brand-text" : "text-muted"}`}>{s}</span>
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
