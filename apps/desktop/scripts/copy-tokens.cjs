// Copies the design tokens next to static/offline.html so the offline screen uses the same colours as the app.
const fs = require("node:fs");
const path = require("node:path");
fs.copyFileSync(path.join(__dirname, "../../../packages/tokens/tokens.css"), path.join(__dirname, "../static/tokens.css"));
