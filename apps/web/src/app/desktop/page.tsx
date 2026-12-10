import { permanentRedirect } from "next/navigation";

/** app.jdconnect.in/desktop → the download page (the update feed stays at /desktop/updates/…). */
export default function DesktopPage() {
  permanentRedirect("/download");
}
