/**
 * Housekeeping for the files the app writes into its own folder. Pure logic: the caller
 * lists the folder and deletes the files this returns, after asking the user.
 *
 * Only finished outputs are ever offered for deletion. Backups (.json) and anything that
 * does not look like an app output are never selected.
 */

export type StoredFile = { name: string; size: number };

export const DEFAULT_CLEAN_AFTER_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

/** `PrintPilot-<Kind>-<13-digit time stamp>[-<n>].<pdf|png|jpg|jpeg|txt>` */
const OUTPUT_NAME = /^PrintPilot-[A-Za-z][A-Za-z-]*-(\d{13})(?:-\d+)?\.(?:pdf|png|jpe?g|txt)$/;

export function isCleanableOutput(name: string): boolean {
  return OUTPUT_NAME.test(name);
}

/** The creation time encoded in the file name, or null when the name has none. */
export function outputStamp(name: string): number | null {
  const match = OUTPUT_NAME.exec(name);
  return match ? Number(match[1]) : null;
}

export function summarizeOutputs(files: readonly StoredFile[]): { count: number; bytes: number } {
  let count = 0;
  let bytes = 0;
  for (const file of files) {
    if (!isCleanableOutput(file.name)) continue;
    count += 1;
    bytes += Math.max(0, file.size);
  }
  return { count, bytes };
}

/** Output files created more than `days` days before `nowMs`. */
export function selectOldOutputs(files: readonly StoredFile[], nowMs: number, days = DEFAULT_CLEAN_AFTER_DAYS): StoredFile[] {
  const cutoff = nowMs - days * DAY_MS;
  return files.filter((file) => {
    const stamp = outputStamp(file.name);
    return stamp !== null && stamp < cutoff;
  });
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

const KIND_LABELS: Record<string, [string, string]> = {
  Merged: ["دمج PDF", "Merged PDF"],
  Images: ["صور إلى PDF", "Images to PDF"],
  Numbered: ["ترقيم الصفحات", "Numbered pages"],
  Extract: ["استخراج الصور", "Extracted images"],
  Pages: ["ترتيب الصفحات", "Reordered pages"],
  "ID-Card": ["بطاقة الهوية", "ID card"],
  diagnosis: ["تقرير التشخيص", "Diagnosis report"],
};

export function outputMimeType(name: string): string {
  const ext = name.split(".").pop()?.toLowerCase();
  if (ext === "pdf") return "application/pdf";
  if (ext === "png") return "image/png";
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  if (ext === "txt") return "text/plain";
  return "application/octet-stream";
}

/** Newest-first list of the app's output files, capped at `limit`. */
export function recentOutputs(files: readonly StoredFile[], limit = 8): StoredFile[] {
  return files
    .filter((file) => isCleanableOutput(file.name))
    .sort((a, b) => (outputStamp(b.name) ?? 0) - (outputStamp(a.name) ?? 0))
    .slice(0, limit);
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

/** A short readable title and "date · size" line for an output file. */
export function describeOutput(file: StoredFile, isArabic: boolean): { title: string; detail: string } {
  const kind = /^PrintPilot-([A-Za-z][A-Za-z-]*)-\d{13}/.exec(file.name)?.[1] ?? "";
  const label = KIND_LABELS[kind];
  const title = label ? label[isArabic ? 0 : 1] : file.name;
  const stamp = outputStamp(file.name);
  const when = stamp === null ? "" : new Date(stamp);
  const date =
    when === ""
      ? ""
      : `${when.getFullYear()}-${pad(when.getMonth() + 1)}-${pad(when.getDate())} ${pad(when.getHours())}:${pad(when.getMinutes())}`;
  return { title, detail: [date, formatBytes(file.size)].filter(Boolean).join(" · ") };
}

/** Temporary files the app itself leaves in the cache folder (print copies, ID scans). */
const CACHE_TEMP_NAME = /^PrintPilot-(?:IDScan|Print|Preview)-/;
/** Cache sub-folders that the file and image pickers copy chosen files into. */
export const PICKER_CACHE_FOLDERS = ["DocumentPicker", "ImagePicker"] as const;
export const TEMP_MAX_AGE_DAYS = 2;

export function isAppCacheTemp(name: string): boolean {
  return CACHE_TEMP_NAME.test(name);
}

export type TempEntry = { uri: string; modifiedMs: number | null };

/** Entries last changed more than `days` days ago. Entries with an unknown time are kept. */
export function staleTempEntries(entries: readonly TempEntry[], nowMs: number, days = TEMP_MAX_AGE_DAYS): TempEntry[] {
  const cutoff = nowMs - days * DAY_MS;
  return entries.filter((entry) => entry.modifiedMs !== null && entry.modifiedMs < cutoff);
}
