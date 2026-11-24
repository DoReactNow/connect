import { Colors } from "@/constants/theme";
import { useAppearance } from "@/lib/appearance";

/** Connect colours for the person's Light / Dark / System choice. */
export function useTheme() {
  return Colors[useAppearance().scheme];
}
