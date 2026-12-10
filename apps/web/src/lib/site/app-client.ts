/**
 * Is this request from one of Connect's own apps (or an in-app WebView) rather than a normal browser?
 * Those go straight to /sign-in when signed out; browsers see the public website on "/".
 * - Desktop app: apps/desktop adds "ConnectDesktop/<version>" to its user agent (any Electron counts too).
 * - Android WebView: "; wv)" in the user agent.
 * - iPhone / iPad WebView: AppleWebKit without "Safari/" (Safari, Chrome and Firefox on iOS all say "Safari/").
 * - The phone app's own requests (Expo / React Native networking).
 */
export function isAppClient(ua: string | null | undefined): boolean {
  if (!ua) return false;
  if (/ConnectDesktop\/|Electron\//.test(ua)) return true;
  if (/; wv\)/.test(ua)) return true;
  if (/\b(iPhone|iPad|iPod)\b/.test(ua) && /AppleWebKit/.test(ua) && !/Safari\//.test(ua)) return true;
  if (/\bExpo\b|okhttp\/|CFNetwork\/|Darwin\//.test(ua)) return true;
  return false;
}
