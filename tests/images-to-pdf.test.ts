import { describe, expect, it } from "vitest";
// @ts-ignore pdf-lib ships no types for its ESM bundle path
import * as lib from "pdf-lib/dist/pdf-lib.esm.js";
import { A4_HEIGHT, A4_WIDTH, buildImagesPdf, jpegExifRotation, sniffImageKind } from "../shared/images-to-pdf";
import { encodePng } from "../shared/png-encode";
import { inflateZlib } from "../shared/zlib-lite";

const { PDFDocument } = lib as any;

const png = (width: number, height: number) =>
  encodePng({ width, height, channels: 3, pixels: Uint8Array.from({ length: width * height * 3 }, (_, i) => (i * 5) & 255) });

/** A tiny JPEG header (enough for pdf-lib to embed) with an optional EXIF orientation. */
function jpeg(width: number, height: number, orientation?: number, little = false) {
  const sof = [0xff, 0xc0, 0, 17, 8, height >> 8, height & 255, width >> 8, width & 255, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1];
  const exif: number[] = [];
  if (orientation) {
    const u16 = (v: number) => (little ? [v & 255, v >> 8] : [v >> 8, v & 255]);
    const u32 = (v: number) => (little ? [v & 255, (v >> 8) & 255, 0, 0] : [0, 0, (v >> 8) & 255, v & 255]);
    const tiff = [...(little ? [0x49, 0x49, 42, 0] : [0x4d, 0x4d, 0, 42]), ...u32(8), ...u16(1), ...u16(0x0112), ...u16(3), ...u32(1), ...u16(orientation), 0, 0, ...u32(0)];
    const body = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff];
    exif.push(0xff, 0xe1, (body.length + 2) >> 8, (body.length + 2) & 255, ...body);
  }
  return Uint8Array.from([0xff, 0xd8, ...exif, ...sof, 0xff, 0xd9]);
}

/** Where the image's unit-square corners land, read from the page's `cm` operator. */
async function placement(pdf: Uint8Array, pageIndex = 0) {
  const doc = await PDFDocument.load(pdf);
  const page = doc.getPages()[pageIndex];
  const contents = page.node.Contents();
  const streams = typeof contents.size === "function" ? Array.from({ length: contents.size() }, (_, i) => contents.lookup(i)) : [contents];
  const text = streams.map((stream: any) => new TextDecoder("latin1").decode(stream.dict.get(lib.PDFName.of("Filter")) ? inflateZlib(stream.contents) : stream.contents)).join("\n");
  // drawImage emits several `cm` operators (translate, rotate, scale): compose them, last one applied first.
  type Matrix = [number, number, number, number, number, number];
  const apply = (first: Matrix, then: Matrix): Matrix => [
    first[0] * then[0] + first[1] * then[2],
    first[0] * then[1] + first[1] * then[3],
    first[2] * then[0] + first[3] * then[2],
    first[2] * then[1] + first[3] * then[3],
    first[4] * then[0] + first[5] * then[2] + then[4],
    first[4] * then[1] + first[5] * then[3] + then[5],
  ];
  let ctm: Matrix = [1, 0, 0, 1, 0, 0];
  for (const match of text.matchAll(/(-?[\d.e-]+) (-?[\d.e-]+) (-?[\d.e-]+) (-?[\d.e-]+) (-?[\d.e-]+) (-?[\d.e-]+) cm/g)) {
    ctm = apply(match.slice(1, 7).map(Number) as Matrix, ctm);
  }
  const [a, b, c, d, e, f] = ctm;
  const at = (x: number, y: number) => [a * x + c * y + e, b * x + d * y + f].map((v) => Math.round(v * 100) / 100);
  return { topLeft: at(0, 1), bottomRight: at(1, 0), size: page.getSize(), text };
}

describe("sniffImageKind", () => {
  it("recognises JPEG and PNG and nothing else", () => {
    expect(sniffImageKind(jpeg(4, 4))).toBe("jpeg");
    expect(sniffImageKind(png(2, 2))).toBe("png");
    expect(sniffImageKind(Uint8Array.from([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]))).toBeNull();
  });
});

