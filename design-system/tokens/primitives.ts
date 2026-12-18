/**
 * PRIMITIVE tokens: raw values, no meaning, no direction.
 *
 * Every number here is a value that already exists somewhere in the app
 * (tests/design-tokens.test.ts scans the source to prove it), so adding this layer
 * changes nothing on screen. Keys are the values themselves (`space[9]`), because at
 * this layer the value is the identity. Do not round or merge values here; that is a
 * deliberate, visible decision for the semantic layer.
 *
 * Components must not read this layer directly. They read component tokens, which are
 * built from semantic tokens, which point back here.
 */

export const space = {
  0: 0, 1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 6, 7: 7, 8: 8, 9: 9, 10: 10, 11: 11, 12: 12,
  13: 13, 14: 14, 15: 15, 16: 16, 18: 18, 20: 20, 22: 22, 28: 28,
} as const;

export const radius = {
  2: 2, 3: 3, 4: 4, 5: 5, 6: 6, 7: 7, 8: 8, 9: 9, 10: 10, 11: 11, 12: 12, 13: 13, 14: 14,
  16: 16, 17: 17, 20: 20, 23: 23, 24: 24, 26: 26,
  /** Fully round (pills, dots). */
  full: 999,
} as const;

export const fontSize = {
  10: 10, 11: 11, 12: 12, 13: 13, 14: 14, 15: 15, 16: 16, 19: 19, 20: 20, 22: 22,
  26: 26, 28: 28, 32: 32, 34: 34, 38: 38, 42: 42,
} as const;

export const lineHeight = {
  17: 17, 19: 19, 28: 28, 39: 39, 44: 44, 50: 50, 52: 52, 58: 58,
} as const;

/** Font family names exactly as registered in components/app-text.tsx. */
export const fontFamily = {
  body: "DGTebian",
  heading: "DGGareebBold",
  display: "MonacoKufi",
} as const;

/** Heights and min-heights of controls and bars that appear in the app. */
export const size = {
  32: 32, 36: 36, 38: 38, 40: 40, 42: 42, 44: 44, 46: 46, 48: 48, 54: 54, 60: 60,
} as const;

export const elevation = { 4: 4, 6: 6 } as const;

/** React Native shadow props, grouped as the app already uses them together. */
export const shadow = {
  /** home-styles.ts card shadow. */
  soft: {
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 4,
  },
  /** tool-workflow-screen.tsx floating bar shadow. */
  lifted: {
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.18,
    shadowRadius: 8,
    elevation: 6,
  },
} as const;

/**
 * Colours that are written as literals outside the palettes today. They stay as they
 * are until each use is reviewed at migration time; some do not follow the theme (white
 * on a filled button is fine, `#6B6B6B` hint text on a dark card is not).
 */
export const legacyColor = {
  white: "#FFFFFF",
  whiteShort: "#fff",
  heroSubtitle: "#CFE3FB",
  heroDescription: "#F8F8F8",
  actionTitle: "#2C2C2C",
  actionHint: "#6B6B6B",
  shadowBlack: "#000000",
} as const;

export type SpaceKey = keyof typeof space;
export type RadiusKey = keyof typeof radius;
