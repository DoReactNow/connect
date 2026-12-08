import { inviteIdFrom } from "@/components/account/invite-link";
import { setPendingInvite } from "@/lib/pending-invite";

/**
 * Links that open the app (store build 2026-12-09): an invite link from the invite email
 * (https://app.jdconnect.in/invite/<id>) isn't a screen — keep the invite for InviteCatcher and open the app as
 * usual, so it works signed in or not (it's accepted right after signing in). Every other link goes through unchanged.
 */
export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  try {
    if (/\/invite\//.test(path)) {
      const id = inviteIdFrom(path);
      if (id) {
        setPendingInvite(id);
        return "/";
      }
    }
  } catch {
    // never block opening the app
  }
  return path;
}
