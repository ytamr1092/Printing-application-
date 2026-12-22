/** Image conversion, PDF compression and PDF to Word/PowerPoint (page images). The Android module renders/re-encodes; pdf-lib assembles PDFs. */

export type MediaToolsBridge = {
  convertImage(
    uri: string,
    format: "jpeg" | "png",
    quality: number,
    maxSide: number,
  ): Promise<{ uri: string; width: number; height: number; bytes: number }>;
  pdfPageCount(uri: string): Promise<number>;
  renderPdfPage(
    uri: string,
    pageIndex: number,
    maxSide: number,
    quality: number,
  ): Promise<{
    uri: string;
    width: number;
    height: number;
    pointsWidth: number;
    pointsHeight: number;
    bytes: number;
  }>;
};

export type CompressLevel = "light" | "medium" | "strong";

/** JPEG quality (1-100) and longest-side pixels used to re-render each page. */
export const COMPRESS_PRESETS: Record<CompressLevel, { quality: number; maxSide: number }> = {
  light: { quality: 85, maxSide: 2800 },
  medium: { quality: 70, maxSide: 2000 },
  strong: { quality: 50, maxSide: 1400 },
};

export type ImageOutputFormat = "jpeg" | "png";
export type ImageSizeLimit = 0 | 3000 | 2000 | 1200;
export const IMAGE_SIZE_LIMITS: ImageSizeLimit[] = [0, 3000, 2000, 1200];

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "—";
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/** Share of the original size that was saved, 0-100 (negative when the result is larger). */
export function savedPercent(before: number, after: number): number {
  if (!(before > 0)) return 0;
  return Math.round(((before - after) / before) * 100);
}

/** A compressed copy only helps when it is clearly smaller. */
export function worthKeeping(before: number, after: number): boolean {
  return before > 0 && after > 0 && after < before * 0.97;
}

export function convertedFileName(name: string, format: ImageOutputFormat): string {
  const base = name.replace(/\.[^./\\]+$/, "") || "image";
  return `${base}.${format === "jpeg" ? "jpg" : "png"}`;
}

export type CompressIo = {
  readBytes(uri: string): Promise<Uint8Array>;
  /** Persists the finished PDF and returns its URI. */
  writeBytes(name: string, bytes: Uint8Array): Promise<string>;
};

export type CompressResult = {
  uri: string;
  pages: number;
  bytes: number;
};

export async function compressPdf(options: {
  bridge: MediaToolsBridge;
  pdfLib: { PDFDocument: any };
  io: CompressIo;
  uri: string;
  level: CompressLevel;
  outputName: string;
  onProgress?: (done: number, total: number) => void;
  isCancelled?: () => boolean;
}): Promise<CompressResult> {
  const { bridge, pdfLib, io, uri, level, outputName, onProgress, isCancelled } = options;
  const preset = COMPRESS_PRESETS[level];
  const total = await bridge.pdfPageCount(uri);
  if (!(total > 0)) throw new Error("This PDF has no pages");
  const output = await pdfLib.PDFDocument.create();
  for (let index = 0; index < total; index++) {
    if (isCancelled?.()) throw new Error("Cancelled");
    onProgress?.(index, total);
    const rendered = await bridge.renderPdfPage(uri, index, preset.maxSide, preset.quality);
    const jpeg = await output.embedJpg(await io.readBytes(rendered.uri));
    const page = output.addPage([rendered.pointsWidth, rendered.pointsHeight]);
    page.drawImage(jpeg, { x: 0, y: 0, width: rendered.pointsWidth, height: rendered.pointsHeight });
  }
  onProgress?.(total, total);
  const bytes: Uint8Array = await output.save();
  return { uri: await io.writeBytes(outputName, bytes), pages: total, bytes: bytes.length };
}

export async function getMediaToolsBridge(): Promise<MediaToolsBridge | null> {
  const { NativeModules, Platform } = await import("react-native");
  if (Platform.OS !== "android") return null;
  return (NativeModules.PrintPilotMediaTools as MediaToolsBridge | undefined) ?? null;
}

