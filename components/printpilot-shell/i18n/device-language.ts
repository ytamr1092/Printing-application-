/**
 * Device language, used only on a first launch where nothing is stored.
 *
 * The rule for the whole module: follow the device until the person picks a language in
 * the settings screen. From then on the stored value wins and this helper is never
 * consulted again.
 *
 * Source: `Intl.DateTimeFormat().resolvedOptions().locale`. `expo-localization` would be
 * the more precise source, but it is not a dependency of this app, and a dynamic import
 * of a package that is not installed is a Metro resolution error at build time — not
 * something a try/catch can save. If it gets installed later, replace the body with
 * `getLocales()[0]?.languageCode` and keep the same fallback.
 *
 * Everything is wrapped: if Intl is missing or throws, the app stays on Arabic, the
 * language it is written for first.
 */

import type { ShellLanguage } from "../theme/types";

let cached: ShellLanguage | null = null;

export function deviceLanguage(): ShellLanguage {
  if (cached === null) cached = resolveDeviceLanguage();
  return cached;
}

function resolveDeviceLanguage(): ShellLanguage {
  try {
    const locale = new Intl.DateTimeFormat().resolvedOptions().locale;
    if (typeof locale === "string" && locale.length > 0) {
      // "ar", "ar-EG", "ar_EG": Arabic. Any other locale gets the English strings, since
      // those are the only two the app carries.
      return locale.toLowerCase().startsWith("ar") ? "ar" : "en";
    }
  } catch {
    // No Intl on this engine, or it threw.
  }
  return "ar";
}

/** For tests: drop the memoised value. */
export function resetDeviceLanguageCache(): void {
  cached = null;
}
