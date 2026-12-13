/** Copies the JPEG or PNG images stored inside a PDF out as separate files. */
import { findJpegByteRanges, findPngByteRanges } from "./file-operations";
import { bytesToBase64 } from "./pdf-encoding";

/** Returns the written file URIs; an empty list means the PDF holds no image of that kind. */
export async function extractEmbeddedImages(options: {
  pdfBytes: Uint8Array;
  format: "jpg" | "png";
  directory: string;
  stamp: number;
  writeBase64: (uri: string, base64: string) => Promise<void>;
  onEach?: () => void;
}): Promise<string[]> {
  const isPng = options.format === "png";
  const ranges = isPng ? findPngByteRanges(options.pdfBytes) : findJpegByteRanges(options.pdfBytes);
  const uris: string[] = [];
  for (const [index, range] of ranges.entries()) {
    options.onEach?.();
    const uri = `${options.directory}PrintPilot-Image-${options.stamp}-${String(index + 1).padStart(2, "0")}.${isPng ? "png" : "jpg"}`;
    await options.writeBase64(uri, bytesToBase64(options.pdfBytes.slice(range.start, range.end)));
    uris.push(uri);
  }
  return uris;
}
