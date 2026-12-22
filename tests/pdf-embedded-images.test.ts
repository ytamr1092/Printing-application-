import zlib from "node:zlib";
import { describe, expect, it } from "vitest";
// @ts-ignore pdf-lib ships no types for its ESM bundle path
import * as lib from "pdf-lib/dist/pdf-lib.esm.js";
import { extractEmbeddedImages } from "../shared/image-extraction";
import { readEmbeddedImages } from "../shared/pdf-embedded-images";
import { base64ToBytes } from "../shared/pdf-encoding";
import { decodePng, filterRows } from "./png-helpers";

const { PDFDocument, PDFHexString } = lib as any;

type ImageSpec = {
  width: number;
  height: number;
  data: Uint8Array;
  entries: Record<string, unknown>;
  compress?: boolean;
};

/** The PDF stream for an image spec: Flate-compressed unless `compress` is false. */
function imageStream(doc: any, spec: ImageSpec, extra: Record<string, unknown> = {}) {
  const entries = { Type: "XObject", Subtype: "Image", Width: spec.width, Height: spec.height, ...spec.entries, ...extra };
  return spec.compress === false ? doc.context.stream(spec.data, entries) : doc.context.flateStream(spec.data, entries);
}

/** A PDF with one page per list entry; each entry lists the image specs drawn on that page (a spec object may repeat across pages). */
async function buildPdf(pages: ImageSpec[][], extra?: (doc: any, refs: Map<ImageSpec, any>) => void) {
  const doc = await PDFDocument.create();
  const refs = new Map<ImageSpec, any>();
  for (const specs of pages) {
    const page = doc.addPage([100, 100]);
    specs.forEach((spec, index) => {
      if (!refs.has(spec)) refs.set(spec, doc.context.register(imageStream(doc, spec)));
      page.node.newXObject(`Im${index}`, refs.get(spec));
    });
  }
  extra?.(doc, refs);
  return new Uint8Array(await doc.save());
}

const rgbPixels = (width: number, height: number) => Uint8Array.from({ length: width * height * 3 }, (_, i) => ((i * 11) ^ (i >> 2)) & 255);

