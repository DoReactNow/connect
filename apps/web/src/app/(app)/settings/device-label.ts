/** "Chrome on macOS" from a user agent (good enough for a sessions or devices list). */
export function deviceLabel(ua: string | null | undefined) {
  if (!ua) return "Unknown device";
  // Desktop app first: its user agent also contains "Connect/0.3.x" (the app name), which used to read as the phone app
  if (/Electron\/|ConnectDesktop\//.test(ua)) return /Windows/.test(ua) ? "Desktop app (Windows)" : /Mac OS X/.test(ua) ? "Desktop app (macOS)" : /Linux/.test(ua) ? "Desktop app (Linux)" : "Desktop app";
  if (/expo|okhttp|CFNetwork|Connect\//i.test(ua)) return /android|okhttp/i.test(ua) ? "Phone app (Android)" : "Phone app (iPhone)";
  const browser = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const os = /Windows/.test(ua) ? "Windows" : /iPhone|iPad/.test(ua) ? "iPhone" : /Android/.test(ua) ? "Android" : /Mac OS X/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "";
  return os ? `${browser} on ${os}` : browser;
}

export function agoShort(d: Date | null | undefined) {
  if (!d) return null;
  const m = Math.round((Date.now() - d.getTime()) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  if (m < 1440) return `${Math.round(m / 60)} h ago`;
  const days = Math.round(m / 1440);
  return days === 1 ? "yesterday" : `${days} days ago`;
}
