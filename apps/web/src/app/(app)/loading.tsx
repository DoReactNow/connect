import { getT } from "@/lib/i18n/server";
/**
 * Shown while a page inside the app loads: a calm grey outline of a page (title line + 3 cards).
 * It fades in after a short delay, so quick page changes don't flash a skeleton.
 */
export default async function AppLoading() {
  const t = await getT();
  return (
    <div role="status" aria-label={t("common.loading")} className="connect-skel">
      <style>{`.connect-skel{animation:connect-skel-in .2s ease-out .25s both}@keyframes connect-skel-in{from{opacity:0}to{opacity:1}}`}</style>
      <div className="animate-pulse">
        <div className="h-6 w-48 rounded-md bg-well" />
        <div className="mt-2 h-4 w-72 max-w-full rounded-md bg-well" />
        <div className="mt-6 grid gap-4 md:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="rounded-xl border border-border bg-surface p-4">
              <div className="h-4 w-1/2 rounded bg-well" />
              <div className="mt-4 h-3 w-full rounded bg-well" />
              <div className="mt-2 h-3 w-5/6 rounded bg-well" />
              <div className="mt-2 h-3 w-2/3 rounded bg-well" />
            </div>
          ))}
        </div>
      </div>
      <span className="sr-only">{t("common.loading")}</span>
    </div>
  );
}
