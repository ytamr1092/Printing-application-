/**
 * Strings for the surfaces this module owns: the settings screen and the header
 * avatar. It is a small table on purpose. The rest of the app keeps using
 * shared/copy.ts and its own `language` state.
 */

import type { ShellLanguage } from "../theme/types";

export type ShellStrings = {
  title: string;
  hint: string;
  back: string;
  appearanceSection: string;
  themeModeLabel: string;
  modeSystem: string;
  modeLight: string;
  modeDark: string;
  modeSystemHint: string;
  paletteLabel: string;
  paletteDefault: string;
  palettePreset: string;
  tokensLabel: string;
  languageSection: string;
  languageLabel: string;
  languageArabic: string;
  languageEnglish: string;
  languageHint: string;
  profileSection: string;
  nameLabel: string;
  namePlaceholder: string;
  photoLabel: string;
  choosePhoto: string;
  photoFromGallery: string;
  photoFromFiles: string;
  removePhoto: string;
  photoHint: string;
  pickerUnavailable: string;
  pickerDenied: string;
  pickerFailed: string;
  openSettings: string;
  avatarHint: string;
};

export const strings: Record<ShellLanguage, ShellStrings> = {
  ar: {
    title: "الإعدادات",
    hint: "المظهر واللغة والملف الشخصي",
    back: "رجوع",
    appearanceSection: "المظهر",
    themeModeLabel: "وضع الألوان",
    modeSystem: "النظام",
    modeLight: "فاتح",
    modeDark: "داكن",
    modeSystemHint: "يتبع إعداد الهاتف",
    paletteLabel: "لوحة الألوان",
    paletteDefault: "المختارة",
    palettePreset: "بديل",
    tokensLabel: "قيم الألوان",
    languageSection: "اللغة",
    languageLabel: "لغة الواجهة",
    languageArabic: "العربية",
    languageEnglish: "English",
    languageHint: "تغيّر اتجاه هذه الشاشة والترويسة فقط، لا كل شاشات التطبيق.",
    profileSection: "الملف الشخصي",
    nameLabel: "الاسم",
    namePlaceholder: "اكتب اسمك",
    photoLabel: "الصورة",
    choosePhoto: "اختيار صورة",
    photoFromGallery: "من المعرض",
    photoFromFiles: "من الملفات",
    removePhoto: "إزالة الصورة",
    photoHint: "بدون صورة تظهر أول حرف من الاسم داخل دائرة ملوّنة.",
    pickerUnavailable: "اختيار الصور غير متاح في هذا البناء، ويُستخدم أول حرف من الاسم.",
    pickerDenied: "لم يُسمح بالوصول إلى الصور.",
    pickerFailed: "تعذّر فتح الصور.",
    openSettings: "الإعدادات",
    avatarHint: "فتح الإعدادات",
  },
  en: {
    title: "Settings",
    hint: "Appearance, language and profile",
    back: "Back",
    appearanceSection: "Appearance",
    themeModeLabel: "Theme mode",
    modeSystem: "System",
    modeLight: "Light",
    modeDark: "Dark",
    modeSystemHint: "Follows the phone",
    paletteLabel: "Palette",
    paletteDefault: "Chosen",
    palettePreset: "Preset",
    tokensLabel: "Colour values",
    languageSection: "Language",
    languageLabel: "Interface language",
    languageArabic: "العربية",
    languageEnglish: "English",
    languageHint: "Changes the direction of this screen and the header only, not the whole app.",
    profileSection: "Profile",
    nameLabel: "Name",
    namePlaceholder: "Your name",
    photoLabel: "Photo",
    choosePhoto: "Choose photo",
    photoFromGallery: "From gallery",
    photoFromFiles: "From files",
    removePhoto: "Remove photo",
    photoHint: "Without a photo, the first letter of the name shows inside a filled circle.",
    pickerUnavailable: "Photo picking is not available in this build, so the first letter of the name is used.",
    pickerDenied: "Photo access was not allowed.",
    pickerFailed: "Could not open the photos.",
    openSettings: "Settings",
    avatarHint: "Open settings",
  },
};

export function shellStrings(language: ShellLanguage): ShellStrings {
  return strings[language];
}
