import { health } from "@connect/shared";

export const dynamic = "force-dynamic";

export function GET() {
  return Response.json(health("web"));
}
