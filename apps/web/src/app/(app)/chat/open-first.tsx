"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Fallback for phone-like browsers on a wide screen: open the latest conversation once the width is known. */
export function OpenFirst({ id }: { id: string }) {
  const router = useRouter();
  useEffect(() => {
    if (window.matchMedia("(min-width: 768px)").matches) router.replace(`/chat/${id}`);
  }, [id, router]);
  return null;
}
