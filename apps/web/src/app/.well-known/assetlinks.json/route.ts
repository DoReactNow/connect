/**
 * Android app links (store build 2026-12-09): lets the Connect app (in.jdconnect.app) open invite links from the
 * invite email. Two fingerprints: our own key (~/connect-keys, office APKs) and Google Play's app-signing key
 * (Play App Signing re-signs Play installs; Play Console → Test and release → App signing).
 */
export const dynamic = "force-static";

export function GET() {
  return Response.json([
    {
      relation: ["delegate_permission/common.handle_all_urls"],
      target: {
        namespace: "android_app",
        package_name: "in.jdconnect.app",
        sha256_cert_fingerprints: [
          // Our own key (~/connect-keys): office APKs, and Google Play's upload key
          "A0:E3:C5:A3:50:21:48:6C:5E:68:52:DE:67:8D:3D:2F:B0:1C:2E:C4:1B:AE:C1:25:F3:CC:BF:AD:E3:4C:39:51",
          // Google Play app-signing key (Play Console → App signing, 2026-12-12): installs from Google Play
          "A2:BE:39:21:1C:2E:6F:D4:E0:2B:9F:39:E9:7F:2F:EC:DB:95:BD:D4:8E:C1:B6:A7:B6:41:35:6D:65:22:8A:15",
        ],
      },
    },
  ]);
}
