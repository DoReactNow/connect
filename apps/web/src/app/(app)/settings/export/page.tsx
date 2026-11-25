import { redirect } from "next/navigation";
import { getDb } from "@connect/db";
import { EXPORT_LINK_DAYS, exportStatus, hasPermission, listExports } from "@connect/db/people";
import { ActionButton } from "@/components/action-form";
import { PageHead, Pill, Section, type Tone } from "@/components/settings-ui";
import { btn } from "@/components/ui";
import { requireOrg } from "@/lib/session";
import { getTimePrefs } from "@/lib/time-prefs";
import { fmtDateTime } from "@/lib/time-format";
import { requestExportAction } from "../admin-actions";
import { getUserTz } from "../user-tz";

export const dynamic = "force-dynamic";

const TONE: Record<string, [string, Tone]> = {
  queued: ["Waiting", "neutral"],
  running: ["Preparing…", "info"],
  done: ["Ready", "success"],
  failed: ["Failed", "danger"],
  expired: ["Expired", "neutral"],
};
const mb = (n: number | null) => (n == null ? "" : n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

/** Settings → Export (R2-7): owners, admins and custom roles with "Export all data". */
export default async function ExportPage() {
  const { org, role, user } = await requireOrg();
  if (!(await hasPermission(getDb(), org.id, user.id, "export_data"))) redirect("/settings/profile");
  const [rows, { clock }, tz] = await Promise.all([listExports(org.id), getTimePrefs(user.id), getUserTz(user.id)]);
  const busy = rows.some((r) => r.job.status === "queued" || r.job.status === "running");
  const td = "px-4 py-2.5 border-t border-border";
  return (
    <div className="flex flex-col gap-4">
      <PageHead title="Export data" subtitle={`Download a full copy of ${org.name}`} />
      <Section
        title="Export everything"
        desc={<>A ZIP file with every channel (members and messages, with links to shared files), {role === "owner" ? "every direct message and group" : "the direct messages and groups you’re in"}, all tasks, leads and members as spreadsheets (CSV). It’s made in the background — we’ll notify and email you, and the download link works for {EXPORT_LINK_DAYS} days.</>}
        right={busy ? <span className="text-[13px] font-semibold text-text2">Preparing an export…</span> : <ActionButton action={requestExportAction} label="Export everything" confirm="Export everything? The file holds private company data — store it safely." className={`${btn.primary} h-9 px-4 text-[13px]`} />}
      >
        <p className="mt-2 text-[12px] text-muted">{role === "owner" ? "As an owner your export includes everyone’s direct messages." : "Only an owner’s export includes other people’s direct messages — yours has just the ones you’re in."} Each export is in the audit log.</p>
      </Section>
      <Section title="Past exports">
        <div className="-mx-[22px] mt-2 overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead><tr className="text-left text-[12px] text-muted"><th className="px-[22px] py-2">Requested</th><th className="px-4 py-2">By</th><th className="px-4 py-2">Status</th><th className="px-4 py-2">Size</th><th className="px-4 py-2"><span className="sr-only">Download</span></th></tr></thead>
            <tbody>
              {rows.map(({ job, by, byEmail }) => {
                const st = exportStatus(job);
                const [label, tone] = TONE[st] ?? [st, "neutral" as Tone];
                const mine = job.requestedBy === user.id || role === "owner";
                return (
                  <tr key={job.id}>
                    <td className={`${td} whitespace-nowrap pl-[22px]`}>{fmtDateTime(job.createdAt, clock, { day: "numeric", month: "short" }, tz)}</td>
                    <td className={td}>{by || byEmail || "—"}</td>
                    <td className={td}><Pill tone={tone}>{label}</Pill>{st === "done" && job.expiresAt && <span className="ml-2 text-[12px] text-muted">until {fmtDateTime(job.expiresAt, clock, { day: "numeric", month: "short" }, tz)}</span>}{st === "failed" && job.error && <span className="ml-2 text-[12px] text-danger">{job.error}</span>}</td>
                    <td className={`${td} tnum text-text2`}>{st === "done" ? mb(job.sizeBytes) : ""}</td>
                    <td className={`${td} text-right`}>{st === "done" && mine && <a href={`/settings/export/${job.id}`} className={`${btn.secondary} h-8 px-3 text-[13px]`}>Download</a>}</td>
                  </tr>
                );
              })}
              {rows.length === 0 && <tr><td colSpan={5} className={`${td} pl-[22px] text-muted`}>No exports yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </Section>
    </div>
  );
}
