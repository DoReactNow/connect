import "server-only";
import { jwtVerify, SignJWT } from "jose";

/**
 * Short-lived links to one chat file, for the phone app's in-app browser (it can't send the session cookie):
 * /api/chat/files/{id}?inline=1&t={token}. The token names the person, the organisation and the file and lasts
 * 10 minutes; the file route still checks that the person can read the conversation.
 */
const key = () => new TextEncoder().encode(process.env.BETTER_AUTH_SECRET!);

export async function signFileLink(userId: string, orgId: string, attachmentId: string) {
  const t = await new SignJWT({ org: orgId, att: attachmentId })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setAudience("chat-file")
    .setIssuedAt()
    .setExpirationTime("10m")
    .sign(key());
  return `/api/chat/files/${attachmentId}?inline=1&t=${encodeURIComponent(t)}`;
}

export async function verifyFileLink(token: string, attachmentId: string): Promise<{ userId: string; orgId: string } | null> {
  try {
    const { payload } = await jwtVerify(token, key(), { algorithms: ["HS256"], audience: "chat-file" });
    if (payload.att !== attachmentId || typeof payload.sub !== "string" || typeof payload.org !== "string") return null;
    return { userId: payload.sub, orgId: payload.org };
  } catch {
    return null;
  }
}
