import type { TransferTarget } from "./media-tools";

/** The kinds of file a tool can take or produce. */
export type FileKind = "pdf" | "image";

export type ToolInput = {
  /** File kinds the tool accepts. */
  accepts: readonly FileKind[];
  /** Whether it takes several files at once (otherwise exactly one). */
  multiple: boolean;
};

/**
 * What each in-app tool accepts as input. This is the single place that decides which tools a finished
 * file can be sent to; every "send to another tool" menu is derived from it, in this order.
 */
export const TOOL_INPUTS: Readonly<Record<TransferTarget, ToolInput>> = {
  images: { accepts: ["image"], multiple: true },
  print: { accepts: ["pdf", "image"], multiple: false },
  numbering: { accepts: ["pdf"], multiple: false },
  merge: { accepts: ["pdf"], multiple: true },
  cut: { accepts: ["pdf"], multiple: false },
  pages: { accepts: ["pdf"], multiple: false },
  extract: { accepts: ["pdf"], multiple: false },
  pageimages: { accepts: ["pdf"], multiple: false },
  compress: { accepts: ["pdf"], multiple: false },
};

export type ResultFile = { uri?: string; mimeType?: string };

/** "pdf", "image", or null for anything the tools cannot open. */
export function fileKindOf(file: ResultFile): FileKind | null {
  const mime = (file.mimeType ?? "").toLowerCase();
  const uri = (file.uri ?? "").toLowerCase().split("?")[0];
  if (mime.includes("pdf") || uri.endsWith(".pdf")) return "pdf";
  if (mime.startsWith("image/") || /\.(jpe?g|png)$/.test(uri)) return "image";
  return null;
}

/**
 * The tools that can take these files (all of one kind) as their input, never the producing tool.
 * Files of mixed kinds, or of an unknown kind, are not offered anywhere.
 */
export function toolsAccepting(files: readonly ResultFile[], producedBy = ""): TransferTarget[] {
  if (!files.length) return [];
  const kinds = new Set(files.map(fileKindOf));
  if (kinds.size !== 1) return [];
  const [kind] = [...kinds];
  if (!kind) return [];
  return (Object.keys(TOOL_INPUTS) as TransferTarget[]).filter((tool) => {
    if (tool === producedBy) return false;
    const input = TOOL_INPUTS[tool];
    return input.accepts.includes(kind) && (files.length === 1 || input.multiple);
  });
}
