/** Renders whole PDF pages as image files (one file per page). */
import { selectPrintPages } from "./pdf-impose";

export type PagesToImagesResult =
  | { ok: true; uris: string[]; mimeType: "image/png" | "image/jpeg" }
  | { ok: false; reason: "invalid-range"; total: number };

export async function renderPdfPagesToImages(options: {
  lib: { PDFDocument: any };
  pdfBytes: Uint8Array;
  /** Where the PDF lives on disk; the page renderer reads it from there. */
  sourceUri: string;
  /** Page range text such as "1-3, 5"; empty means every page. */
  range: string;
  directory: string;
  stamp: number;
  /** Renders one page (0-based) and returns the file it produced, or null when rendering is unavailable. */
  renderPage: (sourceUri: string, pageIndex: number) => Promise<{ uri: string } | null>;
  copyFile: (from: string, to: string) => Promise<void>;
  onEach?: () => void;
}): Promise<PagesToImagesResult> {
  const document = await options.lib.PDFDocument.load(options.pdfBytes, { ignoreEncryption: true });
  const total: number = document.getPageCount();
  const wanted = selectPrintPages(total, options.range);
  if (!wanted || !wanted.length) return { ok: false, reason: "invalid-range", total };
  const uris: string[] = [];
  let mimeType: "image/png" | "image/jpeg" = "image/png";
  for (const pageIndex of wanted) {
    options.onEach?.();
    const rendered = await options.renderPage(options.sourceUri, pageIndex);
    if (!rendered) throw new Error("PDF page rendering is unavailable");
    const extension = /\.jpe?g$/i.test(rendered.uri) ? "jpg" : "png";
    mimeType = extension === "jpg" ? "image/jpeg" : "image/png";
    const target = `${options.directory}PrintPilot-Page-${options.stamp}-${String(pageIndex + 1).padStart(3, "0")}.${extension}`;
    await options.copyFile(rendered.uri, target);
    uris.push(target);
  }
  return { ok: true, uris, mimeType };
}

/** Longest-side presets for a page image; the page keeps its shape (width x height ratio about 1:1.4). */
export const PAGE_IMAGE_SIZES = {
  standard: { maxWidth: 1400, maxHeight: 1960 },
  high: { maxWidth: 2000, maxHeight: 2800 },
  max: { maxWidth: 3000, maxHeight: 4200 },
} as const;
export type PageImageSize = keyof typeof PAGE_IMAGE_SIZES;

export function pageImageSize(value: string): (typeof PAGE_IMAGE_SIZES)[PageImageSize] {
  return PAGE_IMAGE_SIZES[(value in PAGE_IMAGE_SIZES ? value : "high") as PageImageSize];
}
