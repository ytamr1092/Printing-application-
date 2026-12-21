import { describe, expect, it } from "vitest";
// @ts-ignore pdf-lib ships no types for its ESM bundle path
import * as lib from "pdf-lib/dist/pdf-lib.esm.js";
import { jpegComponents, optimizePdf, type OptimizeBridge, type OptimizeIo } from "../shared/pdf-optimize";
import { readEmbeddedImages } from "../shared/pdf-embedded-images";

const { PDFDocument, StandardFonts } = lib as any;

const jpegHeader = (width: number, height: number, components = 3) =>
  Uint8Array.from([0xff, 0xd8, 0xff, 0xc0, 0, 8 + components * 3, 8, height >> 8, height & 255, width >> 8, width & 255, components, ...Array.from({ length: components * 3 }, (_, i) => (i % 3 === 0 ? i / 3 + 1 : i % 3 === 1 ? 0x11 : 1)), 0xff, 0xd9]);

/** A page with text and one large, noisy RGB image (hard to compress losslessly). */
async function samplePdf(withImage = true) {
  const doc = await PDFDocument.create();
  const page = doc.addPage([200, 200]);
  page.drawText("Hello text", { x: 10, y: 10, font: await doc.embedFont(StandardFonts.Helvetica), size: 12 });
  if (withImage) {
    let state = 7;
    const width = 120;
    const height = 120;
    const pixels = Uint8Array.from({ length: width * height * 3 }, () => ((state = (state * 1103515245 + 12345) & 0x7fffffff) >> 8) & 255);
    const stream = doc.context.flateStream(pixels, { Type: "XObject", Subtype: "Image", Width: width, Height: height, ColorSpace: "DeviceRGB", BitsPerComponent: 8 });
    page.node.newXObject("Im0", doc.context.register(stream));
  }
  return new Uint8Array(await doc.save());
}

function fakes(smaller: number | null, shape = { width: 120, height: 120 }) {
  const calls: { quality: number; maxSide: number }[] = [];
  const files = new Map<string, Uint8Array>();
  let counter = 0;
  const bridge: OptimizeBridge = {
    async convertImage(_uri, _format, quality, maxSide) {
      calls.push({ quality, maxSide });
      const bytes = new Uint8Array(smaller ?? 1_000_000);
      bytes.set(jpegHeader(shape.width, shape.height));
      const uri = `out://${(counter += 1)}`;
      files.set(uri, bytes);
      return { uri, width: shape.width, height: shape.height, bytes: bytes.length };
    },
  };
  const io: OptimizeIo = {
    writeTemp: async () => `tmp://${(counter += 1)}`,
    readBytes: async (uri) => files.get(uri)!,
    remove: async () => undefined,
  };
  return { bridge, io, calls };
}

describe("jpegComponents", () => {
  it("reads the component count (4 = CMYK)", () => {
    expect(jpegComponents(jpegHeader(4, 4, 3))).toBe(3);
    expect(jpegComponents(jpegHeader(4, 4, 4))).toBe(4);
    expect(jpegComponents(Uint8Array.from([1, 2, 3]))).toBe(0);
  });
});

describe("optimizePdf", () => {
  it("replaces a large image with the smaller JPEG and keeps the text", async () => {
    const pdfBytes = await samplePdf();
    const { bridge, io, calls } = fakes(2000);
    const result = await optimizePdf({ lib, bridge, io, pdfBytes, level: "medium", minImageBytes: 1000 });
    expect(calls).toEqual([{ quality: 72, maxSide: 2200 }]);
    expect(result.imagesTotal).toBe(1);
    expect(result.imagesReduced).toBe(1);
    expect(result.bytes.length).toBeLessThan(pdfBytes.length * 0.6);
    const { images } = await readEmbeddedImages(lib, result.bytes);
    expect(images).toHaveLength(1);
    expect(images[0].extension).toBe("jpg");
    const doc = await PDFDocument.load(result.bytes);
    expect(doc.getPageCount()).toBe(1);
  });

  it("keeps the original image when the re-encoded one is not clearly smaller", async () => {
    const pdfBytes = await samplePdf();
    const { bridge, io } = fakes(null);
    const result = await optimizePdf({ lib, bridge, io, pdfBytes, level: "light", minImageBytes: 1000 });
    expect(result.imagesReduced).toBe(0);
    const { images } = await readEmbeddedImages(lib, result.bytes);
    expect(images[0].extension).toBe("png");
  });

  it("skips an image whose shape changed (EXIF rotation by the converter)", async () => {
    const { bridge, io } = fakes(2000, { width: 60, height: 120 });
    const result = await optimizePdf({ lib, bridge, io, pdfBytes: await samplePdf(), level: "strong", minImageBytes: 1000 });
    expect(result.imagesReduced).toBe(0);
  });

  it("leaves small images alone by default", async () => {
    const { bridge, io, calls } = fakes(2000);
    const result = await optimizePdf({ lib, bridge, io, pdfBytes: await samplePdf(), level: "medium" });
    expect(calls.length).toBe(0);
    expect(result.imagesReduced).toBe(0);
  });

  it("works on a PDF without images", async () => {
    const { bridge, io, calls } = fakes(2000);
    const result = await optimizePdf({ lib, bridge, io, pdfBytes: await samplePdf(false), level: "light", minImageBytes: 1000 });
    expect(calls).toEqual([]);
    expect(result.imagesTotal).toBe(0);
  });

  it("can be cancelled", async () => {
    const { bridge, io } = fakes(2000);
    await expect(optimizePdf({ lib, bridge, io, pdfBytes: await samplePdf(), level: "light", isCancelled: () => true, minImageBytes: 1000 })).rejects.toThrow("Cancelled");
  });
});
