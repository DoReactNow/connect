import { SiteShell } from "@/components/site/site-shell";

/** Public website pages: no sign-in. ("/" shows /landing to signed-out browsers — see src/proxy.ts.) */
export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return <SiteShell>{children}</SiteShell>;
}
