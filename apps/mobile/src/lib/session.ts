import * as SecureStore from "expo-secure-store";
import { authClient } from "./auth-client";
import { clearCache } from "./cache";
import { clearPendingInvite } from "./pending-invite";
import { unregisterPush } from "./push";

/**
 * The one way out of the app (QA 2026-12-10 P0-11): You → Sign out, the "Sign out" buttons on the name / blocked /
 * two-step / Get started screens, Signed-in devices → this phone, Delete my account, and a session that ended on
 * the server (401). Every path stops this phone's notifications first (while the session still works), then signs
 * out, then wipes what the phone saved (messages, leads, the send queue, the saved "me"), so nothing shows on the lock
 * screen or in the app afterwards.
 *
 * `server: false` — the session is already gone on the server (expired, signed out from another device, account
 * deleted): the server can't be asked to forget the push token any more (it does that itself when a session ends),
 * so only this phone's copy is cleared.
 */
let ending: Promise<void> | null = null;
export function endSession(opts: { server?: boolean } = {}): Promise<void> {
  if (ending) return ending;
  ending = (async () => {
    try {
      await unregisterPush({ server: opts.server !== false });
      // signOut always clears the saved cookie on the phone (even when the server can't be reached or says 401)
      await authClient.signOut().catch(() => {});
    } finally {
      clearCache();
      clearPendingInvite();
      await SecureStore.deleteItemAsync("connect.me").catch(() => {});
      ending = null;
    }
  })();
  return ending;
}

/**
 * The server answered 401 somewhere. Ask it once whether the session is really gone (a wrong password on a form is
 * a 401 too); if it is, end it here the same way as Sign out. No answer (offline) → keep the session.
 */
let checking = false;
export async function sessionMaybeEnded() {
  if (checking || ending) return;
  checking = true;
  try {
    if (!(await authClient.getCookie())) return; // not signed in on this phone: nothing to end
    const r = await authClient.getSession();
    if (!r.error && !r.data) await endSession({ server: false });
  } catch {
    // offline: try again on the next 401
  } finally {
    checking = false;
  }
}
