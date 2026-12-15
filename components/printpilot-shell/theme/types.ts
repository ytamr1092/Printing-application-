/**
 * Shared types for the PrintPilot shell module.
 *
 * Kept in one file so the palette data, storage and store can all import them
 * without importing each other.
 */

/** Which of the two scheme blocks a value belongs to. */
export type SchemeName = "light" | "dark";

/** Theme mode the person picks. "system" follows the phone. */
export type ThemeMode = "system" | "light" | "dark";

/** The three palettes from the preview page. Only "charcoal" is on by default. */
export type PaletteId = "charcoal" | "violet" | "gymrise";

/** Shell language. This is the module's own switch, not the app's full translation. */
export type ShellLanguage = "ar" | "en";
