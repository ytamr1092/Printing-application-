import type { PaletteId, SchemeName } from "@/components/printpilot-shell/theme/types";
import { componentTokens } from "./tokens/component";
import { direction, elevations, fonts, levels, radii, semanticColors, spacing, touch, typeScale } from "./tokens/semantic";

export * as primitives from "./tokens/primitives";
export { componentTokens, direction, semanticColors };

/** One object per palette + scheme + direction; everything a component may read. */
export function createDesignTokens(paletteId: PaletteId, scheme: SchemeName, rtl: boolean) {
  const color = semanticColors(paletteId, scheme);
  return {
    paletteId,
    scheme,
    dir: direction(rtl),
    color,
    spacing,
    radii,
    touch,
    type: typeScale,
    fonts,
    elevations,
    levels,
    component: componentTokens(color),
  } as const;
}

export type DesignTokens = ReturnType<typeof createDesignTokens>;
