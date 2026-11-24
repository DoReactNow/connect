import { SignJWT } from "jose";
import type { RealtimeTokenClaims } from "@connect/shared";
import { apiAuth } from "@/lib/access";

export const dynamic = "force-dynamic";

/** Short-lived token the browser shows the realtime server, so it knows who is connecting. */
export async function GET() {
  const a = await apiAuth(); // also enforces IP access rules — no token, no live connection
  if (a instanceof Response) return a;
  const { s } = a;
  const secret = process.env.REALTIME_SECRET;
  if (!secret) return Response.json({ error: "REALTIME_SECRET not set" }, { status: 500 });
  const claims: RealtimeTokenClaims = { sub: s.user.id, org: s.session.activeOrganizationId ?? null };
  const token = await new SignJWT({ org: claims.org })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(claims.sub)
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(new TextEncoder().encode(secret));
  return Response.json({ token });
}
