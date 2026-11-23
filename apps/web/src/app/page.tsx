import { RealtimeStatus } from "./realtime-status";
import { ThemeToggle } from "./theme-toggle";

const swatches = ["bg-brand", "bg-success", "bg-warning", "bg-danger", "bg-info", "bg-online", "bg-away", "bg-busy"];

export default function Home() {
  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center gap-6 p-6">
      <div className="rounded-xl border border-border bg-surface p-8 shadow-overlay">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold text-text">Connect</h1>
          <ThemeToggle />
        </div>
        <p className="mt-2 text-text2">Step 0.3 starter page. If you see indigo below, the design tokens are wired in.</p>

        <div className="mt-6 flex flex-wrap gap-2">
          {swatches.map((c) => (
            <div key={c} className={`h-10 w-10 rounded-md ${c}`} title={c} />
          ))}
        </div>

        <button className="mt-6 rounded-md bg-brand px-4 py-2 font-semibold text-on-brand hover:bg-brand-hover">
          Primary button
        </button>

        <div className="mt-6 rounded-md bg-well p-4 text-sm text-muted">
          <RealtimeStatus />
        </div>
      </div>
    </main>
  );
}
