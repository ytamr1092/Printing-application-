import { openPdfImages } from "./pdf-embedded-images";
import type { CompressLevel } from "./media-tools";

/** JPEG quality (1-100) and the longest side (pixels) an image is shrunk to when it is larger. */
export const OPTIMIZE_PRESETS: Record<CompressLevel, { quality: number; maxSide: number }> = {
  light: { quality: 85, maxSide: 3200 },
  medium: { quality: 72, maxSide: 2200 },
  strong: { quality: 55, maxSide: 1500 },
};

/** Images below this stream size are left alone: there is little to gain and re-encoding can only hurt. */
export const MIN_IMAGE_BYTES = 30_000;
/** A re-encoded image replaces the original only when it is at least this much smaller. */
export const REQUIRED_SAVING = 0.9;

export type OptimizeBridge = {
  convertImage(uri: string, format: "jpeg" | "png", quality: number, maxSide: number): Promise<{ uri: string; width: number; height: number; bytes: number }>;
};

export type OptimizeIo = {
  /** Writes a temporary image file and returns its URI. */
  writeTemp(bytes: Uint8Array, extension: string): Promise<string>;
  /** Reads a file the bridge produced and deletes it. */
  readBytes(uri: string): Promise<Uint8Array>;
  remove(uri: string): Promise<void>;
};

export type OptimizeResult = {
  bytes: Uint8Array;
  imagesTotal: number;
  imagesReduced: number;
};

/** Number of colour components in a JPEG (4 means CMYK), or 0 when unknown. */
export function jpegComponents(bytes: Uint8Array): number {
  let offset = 2;
  while (offset + 9 < bytes.length && bytes[offset] === 0xff) {
    const marker = bytes[offset + 1];
    const length = (bytes[offset + 2] << 8) | bytes[offset + 3];
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) return bytes[offset + 9];
    offset += 2 + length;
  }
  return 0;
}

/**
 * Makes a PDF smaller without turning it into pictures: large images are re-encoded as smaller JPEGs
 * (only when that really saves space), then the file is rewritten with compact object streams.
 * Text, vectors, links and forms stay as they are. Throws "ENCRYPTED" for password-protected files.
 */
export async function optimizePdf(options: {
  lib: Record<string, any>;
  bridge: OptimizeBridge;
  io: OptimizeIo;
  pdfBytes: Uint8Array;
  level: CompressLevel;
  /** Images with a smaller stream are skipped (default {@link MIN_IMAGE_BYTES}). */
  minImageBytes?: number;
  onProgress?: (done: number, total: number) => void;
  isCancelled?: () => boolean;
}): Promise<OptimizeResult> {
  const { lib, bridge, io, level, onProgress, isCancelled } = options;
  const { PDFName, PDFNumber } = lib;
  const preset = OPTIMIZE_PRESETS[level];
  const opened = await openPdfImages(lib, options.pdfBytes);
  if (opened.encrypted) throw new Error("ENCRYPTED");

  let reduced = 0;
  for (const [index, { object: stream }] of opened.entries.entries()) {
    if (isCancelled?.()) throw new Error("Cancelled");
    onProgress?.(index, opened.entries.length);
    const originalSize: number = stream.contents.length;
    if (originalSize < (options.minImageBytes ?? MIN_IMAGE_BYTES) || stream.dict.get(PDFName.of("Decode"))) continue;
    let source;
    try {
      source = opened.convert(stream, false);
    } catch {
      source = null;
    }
    if (!source || (source.extension === "jpg" && jpegComponents(source.bytes) === 4)) continue;

    const temp = await io.writeTemp(source.bytes, source.extension);
    let converted;
    try {
      converted = await bridge.convertImage(temp, "jpeg", preset.quality, preset.maxSide);
    } catch {
      continue;
    } finally {
      await io.remove(temp).catch(() => undefined);
    }
    // The native converter applies EXIF rotation; an image whose shape changed would be drawn wrongly.
    const sameShape = Math.abs(converted.width * source.height - converted.height * source.width) <= Math.max(converted.width, converted.height) * 2;
    const bytes = await io.readBytes(converted.uri);
    if (!sameShape || bytes.length > originalSize * REQUIRED_SAVING) continue;

    stream.contents = bytes;
    stream.dict.set(PDFName.of("Filter"), PDFName.of("DCTDecode"));
    stream.dict.delete(PDFName.of("DecodeParms"));
    stream.dict.set(PDFName.of("Width"), PDFNumber.of(converted.width));
    stream.dict.set(PDFName.of("Height"), PDFNumber.of(converted.height));
    stream.dict.set(PDFName.of("ColorSpace"), PDFName.of("DeviceRGB"));
    stream.dict.set(PDFName.of("BitsPerComponent"), PDFNumber.of(8));
    reduced += 1;
  }
  onProgress?.(opened.entries.length, opened.entries.length);
  const bytes: Uint8Array = await opened.document.save({ useObjectStreams: true });
  return { bytes, imagesTotal: opened.entries.length, imagesReduced: reduced };
}
