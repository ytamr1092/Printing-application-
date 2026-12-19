/**
 * SEMANTIC tokens: names that say what a value is for. They only point at primitives
 * (or at the existing palette), never at literals, and they carry the theme and the
 * writing direction so components do not have to.
 *
 * Colours come from `shellColors()`, the single source for the three palettes in
 * light and dark, so nothing here can drift from what the app paints today.
 *
 * The initial radius / size mappings below are the most frequent value in the current
 * code for that role. They are a starting point to be revisited screen by screen.
 */

import { shellColors } from "@/components/printpilot-shell/theme/tokens";
import type { PaletteId, SchemeName } from "@/components/printpilot-shell/theme/types";
import { FONT_SIZE, LINE_HEIGHT } from "@/constants/typography";
import { elevation, fontFamily, fontSize, lineHeight, radius, shadow, size, space } from "./primitives";

export type TextAlign = "left" | "right";

export type Direction = {
  rtl: boolean;
  /** A plain row: the root direction already makes it start at the reading start. */
  row: "row";
  /** alignItems value that puts a block at the reading start. */
  alignStart: "flex-start" | "flex-end";
  /** alignItems value that puts a block at the reading end. */
  alignEnd: "flex-start" | "flex-end";
  textAlign: TextAlign;
  writingDirection: "ltr" | "rtl";
  /** Physical side that is the reading start ("left" in English, "right" in Arabic). */
  startSide: "left" | "right";
  endSide: "left" | "right";
};

/**
 * app/_layout.tsx sets the native layout direction (the `direction` style) on the root from
 * the chosen language, so rows, start/end alignment and wrapping already run the right way.
 * Do NOT flip them again here; only text alignment and the physical sides need the language.
 */
export function direction(rtl: boolean): Direction {
  return {
    rtl,
    row: "row",
    alignStart: "flex-start",
    alignEnd: "flex-end",
    textAlign: rtl ? "right" : "left",
    writingDirection: rtl ? "rtl" : "ltr",
    startSide: rtl ? "right" : "left",
    endSide: rtl ? "left" : "right",
  };
}

/** Logical spacing steps. Each points at an existing primitive. */
export const spacing = {
  hair: space[2],
  xs: space[4],
  sm: space[8],
  md: space[12],
  lg: space[16],
  xl: space[22],
  /** Frequent in-between values kept as named steps instead of being rounded away. */
  cozy: space[10],
  card: space[14],
} as const;

/** Thin accent rule drawn next to big headings. */
export const accentRule = { height: space[3], width: size[32] } as const;

export const radii = {
  control: radius[11],
  card: radius[17],
  chip: radius[12],
  pill: radius.full,
} as const;

export const touch = {
  /** Smallest comfortable touch target. */
  min: size[44],
  compact: size[38],
  field: size[44],
} as const;

export const typeScale = {
  caption: { fontSize: FONT_SIZE.caption, lineHeight: LINE_HEIGHT.caption },
  secondary: { fontSize: FONT_SIZE.secondary, lineHeight: LINE_HEIGHT.secondary },
  label: { fontSize: FONT_SIZE.label, lineHeight: LINE_HEIGHT.label },
  body: { fontSize: FONT_SIZE.body, lineHeight: LINE_HEIGHT.body },
  subtitle: { fontSize: FONT_SIZE.subtitle, lineHeight: LINE_HEIGHT.subtitle },
  title: { fontSize: FONT_SIZE.title, lineHeight: LINE_HEIGHT.title },
  heading: { fontSize: FONT_SIZE.heading, lineHeight: LINE_HEIGHT.heading },
  display: { fontSize: FONT_SIZE.display, lineHeight: LINE_HEIGHT.display },
  /** Big home-screen section headings (display font). */
  headline: { fontSize: fontSize[32], lineHeight: lineHeight[44] },
} as const;

export const fonts = {
  body: fontFamily.body,
  strong: fontFamily.heading,
  display: fontFamily.display,
} as const;

export const elevations = {
  raised: { ...shadow.soft },
  floating: { ...shadow.lifted },
} as const;

export const levels = { raised: elevation[4], floating: elevation[6] } as const;

export function semanticColors(paletteId: PaletteId, scheme: SchemeName) {
  const c = shellColors(paletteId, scheme);
  return {
    surface: { page: c.background, base: c.surface, raised: c.surfaceRaised },
    text: {
      primary: c.foreground,
      muted: c.muted,
      accent: c.primary,
      onAction: c.onPrimaryFill,
      onBadge: c.badgeInk,
    },
    border: { default: c.border, frame: c.frameLine },
    action: { fill: c.primaryFill, ink: c.onPrimaryFill, text: c.primary, accent: c.accent },
    status: { ok: c.success, okFill: c.okFill, warn: c.warning, error: c.error },
    nav: { fill: c.navBg, ink: c.navInk },
    hero: { from: c.heroA, to: c.heroB, ink: c.heroInk, artInk: c.heroArtInk, artBg: c.heroArtBg },
    shadowCss: c.shadows,
  } as const;
}

export type SemanticColors = ReturnType<typeof semanticColors>;
