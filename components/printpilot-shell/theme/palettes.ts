/**
 * Palette values, copied from the PrintPilot palette preview
 * (`printpilot-palettes-9828708e.html`, built 2026-12-14).
 *
 * Nothing here is invented: every hex is the one printed in that page's token
 * blocks, and the property names mirror its CSS custom properties (`--bg`,
 * `--surface`, `--raised`, `--primary`, `--ok`, `--nav-bg`, ...) so a value can be
 * traced back to the preview one for one.
 *
 * `charcoal` is the palette that was chosen. `violet` and `gymrise` are the two
 * alternatives from the same page, kept as presets and off unless someone picks
 * them in the settings screen.
 */

import type { PaletteId, SchemeName } from "./types";

export type PaletteTokens = {
  /** --bg: page / screen background. */
  bg: string;
  /** --surface: cards and bars. */
  surface: string;
  /** --raised: nested blocks inside a card. */
  raised: string;
  /** --fg: primary text. */
  fg: string;
  /** --muted: secondary text. */
  muted: string;
  /** --border: hairlines and outlines. */
  border: string;
  /** --primary: accent used as text, icon and outline colour. */
  primary: string;
  /** --primary-fill: solid fill behind a primary control. */
  primaryFill: string;
  /** --on-primary-fill: text/icon ink that sits on primaryFill. */
  onPrimaryFill: string;
  /** --accent: second emphasis colour. */
  accent: string;
  /** --nav-bg: selected bottom-nav pill / hero fill. */
  navBg: string;
  /** --nav-ink: ink on nav-bg. */
  navInk: string;
  /** --ok: success text and icons. */
  ok: string;
  /** --ok-fill: solid success fill. */
  okFill: string;
  /** --warn: warning text and icons. */
  warn: string;
  /** --err: error text and icons. */
  err: string;
  /** --hero-a: hero gradient start. */
  heroA: string;
  /** --hero-b: hero gradient end. */
  heroB: string;
  /** --hero-ink: text on the hero. */
  heroInk: string;
  /** --hero-art-ink: the illustration inside the hero. */
  heroArtInk: string;
  /** --hero-art-bg: the illustration's frame. */
  heroArtBg: string;
  /** --badge-ink: small status badge ink. */
  badgeInk: string;
  /** --card-shadow */
  cardShadow: string;
  /** --btn-shadow */
  btnShadow: string;
  /** --hero-shadow */
  heroShadow: string;
  /** --frame-shadow */
  frameShadow: string;
  /** --frame-line */
  frameLine: string;
};

export type PaletteDefinition = {
  id: PaletteId;
  label: { ar: string; en: string };
  /** One line shown under the name in the settings screen. */
  note: { ar: string; en: string };
  /** The chosen palette. Every other preset is off until picked. */
  isDefault: boolean;
  schemes: Record<SchemeName, PaletteTokens>;
};

export const paletteIds = ["charcoal", "violet", "gymrise"] as const;

export const defaultPaletteId: PaletteId = "gymrise";

