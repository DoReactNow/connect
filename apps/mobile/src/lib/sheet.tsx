import { router } from "expo-router";

export type SheetItem = { label: string; onPress: () => void; destructive?: boolean };
export type Sheet = { title?: string; items: SheetItem[]; row?: boolean };

/**
 * Bottom-sheet menu (long-press, attach, status, assign…), shown as a transparent screen of the navigation stack
 * (app/sheet.tsx). The system action sheet rendered invisibly on iOS 26, and a React Native <Modal> stopped taking taps
 * together with the app-wide status bar — a stack screen is handled by iOS like any other screen.
 */
let current: Sheet | null = null;
let after: (() => void) | null = null;
export const currentSheet = () => current;

export function showSheet(title: string | undefined, items: SheetItem[], opts: { row?: boolean } = {}) {
  current = { title, items, row: opts.row };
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
