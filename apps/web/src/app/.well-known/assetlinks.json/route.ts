/**
 * Android app links (store build 2026-12-09): lets the Connect app (in.jdconnect.app) open invite links from the
 * invite email. The fingerprint is the app's signing key (~/connect-keys). If the app is later published through
 * Google Play with Play App Signing, add Play's app-signing fingerprint here too (Play Console → App integrity).
 */
export const dynamic = "force-static";

export function GET() {
  return Response.json([
    {
      relation: ["delegate_permission/common.handle_all_urls"],
      target: {
        namespace: "android_app",
        package_name: "in.jdconnect.app",
        sha256_cert_fingerprints: ["A0:E3:C5:A3:50:21:48:6C:5E:68:52:DE:67:8D:3D:2F:B0:1C:2E:C4:1B:AE:C1:25:F3:CC:BF:AD:E3:4C:39:51"],
      },
    },
  ]);
}