export const palettes: Record<PaletteId, PaletteDefinition> = {
  charcoal: {
    id: "charcoal",
    label: { ar: "فحم ومرجان", en: "Charcoal & Coral" },
    note: {
      ar: "بديل · إجراء أساسي واحد واضح على أسطح فحمية",
      en: "Preset · one clear action colour on charcoal surfaces",
    },
    isDefault: false,
    schemes: {
      dark: {
        bg: "#0B1218",
        surface: "#141D24",
        raised: "#1C252D",
        fg: "#F2F5F7",
        muted: "#9DACB8",
        border: "#26333D",
        primary: "#FF5256",
        primaryFill: "#FF5256",
        onPrimaryFill: "#180A0B",
        accent: "#FF5256",
        navBg: "#FF5256",
        navInk: "#180A0B",
        ok: "#3FD98A",
        okFill: "#0F6B49",
        warn: "#FFB347",
        err: "#FF7A7A",
        heroA: "#FF5256",
        heroB: "#8E1E24",
        heroInk: "#180A0B",
        heroArtInk: "#FFFFFF",
        heroArtBg: "rgba(255,255,255,0.18)",
        badgeInk: "#3FD98A",
        cardShadow: "0 6px 18px rgba(0,0,0,0.30)",
        btnShadow: "0 8px 18px rgba(255,82,86,0.22)",
        heroShadow: "0 16px 34px rgba(255,82,86,0.16)",
        frameShadow: "0 34px 80px rgba(0,0,0,0.6)",
        frameLine: "rgba(255,255,255,0.09)",
      },
      light: {
        bg: "#F5F7F9",
        surface: "#FFFFFF",
        raised: "#EDF2F5",
        fg: "#0F171D",
        muted: "#54626D",
        border: "#D9E1E7",
        primary: "#C22B2B",
        primaryFill: "#C22B2B",
        onPrimaryFill: "#FFFFFF",
        accent: "#C22B2B",
        navBg: "#FF5256",
        navInk: "#1A0A0B",
        ok: "#1B6B45",
        okFill: "#1B6B45",
        warn: "#8A5300",
        err: "#B3261E",
        heroA: "#FF5256",
        heroB: "#C0353A",
        heroInk: "#1A0A0B",
        heroArtInk: "#FFFFFF",
        heroArtBg: "rgba(255,255,255,0.22)",
        badgeInk: "#1B6B45",
        cardShadow: "0 4px 14px rgba(16,26,32,0.07)",
        btnShadow: "0 6px 14px rgba(194,43,43,0.22)",
        heroShadow: "0 14px 30px rgba(255,82,86,0.24)",
        frameShadow: "0 30px 70px rgba(16,26,32,0.18)",
        frameLine: "rgba(16,26,32,0.10)",
      },
    },
  },

  violet: {
    id: "violet",
    label: { ar: "Violet Dusk", en: "Violet Dusk" },
    note: {
      ar: "بديل · دافئ، لكن الأسطح تقترب من الخلفية",
      en: "Preset · warm, but its surfaces sit close to the background",
    },
    isDefault: false,
    schemes: {
      dark: {
        bg: "#1D1127",
        surface: "#2A1B35",
        raised: "#382343",
        fg: "#F8F4E9",
        muted: "#C3B0C9",
        border: "#4A3356",
        primary: "#E3A9C4",
        primaryFill: "#8E3F63",
        onPrimaryFill: "#FFFFFF",
        accent: "#E3A9C4",
        navBg: "#F6DBC0",
        navInk: "#2B1630",
        ok: "#7FD9A8",
        okFill: "#1F6B47",
        warn: "#F6C87A",
        err: "#FF9AA0",
        heroA: "#F6DBC0",
        heroB: "#E8C7A4",
        heroInk: "#2B1630",
        heroArtInk: "#2B1630",
        heroArtBg: "rgba(43,22,48,0.08)",
        badgeInk: "#1F6B47",
        cardShadow: "0 6px 18px rgba(0,0,0,0.24)",
        btnShadow: "0 8px 18px rgba(142,63,99,0.34)",
        heroShadow: "0 16px 34px rgba(246,219,192,0.12)",
        frameShadow: "0 34px 80px rgba(0,0,0,0.55)",
        frameLine: "rgba(248,244,233,0.10)",
      },
      light: {
        bg: "#F8F4E9",
        surface: "#FFFFFF",
        raised: "#F1E8F0",
        fg: "#2B1630",
        muted: "#63506B",
        border: "#DCCFDC",
        primary: "#8C3F62",
        primaryFill: "#8C3F62",
        onPrimaryFill: "#FFFFFF",
        accent: "#8C3F62",
        navBg: "#F6DBC0",
        navInk: "#2B1630",
        ok: "#1F6B47",
        okFill: "#1F6B47",
        warn: "#8A5300",
        err: "#A8232B",
        heroA: "#502D55",
        heroB: "#3A1F3F",
        heroInk: "#F8F4E9",
        heroArtInk: "#F8F4E9",
        heroArtBg: "rgba(248,244,233,0.12)",
        badgeInk: "#7FD9A8",
        cardShadow: "0 4px 14px rgba(43,22,48,0.08)",
        btnShadow: "0 6px 14px rgba(140,63,98,0.22)",
        heroShadow: "0 14px 30px rgba(80,45,85,0.26)",
        frameShadow: "0 30px 70px rgba(43,22,48,0.20)",
        frameLine: "rgba(43,22,48,0.10)",
      },
    },
  },

  gymrise: {
    id: "gymrise",
    label: { ar: "GYMRISE", en: "GYMRISE" },
    note: {
      ar: "المختارة · أقوى تباين، أزرق واضح على أسطح داكنة",
      en: "Chosen · highest contrast, a clear blue on dark surfaces",
    },
    isDefault: true,
    schemes: {
      dark: {
        bg: "#05080B",
        surface: "#0E1A24",
        raised: "#16242F",
        fg: "#FFFFFF",
        muted: "#A6B7C4",
        border: "#22323E",
        primary: "#06B4F0",
        primaryFill: "#06B4F0",
        onPrimaryFill: "#05080B",
        accent: "#06B4F0",
        navBg: "#06B4F0",
        navInk: "#05080B",
        ok: "#2FE0A0",
        okFill: "#0C6B4C",
        warn: "#FFC24B",
        err: "#FF6B6B",
        heroA: "#06B4F0",
        heroB: "#33C8F7",
        heroInk: "#05080B",
        heroArtInk: "#05080B",
        heroArtBg: "rgba(5,8,11,0.10)",
        badgeInk: "#0C6B4C",
        cardShadow: "0 6px 18px rgba(0,0,0,0.34)",
        btnShadow: "0 8px 18px rgba(6,180,240,0.22)",
        heroShadow: "0 16px 34px rgba(6,180,240,0.18)",
        frameShadow: "0 34px 80px rgba(0,0,0,0.6)",
        frameLine: "rgba(255,255,255,0.09)",
      },
      light: {
        bg: "#FFFFFF",
        surface: "#F1F6F9",
        raised: "#E4EEF4",
        fg: "#05080B",
        muted: "#4A5A66",
        border: "#CBD9E2",
        primary: "#0079A3",
        primaryFill: "#0E1A24",
        onPrimaryFill: "#FFFFFF",
        accent: "#0079A3",
        navBg: "#06B4F0",
        navInk: "#05080B",
        ok: "#0B6B4A",
        okFill: "#0B6B4A",
        warn: "#7A4E00",
        err: "#B3261E",
        heroA: "#0E1A24",
        heroB: "#1B3B4C",
        heroInk: "#FFFFFF",
        heroArtInk: "#FFFFFF",
        heroArtBg: "rgba(255,255,255,0.12)",
        badgeInk: "#2FE0A0",
        cardShadow: "0 4px 14px rgba(5,8,11,0.07)",
        btnShadow: "0 6px 14px rgba(14,26,36,0.24)",
        heroShadow: "0 14px 30px rgba(14,26,36,0.22)",
        frameShadow: "0 30px 70px rgba(5,8,11,0.18)",
        frameLine: "rgba(5,8,11,0.10)",
      },
    },
  },
};