export type TransferTarget = "print" | "numbering" | "merge" | "images" | "cut" | "pages" | "extract" | "pageimages";

/** Which in-app tools can take a finished result as their input. */
export function transferTargets(tool: string, fileCount: number): TransferTarget[] {
  if (fileCount < 1) return [];
  if (tool !== "convert" && tool !== "compress") return [];
  if (tool === "compress") return ["print", "numbering", "merge", "cut", "pages", "extract", "pageimages"];
  return fileCount === 1 ? ["images", "print"] : ["images"];
}

export const TRANSFER_LABELS: Record<TransferTarget, [string, string]> = {
  print: ["طباعة", "Print"],
  numbering: ["ترقيم الصفحات", "Page numbers"],
  merge: ["دمج مع ملفات", "Merge with files"],
  images: ["صور إلى PDF", "Images to PDF"],
  cut: ["قص PDF", "Split PDF"],
  pages: ["ترتيب الصفحات", "Reorder pages"],
  extract: ["استخراج الصور المدمجة", "Extract embedded images"],
  pageimages: ["صفحات PDF كصور", "PDF pages to images"],
};

/** Tools that can take a finished workflow result as input (never the tool that produced it). */
export function workflowTransferTargets(
  kind: string,
  result: { uri?: string; uris?: string[]; mimeType?: string } | null | undefined,
): TransferTarget[] {
  if (!result) return [];
  const uris = result.uris?.filter(Boolean) ?? [];
  if (uris.length === 0 && result.uri) uris.push(result.uri);
  if (uris.length === 0) return [];
  const mime = result.mimeType ?? "";
  const isPdf = mime.includes("pdf") || uris[0].toLowerCase().endsWith(".pdf");
  const isImage = mime.startsWith("image/") || /\.(jpe?g|png)$/i.test(uris[0]);
  let targets: TransferTarget[] = [];
  if (isPdf && uris.length === 1) targets = ["print", "numbering", "merge", "cut", "pages", "extract", "pageimages"];
  else if (isImage) targets = uris.length === 1 ? ["images", "print"] : ["images"];
  return targets.filter((target) => target !== kind);
}

export type OfficeKind = "docx" | "pptx";

export const OFFICE_MIME: Record<OfficeKind, string> = {
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};

/** Longest page side in pixels for the page images placed in Word/PowerPoint. */
export const OFFICE_QUALITY: Record<"normal" | "high", { quality: number; maxSide: number }> = {
  normal: { quality: 80, maxSide: 1600 },
  high: { quality: 88, maxSide: 2400 },
};

/** Renders each page natively and places it as a full-page picture in a .docx or .pptx. */
export async function pdfToOffice(options: {
  bridge: MediaToolsBridge;
  io: CompressIo;
  uri: string;
  kind: OfficeKind;
  quality: "normal" | "high";
  outputName: string;
  onProgress?: (done: number, total: number) => void;
  isCancelled?: () => boolean;
}): Promise<CompressResult> {
  const { bridge, io, uri, kind, quality, outputName, onProgress, isCancelled } = options;
  const { buildDocxFromImages, buildPptxFromImages } = await import("./office-files");
  const preset = OFFICE_QUALITY[quality];
  const total = await bridge.pdfPageCount(uri);
  if (!(total > 0)) throw new Error("This PDF has no pages");
  const pages = [];
  for (let index = 0; index < total; index++) {
    if (isCancelled?.()) throw new Error("Cancelled");
    onProgress?.(index, total);
    const rendered = await bridge.renderPdfPage(uri, index, preset.maxSide, preset.quality);
    pages.push({
      jpeg: await io.readBytes(rendered.uri),
      pxWidth: rendered.width,
      pxHeight: rendered.height,
      ptWidth: rendered.pointsWidth,
      ptHeight: rendered.pointsHeight,
    });
  }
  onProgress?.(total, total);
  const bytes = kind === "docx" ? buildDocxFromImages(pages) : buildPptxFromImages(pages);
  return { uri: await io.writeBytes(outputName, bytes), pages: total, bytes: bytes.length };
}
