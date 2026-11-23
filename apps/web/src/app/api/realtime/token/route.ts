import { headers } from "next/headers";
import { SignJWT } from "jose";
import type { RealtimeTokenClaims } from "@connect/shared";
import { auth } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** Short-lived token the browser shows the realtime server, so it knows who is connecting. */
export async function GET() {
  const s = await auth.api.getSession({ headers: await headers() });
  if (!s) return Response.json({ error: "unauthorized" }, { status: 401 });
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
