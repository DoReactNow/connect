import "server-only";
import { cookies, headers } from "next/headers";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@connect/db";
import { auth } from "./auth";

export const DENSITIES = ["comfortable", "compact"] as const;
export const TEXT_SIZES = ["small", "default", "large"] as const;
export const ACCENTS = ["indigo", "blue", "green", "amber", "rose"] as const;
export type Density = (typeof DENSITIES)[number];
export type TextSize = (typeof TEXT_SIZES)[number];
export type Accent = (typeof ACCENTS)[number];
export type Language = "en" | "hi";
export type AppearancePrefs = { density: Density; textSize: TextSize; accent: Accent; language: Language };
export const DEFAULT_APPEARANCE: AppearancePrefs = { density: "comfortable", textSize: "default", accent: "indigo", language: "en" };

export function cleanAppearance(p: Partial<Record<keyof AppearancePrefs, unknown>> | null | undefined): AppearancePrefs {
  const pick = <T extends string>(list: readonly T[], v: unknown, d: T): T => ((list as readonly unknown[]).includes(v) ? (v as T) : d);
  return { density: pick(DENSITIES, p?.density, "comfortable"), textSize: pick(TEXT_SIZES, p?.textSize, "default"), accent: pick(ACCENTS, p?.accent, "indigo"), language: pick(["en", "hi"] as const, p?.language, "en") };
}

/**
 * The signed-in person's Density / Text size / Accent (R2-10), for <html data-…> in the root layout.
 * Signed out (or anything fails): the defaults. Only reads the database when a session cookie is present.
 */
export async function appearanceForRequest(): Promise<AppearancePrefs> {
  try {
    const jar = await cookies();
    if (!jar.getAll().some((c) => c.name.includes("session_token"))) return DEFAULT_APPEARANCE;
    const s = await auth.api.getSession({ headers: await headers() });
    if (!s) return DEFAULT_APPEARANCE;
    const p = await getDb().query.userPrefs.findFirst({ where: eq(schema.userPrefs.userId, s.user.id), columns: { density: true, textSize: true, accent: true, language: true } });
    return cleanAppearance(p);
  } catch {
    return DEFAULT_APPEARANCE;
  }
}
