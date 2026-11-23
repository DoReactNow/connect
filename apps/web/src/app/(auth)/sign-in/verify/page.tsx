import { redirect } from "next/navigation";
import { VerifyForm } from "./verify-form";

export default async function VerifyPage({ searchParams }: { searchParams: Promise<{ email?: string }> }) {
  const { email } = await searchParams;
  if (!email) redirect("/sign-in");
  return <VerifyForm email={email} />;
}
