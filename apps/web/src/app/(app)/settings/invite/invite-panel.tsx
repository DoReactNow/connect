"use client";

import { toast } from "@/components/toast";
import { InviteForm } from "../members/invite-form";

export function InvitePanel({ orgName }: { orgName: string }) {
  return <InviteForm roles={["member", "guest"]} allowClient orgName={orgName} onDone={(m) => toast(m, { tone: "success" })} />;
}
