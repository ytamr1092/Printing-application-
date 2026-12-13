/** Scan output building, kept free of React state so it can be tested without a device. */
import { ESCL_MIME, esclPageExtension } from "./escl";
import { decodeJpegDc } from "./jpeg-dc";
import { withJpegRotation } from "./jpeg-orientation";
import { base64ToBytes, bytesToBase64 } from "./pdf-encoding";
import { estimateSkew, isBlankPage } from "./scan-analysis";
import { pagesForOutput, scanPageGeometry, type ScanPage } from "./scan-pages";

export type ScanFileIo = {
  readBase64: (uri: string) => Promise<string>;
  writeBase64: (uri: string, base64: string) => Promise<void>;
};

export type ScannedPageInput = { bytes: Uint8Array; mimeType: string };

/** Writes each scanned page to disk and measures blank/skew for JPEG pages. */
export async function storeScannedPages(options: {
  pages: ScannedPageInput[];
  directory: string;
  stamp: number;
  io: ScanFileIo;
  yieldToUi?: () => Promise<void>;
}): Promise<ScanPage[]> {
  const { pages, directory, stamp, io } = options;
  const stored: ScanPage[] = [];
  for (const [index, page] of pages.entries()) {
    const extension = esclPageExtension(page.mimeType);
    const uri = `${directory}PrintPilot-ScanPage-${stamp}-${String(index + 1).padStart(2, "0")}.${extension}`;
    await io.writeBase64(uri, bytesToBase64(page.bytes));
    let blank = false;
    let skew = 0;
    if (extension === "jpg") {
      const gray = decodeJpegDc(page.bytes);
      if (gray) {
        blank = isBlankPage(gray);
        skew = estimateSkew(gray);
      }
      await options.yieldToUi?.();
    }
    stored.push({ id: `${stamp}-${index}`, uri, rotation: 0, blank, skew });
  }
  return stored;
}

export type SavedScan = { uris: string[]; mimeType: string; pageCount: number };

/** Builds the final PDF or image files from the reviewed pages. Throws when no page is left. */
export async function saveReviewedScan(options: {
  pages: ScanPage[];
  dropBlank: boolean;
  format: "pdf" | "jpg" | "png";
  dpi: number;
  deskew: boolean;
  directory: string;
  stamp: number;
  io: ScanFileIo;
  pdfLib: { PDFDocument: any; degrees: (angle: number) => unknown };
}): Promise<SavedScan> {
  const { format, dpi, directory, stamp, io } = options;
  const pages = pagesForOutput(options.pages, options.dropBlank);
  if (!pages.length) throw new Error("No pages to save");
  if (format === "pdf") {
    const { PDFDocument, degrees } = options.pdfLib;
    const output = await PDFDocument.create();
    for (const page of pages) {
      const image = await output.embedJpg(base64ToBytes(await io.readBase64(page.uri)));
      const width = (image.width * 72) / dpi;
      const height = (image.height * 72) / dpi;
      const place = scanPageGeometry(width, height, page.rotation, options.deskew ? page.skew : 0);
      const target = output.addPage([place.pageWidth, place.pageHeight]);
      target.drawImage(image, { x: place.x, y: place.y, width, height, rotate: degrees(place.angle) });
    }
    const uri = `${directory}PrintPilot-Scan-${stamp}.pdf`;
    await io.writeBase64(uri, bytesToBase64(await output.save()));
    return { uris: [uri], mimeType: ESCL_MIME.pdf, pageCount: pages.length };
  }
  const uris: string[] = [];
  for (const [index, page] of pages.entries()) {
    // The extension follows the page the scanner actually produced: a device without PNG returns JPEG.
    const extension = page.uri.toLowerCase().endsWith(".png") ? "png" : "jpg";
    const uri = `${directory}PrintPilot-Scan-${stamp}-${String(index + 1).padStart(2, "0")}.${extension}`;
    const bytes = base64ToBytes(await io.readBase64(page.uri));
    await io.writeBase64(uri, bytesToBase64(extension === "jpg" ? withJpegRotation(bytes, page.rotation) : bytes));
    uris.push(uri);
  }
  return { uris, mimeType: uris[0]?.toLowerCase().endsWith(".png") ? ESCL_MIME.png : ESCL_MIME.jpg, pageCount: pages.length };
}