describe("readEmbeddedImages", () => {
  it("returns nothing for a PDF without images", async () => {
    const bytes = await buildPdf([[]]);
    expect(await readEmbeddedImages(lib, bytes)).toEqual({ images: [], ignored: 0, skipped: 0, encrypted: false });
  });

  it("with onlyPictures leaves out a logo repeated on most pages and tiny decorations", async () => {
    const logo: ImageSpec = { width: 60, height: 60, data: rgbPixels(60, 60), entries: { ColorSpace: "DeviceRGB", BitsPerComponent: 8 } };
    const photo: ImageSpec = { width: 80, height: 70, data: rgbPixels(80, 70), entries: { ColorSpace: "DeviceRGB", BitsPerComponent: 8 } };
    const dot: ImageSpec = { width: 10, height: 10, data: rgbPixels(10, 10), entries: { ColorSpace: "DeviceRGB", BitsPerComponent: 8 } };
    const bytes = await buildPdf([[logo, photo, dot], [logo], [logo], [logo]]);
    const all = await readEmbeddedImages(lib, bytes);
    expect(all.images).toHaveLength(3);
    const only = await readEmbeddedImages(lib, bytes, { onlyPictures: true });
    expect(only.images.map((image) => [image.width, image.height])).toEqual([[80, 70]]);
    expect(only.ignored).toBe(2);
  });

  it("with onlyPictures leaves out a faint, mostly transparent overlay", async () => {
    const mask: ImageSpec = { width: 60, height: 60, data: new Uint8Array(3600).fill(40), entries: { ColorSpace: "DeviceGray", BitsPerComponent: 8 } };
    const doc = await PDFDocument.create();
    const maskRef = doc.context.register(imageStream(doc, mask));
    const stamp: ImageSpec = { width: 60, height: 60, data: rgbPixels(60, 60), entries: { ColorSpace: "DeviceRGB", BitsPerComponent: 8 } };
    doc.addPage().node.newXObject("Im0", doc.context.register(imageStream(doc, stamp, { SMask: maskRef })));
    const bytes = new Uint8Array(await doc.save());
    expect((await readEmbeddedImages(lib, bytes)).images).toHaveLength(1);
    const only = await readEmbeddedImages(lib, bytes, { onlyPictures: true });
    expect(only.images).toHaveLength(0);
    expect(only.ignored).toBe(1);
  });

  it("keeps a JPEG exactly as it was embedded", async () => {
    const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, 0, 6, 0, 8, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1, 0xff, 0xd9]);
    const doc = await PDFDocument.create();
    const image = await doc.embedJpg(jpeg);
    doc.addPage([50, 50]).drawImage(image, { x: 0, y: 0, width: 10, height: 10 });
    const { images, skipped } = await readEmbeddedImages(lib, new Uint8Array(await doc.save()));
    expect(skipped).toBe(0);
    expect(images).toHaveLength(1);
    expect(images[0].extension).toBe("jpg");
    expect([images[0].width, images[0].height]).toEqual([8, 6]);
    expect(Array.from(images[0].bytes)).toEqual(Array.from(jpeg));
  });

  it("saves a Flate RGB image as a PNG with the same pixels", async () => {
    const data = rgbPixels(13, 9);
    const bytes = await buildPdf([[{ width: 13, height: 9, data, entries: { ColorSpace: "DeviceRGB", BitsPerComponent: 8 } }]]);
    const { images } = await readEmbeddedImages(lib, bytes);
    expect(images).toHaveLength(1);
    const png = decodePng(images[0].bytes);
    expect([png.width, png.height, png.colorType, png.bitDepth]).toEqual([13, 9, 2, 8]);
    expect(Array.from(png.rows)).toEqual(Array.from(data));
  });

  it("undoes a PNG predictor on the stream", async () => {
    const width = 12;
    const height = 10;
    const raw = rgbPixels(width, height);
    const filtered = filterRows(raw, width * 3, 3, [1, 2, 3, 4, 0]);
    const doc = await PDFDocument.create();
    const stream = doc.context.stream(new Uint8Array(zlib.deflateSync(filtered)), {
      Type: "XObject",
      Subtype: "Image",
      Width: width,
      Height: height,
      ColorSpace: "DeviceRGB",
      BitsPerComponent: 8,
      Filter: "FlateDecode",
      DecodeParms: { Predictor: 15, Colors: 3, Columns: width, BitsPerComponent: 8 },
    });
    doc.addPage().node.newXObject("Im0", doc.context.register(stream));
    const { images } = await readEmbeddedImages(lib, new Uint8Array(await doc.save()));
    expect(Array.from(decodePng(images[0].bytes).rows)).toEqual(Array.from(raw));
    // Fast path: the PDF's own compressed data is reused as the PNG's IDAT without recompressing.
    expect(Buffer.from(images[0].bytes).includes(Buffer.from(zlib.deflateSync(filtered)))).toBe(true);
  });

  it("turns a soft mask into transparency and does not list the mask as an image", async () => {
    const mask: ImageSpec = { width: 4, height: 4, data: Uint8Array.from({ length: 16 }, (_, i) => i * 16), entries: { ColorSpace: "DeviceGray", BitsPerComponent: 8 } };
    const photo: ImageSpec = { width: 4, height: 4, data: rgbPixels(4, 4), entries: { ColorSpace: "DeviceRGB", BitsPerComponent: 8 } };
    const doc = await PDFDocument.create();
    const maskRef = doc.context.register(imageStream(doc, mask));
    const photoRef = doc.context.register(imageStream(doc, photo, { SMask: maskRef }));
    doc.addPage().node.newXObject("Im0", photoRef);
    const { images } = await readEmbeddedImages(lib, new Uint8Array(await doc.save()));
    expect(images).toHaveLength(1);
    const png = decodePng(images[0].bytes);
    expect(png.colorType).toBe(6);
    expect(Array.from({ length: 16 }, (_, i) => png.rows[i * 4 + 3])).toEqual(Array.from({ length: 16 }, (_, i) => i * 16));
    expect(Array.from({ length: 3 }, (_, i) => png.rows[i])).toEqual(Array.from(photo.data.subarray(0, 3)));
  });

  it("keeps an indexed image's palette", async () => {
    const hex = PDFHexString.of("FF0000" + "00FF00" + "0000FF" + "FFFFFF");
    const doc = await PDFDocument.create();
    const stream = doc.context.flateStream(Uint8Array.from([0b00011011, 0b11100100]), {
      Type: "XObject",
      Subtype: "Image",
      Width: 4,
      Height: 2,
      BitsPerComponent: 2,
      ColorSpace: ["Indexed", "DeviceRGB", 3, hex],
    });
    doc.addPage().node.newXObject("Im0", doc.context.register(stream));
    const { images } = await readEmbeddedImages(lib, new Uint8Array(await doc.save()));
    const png = decodePng(images[0].bytes);
    expect([png.colorType, png.bitDepth]).toEqual([3, 2]);
    expect(png.palette.slice(0, 12)).toEqual([255, 0, 0, 0, 255, 0, 0, 0, 255, 255, 255, 255]);
    expect(Array.from(png.rows)).toEqual([0b00011011, 0b11100100]);
  });

  it("inverts a 1-bit image that has a reversed /Decode array", async () => {
    const doc = await PDFDocument.create();
    const stream = doc.context.flateStream(Uint8Array.from([0b10101010, 0b01010101]), {
      Type: "XObject",
      Subtype: "Image",
      Width: 8,
      Height: 2,
      BitsPerComponent: 1,
      ColorSpace: "DeviceGray",
      Decode: [1, 0],
    });
    doc.addPage().node.newXObject("Im0", doc.context.register(stream));
    const { images } = await readEmbeddedImages(lib, new Uint8Array(await doc.save()));
    expect(Array.from(decodePng(images[0].bytes).rows)).toEqual([0, 255, 0, 255, 0, 255, 0, 255, 255, 0, 255, 0, 255, 0, 255, 0]);
  });

  it("lists an image used on two pages once, in page order, and counts unreadable formats as skipped", async () => {
    const first: ImageSpec = { width: 5, height: 5, data: rgbPixels(5, 5), entries: { ColorSpace: "DeviceRGB", BitsPerComponent: 8 } };
    const second: ImageSpec = { width: 6, height: 4, data: rgbPixels(6, 4), entries: { ColorSpace: "DeviceRGB", BitsPerComponent: 8 } };
    const jpx: ImageSpec = { width: 8, height: 8, data: Uint8Array.from([1, 2, 3]), entries: { ColorSpace: "DeviceRGB", BitsPerComponent: 8, Filter: "JPXDecode" }, compress: false };
    const bytes = await buildPdf([[second], [first, second], [jpx]]);
    const { images, skipped } = await readEmbeddedImages(lib, bytes);
    expect(images.map((image) => [image.width, image.height])).toEqual([[6, 4], [5, 5]]);
    expect(skipped).toBe(1);
  });
});

