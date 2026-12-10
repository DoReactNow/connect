import { SiteShell } from "@/components/site/site-shell";
import { LegalBack } from "./back-link";

/** Privacy, Terms, Support, Delete account: the public website's header and footer around the page text. */
export default function LegalLayout({ children }: { children: React.ReactNode }) {
  return (
    <SiteShell>
      <div className="mx-auto max-w-2xl px-5 pb-20 pt-8">
        <div className="flex justify-end">
          <LegalBack />
        </div>
        <article className="mt-4 flex flex-col gap-4 text-[15px] leading-6 [&_h1]:text-[32px] [&_h1]:font-extrabold [&_h1]:leading-tight [&_h1]:tracking-[-.02em] [&_h2]:mt-4 [&_h2]:text-[18px] [&_h2]:font-bold [&_li]:ml-5 [&_li]:list-disc [&_p]:text-text2">{children}</article>
      </div>
    </SiteShell>
  );
}
