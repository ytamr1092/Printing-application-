/**
 * Palette tokens in the shape the app already uses.
 *
 * `theme.config.js` names its colours primary / primaryFill / accent / background /
 * surface / surfaceRaised / foreground / muted / border / success / warning / error /
 * brandMint / brandCream / brandInk, and `lib/_core/theme.ts` adds the runtime aliases
 * text / tint / icon / tabIconDefault / tabIconSelected on top. `shellColors()` returns
 * the same names so this module can stand in for `useColors()` without renaming anything.
 *
 * Mapping notes, so nothing looks invented later:
 * - accentBright: the preview defines no second accent for this palette, so it is the
 *   accent value rather than a new colour.
 * - brandMint / brandInk: these are what the home hero and the selected bottom-nav pill
 *   paint with, so they take the preview's --nav-bg and --nav-ink.
 * - brandCream: the disc behind the hero's check mark, so it takes --hero-art-ink
 *   (white in both charcoal schemes).
 */

import {
  defaultPaletteId,
  paletteIds,
  palettes,
  type PaletteDefinition,
  type PaletteTokens,
} from "./palettes";
import type { PaletteId, SchemeName } from "./types";

export { defaultPaletteId, paletteIds, palettes };
export type { PaletteDefinition, PaletteId, PaletteTokens, SchemeName };

export type ShellShadows = {
  card: string;
  button: string;
  hero: string;
  frame: string;
};

export type ShellColors = {
  /** Same names as theme.config.js. */
  primary: string;
  primaryFill: string;
  accent: string;
  accentBright: string;
  background: string;
  surface: string;
  surfaceRaised: string;
  foreground: string;
  muted: string;
  border: string;
  success: string;
  warning: string;
  error: string;
  brandMint: string;
  brandCream: string;
  brandInk: string;
  /** Same aliases as lib/_core/theme.ts buildRuntimePalette(). */
  text: string;
  tint: string;
  icon: string;
  tabIconDefault: string;
  tabIconSelected: string;
  /** Tokens the preview defines that the app did not have yet. */
  onPrimaryFill: string;
  navBg: string;
  navInk: string;
  okFill: string;
  heroA: string;
  heroB: string;
  heroInk: string;
  heroArtInk: string;
  heroArtBg: string;
  badgeInk: string;
  frameLine: string;
  shadows: ShellShadows;
};

/** Colour names in the order theme.config.js lists them. */
export const themeColorNames = [
  "primary",
  "primaryFill",
  "accent",
  "accentBright",
  "background",
  "surface",
  "surfaceRaised",
  "foreground",
  "muted",
  "border",
  "success",
  "warning",
  "error",
  "brandMint",
  "brandCream",
  "brandInk",
] as const;

export type ThemeColorName = (typeof themeColorNames)[number];

/** One palette, both schemes, in the exact shape of theme.config.js themeColors. */
export type ThemeConfigColors = Record<ThemeColorName, Record<SchemeName, string>>;

const cache = new Map<string, ShellColors>();

function buildColors(tokens: PaletteTokens): ShellColors {
  return {
    primary: tokens.primary,
    primaryFill: tokens.primaryFill,
    accent: tokens.accent,
    // The preview defines no separate bright accent; reuse the accent rather than
    // inventing a value.
    accentBright: tokens.accent,
    background: tokens.bg,
    surface: tokens.surface,
    surfaceRaised: tokens.raised,
    foreground: tokens.fg,
    muted: tokens.muted,
    border: tokens.border,
    success: tokens.ok,
    warning: tokens.warn,
    error: tokens.err,
    brandMint: tokens.navBg,
    brandCream: tokens.heroArtInk,
    brandInk: tokens.navInk,
    text: tokens.fg,
    tint: tokens.primary,
    icon: tokens.muted,
    tabIconDefault: tokens.muted,
    tabIconSelected: tokens.primary,
    onPrimaryFill: tokens.onPrimaryFill,
    navBg: tokens.navBg,
    navInk: tokens.navInk,
    okFill: tokens.okFill,
    heroA: tokens.heroA,
    heroB: tokens.heroB,
    heroInk: tokens.heroInk,
    heroArtInk: tokens.heroArtInk,
    heroArtBg: tokens.heroArtBg,
    badgeInk: tokens.badgeInk,
    frameLine: tokens.frameLine,
    shadows: {
      card: tokens.cardShadow,
      button: tokens.btnShadow,
      hero: tokens.heroShadow,
      frame: tokens.frameShadow,
    },
  };
}

/**
 * Stable object per palette + scheme, so it can be handed straight to
 * useSyncExternalStore consumers and to style props without re-creating styles.
 */
export function shellColors(
  paletteId: PaletteId = defaultPaletteId,
  scheme: SchemeName = "dark",
): ShellColors {
  const key = `${paletteId}:${scheme}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const built = buildColors(palettes[paletteId].schemes[scheme]);
  cache.set(key, built);
  return built;
}

/**
 * The same values in theme.config.js's shape, for pasting into that file or for
 * generating `theme.config.charcoal.js` (see scripts/printpilot-theme-config.mjs).
 */
export function toThemeConfigColors(paletteId: PaletteId = defaultPaletteId): ThemeConfigColors {
  const out = {} as ThemeConfigColors;
  themeColorNames.forEach((name) => {
    out[name] = {
      light: shellColors(paletteId, "light")[name],
      dark: shellColors(paletteId, "dark")[name],
    };
  });
  return out;
}

/** The swatch strip shown on each palette card in the settings screen. */
export function paletteSwatch(tokens: PaletteTokens): string[] {
  return [tokens.primary, tokens.bg, tokens.surface, tokens.fg];
}
