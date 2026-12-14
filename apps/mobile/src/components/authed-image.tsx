import { Image, type ImageContentFit } from "expo-image";
import { useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { Icon } from "@/components/icon";
import { useTheme } from "@/hooks/use-theme";
import { onResync } from "@/lib/resync";
import { authedSource } from "@/lib/upload";
import { retryPause } from "@/lib/use-api";

const TRIES = 4;

/**
 * A picture from our server that never leaves an empty space (Amit 2026-12-14): a grey box with a spinner while it
 * loads, tries again by itself when it fails, and again when the connection comes back; a picture icon if it can't.
 */
export function AuthedImage({ path, width, height, radius = 0, fit = "cover", label, bare }: { path: string; width: number; height: number; radius?: number; fit?: ImageContentFit; label?: string; bare?: boolean }) {
  const c = useTheme();
  const [src, setSrc] = useState<{ uri: string; headers?: Record<string, string> } | null>(null);
  const [state, setState] = useState<"loading" | "shown" | "failed">("loading");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    void authedSource(path).then((s) => live && setSrc(s));
    return () => {
      live = false;
    };
  }, [path, attempt]);
  useEffect(() => {
    if (state !== "failed") return;
    const again = () => {
      setState("loading");
      setAttempt((n) => n + 1);
    };
    const timer = attempt < TRIES ? setTimeout(again, retryPause(attempt)) : undefined;
    const off = onResync(again);
    return () => {
      clearTimeout(timer);
      off();
    };
  }, [state, attempt]);
  return (
    <View style={{ width, height, borderRadius: radius, overflow: "hidden", backgroundColor: state === "shown" || bare ? undefined : c.hover }}>
      {src ? <Image key={attempt} source={src} style={{ width, height }} contentFit={fit} accessibilityIgnoresInvertColors accessibilityLabel={label} onLoad={() => setState("shown")} onError={() => setState("failed")} /> : null}
      {state !== "shown" ? (
        <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, alignItems: "center", justifyContent: "center" }}>
          {state === "failed" && attempt >= TRIES ? <Icon name="image" size={26} color={c.muted} /> : <ActivityIndicator color={c.muted} />}
        </View>
      ) : null}
    </View>
  );
}
