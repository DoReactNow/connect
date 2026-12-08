/**
 * iPhone universal links (store build 2026-12-09): lets the Connect app (team YN5CZT6KW4, in.jdconnect.app) open
 * invite links from the invite email. Only /invite/… — every other page still opens in the browser.
 */
export const dynamic = "force-static";

export function GET() {
  return Response.json({
    applinks: { details: [{ appIDs: ["YN5CZT6KW4.in.jdconnect.app"], components: [{ "/": "/invite/*", comment: "Invite links open the app" }] }] },
  });
}
