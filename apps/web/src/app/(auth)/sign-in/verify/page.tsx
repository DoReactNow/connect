import { redirect } from "next/navigation";
import { safeNext } from "@/lib/next-path";
import { VerifyForm } from "./verify-form";

export default async function VerifyPage({ searchParams }: { searchParams: Promise<{ email?: string; next?: string }> }) {
  const { email, next } = await searchParams;
  if (!email) redirect("/sign-in");
  return <VerifyForm email={email} next={safeNext(next)} />;
}
