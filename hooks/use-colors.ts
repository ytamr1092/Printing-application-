import { type ColorScheme, type ThemeColorPalette } from "@/constants/theme";
import { effectiveScheme, useShellState } from "@/components/printpilot-shell/theme/store";
import { shellColors } from "@/components/printpilot-shell/theme/tokens";

/**
 * Returns the current theme's color palette.
 * Usage: const colors = useColors(); then colors.text, colors.background, etc.
 *
 * The palette is the one picked in Settings (the shell store), so every screen follows it,
 * not just the settings screen. The light/dark scheme follows the same store: the chosen
 * mode, or the phone's scheme while the mode is "system".
 */
export function useColors(colorSchemeOverride?: ColorScheme): ThemeColorPalette {
  const state = useShellState();
  const scheme = colorSchemeOverride ?? effectiveScheme(state);
  return shellColors(state.paletteId, scheme);
}
