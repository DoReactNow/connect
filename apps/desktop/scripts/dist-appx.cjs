// Microsoft Store package (MSIX / appx) — docs/MICROSOFT_STORE.md. Windows only (makeappx.exe).
// `pnpm --filter @connect/desktop dist:appx` after `pnpm build`. The three Partner Center values come from the
// environment (GitHub variables in .github/workflows/desktop.yml), never from a file in the repo:
//   APPX_IDENTITY_NAME          Package/Identity/Name          e.g. 12345Testorithm.JDConnect
//   APPX_PUBLISHER              Package/Identity/Publisher     e.g. CN=ABCDEF12-3456-…
//   APPX_PUBLISHER_DISPLAY_NAME Package/Properties/PublisherDisplayName  e.g. Testorithm
// Everything else (name, tiles, languages, connect://, startup task) is in electron-builder.yml → appx.
// Unsigned on purpose: Microsoft signs the package when it's uploaded to Partner Center.
const builder = require("electron-builder");

const identityName = (process.env.APPX_IDENTITY_NAME || "").trim();
const publisher = (process.env.APPX_PUBLISHER || "").trim();
const publisherDisplayName = (process.env.APPX_PUBLISHER_DISPLAY_NAME || "").trim();

const missing = [
  ["APPX_IDENTITY_NAME", identityName],
  ["APPX_PUBLISHER", publisher],
  ["APPX_PUBLISHER_DISPLAY_NAME", publisherDisplayName],
].filter(([, v]) => !v);
if (missing.length) {
  console.error(`Store package: set ${missing.map(([k]) => k).join(", ")} (Partner Center → the app → Product identity).`);
  process.exit(1);
}
if (!publisher.startsWith("CN=")) {
  console.error('Store package: APPX_PUBLISHER must be the full "CN=…" value from Partner Center.');
  process.exit(1);
}

builder
  .build({
    targets: builder.Platform.WINDOWS.createTarget(["appx"], builder.Arch.x64),
    publish: "never",
    config: { appx: { identityName, publisher, publisherDisplayName } },
  })
  .then((files) => console.log(`Store package ready:\n${files.join("\n")}`))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
