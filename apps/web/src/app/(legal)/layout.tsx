import Link from "next/link";
import { Logo } from "@/components/logo";
import { LegalBack } from "./back-link";

export default function LegalLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-2xl px-4 py-10">
      <div className="flex items-center justify-between gap-3">
        <Link href="/" aria-label="Connect home"><Logo size={32} /></Link>
        <LegalBack />
      </div>
      <article className="mt-8 flex flex-col gap-4 text-[15px] leading-6 [&_h1]:text-[26px] [&_h1]:font-bold [&_h2]:mt-4 [&_h2]:text-[18px] [&_h2]:font-bold [&_li]:ml-5 [&_li]:list-disc [&_p]:text-text2">{children}</article>
      <p className="mt-10 text-[13px] text-muted"><Link href="/terms" className="text-brand-text">Terms</Link> · <Link href="/privacy" className="text-brand-text">Privacy</Link> · <Link href="/support" className="text-brand-text">Support</Link> · <Link href="/delete-account" className="text-brand-text">Delete account</Link> · app.jdconnect.in</p>
    </div>
  );
}
