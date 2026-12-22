import { findJpegByteRanges } from "./file-operations";
import { readEmbeddedImages } from "./pdf-embedded-images";
import { bytesToBase64 } from "./pdf-encoding";

export type ExtractedImages = {
  /** Files written, in page order. JPEG images keep their original bytes (.jpg); the others are saved as PNG. */
  uris: string[];
  /** Images in the file that could not be read (JPEG 2000, fax, JBIG2, spot colours). */
  skipped: number;
  /** Watermark-like, repeated or tiny decorative images that were left out. */
  ignored: number;
  /** The PDF is password protected, so its images cannot be read. */
  encrypted: boolean;
};

/** Saves every image embedded in a PDF as its own file. An empty `uris` means the PDF holds none. */
export async function extractEmbeddedImages(options: {
  lib: Record<string, any>;
  pdfBytes: Uint8Array;
  directory: string;
  stamp: number;
  writeBase64: (uri: string, base64: string) => Promise<void>;
  onEach?: () => void;
  /** Leave out watermarks, logos repeated on every page and tiny decorations. */
  onlyPictures?: boolean;
}): Promise<ExtractedImages> {
  const files: { extension: "jpg" | "png"; bytes: Uint8Array }[] = [];
  let skipped = 0;
  let ignored = 0;
  try {
    const read = await readEmbeddedImages(options.lib, options.pdfBytes, { onlyPictures: options.onlyPictures });
    if (read.encrypted) return { uris: [], skipped: 0, ignored: 0, encrypted: true };
    files.push(...read.images);
    skipped = read.skipped;
    ignored = read.ignored;
  } catch {
    // The file's structure could not be read: fall back to finding raw JPEG data by its markers.
    for (const range of findJpegByteRanges(options.pdfBytes)) {
      files.push({ extension: "jpg", bytes: options.pdfBytes.slice(range.start, range.end) });
    }
  }
  const uris: string[] = [];
  for (const [index, file] of files.entries()) {
    options.onEach?.();
    const uri = `${options.directory}PrintPilot-Image-${options.stamp}-${String(index + 1).padStart(2, "0")}.${file.extension}`;
    await options.writeBase64(uri, bytesToBase64(file.bytes));
    uris.push(uri);
  }
  return { uris, skipped, ignored, encrypted: false };
}
