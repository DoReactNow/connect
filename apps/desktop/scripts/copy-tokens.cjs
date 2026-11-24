// Copies the design tokens next to static/offline.html so the offline screen uses the same colours as the app,
// and the app icon so the macOS dock can show a grey count while notifications are paused (board DTray).
const fs = require("node:fs");
const path = require("node:path");
fs.copyFileSync(path.join(__dirname, "../../../packages/tokens/tokens.css"), path.join(__dirname, "../static/tokens.css"));
fs.copyFileSync(path.join(__dirname, "../build/icon.png"), path.join(__dirname, "../static/app-icon.png"));