describe("extractEmbeddedImages", () => {
  const writeTo = (files: Map<string, string>) => async (uri: string, base64: string) => void files.set(uri, base64);

  it("writes numbered files in page order with the right extensions", async () => {
    const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, 0, 6, 0, 8, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1, 0xff, 0xd9]);
    const doc = await PDFDocument.create();
    const photo = await doc.embedJpg(jpeg);
    doc.addPage([50, 50]).drawImage(photo, { x: 0, y: 0, width: 10, height: 10 });
    const files = new Map<string, string>();
    let saved = 0;
    const result = await extractEmbeddedImages({
      lib,
      pdfBytes: new Uint8Array(await doc.save()),
      directory: "mem://",
      stamp: 3,
      writeBase64: writeTo(files),
      onEach: () => (saved += 1),
    });
    expect(result).toEqual({ uris: ["mem://PrintPilot-Image-3-01.jpg"], skipped: 0, ignored: 0, encrypted: false });
    expect(Array.from(base64ToBytes(files.get(result.uris[0])!))).toEqual(Array.from(jpeg));
    expect(saved).toBe(1);
  });

  it("returns an empty list and writes nothing when the PDF holds no image", async () => {
    const files = new Map<string, string>();
    const result = await extractEmbeddedImages({ lib, pdfBytes: await buildPdf([[]]), directory: "mem://", stamp: 1, writeBase64: writeTo(files) });
    expect(result.uris).toEqual([]);
    expect(files.size).toBe(0);
  });

  it("falls back to finding JPEG data by its markers when the file cannot be parsed", async () => {
    const jpeg = [0xff, 0xd8, 0xff, 1, 2, 3, 0xff, 0xd9];
    const files = new Map<string, string>();
    const brokenLib = { PDFDocument: { load: async () => { throw new Error("broken"); } } };
    const result = await extractEmbeddedImages({
      lib: brokenLib,
      pdfBytes: new Uint8Array([0x25, 0x50, 0x44, 0x46, 9, 9, ...jpeg, 7]),
      directory: "mem://",
      stamp: 2,
      writeBase64: writeTo(files),
    });
    expect(result.uris).toEqual(["mem://PrintPilot-Image-2-01.jpg"]);
    expect(Array.from(base64ToBytes(files.get(result.uris[0])!))).toEqual(jpeg);
  });
});
