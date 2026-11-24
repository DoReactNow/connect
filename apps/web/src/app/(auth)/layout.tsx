import Link from "next/link";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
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
      {/* Design p4.py → auth_page footer. There is no separate Terms page yet, so only the Privacy Policy is linked. */}
      <p className="relative text-center text-[12px] text-muted">
        By continuing you agree to the <Link href="/privacy" className="text-brand-text">Privacy Policy</Link> · <Link href="/support" className="text-brand-text">Support</Link> · jdconnect.in
      </p>
    </div>
  );
}
