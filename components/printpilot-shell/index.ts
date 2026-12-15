/**
 * PrintPilot shell module — public surface.
 *
 * Everything the app needs from this folder:
 *
 *   import { HeaderAvatar, SettingsScreen, useShellThemeMode } from "@/components/printpilot-shell";
 *
 * See INSTALL.md for the three places to wire it.
 */

export { HeaderAvatar, avatarInitial, type HeaderAvatarProps } from "./components/header-avatar";
export { SettingsScreen } from "./components/settings-screen";

export {
  defaultPaletteId,
  paletteIds,
  palettes,
  paletteSwatch,
  shellColors,
  themeColorNames,
  toThemeConfigColors,
  type PaletteDefinition,
  type PaletteTokens,
  type ShellColors,
  type ThemeColorName,
  type ThemeConfigColors,
} from "./theme/tokens";

export {
  useShellColors,
  useShellDirection,
  useShellLanguage,
  useShellProfile,
  useShellTheme,
  useShellThemeMode,
  type ShellDirection,
  type ShellLanguageValue,
  type ShellThemeValue,
} from "./theme/hooks";

export {
  effectiveScheme,
  getShellState,
  hydrateShellState,
  setLanguage,
  setPaletteId,
  setProfile,
  setThemeMode,
  useShellState,
  type ShellState,
} from "./theme/store";

export { shellStrings, strings, type ShellStrings } from "./i18n/strings";
export { deviceLanguage } from "./i18n/device-language";

export type { PaletteId, SchemeName, ShellLanguage, ThemeMode } from "./theme/types";
