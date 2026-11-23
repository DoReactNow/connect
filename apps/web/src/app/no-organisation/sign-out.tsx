"use client";

import { useRouter } from "next/navigation";
import { btn } from "@/components/ui";
import { authClient } from "@/lib/auth-client";

export function SignOutButton() {
  const router = useRouter();
  return (
    <button
      type="button"
      className={`${btn.secondary} mt-6 h-11 w-full text-sm`}
      onClick={async () => {
        await authClient.signOut();
        router.replace("/sign-in");
      }}
    >
      Use a different email
    </button>
  );
}
