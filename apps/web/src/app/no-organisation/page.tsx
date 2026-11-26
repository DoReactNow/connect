import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

/** Old address — the Get started page (/start) replaced it. */
export default function NoOrg() {
  redirect("/start");
}
