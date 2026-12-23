/** Largest PDF the in-app JavaScript engine can open safely (the file is held in memory several times over). */
export const MAX_PDF_BYTES = 60 * 1024 * 1024;

export function isTooLargeForPdfTools(size: number | undefined | null): boolean {
  return typeof size === "number" && size > MAX_PDF_BYTES;
}

export function tooLargeMessage(size: number, isArabic: boolean): string {
  const mb = Math.round(size / (1024 * 1024));
  const limit = Math.round(MAX_PDF_BYTES / (1024 * 1024));
  return isArabic
    ? `حجم الملف ${mb} ميجابايت. الحد الأقصى لهذه الأداة ${limit} ميجابايت، فالملفات الأكبر قد يتوقف التطبيق. للملفات الكبيرة استخدم أداة «قص وتقسيم PDF» ثم تابع على الأجزاء الأصغر.`
    : `This file is ${mb} MB. The limit for this tool is ${limit} MB; larger files could crash the app. For large files use the Split & crop tool first, then continue with the smaller parts.`;
}
