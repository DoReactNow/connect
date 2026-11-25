"use server";

import { withOrg } from "@connect/db";
import { importPins, isPinKind, PinError, setPin, type PinKind } from "@connect/db/pins";
import { RealtimeEvent, rooms } from "@connect/shared";
import { newChatEffects } from "@connect/db/chat";
import { runChatEffects } from "@/lib/effects";
import { requireOrg } from "@/lib/session";

type R = { ok: true; data: string[] } | { ok: false; error: string };

async function run(kind: PinKind, fn: (orgId: string, userId: string) => Promise<string[]>): Promise<R> {
  if (!isPinKind(kind)) return { ok: false, error: "Unknown pin type" };
  const { org, user } = await requireOrg();
  try {
    const data = await fn(org.id, user.id);
    // other tabs / the phone refresh their chat list
    if (kind === "conversation") {
      const fx = newChatEffects();
      fx.emits.push({ rooms: [rooms.user(user.id)], event: RealtimeEvent.ChatConversation, payload: { pins: true } });
      await runChatEffects(fx);
    }
    return { ok: true, data };
  } catch (e) {
    if (e instanceof PinError) return { ok: false, error: e.message };
    throw e;
  }
}

/** Pin a conversation to the top of the chat list, or a ★ favourite project (saved to the account). */
export async function setPinAction(kind: PinKind, targetId: string, on: boolean): Promise<R> {
  return run(kind, (orgId, userId) => withOrg(orgId, (tx) => setPin(tx, orgId, userId, kind, String(targetId), Boolean(on))));
}

/** Phone app: long-press a chat → Pin chat / Unpin chat. */
export async function pinConversationAction(conversationId: string, on: boolean): Promise<R> {
  return setPinAction("conversation", conversationId, on);
}

/** Save for later / remove from saved (a message; saved to the account, same list on web and phone). */
export async function saveMessageAction(messageId: string, on: boolean): Promise<R> {
  return setPinAction("message", messageId, on);
}

/** One-time: move pins this browser kept in localStorage to the account (ignored once the account has pins). */
export async function importLocalPinsAction(kind: PinKind, ids: string[]): Promise<R> {
  return run(kind, (orgId, userId) => withOrg(orgId, (tx) => importPins(tx, orgId, userId, kind, ids)));
}
