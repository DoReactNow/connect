"use client";

import { useState, useTransition } from "react";
import type { CsvUserRow } from "@connect/db/csv";
import { ROLE_LABELS } from "@connect/db/roles";
import { btn } from "@/components/ui";
import { applyUsersCsv, previewUsersCsv } from "../people-actions";

const SAMPLE = "name,email,role,team\nPriya Sharma,priya@company.com,admin,\nRavi Kumar,ravi@company.com,manager,Sales\nAnanya Iyer,ananya@company.com,member,Sales\n";

/** Upload → preview with errors → invite the good rows. */
export function CsvImport({ onDone }: { onDone: (message: string) => void }) {
  const [text, setText] = useState<string | null>(null);
  const [fileName, setFileName] = useState("");
  const [rows, setRows] = useState<CsvUserRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const load = (f: File | undefined) => {
    if (!f) return;
    setError(null);
    setRows(null);
    setFileName(f.name);
    f.text().then((t) => {
      setText(t);
      start(async () => {
        const r = await previewUsersCsv(t);
        if (r.ok) setRows(r.rows);
        else setError(r.error);
      });
    });
  };
  const good = rows?.filter((r) => !r.errors.length).length ?? 0;
  const bad = (rows?.length ?? 0) - good;
  const td = "px-3 py-2 border-t border-border align-top";

  return (
    <div className="flex flex-col gap-3">
      <p className="text-[13px] text-text2">
        Columns: <strong className="text-text">name, email, role, team</strong> (only email is required). Role is owner, admin, manager, member or guest — empty means member. Team must match a team in Settings → Teams.{" "}
        <a href={`data:text/csv;charset=utf-8,${encodeURIComponent(SAMPLE)}`} download="connect-people-template.csv" className="font-semibold text-brand-text">Download a template</a>
      </p>
      <label className={`${btn.secondary} h-10 w-fit cursor-pointer px-4 text-sm`}>
        {fileName ? `Change file (${fileName})` : "Choose CSV file"}
        <input type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => load(e.target.files?.[0])} />
      </label>
      {pending && !rows && <p className="text-[13px] text-text2">Checking…</p>}
      {error && <p role="alert" className="text-[13px] text-danger">{error}</p>}
      {rows && (
        <>
          <p className="text-[13px]">
            <strong>{good}</strong> ready to invite{bad ? <> · <strong className="text-danger">{bad}</strong> with errors (skipped)</> : null}. Nothing is saved until you press Invite.
          </p>
          <div className="max-h-[320px] overflow-auto rounded-lg border border-border">
            <table className="w-full text-[13px]">
              <thead className="sticky top-0 bg-surface">
                <tr className="text-left text-[12px] text-muted"><th className="px-3 py-2">Line</th><th className="px-3 py-2">Name</th><th className="px-3 py-2">Email</th><th className="px-3 py-2">Role</th><th className="px-3 py-2">Team</th><th className="px-3 py-2">Check</th></tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.line} className={r.errors.length ? "bg-danger-tint" : ""}>
                    <td className={`${td} tnum text-text2`}>{r.line}</td>
                    <td className={td}>{r.name ?? "—"}</td>
                    <td className={td}>{r.email || "—"}</td>
                    <td className={td}>{ROLE_LABELS[r.role]}</td>
                    <td className={td}>{r.team ?? "—"}</td>
                    <td className={td}>
                      {r.errors.map((e) => <div key={e} className="text-danger">{e}</div>)}
                      {r.warnings.map((w) => <div key={w} className="text-warning">{w}</div>)}
                      {!r.errors.length && !r.warnings.length && <span className="text-success">OK</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              disabled={pending || !good || !text}
              className={`${btn.primary} h-10 px-4 text-sm`}
              onClick={() =>
                start(async () => {
                  const r = await applyUsersCsv(text!);
                  if (r.ok) onDone(r.message ?? "Imported.");
                  else setError(r.error);
                })
              }
            >
              {pending ? "Inviting…" : `Invite ${good} ${good === 1 ? "person" : "people"}`}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
