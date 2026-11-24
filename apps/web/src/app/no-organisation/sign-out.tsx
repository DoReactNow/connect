"use client";

import { useRouter } from "next/navigation";
import { btn } from "@/components/ui";
import { authClient } from "@/lib/auth-client";

export function SignOutButton({ to = "/sign-in" }: { to?: string }) {
  const router = useRouter();
  return (
    <button
      type="button"
      className={`${btn.secondary} mt-6 h-11 w-full text-sm`}
      onClick={async () => {
        await authClient.signOut();
        router.replace(to);
        router.refresh();
      }}
    >
      Use a different email
    </button>
  );
}
