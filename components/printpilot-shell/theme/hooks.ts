/**
 * Hooks over the shell store. Everything the module's components need.
 */

import { shellStrings, type ShellStrings } from "../i18n/strings";
import { effectiveScheme, setLanguage, setPaletteId, setThemeMode, useShellState } from "./store";
import { shellColors, type ShellColors } from "./tokens";
import type { PaletteId, SchemeName, ShellLanguage, ThemeMode } from "./types";

/** The palette for the palette + scheme in use. Stable object, safe in style props. */
export function useShellColors(): ShellColors {
  const state = useShellState();
  return shellColors(state.paletteId, effectiveScheme(state));
}

export type ShellDirection = {
  rtl: boolean;
  /** For the `direction` style prop: lets start/end resolve the right way round. */
  dir: "rtl" | "ltr";
  /** For flex rows: "row" runs left to right, "row-reverse" runs right to left. */
  row: "row" | "row-reverse";
  textAlign: "right" | "left";
  writingDirection: "rtl" | "ltr";
  /** Which edge a start-aligned element sits on: right in Arabic, left in English. */
  start: "right" | "left";
  end: "left" | "right";
};

export function useShellDirection(): ShellDirection {
  const { language } = useShellState();
  const rtl = language === "ar";
  return {
    rtl,
    dir: rtl ? "rtl" : "ltr",
    row: rtl ? "row-reverse" : "row",
    textAlign: rtl ? "right" : "left",
    writingDirection: rtl ? "rtl" : "ltr",
    start: rtl ? "right" : "left",
    end: rtl ? "left" : "right",
  };
}

export type ShellLanguageValue = {
  language: ShellLanguage;
  rtl: boolean;
  setLanguage: (language: ShellLanguage) => void;
  t: ShellStrings;
};

export function useShellLanguage(): ShellLanguageValue {
  const { language } = useShellState();
  return {
    language,
    rtl: language === "ar",
    setLanguage,
    t: shellStrings(language),
  };
}

export type ShellThemeValue = {
  mode: ThemeMode;
  setMode: (mode: ThemeMode) => void;
  paletteId: PaletteId;
  setPaletteId: (paletteId: PaletteId) => void;
  scheme: SchemeName;
  colors: ShellColors;
  hydrated: boolean;
};

export function useShellTheme(): ShellThemeValue {
  const state = useShellState();
  const scheme = effectiveScheme(state);
  return {
    mode: state.mode,
    setMode: setThemeMode,
    paletteId: state.paletteId,
    setPaletteId,
    scheme,
    colors: shellColors(state.paletteId, scheme),
    hydrated: state.hydrated,
  };
}

export type ShellProfileValue = {
  name: string;
  photoUri: string | null;
};

export function useShellProfile(): ShellProfileValue {
  const { name, photoUri } = useShellState();
  return { name, photoUri };
}

/** Just the mode, for the root ThemeProvider wiring in INSTALL.md. */
export function useShellThemeMode(): ThemeMode {
  return useShellState().mode;
}
