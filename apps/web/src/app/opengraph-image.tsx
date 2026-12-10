import { ImageResponse } from "next/og";

/** Share picture for the public pages (1200 × 630). Brand colours from packages/tokens/tokens.json. */
export const alt = "JD Connect: team chat, tasks and website leads";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const BRAND = "#5B4FE9"; // --c-brand
const TEXT = "#141824"; // --c-text
const TEXT2 = "#5A6275"; // --c-text2
const BG = "#F4F6FA"; // --c-bg

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 80, background: BG, fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <svg width="72" height="72" viewBox="0 0 32 32">
            <rect width="32" height="32" rx="9" fill={BRAND} />
            <path d="M21.5 10.2A8 8 0 1 0 21.5 21.8" fill="none" stroke="#FFFFFF" strokeWidth="3.2" strokeLinecap="round" />
            <circle cx="22.2" cy="16" r="2.2" fill="#FFB38A" />
          </svg>
          <div style={{ fontSize: 44, fontWeight: 800, color: TEXT }}>JD Connect</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          <div style={{ fontSize: 68, fontWeight: 800, color: TEXT, lineHeight: 1.08, letterSpacing: -1.5 }}>Team chat, tasks and website leads in one app</div>
          <div style={{ fontSize: 30, color: TEXT2 }}>Every new lead goes to someone on shift, with a 15-minute reply timer.</div>
        </div>
        <div style={{ fontSize: 26, color: BRAND, fontWeight: 700 }}>app.jdconnect.in</div>
      </div>
    ),
    size,
  );
}