describe("jpegExifRotation", () => {
  it.each([
    [3, 180],
    [6, 90],
    [8, 270],
    [1, 0],
  ])("reads orientation %i as %i degrees (both byte orders)", (orientation, degrees) => {
    expect(jpegExifRotation(jpeg(8, 6, orientation, false))).toBe(degrees);
    expect(jpegExifRotation(jpeg(8, 6, orientation, true))).toBe(degrees);
  });
  it("is 0 without EXIF", () => {
    expect(jpegExifRotation(jpeg(8, 6))).toBe(0);
  });
});

describe("buildImagesPdf", () => {
  it("makes one A4 page per image from PNG and JPEG files", async () => {
    const pdf = await buildImagesPdf(lib, [{ bytes: png(30, 20) }, { bytes: jpeg(8, 6) }], "contain");
    const doc = await PDFDocument.load(pdf!);
    expect(doc.getPageCount()).toBe(2);
    expect(doc.getPages().map((page: any) => page.getSize())).toEqual([
      { width: A4_WIDTH, height: A4_HEIGHT },
      { width: A4_WIDTH, height: A4_HEIGHT },
    ]);
  });

  it("returns null when an image is not JPEG or PNG so the caller can use another path", async () => {
    expect(await buildImagesPdf(lib, [{ bytes: png(4, 4) }, { bytes: Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) }], "contain")).toBeNull();
  });

  it("reports progress per page", async () => {
    const calls: number[][] = [];
    await buildImagesPdf(lib, [{ bytes: png(4, 4) }, { bytes: png(4, 4) }], "contain", (done, total) => calls.push([done, total]));
    expect(calls).toEqual([[1, 2], [2, 2]]);
  });

  it("fits the whole image on the page, centred, when contained", async () => {
    const { topLeft, bottomRight } = await placement((await buildImagesPdf(lib, [{ bytes: png(200, 100) }], "contain"))!);
    expect(topLeft[0]).toBeCloseTo(0, 1);
    expect(bottomRight[0]).toBeCloseTo(A4_WIDTH, 1);
    expect(topLeft[1] - bottomRight[1]).toBeCloseTo((A4_WIDTH * 100) / 200, 1);
  });

  it("covers the page and clips when filled", async () => {
    const result = await placement((await buildImagesPdf(lib, [{ bytes: png(200, 100) }], "fill"))!);
    expect(result.topLeft[1] - result.bottomRight[1]).toBeCloseTo(A4_HEIGHT, 1);
    expect(result.text).toMatch(/\nW\n/);
  });

  it.each([
    [0, "top-left"],
    [90, "top-right"],
    [180, "bottom-right"],
    [270, "bottom-left"],
  ])("turns the image %i degrees clockwise (its top-left corner ends up %s)", async (rotation, corner) => {
    const { topLeft, size } = await placement((await buildImagesPdf(lib, [{ bytes: png(200, 100), rotation }], "contain"))!);
    const sideways = rotation === 90 || rotation === 270;
    const boxWidth = sideways ? (A4_HEIGHT * 100) / 200 > A4_WIDTH ? A4_WIDTH : (A4_HEIGHT * 100) / 200 : A4_WIDTH;
    const boxHeight = sideways ? (boxWidth * 200) / 100 : (A4_WIDTH * 100) / 200;
    const left = (size.width - boxWidth) / 2;
    const bottom = (size.height - boxHeight) / 2;
    const expected = { "top-left": [left, bottom + boxHeight], "top-right": [left + boxWidth, bottom + boxHeight], "bottom-right": [left + boxWidth, bottom], "bottom-left": [left, bottom] }[corner as string]!;
    expect(topLeft[0]).toBeCloseTo(expected[0], 1);
    expect(topLeft[1]).toBeCloseTo(expected[1], 1);
  });

  it("applies a phone photo's EXIF rotation", async () => {
    const upright = await placement((await buildImagesPdf(lib, [{ bytes: jpeg(200, 100) }], "contain"))!);
    const rotated = await placement((await buildImagesPdf(lib, [{ bytes: jpeg(200, 100, 6) }], "contain"))!);
    expect(upright.topLeft[0]).toBeCloseTo(0, 1);
    expect(rotated.topLeft[0]).toBeGreaterThan(upright.topLeft[0] + 10);
  });
});
