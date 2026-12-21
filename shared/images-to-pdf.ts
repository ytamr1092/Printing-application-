import { normalizeRotation } from "./workflow-files";

export type ImageSource = { bytes: Uint8Array; rotation?: number };

type ImageKind = "jpeg" | "png";

export function sniffImageKind(bytes: Uint8Array): ImageKind | null {
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpeg";
  if (bytes.length > 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "png";
  return null;
}

/**
 * Clockwise rotation (0/90/180/270) a viewer applies from a JPEG's EXIF Orientation tag. Phone cameras store
 * photos sideways with this tag; PDF viewers ignore it, so it has to be applied when the page is built.
 * Mirrored variants are treated by their rotation only.
 */
export function jpegExifRotation(bytes: Uint8Array): number {
  let offset = 2;
  while (offset + 4 < bytes.length && bytes[offset] === 0xff) {
    const marker = bytes[offset + 1];
    if (marker === 0xda || marker === 0xd9) break;
    const length = (bytes[offset + 2] << 8) | bytes[offset + 3];
    if (marker === 0xe1 && length >= 16 && String.fromCharCode(...bytes.subarray(offset + 4, offset + 8)) === "Exif") {
      const tiff = offset + 10;
      const little = bytes[tiff] === 0x49;
      const u16 = (at: number) => (little ? bytes[at] | (bytes[at + 1] << 8) : (bytes[at] << 8) | bytes[at + 1]);
      const u32 = (at: number) => (little ? (u16(at) | (u16(at + 2) << 16)) >>> 0 : ((u16(at) << 16) | u16(at + 2)) >>> 0);
      const ifd = tiff + u32(tiff + 4);
      if (ifd + 2 > bytes.length) return 0;
      const count = u16(ifd);
      for (let i = 0; i < count; i += 1) {
        const entry = ifd + 2 + i * 12;
        if (entry + 12 > bytes.length) break;
        if (u16(entry) === 0x0112) {
          const orientation = u16(entry + 8);
          return orientation === 3 || orientation === 4 ? 180 : orientation === 6 || orientation === 5 ? 90 : orientation === 8 || orientation === 7 ? 270 : 0;
        }
      }
      return 0;
    }
    offset += 2 + length;
  }
  return 0;
}

export const A4_WIDTH = 595.28;
export const A4_HEIGHT = 841.89;

/**
 * Builds an A4 PDF with one image per page, straight from the image files (no web view, no re-encoding).
 * `fit` "contain" shows the whole image; "fill" covers the page and crops. Returns null when an image is not
 * a JPEG or PNG, so the caller can fall back to another method. `lib` is the loaded pdf-lib module.
 */
export async function buildImagesPdf(
  lib: Record<string, any>,
  images: ImageSource[],
  fit: "contain" | "fill",
  onPage?: (done: number, total: number) => void,
): Promise<Uint8Array | null> {
  if (images.some((image) => !sniffImageKind(image.bytes))) return null;
  const { PDFDocument, pushGraphicsState, popGraphicsState, rectangle, clip, endPath, degrees } = lib;
  const document = await PDFDocument.create();
  for (const [index, source] of images.entries()) {
    const kind = sniffImageKind(source.bytes)!;
    const embedded = kind === "jpeg" ? await document.embedJpg(source.bytes) : await document.embedPng(source.bytes);
    const rotation = normalizeRotation((source.rotation ?? 0) + (kind === "jpeg" ? jpegExifRotation(source.bytes) : 0));
    const sideways = rotation === 90 || rotation === 270;
    const shownWidth = sideways ? embedded.height : embedded.width;
    const shownHeight = sideways ? embedded.width : embedded.height;
    const scale = (fit === "fill" ? Math.max : Math.min)(A4_WIDTH / shownWidth, A4_HEIGHT / shownHeight);
    const boxWidth = shownWidth * scale;
    const boxHeight = shownHeight * scale;
    const boxX = (A4_WIDTH - boxWidth) / 2;
    const boxY = (A4_HEIGHT - boxHeight) / 2;
    const width = embedded.width * scale;
    const height = embedded.height * scale;
    // pdf-lib rotates counter-clockwise about the image's lower-left corner, so the corner is placed per turn.
    const corner = { 0: [boxX, boxY], 90: [boxX, boxY + width], 180: [boxX + width, boxY + height], 270: [boxX + height, boxY] }[rotation as 0 | 90 | 180 | 270];
    const page = document.addPage([A4_WIDTH, A4_HEIGHT]);
    if (fit === "fill") page.pushOperators(pushGraphicsState(), rectangle(0, 0, A4_WIDTH, A4_HEIGHT), clip(), endPath());
    page.drawImage(embedded, { x: corner[0], y: corner[1], width, height, rotate: degrees(-rotation) });
    if (fit === "fill") page.pushOperators(popGraphicsState());
    onPage?.(index + 1, images.length);
  }
  return new Uint8Array(await document.save());
}
