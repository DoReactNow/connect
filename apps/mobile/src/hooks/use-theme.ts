import { useAppearance } from "@/lib/appearance";

/** Connect colours for the person's Light / Dark / System choice, with their accent colour (Settings → Appearance). */
export function useTheme() {
  return useAppearance().palette;
}
