import { buildPng, encodePng, encodeScanlines } from "./png-encode";
import {
  addAlpha,
  componentCount,
  paletteToRgb,
  toPixels,
  undoPredictor,
  type ImageColorSpace,
} from "./pdf-image-pixels";
import { adler32, inflateZlib } from "./zlib-lite";

/** One image found inside a PDF, ready to save. JPEG images keep their original bytes; the rest become PNG. */
export type EmbeddedImage = {
  width: number;
  height: number;
  extension: "jpg" | "png";
  bytes: Uint8Array;
  /** Set (with empty `bytes`) when the image is a faint, mostly transparent overlay such as a watermark. */
  faint?: true;
};

export type EmbeddedImagesResult = {
  images: EmbeddedImage[];
  /** Watermark-like or decorative images left out when `onlyPictures` is on. */
  ignored: number;
  /** Images present in the file that this reader cannot decode (JPEG 2000, fax, JBIG2, spot colours...). */
  skipped: number;
  encrypted: boolean;
};

const MAX_PIXELS = 60_000_000;
const MAX_DEPTH = 5;
/** Largest inflated image stream we accept; a tiny stream that expands past this is a decompression bomb. */
const MAX_INFLATED_BYTES = 300_000_000;

type Lib = Record<string, any>;

export type PdfImageEntry = { ref: any; object: any; /** How many pages show this image. */ pages: number };

export type OpenedPdfImages = {
  document: any;
  encrypted: boolean;
  /** The PDF's image objects in page order (masks excluded). */
  entries: PdfImageEntry[];
  pageCount: number;
  /** Decodes one image object; `withMask` false leaves soft masks out (the image's own pixels only). */
  convert: (object: any, withMask?: boolean, flagFaint?: boolean) => EmbeddedImage | null;
};

/**
 * Reads the real image objects of a PDF (not the page rendering): in page order, one entry per image,
 * masks folded into transparency. `lib` is the loaded pdf-lib module.
 */
export async function readEmbeddedImages(lib: Lib, pdfBytes: Uint8Array, options: { onlyPictures?: boolean } = {}): Promise<EmbeddedImagesResult> {
  const opened = await openPdfImages(lib, pdfBytes);
  if (opened.encrypted) return { images: [], ignored: 0, skipped: 0, encrypted: true };
  const images: EmbeddedImage[] = [];
  let skipped = 0;
  let ignored = 0;
  for (const { object, pages } of opened.entries) {
    // A picture that repeats on most pages is a logo, letterhead or watermark, not content.
    if (options.onlyPictures && opened.pageCount >= 3 && pages / opened.pageCount >= 0.6) {
      ignored += 1;
      continue;
    }
    const found = (() => {
      try {
        return opened.convert(object, true, options.onlyPictures);
      } catch {
        return null;
      }
    })();
    if (!found) skipped += 1;
    else if (found.faint || (options.onlyPictures && (Math.min(found.width, found.height) < 40 || found.width * found.height < 5000))) ignored += 1;
    else if (found.width * found.height > 4) images.push(found);
  }
  return { images, ignored, skipped, encrypted: false };
}

