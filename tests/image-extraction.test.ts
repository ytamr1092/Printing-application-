import { describe, expect, it } from "vitest";
import { extractEmbeddedImages } from "../shared/image-extraction";
import { base64ToBytes } from "../shared/pdf-encoding";

const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const PNG_END = [0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82];
const jpeg = (body: number[]) => [0xff, 0xd8, ...body, 0xff, 0xd9];
const png = (body: number[]) => [...PNG_SIG, ...body, ...PNG_END];
const pdf = (...parts: number[][]) => new Uint8Array([0x25, 0x50, 0x44, 0x46, ...parts.flat(), 0x0a]);

const run = async (pdfBytes: Uint8Array, format: "jpg" | "png") => {
  const files = new Map<string, string>();
  let calls = 0;
  const uris = await extractEmbeddedImages({
    pdfBytes,
    format,
    directory: "mem://",
    stamp: 3,
    writeBase64: async (uri, base64) => void files.set(uri, base64),
    onEach: () => calls++,
  });
  return { uris, files, calls };
};

describe("extractEmbeddedImages", () => {
  it("writes every embedded JPEG as its own numbered file with the exact bytes", async () => {
    const first = jpeg([1, 2, 3]);
    const second = jpeg([4, 5]);
    const { uris, files, calls } = await run(pdf([9, 9], first, [7], second), "jpg");
    expect(uris).toEqual(["mem://PrintPilot-Image-3-01.jpg", "mem://PrintPilot-Image-3-02.jpg"]);
    expect(Array.from(base64ToBytes(files.get(uris[0])!))).toEqual(first);
    expect(Array.from(base64ToBytes(files.get(uris[1])!))).toEqual(second);
    expect(calls).toBe(2);
  });

  it("finds PNG images when PNG is chosen and ignores the JPEGs", async () => {
    const { uris, files } = await run(pdf(jpeg([1]), png([1, 2, 3])), "png");
    expect(uris).toEqual(["mem://PrintPilot-Image-3-01.png"]);
    expect(Array.from(base64ToBytes(files.get(uris[0])!))).toEqual(png([1, 2, 3]));
  });

  it("returns an empty list and writes nothing when the PDF holds no image", async () => {
    const { uris, files } = await run(pdf([1, 2, 3]), "jpg");
    expect(uris).toEqual([]);
    expect(files.size).toBe(0);
  });
});
