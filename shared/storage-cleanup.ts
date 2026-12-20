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
