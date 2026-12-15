/**
 * Writes theme.config.charcoal.js at the repo root from the module's palette data, so
 * the app-wide palette and the module can never drift apart.
 *
 *   npx tsx scripts/printpilot-theme-config.ts
 *
 * The output has the same shape as theme.config.js, so pointing that file at it is a
 * one-line change (INSTALL.md, step 4). Pass a palette id to generate another one:
 *
 *   npx tsx scripts/printpilot-theme-config.ts violet
 */

import { writeFileSync } from "node:fs";
import { join } from "node:path";

import { defaultPaletteId, paletteIds, palettes, toThemeConfigColors } from "../components/printpilot-shell/theme/tokens";
import type { PaletteId } from "../components/printpilot-shell/theme/types";

const requested = process.argv[2];
const paletteId: PaletteId = (paletteIds as readonly string[]).includes(requested ?? "")
  ? (requested as PaletteId)
  : defaultPaletteId;

const colors = toThemeConfigColors(paletteId);
const definition = palettes[paletteId];

const body = Object.entries(colors)
  .map(([name, swatch]) => `  ${name}: { light: "${swatch.light}", dark: "${swatch.dark}" },`)
  .join("\n");

const file = `/** @type {const} */
// Generated from components/printpilot-shell/theme/palettes.ts — do not hand-edit.
// Palette: ${definition.label.en} (${paletteId})${definition.isDefault ? " — the chosen palette" : ""}.
// Every value is copied from the palette preview page; see that file for the source.
const themeColors = {
${body}
};

module.exports = { themeColors };
`;

const target = join(__dirname, "..", "theme.config.charcoal.js");
writeFileSync(target, file, "utf8");
console.log(`wrote ${target} for palette "${paletteId}"`);
