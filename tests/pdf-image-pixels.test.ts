import { describe, expect, it } from "vitest";
import { encodePng, encodeScanlines } from "../shared/png-encode";
import { addAlpha, toPixels, undoPredictor } from "../shared/pdf-image-pixels";
import { decodePng, filterRows } from "./png-helpers";

describe("undoPredictor", () => {
  it("reverses every PNG row filter", () => {
    const raw = Uint8Array.from({ length: 90 * 17 }, (_, i) => (i * 31 + (i >> 4)) & 255);
    const filtered = filterRows(raw, 90, 3, [0, 1, 2, 3, 4]);
    const back = undoPredictor(filtered, { predictor: 15, colors: 3, bitsPerComponent: 8, columns: 30 });
    expect(Array.from(back!)).toEqual(Array.from(raw));
  });

  it("reverses TIFF horizontal differencing and leaves predictor 1 alone", () => {
    const tiff = undoPredictor(Uint8Array.from([1, 2, 3, 4, 5, 6]), { predictor: 2, colors: 3, bitsPerComponent: 8, columns: 2 });
    expect(Array.from(tiff!)).toEqual([1, 2, 3, 5, 7, 9]);
    const same = Uint8Array.from([5, 6]);
    expect(undoPredictor(same, { predictor: 1, colors: 1, bitsPerComponent: 8, columns: 2 })).toBe(same);
  });

  it("gives up on predictors it cannot undo", () => {
    expect(undoPredictor(new Uint8Array(4), { predictor: 2, colors: 1, bitsPerComponent: 16, columns: 2 })).toBeNull();
  });
});

describe("toPixels", () => {
  it("converts CMYK to RGB", () => {
    const { channels, pixels } = toPixels({
      data: Uint8Array.from([0, 0, 0, 0, 255, 0, 0, 0, 0, 0, 0, 255]),
      width: 3,
      height: 1,
      bitsPerComponent: 8,
      space: { kind: "cmyk" },
    });
    expect(channels).toBe(3);
    expect(Array.from(pixels)).toEqual([255, 255, 255, 0, 255, 255, 0, 0, 0]);
  });

  it("expands a 2-bit palette to RGB", () => {
    const { pixels } = toPixels({
      data: Uint8Array.from([0b01100000]),
      width: 3,
      height: 1,
      bitsPerComponent: 2,
      space: { kind: "indexed", base: "rgb", palette: Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]) },
    });
    expect(Array.from(pixels)).toEqual([4, 5, 6, 7, 8, 9, 1, 2, 3]);
  });

  it("stretches 1-bit gray to black and white and inverts on request", () => {
    const base = { data: Uint8Array.from([0b10100000]), width: 4, height: 1, bitsPerComponent: 1, space: { kind: "gray" } as const };
    expect(Array.from(toPixels(base).pixels)).toEqual([255, 0, 255, 0]);
    expect(Array.from(toPixels({ ...base, invert: true }).pixels)).toEqual([0, 255, 0, 255]);
  });

  it("adds alpha, resizing the mask to the image", () => {
    const merged = addAlpha({ channels: 3, pixels: Uint8Array.from([1, 2, 3, 4, 5, 6]) }, { width: 2, height: 1 }, { pixels: Uint8Array.from([9]), width: 1, height: 1 });
    expect(merged.channels).toBe(4);
    expect(Array.from(merged.pixels)).toEqual([1, 2, 3, 9, 4, 5, 6, 9]);
  });
});

describe("PNG encoding", () => {
  it("round-trips RGB, RGBA and gray pixels", () => {
    for (const channels of [1, 2, 3, 4] as const) {
      const width = 19;
      const height = 11;
      const pixels = Uint8Array.from({ length: width * height * channels }, (_, i) => ((i * 7) ^ (i >> 3)) & 255);
      const png = decodePng(encodePng({ width, height, channels, pixels }));
      expect([png.width, png.height, png.bitDepth]).toEqual([width, height, 8]);
      expect(Array.from(png.rows)).toEqual(Array.from(pixels));
    }
  });

  it("keeps packed 1-bit palette rows and the palette", () => {
    const rows = Uint8Array.from({ length: 5 * 7 }, (_, i) => (i * 29) & 255);
    const png = decodePng(
      encodeScanlines({ width: 37, height: 7, bitDepth: 1, colorType: 3, rows, rowBytes: 5, bytesPerPixel: 1, palette: Uint8Array.from([255, 0, 0, 0, 0, 255]) }),
    );
    expect([png.colorType, png.bitDepth]).toEqual([3, 1]);
    expect(png.palette).toEqual([255, 0, 0, 0, 0, 255]);
    expect(Array.from(png.rows)).toEqual(Array.from(rows));
  });
});

