/**
 * Home extras + Activity extras — phone parity C1 + C2 — English + Hindi in one file so each area can be added on its own. Merged into en.ts / hi.ts as
 * t("homeExtras.…"). Hindi must have every English key (TypeScript checks).
 */
export const homeExtrasEn = {
  title: "Home",
};

export const homeExtrasHi: typeof homeExtrasEn = {
  title: "Home",
};
