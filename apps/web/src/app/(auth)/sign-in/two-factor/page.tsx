import { safeNext } from "@/lib/next-path";
import { TwoFactorForm } from "./two-factor-form";

export const dynamic = "force-dynamic";

/** Second step of sign-in for people with two-step sign-in on (after their password or email code). */
export default async function TwoFactorPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  return <TwoFactorForm next={safeNext((await searchParams).next)} />;
}
