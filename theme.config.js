/** @type {const} */
// PrintPilot palette inspired by the requested reference: midnight ink, vivid mint, and warm cream.
// Light-mode text and icon colors are intentionally dark enough for AA contrast on white surfaces.
const themeColors = {
  primary: { light: "#00685E", dark: "#46F0D2" },
  // Solid teal for controls that currently place white text or icons on this fill.
  primaryFill: { light: "#0B665D", dark: "#14685F" },
  accent: { light: "#77521A", dark: "#FBE2B4" },
  accentBright: { light: "#77521A", dark: "#FFE8C0" },
  background: { light: "#F7F7F4", dark: "#131321" },
  surface: { light: "#FFFFFF", dark: "#21212F" },
  surfaceRaised: { light: "#FBE2B4", dark: "#2A2938" },
  foreground: { light: "#131321", dark: "#FFFFFF" },
  muted: { light: "#565563", dark: "#C6C4D0" },
  border: { light: "#DEDDE4", dark: "#42414F" },
  success: { light: "#176B50", dark: "#66D9A8" },
  warning: { light: "#81500E", dark: "#FBE2B4" },
  error: { light: "#B42318", dark: "#FF9690" },
  // Exact reference swatches; pair with brandInk, not white text or icons.
  brandMint: { light: "#46F0D2", dark: "#46F0D2" },
  brandCream: { light: "#FBE2B4", dark: "#FBE2B4" },
  brandInk: { light: "#131321", dark: "#131321" },
};

module.exports = { themeColors };
