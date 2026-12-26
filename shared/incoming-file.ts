/** Files handed to the app from outside ("Open with" in a file manager). */

export type IncomingKind = { kind: "pdf" | "image"; ext: "pdf" | "jpg" | "png"; mimeType: string };

/** What a file is from its first bytes (base64), since a content:// address often has no extension. */
export function sniffIncomingKind(headBase64: string): IncomingKind | null {
  let bytes: number[] = [];
  try {
    const binary = typeof atob === "function" ? atob(headBase64) : Buffer.from(headBase64, "base64").toString("binary");
    bytes = Array.from(binary, (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
  const startsWith = (sig: number[]) => sig.every((value, index) => bytes[index] === value);
  if (startsWith([0x25, 0x50, 0x44, 0x46])) return { kind: "pdf", ext: "pdf", mimeType: "application/pdf" };
  if (startsWith([0x89, 0x50, 0x4e, 0x47])) return { kind: "image", ext: "png", mimeType: "image/png" };
  if (startsWith([0xff, 0xd8, 0xff])) return { kind: "image", ext: "jpg", mimeType: "image/jpeg" };
  return null;
}

/** A readable file name: the address's own name when it has one, else "shared-<time>.<ext>". */
export function incomingFileName(uri: string, ext: string, now = Date.now()): string {
  let last = "";
  try {
    last = decodeURIComponent(uri.split("?")[0].split("/").pop() ?? "");
  } catch {
    last = "";
  }
  const clean = last.split(/[\\/:]/).pop()?.replace(/[*?"<>|]/g, "_").trim() ?? "";
  if (clean && /\.(pdf|jpe?g|png)$/i.test(clean)) return clean;
  return `shared-${now}.${ext}`;
}

/** True for the addresses Android gives an "Open with" launch. */
export function isIncomingFileUri(path: string): boolean {
  return /^(content|file):\/\//i.test(path);
}

type Listener = (uri: string) => void;
let pending: string | null = null;
const listeners = new Set<Listener>();

/** Remembers a file address from a launch; a screen that is already listening gets it at once. */
export function offerIncomingFile(uri: string) {
  if (!listeners.size) {
    pending = uri;
    return;
  }
  listeners.forEach((listener) => listener(uri));
}

/** Listens for files opened from outside; a launch that arrived before the screen was ready is delivered first. */
export function onIncomingFile(listener: Listener): () => void {
  listeners.add(listener);
  if (pending) {
    const uri = pending;
    pending = null;
    listener(uri);
  }
  return () => {
    listeners.delete(listener);
  };
}
