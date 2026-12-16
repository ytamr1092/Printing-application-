import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  Appearance,
  View,
  useColorScheme as useSystemColorScheme,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { colorScheme as nativewindColorScheme, vars } from "nativewind";

import { type ColorScheme } from "@/constants/theme";
import { shellColors, useShellState, useShellThemeMode } from "@/components/printpilot-shell";

const THEME_PREFERENCE_KEY = "printpilot.color-scheme.v1";

type ThemeContextValue = {
  colorScheme: ColorScheme;
  setColorScheme: (scheme: ColorScheme) => void;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useSystemColorScheme() ?? "light";
  const [manualScheme, setManualScheme] = useState<ColorScheme | null>(null);
  const shellMode = useShellThemeMode();
  const { hydrated: preferenceLoaded, paletteId } = useShellState();
  useEffect(() => {
    setManualScheme(shellMode === "system" ? null : shellMode);
  }, [shellMode]);
  const colorScheme = manualScheme ?? systemScheme;

  const applyScheme = useCallback(
    (scheme: ColorScheme, followSystem: boolean, palette: ReturnType<typeof shellColors>) => {
      nativewindColorScheme.set(scheme);
      Appearance.setColorScheme?.(followSystem ? null : scheme);
      if (typeof document !== "undefined") {
        const root = document.documentElement;
        root.dataset.theme = scheme;
        root.classList.toggle("dark", scheme === "dark");
        Object.entries(palette).forEach(([token, value]) => {
          if (typeof value === "string") root.style.setProperty(`--color-${token}`, value);
        });
      }
    },
    [],
  );

  const setColorScheme = useCallback((scheme: ColorScheme) => {
    setManualScheme(scheme);
    void AsyncStorage.setItem(THEME_PREFERENCE_KEY, scheme).catch(() => {});
  }, []);

  useEffect(() => {
    if (!preferenceLoaded) return;
    applyScheme(colorScheme, manualScheme === null, shellColors(paletteId, colorScheme));
  }, [applyScheme, colorScheme, manualScheme, paletteId, preferenceLoaded]);

  // The nativewind variables follow the palette picked in Settings, like useColors() does.
  const themeVariables = useMemo(() => {
    const palette = shellColors(paletteId, colorScheme);
    return vars({
      "color-primary": palette.primary,
      "color-background": palette.background,
      "color-surface": palette.surface,
      "color-foreground": palette.foreground,
      "color-muted": palette.muted,
      "color-border": palette.border,
      "color-success": palette.success,
      "color-warning": palette.warning,
      "color-error": palette.error,
    });
  }, [colorScheme, paletteId]);

  const value = useMemo(
    () => ({
      colorScheme,
      setColorScheme,
    }),
    [colorScheme, setColorScheme],
  );

  return (
    <ThemeContext.Provider value={value}>
      <View style={[{ flex: 1 }, themeVariables]}>{children}</View>
    </ThemeContext.Provider>
  );
}

export function useThemeContext(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error("useThemeContext must be used within ThemeProvider");
  }
  return ctx;
}
