/**
 * Where the shell's preferences live.
 *
 * Same storage the app already uses: @react-native-async-storage/async-storage,
 * with `printpilot.`-prefixed keys like `printpilot.activity.v1` and
 * `printpilot.settings.v1` in app/(tabs)/index.tsx.
 */

import AsyncStorage from "@react-native-async-storage/async-storage";

import { defaultPaletteId, paletteIds } from "./palettes";
import type { PaletteId, ShellLanguage, ThemeMode } from "./types";

export const SHELL_STORAGE_KEYS = {
  /** JSON { mode, paletteId } */
  appearance: "printpilot.shell.appearance.v1",
  /** "ar" | "en" */
  language: "printpilot.shell.language.v1",
  /** JSON { name, photoUri } */
  profile: "printpilot.shell.profile.v1",
} as const;

/**
 * The key lib/theme-provider.tsx used before this module existed. The module owns
 * appearance now, so the old value is cleared once on first load: two sources for
 * "which scheme is the app in" is exactly the kind of thing that disagrees silently.
 */
export const LEGACY_SCHEME_KEY = "printpilot.color-scheme.v1";

export type PersistedAppearance = { mode: ThemeMode; paletteId: PaletteId };
export type PersistedProfile = { name: string; photoUri: string | null };

const modes: ThemeMode[] = ["system", "light", "dark"];
const languages: ShellLanguage[] = ["ar", "en"];

export function isThemeMode(value: unknown): value is ThemeMode {
  return typeof value === "string" && (modes as string[]).includes(value);
}

export function isPaletteId(value: unknown): value is PaletteId {
  return typeof value === "string" && (paletteIds as readonly string[]).includes(value);
}

export function isShellLanguage(value: unknown): value is ShellLanguage {
  return typeof value === "string" && (languages as string[]).includes(value);
}

async function readJson(key: string): Promise<unknown> {
  try {
    const raw = await AsyncStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as unknown;
  } catch {
    // Unreadable or corrupt: fall back to defaults rather than block the app.
    return null;
  }
}

async function writeJson(key: string, value: unknown): Promise<void> {
  try {
    await AsyncStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Preference stays in memory for this session if storage is unavailable.
  }
}

export async function readAppearance(): Promise<PersistedAppearance | null> {
  const value = await readJson(SHELL_STORAGE_KEYS.appearance);
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  return {
    mode: isThemeMode(record.mode) ? record.mode : "system",
    paletteId: isPaletteId(record.paletteId) ? record.paletteId : defaultPaletteId,
  };
}

export function writeAppearance(value: PersistedAppearance): Promise<void> {
  return writeJson(SHELL_STORAGE_KEYS.appearance, value);
}

export async function readLanguage(): Promise<ShellLanguage | null> {
  try {
    const raw = await AsyncStorage.getItem(SHELL_STORAGE_KEYS.language);
    return isShellLanguage(raw) ? raw : null;
  } catch {
    return null;
  }
}

export async function writeLanguage(value: ShellLanguage): Promise<void> {
  try {
    await AsyncStorage.setItem(SHELL_STORAGE_KEYS.language, value);
  } catch {
    // Ignored: the switch still works for this session.
  }
}

export async function readProfile(): Promise<PersistedProfile | null> {
  const value = await readJson(SHELL_STORAGE_KEYS.profile);
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  return {
    name: typeof record.name === "string" ? record.name : "",
    photoUri: typeof record.photoUri === "string" && record.photoUri ? record.photoUri : null,
  };
}

export function writeProfile(value: PersistedProfile): Promise<void> {
  return writeJson(SHELL_STORAGE_KEYS.profile, value);
}

/** One-time cleanup of the superseded scheme key. */
export async function clearLegacySchemeKey(): Promise<void> {
  try {
    await AsyncStorage.removeItem(LEGACY_SCHEME_KEY);
  } catch {
    // Nothing to do; the module's own key is authoritative either way.
  }
}
