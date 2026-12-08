import { Stack } from "expo-router";
import { Screen } from "@/components/ui";

/** Placeholder — phone parity group C (2026-12-09); filled in by its own step. */
export default function Placeholder() {
  return <Screen><Stack.Screen options={{ headerShown: true, title: "" }} /></Screen>;
}
