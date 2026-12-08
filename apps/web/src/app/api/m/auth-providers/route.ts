import { enabledProviders } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** Phone sign-in page: which "Continue with Google / Microsoft" buttons to show (only those whose keys are set). */
export function GET() {
  return Response.json(enabledProviders());
}
