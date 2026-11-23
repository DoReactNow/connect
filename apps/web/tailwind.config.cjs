/** Colours, radii and fonts come only from the shared design tokens. */
module.exports = {
  presets: [require("@connect/tokens/tailwind-preset")],
  content: ["./src/**/*.{ts,tsx}"],
};
