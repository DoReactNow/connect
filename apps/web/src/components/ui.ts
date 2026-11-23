/** Shared class names, matching the design boards (btn-p / btn-s / btn-g / field). */
export const btn = {
  primary:
    "inline-flex items-center justify-center gap-2 rounded-md bg-brand font-semibold text-on-brand transition-colors hover:bg-brand-hover disabled:opacity-60",
  secondary:
    "inline-flex items-center justify-center gap-2 rounded-md bg-surface font-semibold text-text shadow-[inset_0_0_0_1px_var(--c-border2)] transition-colors hover:bg-hover disabled:opacity-60",
  ghost: "inline-flex items-center justify-center gap-2 rounded-md font-semibold text-text transition-colors hover:bg-hover disabled:opacity-60",
};
/** Input without a width (add one), and the usual full-width one. */
export const fieldBase =
  "rounded-md border border-border2 bg-surface px-3 text-text placeholder:text-muted focus:border-brand focus:outline-none focus:ring-[3px] focus:ring-tint";
export const field = `w-full ${fieldBase}`;
export const card = "rounded-xl border border-border bg-surface";
