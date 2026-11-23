"use client";

export function ThemeToggle() {
  return (
    <button
      className="rounded-md border border-border2 px-3 py-1 text-sm text-text2 hover:bg-hover"
      onClick={() => {
        const root = document.documentElement;
        root.dataset.theme = root.dataset.theme === "dark" ? "light" : "dark";
      }}
    >
      Light / Dark
    </button>
  );
}
