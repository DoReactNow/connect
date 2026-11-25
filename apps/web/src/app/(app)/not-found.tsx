import Link from "next/link";
import { BackButton } from "@/components/back-button";
import { Icon } from "@/components/icons";
import { btn } from "@/components/ui";

/** Shown inside the app (rail + top bar) when a page calls notFound(): a deleted chat, no access, an old link. */
export default function AppNotFound() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center py-10">
      <div className="flex max-w-[420px] flex-col items-center text-center">
        <span className="inline-flex h-16 w-16 items-center justify-center rounded-[20px] bg-tint text-brand-text"><Icon name="search" size={28} /></span>
        <h1 className="mt-[18px] mb-1.5 text-[20px] font-bold text-text">This page isn’t here</h1>
        <p className="text-[14px] leading-[21px] text-text2">It may have been deleted, you may not have access to it, or the link is old.</p>
        <ul className="mt-3 flex flex-col gap-1 text-left text-[13px] text-text2">
          <li className="flex items-center gap-2"><Icon name="chat" size={14} className="text-muted" />A chat or channel that was deleted or archived</li>
          <li className="flex items-center gap-2"><Icon name="lock" size={14} className="text-muted" />A private channel or project you’re not in</li>
          <li className="flex items-center gap-2"><Icon name="link" size={14} className="text-muted" />A link from another workspace, or an old one</li>
        </ul>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Link href="/" className={`${btn.primary} h-9 px-4 text-[13px]`}><Icon name="home" size={15} />Go to Home</Link>
          <BackButton className={`${btn.secondary} h-9 px-4 text-[13px]`} />
        </div>
      </div>
    </div>
  );
}
