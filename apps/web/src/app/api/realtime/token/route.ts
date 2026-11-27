import { headers } from "next/headers";
import { SignJWT } from "jose";
import { classifyClientDevice, type RealtimeTokenClaims } from "@connect/shared";
import { withOrg } from "@connect/db";
import { myStatus } from "@connect/db/people";
import { apiAuth } from "@/lib/access";

export const dynamic = "force-dynamic";

/** Short-lived token the client shows the realtime server, so it knows who (and which device kind) is connecting. */
export async function GET(req: Request) {
  const a = await apiAuth(); // also enforces IP access rules — no token, no live connection
  if (a instanceof Response) return a;
  const { s } = a;
  const secret = process.env.REALTIME_SECRET;
  if (!secret) return Response.json({ error: "REALTIME_SECRET not set" }, { status: 500 });
  const h = await headers();
  const client = new URL(req.url).searchParams.get("client");
  const dev = classifyClientDevice({ client, userAgent: h.get("user-agent") });
  const claims: RealtimeTokenClaims = { sub: s.user.id, org: s.session.activeOrganizationId ?? null, dev };
  // Invisible (R2-3): the realtime server shows this person as Offline to everyone else (inv) until invUntil
  const st = claims.org ? await withOrg(claims.org, (tx) => myStatus(tx, claims.org!, s.user.id)).catch(() => null) : null;
  const inv = st?.status === "invisible" ? { inv: true, invUntil: st.expiresAt } : {};
  const token = await new SignJWT({ org: claims.org, dev, ...inv })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(claims.sub)
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(new TextEncoder().encode(secret));
  return Response.json({ token });
}
