"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

export function OpenFirst({ id }: { id: string }) {
  const router = useRouter();
  useEffect(() => {
    if (window.matchMedia("(min-width: 768px)").matches) router.replace(`/chat/${id}`);
  }, [id, router]);
  return <span>Pick a conversation.</span>;
}