/** Opens a PDF and lists its image objects so they can be read (or edited in place through `document`). */
export async function openPdfImages(lib: Lib, pdfBytes: Uint8Array): Promise<OpenedPdfImages> {
  const { PDFDocument, PDFName, PDFDict, PDFArray, PDFNumber, PDFRef, PDFRawStream, PDFBool } = lib;
  const document = await PDFDocument.load(pdfBytes, { ignoreEncryption: true, updateMetadata: false });
  if (document.isEncrypted) return { document, encrypted: true, entries: [], pageCount: 0, convert: () => null };
  const context = document.context;

  const resolve = (value: any) => (value instanceof PDFRef ? context.lookup(value) : value);
  const entry = (holder: any, key: string) => {
    const dict = holder instanceof PDFRawStream ? holder.dict : holder;
    return dict instanceof PDFDict ? resolve(dict.get(PDFName.of(key))) : undefined;
  };
  const nameOf = (value: any): string | undefined => (value instanceof PDFName ? String(value.asString()).replace(/^\//, "") : undefined);
  const numberOf = (value: any): number | undefined => (value instanceof PDFNumber ? value.asNumber() : undefined);
  const isImage = (object: any) => object instanceof PDFRawStream && nameOf(entry(object, "Subtype")) === "Image";

  /** Applies the stream's filters; "dct" means the (remaining) data is a JPEG file, null means unsupported. */
  const decodeStream = (stream: any): { bytes: Uint8Array; dct?: true } | null => {
    let filters = resolve(stream.dict.get(PDFName.of("Filter")));
    let parms = resolve(stream.dict.get(PDFName.of("DecodeParms")) ?? stream.dict.get(PDFName.of("DP")));
    const names: string[] = [];
    const params: any[] = [];
    if (filters instanceof PDFName) {
      names.push(nameOf(filters)!);
      params.push(parms instanceof PDFDict ? parms : undefined);
    } else if (filters instanceof PDFArray) {
      for (let i = 0; i < filters.size(); i += 1) {
        names.push(nameOf(filters.lookup(i)) ?? "");
        const item = parms instanceof PDFArray ? resolve(parms.get(i)) : undefined;
        params.push(item instanceof PDFDict ? item : undefined);
      }
    }
    let bytes: Uint8Array = stream.contents;
    for (let i = 0; i < names.length; i += 1) {
      const filter = names[i];
      if (filter === "DCTDecode" || filter === "DCT") return i === names.length - 1 ? { bytes, dct: true } : null;
      if (filter === "FlateDecode" || filter === "Fl") {
        bytes = inflateZlib(bytes, 0, MAX_INFLATED_BYTES);
        const p = params[i];
        const predictor = numberOf(entry(p, "Predictor")) ?? 1;
        if (predictor > 1) {
          const undone = undoPredictor(bytes, {
            predictor,
            colors: numberOf(entry(p, "Colors")) ?? 1,
            bitsPerComponent: numberOf(entry(p, "BitsPerComponent")) ?? 8,
            columns: numberOf(entry(p, "Columns")) ?? 1,
          });
          if (!undone) return null;
          bytes = undone;
        }
      } else if (filter === "ASCIIHexDecode" || filter === "AHx") {
        const text = Array.from(bytes, (byte) => String.fromCharCode(byte)).join("").replace(/>.*$/s, "").replace(/[^0-9a-fA-F]/g, "");
        const out = new Uint8Array(Math.ceil(text.length / 2));
        for (let k = 0; k < out.length; k += 1) out[k] = parseInt(text.slice(k * 2, k * 2 + 2).padEnd(2, "0"), 16);
        bytes = out;
      } else {
        return null;
      }
    }
    return { bytes };
  };

  const paletteBytes = (value: any): Uint8Array | null => {
    const object = resolve(value);
    if (object instanceof PDFRawStream) return decodeStream(object)?.bytes ?? null;
    if (object && typeof object.asBytes === "function") return object.asBytes();
    return null;
  };

  const parseSpace = (value: any, depth = 0): ImageColorSpace | null => {
    const space = resolve(value);
    const simple = (name: string | undefined): ImageColorSpace | null => {
      switch (name) {
        case "DeviceGray": case "G": case "CalGray": return { kind: "gray" };
        case "DeviceRGB": case "RGB": case "CalRGB": return { kind: "rgb" };
        case "DeviceCMYK": case "CMYK": return { kind: "cmyk" };
        default: return null;
      }
    };
    if (space instanceof PDFName) return simple(nameOf(space));
    if (!(space instanceof PDFArray) || depth > 2) return null;
    const family = nameOf(space.lookup(0));
    if (family === "ICCBased") {
      const profile = space.lookup(1);
      const n = numberOf(entry(profile, "N"));
      return n === 1 ? { kind: "gray" } : n === 3 ? { kind: "rgb" } : n === 4 ? { kind: "cmyk" } : null;
    }
    if (family === "Indexed" || family === "I") {
      const base = parseSpace(space.get(1), depth + 1);
      const table = paletteBytes(space.get(3));
      if (!base || base.kind === "indexed" || !table) return null;
      return { kind: "indexed", base: base.kind, palette: table };
    }
    return simple(family);
  };

  type Described = { width: number; height: number; bpc: number; stencil: boolean; space: ImageColorSpace | null; invert: boolean };
  const describe = (stream: any): Described | null => {
    const width = numberOf(entry(stream, "Width") ?? entry(stream, "W"));
    const height = numberOf(entry(stream, "Height") ?? entry(stream, "H"));
    if (!width || !height || width * height > MAX_PIXELS) return null;
    const stencilValue = entry(stream, "ImageMask") ?? entry(stream, "IM");
    const stencil = stencilValue instanceof PDFBool && stencilValue.asBoolean();
    const bpc = stencil ? 1 : numberOf(entry(stream, "BitsPerComponent") ?? entry(stream, "BPC")) ?? 8;
    const decode = entry(stream, "Decode") ?? entry(stream, "D");
    let invert = false;
    if (decode instanceof PDFArray && decode.size() >= 2) {
      const first = numberOf(resolve(decode.get(0)));
      const second = numberOf(resolve(decode.get(1)));
      invert = first !== undefined && second !== undefined && first > second;
    }
    const space = stencil ? ({ kind: "gray" } as ImageColorSpace) : parseSpace(entry(stream, "ColorSpace") ?? entry(stream, "CS"));
    return { width, height, bpc, stencil, space, invert };
  };

  /** Grayscale 8-bit alpha from a soft mask (or stencil mask) stream. */
  const maskAlpha = (mask: any): { pixels: Uint8Array; width: number; height: number } | null => {
    const info = describe(mask);
    if (!info) return null;
    const decoded = decodeStream(mask);
    if (!decoded || decoded.dct) return null;
    const stencil = info.stencil;
    const result = toPixels({
      data: decoded.bytes,
      width: info.width,
      height: info.height,
      bitsPerComponent: info.bpc,
      space: { kind: "gray" },
      invert: stencil ? !info.invert : info.invert,
    });
    return { pixels: result.pixels, width: info.width, height: info.height };
  };

  /**
   * Fast path: a Flate image whose rows already use PNG predictors (10-15, what most PDF producers write)
   * is stored in the PDF as a PNG's IDAT data. It is wrapped as it is, with no re-compression, which is
   * how a large image is saved in a fraction of a second.
   */
  const directPng = (stream: any, info: Described): EmbeddedImage | null => {
    const { space, bpc, width, height } = info;
    if (info.stencil || info.invert || !space || space.kind === "cmyk" || (space.kind === "indexed" && space.base === "cmyk")) return null;
    if (stream.dict.get(PDFName.of("SMask")) || stream.dict.get(PDFName.of("Mask"))) return null;
    const filter = resolve(stream.dict.get(PDFName.of("Filter")));
    const parms = resolve(stream.dict.get(PDFName.of("DecodeParms")) ?? stream.dict.get(PDFName.of("DP")));
    if (!(filter instanceof PDFName) || !["FlateDecode", "Fl"].includes(nameOf(filter) ?? "") || !(parms instanceof PDFDict)) return null;
    const comps = space.kind === "indexed" ? 1 : componentCount(space.kind);
    if ((numberOf(entry(parms, "Predictor")) ?? 1) < 10) return null;
    if ((numberOf(entry(parms, "Colors")) ?? 1) !== comps || (numberOf(entry(parms, "BitsPerComponent")) ?? 8) !== bpc || (numberOf(entry(parms, "Columns")) ?? 1) !== width) return null;
    const colorType = space.kind === "indexed" ? 3 : comps === 1 ? 0 : 2;
    const validDepth = colorType === 0 ? [1, 2, 4, 8, 16].includes(bpc) : colorType === 3 ? [1, 2, 4, 8].includes(bpc) : [8, 16].includes(bpc);
    if (!validDepth) return null;
    const raw: Uint8Array = stream.contents;
    const looksZlib = raw.length > 6 && (raw[0] & 0x0f) === 8 && ((raw[0] << 8) | raw[1]) % 31 === 0 && (raw[1] & 0x20) === 0;
    if (!looksZlib) return null;
    const rowBytes = Math.ceil((width * comps * bpc) / 8);
    // One inflate pass (cheap) proves the data is complete and every row has its filter byte; nothing is recompressed.
    let rows: Uint8Array;
    try {
      rows = inflateZlib(raw, (rowBytes + 1) * height, (rowBytes + 1) * height + 1024);
    } catch {
      return null;
    }
    if (rows.length !== (rowBytes + 1) * height) return null;
    for (let y = 0; y < height; y += 1) if (rows[y * (rowBytes + 1)] > 4) return null;
    // The stream must end exactly with the right checksum, or PNG readers would reject it.
    const tail = ((raw[raw.length - 4] << 24) | (raw[raw.length - 3] << 16) | (raw[raw.length - 2] << 8) | raw[raw.length - 1]) >>> 0;
    if (adler32(rows) !== tail) return null;
    let palette: Uint8Array | undefined;
    if (space.kind === "indexed") {
      palette = new Uint8Array((1 << bpc) * 3);
      palette.set(paletteToRgb(space.base, space.palette).subarray(0, palette.length));
    }
    return { width, height, extension: "png", bytes: buildPng({ width, height, bitDepth: bpc as 1 | 2 | 4 | 8 | 16, colorType, palette, idat: raw }) };
  };

  const convert = (stream: any, withMask = true, flagFaint = false): EmbeddedImage | null => {
    const info = describe(stream);
    if (!info) return null;
    const { width, height } = info;
    const fast = directPng(stream, info);
    if (fast) return fast;
    const decoded = decodeStream(stream);
    if (!decoded) return null;
    if (decoded.dct) return { width, height, extension: "jpg", bytes: decoded.bytes };
    const mask = resolve(stream.dict.get(PDFName.of("SMask"))) ?? resolve(stream.dict.get(PDFName.of("Mask")));
    const alpha = withMask && mask instanceof PDFRawStream ? maskAlpha(mask) : null;
    if (alpha && flagFaint) {
      let strongest = 0;
      for (let i = 0; i < alpha.pixels.length && strongest < 200; i += 1) if (alpha.pixels[i] > strongest) strongest = alpha.pixels[i];
      if (strongest < 200) return { width, height, extension: "png", bytes: new Uint8Array(0), faint: true };
    }

    if (info.stencil) {
      const painted = toPixels({ data: decoded.bytes, width, height, bitsPerComponent: 1, space: { kind: "gray" }, invert: !info.invert });
      const black = new Uint8Array(width * height);
      const withAlphaChannel = addAlpha({ channels: 1, pixels: black }, { width, height }, { pixels: painted.pixels, width, height });
      return { width, height, extension: "png", bytes: encodePng({ width, height, channels: withAlphaChannel.channels, pixels: withAlphaChannel.pixels }) };
    }
    if (!info.space) return null;

    const { space, bpc } = info;
    const comps = space.kind === "indexed" ? 1 : componentCount(space.kind);
    // Plain 1/3-channel, no mask or decode tricks: PNG can carry the samples as they are.
    const direct = !alpha && !info.invert && space.kind !== "cmyk" && !(space.kind === "indexed" && space.base === "cmyk");
    if (direct) {
      const colorType = space.kind === "indexed" ? 3 : comps === 1 ? 0 : 2;
      const validDepth = colorType === 0 ? [1, 2, 4, 8, 16].includes(bpc) : colorType === 3 ? [1, 2, 4, 8].includes(bpc) : [8, 16].includes(bpc);
      if (validDepth) {
        const rowBytes = Math.ceil((width * comps * bpc) / 8);
        let palette: Uint8Array | undefined;
        if (space.kind === "indexed") {
          // PNG needs exactly the entries the bit depth can address.
          palette = new Uint8Array((1 << bpc) * 3);
          palette.set(paletteToRgb(space.base, space.palette).subarray(0, palette.length));
        }
        return {
          width,
          height,
          extension: "png",
          bytes: encodeScanlines({
            width,
            height,
            bitDepth: bpc as 1 | 2 | 4 | 8 | 16,
            colorType,
            palette,
            rows: decoded.bytes,
            rowBytes,
            bytesPerPixel: Math.max(1, Math.ceil((comps * bpc) / 8)),
          }),
        };
      }
    }
    const image = toPixels({ data: decoded.bytes, width, height, bitsPerComponent: bpc, space, invert: info.invert });
    if (alpha) {
      const merged = addAlpha(image, { width, height }, alpha);
      return { width, height, extension: "png", bytes: encodePng({ width, height, channels: merged.channels, pixels: merged.pixels }) };
    }
    return { width, height, extension: "png", bytes: encodePng({ width, height, channels: image.channels, pixels: image.pixels }) };
  };

  // ---- find the image objects: page by page first, then any that no page lists
  const order: PdfImageEntry[] = [];
  const seen = new Set<string>();
  const usage = new Map<string, number>();
  let pageKeys = new Set<string>();
  const addImage = (ref: any, object: any) => {
    const key = ref.toString();
    pageKeys.add(key);
    if (seen.has(key)) return;
    seen.add(key);
    order.push({ ref, object, pages: 0 });
  };
  const walkResources = (resources: any, depth: number, visited: Set<string>) => {
    const xobjects = entry(resources, "XObject");
    if (!(xobjects instanceof PDFDict) || depth > MAX_DEPTH) return;
    for (const [, value] of xobjects.entries()) {
      if (!(value instanceof PDFRef)) continue;
      const object = context.lookup(value);
      if (isImage(object)) addImage(value, object);
      else if (object instanceof PDFRawStream && nameOf(entry(object, "Subtype")) === "Form" && !visited.has(value.toString())) {
        visited.add(value.toString());
        walkResources(entry(object, "Resources"), depth + 1, visited);
      }
    }
  };
  for (const page of document.getPages()) {
    let resources: any;
    try {
      resources = page.node.normalizedEntries().Resources;
    } catch {
      resources = page.node.Resources?.();
    }
    pageKeys = new Set();
    walkResources(resources, 0, new Set());
    for (const key of pageKeys) usage.set(key, (usage.get(key) ?? 0) + 1);
  }
  for (const item of order) item.pages = usage.get(item.ref.toString()) ?? 0;
  const maskRefs = new Set<string>();
  const everyImage: [any, any][] = [];
  for (const [ref, object] of context.enumerateIndirectObjects()) {
    if (!isImage(object)) continue;
    everyImage.push([ref, object]);
    for (const key of ["SMask", "Mask"]) {
      const target = object.dict.get(PDFName.of(key));
      if (target instanceof PDFRef) maskRefs.add(target.toString());
    }
  }
  for (const [ref, object] of everyImage) if (!seen.has(ref.toString()) && !maskRefs.has(ref.toString())) addImage(ref, object);

  return { document, encrypted: false, entries: order, pageCount: document.getPageCount(), convert };
}
