import { withOrg } from "@connect/db";
import { departmentsIn, myOfficeProfile, ProfileError, saveOfficeProfile, type ProfileInput } from "@connect/db/people";
import { apiAuth } from "@/lib/access";

export const dynamic = "force-dynamic";

/** Your own office profile (Settings → Profile on the website, You → Edit profile on the phone). */
export async function GET() {
  const a = await apiAuth();
  if (a instanceof Response) return a;
  const data = await withOrg(a.orgId, async (tx) => ({ ...(await myOfficeProfile(tx, a.orgId, a.s.user.id)), departments: await departmentsIn(tx, a.orgId), name: a.s.user.name, email: a.s.user.email, image: a.s.user.image ?? null }));
  return Response.json(data);
}

/** Save some or all fields (JSON body with the fields that changed). */
export async function POST(req: Request) {
  const a = await apiAuth();
  if (a instanceof Response) return a;
  const body = (await req.json().catch(() => null)) as ProfileInput | null;
  if (!body || typeof body !== "object") return Response.json({ error: "Nothing to save" }, { status: 400 });
  try {
    await withOrg(a.orgId, (tx) => saveOfficeProfile(tx, a.orgId, a.s.user.id, body));
  } catch (e) {
    if (e instanceof ProfileError) return Response.json({ error: e.message }, { status: 400 });
    throw e;
  }
  return Response.json({ ok: true });
}
