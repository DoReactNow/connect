/**
 * FAB bottom spacing for tab screens:
 * - On Android, NativeTabs places the Material navigation bar below the tab screen viewport,
 *   so `bottom: 0` is already at the top of the tab bar; 16dp keeps the FAB at the bottom corner.
 * - On iOS, NativeTabs overlays the translucent tab bar on top of the screen, so 104pt clears it.
 */
export function fabBottomOffset(os: string, explicitBottom?: number): number {
  if (explicitBottom !== undefined) return explicitBottom;
  return os === "android" ? 16 : 104;
}

/** Bottom list padding so the last row clears the floating FAB. */
export function fabListClearance(os: string, explicitBottom?: number): number {
  return fabBottomOffset(os, explicitBottom) + 56 + 32;
}

