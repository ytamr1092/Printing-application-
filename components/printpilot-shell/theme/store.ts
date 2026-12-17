/**
 * One small store for the shell's appearance, language and profile.
 *
 * It is deliberately not a React context: the header avatar lives in the app's
 * existing header tree and the settings screen lives on its own route, and both need
 * the same values. useSyncExternalStore keeps them in step without adding a provider
 * that app/_layout.tsx would have to mount.
 *
 * Scheme: `mode` is the person's choice. While it is "system" the module follows the
 * phone (and any app-level override the root ThemeProvider applies, because Appearance
 * reports that override too).
 */

import { Appearance } from "react-native";
import { useSyncExternalStore } from "react";

import { deviceLanguage } from "../i18n/device-language";
import { setUiLanguage } from "@/shared/ui-language";
import { defaultPaletteId } from "./palettes";
import {
  clearLegacySchemeKey,
  readAppearance,
  readLanguage,
  readProfile,
  writeAppearance,
  writeLanguage,
  writeProfile,
} from "./storage";
import type { PaletteId, SchemeName, ShellLanguage, ThemeMode } from "./types";

export type ShellState = {
  /** False until the stored preferences have been read once. */
  hydrated: boolean;
  mode: ThemeMode;
  paletteId: PaletteId;
  language: ShellLanguage;
  name: string;
  photoUri: string | null;
  /** What the phone reports right now, used when mode is "system". */
  systemScheme: SchemeName;
};

function readSystemScheme(): SchemeName {
  return Appearance.getColorScheme() === "dark" ? "dark" : "light";
}

let state: ShellState = {
  hydrated: false,
  mode: "system",
  paletteId: defaultPaletteId,
  // Device language until the person picks one; see i18n/device-language.ts.
  language: deviceLanguage(),
  name: "",
  photoUri: null,
  systemScheme: readSystemScheme(),
};

const listeners = new Set<() => void>();

// The app's Text reads the language outside React to align Arabic right and English left.
setUiLanguage(state.language);

function emit(): void {
  setUiLanguage(state.language);
  listeners.forEach((listener) => {
    listener();
  });
}

function patch(next: Partial<ShellState>): void {
  let changed = false;
  const merged = { ...state };
  (Object.keys(next) as (keyof ShellState)[]).forEach((key) => {
    const value = next[key];
    if (value !== undefined && merged[key] !== value) {
      // Each key has its own type; the write is checked by the Partial<ShellState> argument.
      (merged as Record<string, unknown>)[key] = value;
      changed = true;
    }
  });
  if (!changed) return;
  state = merged;
  emit();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): ShellState {
  return state;
}

/** Read the whole shell state. */
export function useShellState(): ShellState {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

export function getShellState(): ShellState {
  return state;
}

/** The scheme actually in use: the chosen mode, or what the phone reports. */
export function effectiveScheme(current: ShellState = state): SchemeName {
  return current.mode === "system" ? current.systemScheme : current.mode;
}

let hydration: Promise<void> | null = null;

/** Reads stored preferences once. Safe to call from anywhere, many times. */
export function hydrateShellState(): Promise<void> {
  if (!hydration) {
    hydration = (async () => {
      const [appearance, language, profile] = await Promise.all([
        readAppearance(),
        readLanguage(),
        readProfile(),
      ]);
      if (!state.hydrated) {
        patch({
          hydrated: true,
          mode: appearance?.mode ?? "system",
          paletteId: appearance?.paletteId ?? defaultPaletteId,
          // A stored choice always wins; otherwise the device decides.
          language: language ?? deviceLanguage(),
          name: profile?.name ?? "",
          photoUri: profile?.photoUri ?? null,
          systemScheme: readSystemScheme(),
        });
      }
      // Belt and braces: the import-time call above already ran.
      await clearLegacySchemeKey();
    })();
  }
  return hydration;
}

// Start reading immediately: the sooner this lands, the shorter the first frame spent
// on the default scheme.
void hydrateShellState();

// Drop the scheme key lib/theme-provider.tsx used before this module, at import time:
// that provider reads it in a mount effect, so clearing here (before any component
// mounts) keeps the two from starting out on different schemes.
void clearLegacySchemeKey();

// Follow the phone while the mode is "system".
Appearance.addChangeListener(({ colorScheme }) => {
  patch({ systemScheme: colorScheme === "dark" ? "dark" : "light" });
});

export function setThemeMode(mode: ThemeMode): void {
  patch({ mode });
  void writeAppearance({ mode: state.mode, paletteId: state.paletteId });
}

export function setPaletteId(paletteId: PaletteId): void {
  patch({ paletteId });
  void writeAppearance({ mode: state.mode, paletteId: state.paletteId });
}

export function setLanguage(language: ShellLanguage): void {
  patch({ language });
  void writeLanguage(state.language);
}

export function setProfile(next: { name?: string; photoUri?: string | null }): void {
  patch(next);
  void writeProfile({ name: state.name, photoUri: state.photoUri });
}
