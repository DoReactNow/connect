import tokens from "@connect/tokens/tokens.json";

/** Connect colours from packages/tokens (same as the web app). */
export const Colors = { light: tokens.color.light, dark: tokens.color.dark } as const;
export type Palette = (typeof Colors)["light"];

export const Spacing = { one: 4, two: 8, three: 12, four: 16, five: 24, six: 32 } as const;
export const Radius = { sm: 6, md: 10, lg: 14 } as const;
