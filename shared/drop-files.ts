/** Files dragged from another app and dropped on this one (floating or split window). */

export type DroppedFile = { uri: string; name: string; mimeType?: string | null; size?: number };
export type DropEvent = { state: "enter" | "exit" | "drop"; files?: DroppedFile[] };

export type DropKind = "pdf" | "image" | "video" | "other";

export function dropKindOf(file: { name?: string; mimeType?: string | null }): DropKind {
  const mime = (file.mimeType ?? "").toLowerCase();
  const name = (file.name ?? "").toLowerCase();
  if (mime === "application/pdf" || name.endsWith(".pdf")) return "pdf";
  if (mime.startsWith("image/") || /\.(jpe?g|png|webp|heic|gif|bmp)$/.test(name)) return "image";
  if (mime.startsWith("video/") || /\.(mp4|mkv|mov|webm|3gp|avi)$/.test(name)) return "video";
  return "other";
}

export type DropPlan = {
  /** What to hand to the tools: PDFs or images, never a mix. */
  files: DroppedFile[];
  kind: "pdf" | "image" | null;
  /** How many dropped files were left out (videos and unsupported types). */
  skipped: number;
  /** True when every dropped file was a video, so the message can say the app has no video tools. */
  onlyVideos: boolean;
};

/** Keeps the dropped files the tools can use: all PDFs, or all images (whichever comes first wins). */
export function planDrop(files: DroppedFile[]): DropPlan {
  const kinds = files.map(dropKindOf);
  const first = kinds.find((kind) => kind === "pdf" || kind === "image") ?? null;
  const kept = first ? files.filter((_, index) => kinds[index] === first) : [];
  return {
    files: kept,
    kind: first,
    skipped: files.length - kept.length,
    onlyVideos: files.length > 0 && kinds.every((kind) => kind === "video"),
  };
}

export type DropRoute = "normal" | "cut" | "reject";

/**
 * Where dropped files go given the in-app engine's size limit. A single PDF above the limit can only be
 * handled by the native engine, which the split tool uses; everything else above the limit is refused.
 */
export function routeDrop(files: { size?: number }[], kind: "pdf" | "image" | null, limit: number): DropRoute {
  const tooLarge = files.some((file) => typeof file.size === "number" && file.size > limit);
  if (!tooLarge) return "normal";
  return kind === "pdf" && files.length === 1 ? "cut" : "reject";
}

type Bridge = { start: () => Promise<boolean>; stop: () => void };

/** Starts listening; returns a function that stops. Does nothing where the native part is missing. */
export async function startFileDrops(onEvent: (event: DropEvent) => void): Promise<() => void> {
  try {
    const { NativeModules, NativeEventEmitter, Platform } = await import("react-native");
    const native = NativeModules.PrintPilotDrop as Bridge | undefined;
    if (Platform.OS !== "android" || !native) return () => undefined;
    const emitter = new NativeEventEmitter(NativeModules.PrintPilotDrop);
    const subscription = emitter.addListener("PrintPilotDrop", (event: DropEvent) => onEvent(event));
    await native.start();
    return () => {
      subscription.remove();
      native.stop();
    };
  } catch {
    return () => undefined;
  }
}
