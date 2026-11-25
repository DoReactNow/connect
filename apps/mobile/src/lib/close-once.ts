import { router } from "expo-router";
import { useRef } from "react";

/**
 * "Close this sheet / modal" that only goes back once. A sheet can be closed by a button, by saving, and by a tap on
 * its fading backdrop; without this a second close went back again and also left the screen underneath
 * (e.g. New task → Add task jumped from Tasks to Home).
 */
export function useCloseOnce() {
  const done = useRef(false);
  return () => {
    if (done.current) return;
    done.current = true;
    if (router.canGoBack()) router.back();
  };
}
