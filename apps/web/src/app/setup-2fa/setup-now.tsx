"use client";

import { useRouter } from "next/navigation";
import { TwoFactorSetup } from "@/components/two-factor-setup";

export function SetupNow({ hasPassword }: { hasPassword: boolean }) {
  const router = useRouter();
  return <TwoFactorSetup enabled={false} hasPassword={hasPassword} onEnabled={() => router.replace("/")} />;
}
