import Link from "next/link";
import { Logo } from "@/components/logo";
import { requirePlatformAdmin } from "@/lib/platform";

export const dynamic = "force-dynamic";
export const metadata = { title: "Platform · JD Connect", robots: { index: false, follow: false } };

/**
 * Platform dashboard (Amit, 2026-11-26): Connect as a product, across every company. Only for platform admins
 * (PLATFORM_ADMIN_EMAILS, or SEED_OWNER_EMAIL when that isn't set). Everyone else gets a plain 404.
 */
export default async function PlatformLayout({ children }: { children: React.ReactNode }) {
  const s = await requirePlatformAdmin();
  return (
    <div className="min-h-dvh bg-bg text-text">
      <header className="sticky top-0 z-10 border-b border-border bg-surface/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-[1240px] items-center gap-3 px-4 md:px-6">
          <Link href="/platform" className="flex items-center gap-2"><Logo size={26} withName={false} /><span className="text-[15px] font-bold">JD Connect platform</span></Link>
          <span className="rounded-full bg-tint px-2 py-0.5 text-[11px] font-bold text-brand-text">Owner only</span>
          <span className="flex-1" />
          <Link href="/platform/errors" className="text-[13px] font-semibold text-brand-text hover:underline">Errors</Link>
          <span className="hidden text-[12px] text-text2 sm:inline">{s.user.email}</span>
          <Link href="/" className="text-[13px] font-semibold text-brand-text hover:underline">Back to the app</Link>
        </div>
      </header>
      {!s.user.twoFactorEnabled && (
        <div className="mx-auto max-w-[1240px] px-4 pt-4 md:px-6">
          <p role="note" className="rounded-xl border border-warning/40 bg-warn-tint px-4 py-2.5 text-[13px] text-warning">
            This page shows every company on JD Connect. Turn on two-step sign-in for your account (Settings → Security & 2FA) to protect it.
          </p>
        </div>
      )}
      <main className="mx-auto max-w-[1240px] px-4 py-6 md:px-6">{children}</main>
    </div>
  );
}
