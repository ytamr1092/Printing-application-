/**
 * The language the interface is currently shown in, readable outside React.
 *
 * The shell store updates it whenever the language is set or loaded; the app's Text and
 * TextInput read it to align Arabic from the right and English from the left unless a
 * style says otherwise.
 */
export type UiLanguage = "ar" | "en";

let current: UiLanguage = "ar";

export function setUiLanguage(language: UiLanguage): void {
  current = language;
}

export function getUiLanguage(): UiLanguage {
  return current;
}

/** The default text alignment and writing direction for the current language. */
export function defaultTextDirection(language: UiLanguage = current): { textAlign: "left" | "right"; writingDirection: "ltr" | "rtl" } {
  return language === "ar" ? { textAlign: "right", writingDirection: "rtl" } : { textAlign: "left", writingDirection: "ltr" };
}
