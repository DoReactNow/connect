import { Logo } from "@/components/logo";
import { clientIp } from "@/lib/access";
import { requireSession } from "@/lib/session";
import { SignOutButton } from "../no-organisation/sign-out";

export const dynamic = "force-dynamic";

const WHY: Record<string, string> = {
  "not-allowed": "Your organisation only allows JD Connect from approved networks (for example the office Wi-Fi).",
  blocked: "This network has been blocked by your organisation's admin.",
  "unknown-ip": "JD Connect couldn't confirm which network you're on.",
  office: "This is a company office network: only that company's JD Connect can be used here, with your work account. Personal accounts and other organisations work outside the office.",
};

export default async function Blocked({ searchParams }: { searchParams: Promise<{ r?: string }> }) {
  const { r } = await searchParams;
  const { user } = await requireSession();
  const ip = await clientIp();
  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <div className="w-[460px] max-w-full rounded-[20px] border border-border bg-surface p-9">
        <Logo size={36} />
        <h1 className="mt-7 mb-1.5 text-[22px] font-bold">JD Connect isn’t available on this network</h1>
        <p className="text-[14px] text-text2">{WHY[r ?? ""] ?? WHY["not-allowed"]}</p>
        <dl className="mt-4 rounded-md bg-well p-3 text-[13px]">
          <dt className="font-semibold text-muted">Your network address</dt>
          <dd className="font-mono">{ip ?? "unknown"}</dd>
          <dt className="mt-2 font-semibold text-muted">Signed in as</dt>
          <dd>{user.email}</dd>
        </dl>
        <p className="mt-4 text-[13px] text-text2">{r === "office" ? "Sign out and sign in with your work email, or use this account away from the office." : "JD Connect from the office network, or ask your admin to add this address in Settings → Access."}</p>
        <SignOutButton />
      </div>
    </div>
  );
}
