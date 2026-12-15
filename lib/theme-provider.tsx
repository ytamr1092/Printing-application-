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

import { SchemeColors, type ColorScheme } from "@/constants/theme";
import { useShellThemeMode } from "@/components/printpilot-shell";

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
  useEffect(() => {
    setManualScheme(shellMode === "system" ? null : shellMode);
  }, [shellMode]);
  const [preferenceLoaded, setPreferenceLoaded] = useState(false);
  const colorScheme = manualScheme ?? systemScheme;

  useEffect(() => {
    let active = true;
    void AsyncStorage.getItem(THEME_PREFERENCE_KEY)
      .then((value) => {
        if (!active) return;
        setManualScheme(value === "light" || value === "dark" ? value : null);
      })
      .catch(() => {
        // The system appearance remains the fallback if local storage is unavailable.
      })
      .finally(() => {
        if (active) setPreferenceLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const applyScheme = useCallback(
    (scheme: ColorScheme, followSystem: boolean) => {
      nativewindColorScheme.set(scheme);
      Appearance.setColorScheme?.(followSystem ? null : scheme);
      if (typeof document !== "undefined") {
        const root = document.documentElement;
        root.dataset.theme = scheme;
        root.classList.toggle("dark", scheme === "dark");
        const palette = SchemeColors[scheme];
        Object.entries(palette).forEach(([token, value]) => {
          root.style.setProperty(`--color-${token}`, value);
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
    applyScheme(colorScheme, manualScheme === null);
  }, [applyScheme, colorScheme, manualScheme, preferenceLoaded]);

  const themeVariables = useMemo(
    () =>
      vars({
        "color-primary": SchemeColors[colorScheme].primary,
        "color-background": SchemeColors[colorScheme].background,
        "color-surface": SchemeColors[colorScheme].surface,
        "color-foreground": SchemeColors[colorScheme].foreground,
        "color-muted": SchemeColors[colorScheme].muted,
        "color-border": SchemeColors[colorScheme].border,
        "color-success": SchemeColors[colorScheme].success,
        "color-warning": SchemeColors[colorScheme].warning,
        "color-error": SchemeColors[colorScheme].error,
      }),
    [colorScheme],
  );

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
