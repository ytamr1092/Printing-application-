/**
 * What went wrong in a cut, so the screen can say it in plain words instead of one generic message.
 * The native engine reports ENCRYPTED / RANGE_OUT_OF_BOUNDS inside a PDF_EXTRACT_FAILED rejection,
 * expo-file-system reports a full disk, and Hermes reports its string cap on the JavaScript path.
 */
export type CutErrorKind =
  | "cancelled"
  | "encrypted"
  | "range"
  | "open"
  | "no-space"
  | "memory"
  | "too-big"
  | "native-missing"
  | "unknown";

export const CUT_CANCELLED = "CUT_CANCELLED";

/** Thrown by the cut builders when the person cancels; the screen stays quiet about it. */
export class CutCancelled extends Error {
  constructor() {
    super(CUT_CANCELLED);
    this.name = "CutCancelled";
  }
}

const textOf = (error: unknown): string => {
  if (typeof error === "string") return error;
  const parts: string[] = [];
  const code = (error as { code?: unknown } | null)?.code;
  const message = (error as { message?: unknown } | null)?.message;
  if (typeof code === "string") parts.push(code);
  if (typeof message === "string") parts.push(message);
  return parts.join(" ");
};

export function isCutCancelled(error: unknown): boolean {
  if (error instanceof CutCancelled) return true;
  return /cancel/i.test(textOf(error));
}

export function classifyCutError(error: unknown): CutErrorKind {
  const text = textOf(error).toLowerCase();
  if (!text.trim()) return "unknown";
  if (/cancel/.test(text)) return "cancelled";
  if (/encrypt|password|\baes\b/.test(text)) return "encrypted";
  if (/range_out_of_bounds|range out of bounds|page does not exist/.test(text)) return "range";
  if (/pdf_open_failed|pdf open failed|invalid pdf|not a pdf/.test(text)) return "open";
  if (/no space left|enospc|not enough space|disk full|insufficient storage/.test(text)) return "no-space";
  if (/string length exceeds limit/.test(text)) return "too-big";
  if (/out ?of ?memory|outofmemoryerror|\boom\b|allocation failed/.test(text)) return "memory";
  if (/native_unavailable/.test(text)) return "native-missing";
  return "unknown";
}

/** A short technical line (error class and message) so an unexpected failure can be reported precisely. */
export function technicalDetail(error: unknown, max = 160): string {
  const text = textOf(error).replace(/\s+/g, " ").trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}
