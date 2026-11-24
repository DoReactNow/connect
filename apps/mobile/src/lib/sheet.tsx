import { router } from "expo-router";
import type { IconName } from "@/components/icon";
import type { Tone } from "@/components/kit";

export type SheetItem = { label: string; onPress: () => void; destructive?: boolean; icon?: IconName; hint?: string; checked?: boolean; right?: string };
/** Big round tiles (design MAttach: Camera, Photos, Files, Task…). */
export type SheetTile = { label: string; icon: IconName; tone: Tone; onPress: () => void };
export type SheetOpts = {
  row?: boolean; // emoji-only row (legacy)
  /** Emoji row on top (design MLongPress) */
  reactions?: { emojis: string[]; onPick: (emoji: string) => void; onMore?: () => void };
  /** Message preview under the emoji row */
  preview?: { author: string; time: string; text: string };
  tiles?: SheetTile[];
  /** Emoji grid (composer Emoji button, "More reactions") */
  emojiGrid?: { emojis: string[]; onPick: (emoji: string) => void };
  /** Small text under the title */
  subtitle?: string;
};
export type Sheet = SheetOpts & { title?: string; items: SheetItem[] };

/**
 * Bottom sheet (long-press, attach, status, assign…), shown as a transparent screen of the navigation stack
 * (app/sheet.tsx). The system action sheet rendered invisibly on iOS 26, and a React Native <Modal> stopped taking taps
 * together with the app-wide status bar — a stack screen is handled by iOS like any other screen.
 */
let current: Sheet | null = null;
let after: (() => void) | null = null;
export const currentSheet = () => current;

export function showSheet(title: string | undefined, items: SheetItem[], opts: SheetOpts = {}) {
  current = { title, items, ...opts };
  router.push("/sheet");
}

/** Close the sheet; run `fn` once it has gone (iOS can't open the photo picker / an alert over a closing screen). */
export function closeSheet(fn?: () => void) {
  after = fn ?? null;
  if (router.canGoBack()) router.back();
}

/** Called by the sheet screen when it is removed. */
export function sheetGone() {
  current = null;
  const fn = after;
  after = null;
  if (fn) setTimeout(fn, 50);
}

/** Common emoji for the composer and "More reactions". */
export const EMOJI = ["👍", "❤️", "😂", "🎉", "👀", "🙏", "✅", "🔥", "👏", "😊", "😍", "🤔", "😅", "😢", "😮", "😎", "🙌", "💯", "🚀", "⭐", "👌", "💪", "🤝", "📌", "📞", "💰", "⏰", "📦", "🚚", "🔧", "⚠️", "❌", "✔️", "🙂", "😴", "🥳", "🤷", "👋", "☕", "🌙"];
