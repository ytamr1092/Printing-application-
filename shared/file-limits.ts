/**
 * Limits for the PDF tools.
 *
 * Two engines read PDFs, so there are two limits:
 * - The in-app JavaScript engine (pdf-lib) holds the whole file in memory several times over, and Hermes
 *   caps a single string at 256M characters, so the base64 read fails above roughly 192 MiB. 60 MB stays
 *   well clear of that.
 * - The native engine (PDFBox) streams the file through temporary files, so it takes much larger documents.
 */
export const MAX_PDF_BYTES = 60 * 1024 * 1024;

/** Largest PDF the native engine accepts. Above this the document is split on a computer first. */
export const MAX_NATIVE_PDF_BYTES = 1024 * 1024 * 1024;

/** A split may not write more files than this; every file is a separate result to find, share and print. */
export const MAX_SPLIT_FILES = 50;

/** "One file per page" is only offered up to this many pages. */
export const ONE_FILE_PER_PAGE_MAX_PAGES = 200;

const MB = 1024 * 1024;

const mb = (bytes: number) => Math.round(bytes / MB);

export function isTooLargeForPdfTools(size: number | undefined | null): boolean {
  return typeof size === "number" && size > MAX_PDF_BYTES;
}

export function isTooLargeForNativePath(size: number | undefined | null): boolean {
  return typeof size === "number" && size > MAX_NATIVE_PDF_BYTES;
}

export function tooLargeMessage(size: number, isArabic: boolean): string {
  const limit = mb(MAX_PDF_BYTES);
  return isArabic
    ? `حجم الملف ${mb(size)} ميجابايت. الحد الأقصى لهذه الأداة ${limit} ميجابايت، فالملفات الأكبر قد يتوقف التطبيق. للملفات الكبيرة استخدم أداة «قص وتقسيم PDF» ثم تابع على الأجزاء الأصغر.`
    : `This file is ${mb(size)} MB. The limit for this tool is ${limit} MB; larger files could crash the app. For large files use the Split & crop tool first, then continue with the smaller parts.`;
}

/** The file is above even the native engine's ceiling. */
export function nativeTooLargeMessage(size: number, isArabic: boolean): string {
  const limit = mb(MAX_NATIVE_PDF_BYTES);
  return isArabic
    ? `حجم الملف ${mb(size)} ميجابايت، والحد الأقصى في التطبيق ${limit} ميجابايت. قسّم الملف على جهاز الكمبيوتر أولًا ثم افتح الأجزاء هنا.`
    : `This file is ${mb(size)} MB and the app's ceiling is ${limit} MB. Split it on a computer first, then open the parts here.`;
}

/** The file needs the native engine, but this installed build does not have it. */
export function updateAppMessage(isArabic: boolean): string {
  const limit = mb(MAX_PDF_BYTES);
  return isArabic
    ? `هذا الملف أكبر من أن يفتحه المحرك المدمج في التطبيق (حده ${limit} ميجابايت)، والمسار السريع للملفات الكبيرة غير موجود في النسخة المثبتة على الجهاز. حدّث التطبيق ثم أعد المحاولة.`
    : `This file is larger than the app's built-in engine can open (its limit is ${limit} MB), and the fast path for large files is not in the build installed on this device. Update the app, then try again.`;
}

/** The size could not be read, so neither engine can be ruled out safely. */
export function sizeUnknownMessage(isArabic: boolean): string {
  return isArabic
    ? "تعذر قراءة حجم الملف، فلا يمكن التأكد من أنه يناسب المحرك المدمج. اختر الملف مرة أخرى من تطبيق «الملفات»، أو حدّث التطبيق ثم أعد المحاولة."
    : "The file's size could not be read, so it cannot be checked against the built-in engine. Choose the file again from Files, or update the app and try again.";
}

/** The outputs a split would write: more files than the app keeps track of comfortably. */
export function splitFileProblem(count: number, isArabic: boolean): string | null {
  if (!(count > MAX_SPLIT_FILES)) return null;
  return isArabic
    ? `هذا التقسيم ينتج ${count} ملفًا، والحد الأقصى ${MAX_SPLIT_FILES} ملفًا. اجمع الصفحات في نطاقات أقل ثم أعد المحاولة.`
    : `This split would write ${count} files; the limit is ${MAX_SPLIT_FILES}. Use fewer ranges and try again.`;
}

export function oneFilePerPageAllowed(pages: number): boolean {
  return Number.isFinite(pages) && pages > 0 && pages <= ONE_FILE_PER_PAGE_MAX_PAGES;
}

/** Space the outputs will roughly take: the copied pages, plus a little overhead per file. */
export function estimatedOutputBytes(sourceBytes: number, outputFiles: number, nativePath = false): number {
  const source = Number.isFinite(sourceBytes) && sourceBytes > 0 ? sourceBytes : 0;
  const files = Math.max(1, Math.round(outputFiles) || 1);
  // The native engine also writes a temporary copy of the source while it streams.
  const factor = nativePath ? 2.2 : 1.1;
  return Math.ceil(source * factor) + files * MB;
}

/** A shortfall message, or null when there is enough room (or the free space is unknown). */
export function freeSpaceProblem(freeBytes: number, neededBytes: number, isArabic: boolean): string | null {
  if (!(freeBytes > 0) || !(neededBytes > 0)) return null;
  if (freeBytes >= neededBytes) return null;
  return isArabic
    ? `المساحة المتاحة ${mb(freeBytes)} ميجابايت، ويحتاج هذا القص نحو ${mb(neededBytes)} ميجابايت. افرغ مساحة على الجهاز ثم أعد المحاولة.`
    : `Only ${mb(freeBytes)} MB is free and this cut needs about ${mb(neededBytes)} MB. Free some space on the device and try again.`;
}

export type FileStat = { exists: boolean; isDirectory?: boolean; size?: number } | null;

/**
 * The size to trust: the picker's number when it has one, otherwise the real size on disk.
 * Files that reach a tool from another tool's result often arrive without a size, and a missing size
 * must never be read as "small enough".
 */
export async function resolveFileSize(
  known: number | undefined | null,
  stat: () => Promise<FileStat>,
): Promise<number | null> {
  if (typeof known === "number" && Number.isFinite(known) && known > 0) return known;
  try {
    const info = await stat();
    if (info?.exists && !info.isDirectory && typeof info.size === "number" && info.size > 0) return info.size;
  } catch {
    // Unreadable stat is the same as an unknown size.
  }
  return null;
}

/** Which engine may open this PDF, and what to tell the person when neither can. */
export type PdfSizeVerdict = "js" | "native" | "native-missing" | "too-large" | "unknown";

export function pdfSizeVerdict(size: number | null, nativeAvailable: boolean): PdfSizeVerdict {
  if (size === null || !Number.isFinite(size) || size <= 0) return nativeAvailable ? "native" : "unknown";
  if (size > MAX_NATIVE_PDF_BYTES) return "too-large";
  if (size > MAX_PDF_BYTES) return nativeAvailable ? "native" : "native-missing";
  return "js";
}
