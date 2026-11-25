"use client";

import { useState, useTransition } from "react";
import { emailTypoHint } from "@connect/db/csv";
import { ROLE_DESCRIPTIONS, ROLE_LABELS, type Role } from "@connect/db/roles";
import { btn, field, fieldBase } from "@/components/ui";
import { inviteEmails } from "../people-actions";

/** Emails + role (+ team). Used in Members and in the create-organisation wizard. */
/** `allowClient` adds "Client" (R2-6): someone outside the company, invited as a guest with an External badge. */
export function InviteForm({ roles, teams = [], onDone, submitLabel, secondary, allowClient, orgName }: { roles: readonly Role[]; teams?: { id: string; name: string }[]; onDone: (message: string) => void; submitLabel?: string; secondary?: React.ReactNode; allowClient?: boolean; orgName?: string }) {
  const [emails, setEmails] = useState("");
  const [role, setRole] = useState<Role | "client">("member");
  const [teamId, setTeamId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const list = emails.split(/[\s,;]+/).map((e) => e.trim()).filter(Boolean);
  const typos = list.map((e) => ({ e, hint: emailTypoHint(e) })).filter((x) => x.hint);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        const fd = new FormData();
        fd.set("emails", emails);
        fd.set("role", role);
        fd.set("teamId", role === "client" ? "" : teamId);
        start(async () => {
          const r = await inviteEmails(fd);
          if (r.ok) { setEmails(""); onDone(r.message ?? "Invited."); }
          else setError(r.error);
        });
      }}
    >
      <label htmlFor="invite-emails" className="mb-1.5 block text-[13px] font-semibold">Email addresses</label>
      <textarea id="invite-emails" rows={4} value={emails} onChange={(e) => setEmails(e.target.value)} placeholder={"priya@company.com, ravi@company.com"} className={`${field} py-2 text-sm`} />
      <p className="mt-1 text-[12px] text-text2">Separate with commas or new lines. They’ll get an email with a link; they sign in with a code — no password needed.</p>
      {typos.map((t) => (
        <p key={t.e} className="mt-1 text-[12px] text-warning">“{t.e}” looks like a typo — did you mean {t.hint}?</p>
      ))}
      <div className="mt-3 flex flex-wrap gap-3">
        <label className="flex flex-col gap-1 text-[13px] font-semibold">
          Invite as
          <select value={role} onChange={(e) => setRole(e.target.value as Role | "client")} className={`${fieldBase} h-10 text-sm font-normal`}>
            {roles.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
            {allowClient && <option value="client">Client (outside {orgName ?? "the company"})</option>}
          </select>
        </label>
        {teams.length > 0 && role !== "client" && (
          <label className="flex flex-col gap-1 text-[13px] font-semibold">
            Team (optional)
            <select value={teamId} onChange={(e) => setTeamId(e.target.value)} className={`${fieldBase} h-10 text-sm font-normal`}>
              <option value="">No team</option>
              {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </label>
        )}
      </div>
      <p className="mt-1 text-[12px] text-text2">{role === "client" ? `A customer or partner. They only see the channels and messages you add them to — never the people list, tasks or leads. Everyone sees an “External” badge next to their name.` : ROLE_DESCRIPTIONS[role]}</p>
      {error && <p role="alert" className="mt-2 text-[13px] text-danger">{error}</p>}
      <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
        {secondary}
        <button type="submit" disabled={pending || !list.length} className={`${btn.primary} h-10 px-4 text-sm`}>
          {pending ? "Sending…" : (submitLabel ?? `Send ${list.length || ""} invite${list.length === 1 ? "" : "s"}`)}
        </button>
      </div>
    </form>
  );
}
