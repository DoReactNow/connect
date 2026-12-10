import type { Metadata } from "next";

export const metadata: Metadata = { title: "Sign in to JD Connect", robots: { index: false, follow: false } };

/** Browser side of the desktop app's sign-in (same card as the sign-in pages). */
export default function DesktopSignInLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center gap-6 overflow-hidden p-4 sm:p-10">
      <div
        aria-hidden
        className="pointer-events-none absolute -right-56 -top-64 h-[760px] w-[760px] rounded-full"
        style={{
          background:
            "radial-gradient(circle at 40% 40%, rgba(124,108,255,.35), rgba(196,140,240,.22) 40%, rgba(255,176,130,.18) 62%, rgba(255,255,255,0) 72%)",
        }}
      />
      <div className="relative w-[440px] max-w-full rounded-[20px] border border-border bg-surface p-7 shadow-[0_20px_60px_rgba(20,24,36,.06)] sm:p-9">
        {children}
      </div>
    </div>
  );
}
