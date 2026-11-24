import { ResetPasswordPage } from "./reset-form";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<{ email?: string }> }) {
  const { email } = await searchParams;
  return <ResetPasswordPage email={email ?? ""} />;
}
