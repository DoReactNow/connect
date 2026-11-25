import { safeNext } from "@/lib/next-path";
import { VerifyForm } from "./verify-form";

export default async function VerifyPage({ searchParams }: { searchParams: Promise<{ email?: string; next?: string }> }) {
  const { email, next } = await searchParams;
  // The email normally comes from this tab's storage (not the address); old links with ?email= still work
  return <VerifyForm email={email ?? ""} next={safeNext(next)} />;
}
