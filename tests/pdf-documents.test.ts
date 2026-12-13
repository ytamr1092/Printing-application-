import { describe, expect, it } from "vitest";
// @ts-ignore pdf-lib ships no types for its ESM bundle path
import { PDFDocument } from "pdf-lib/dist/pdf-lib.esm.js";
import { createIdCardLayout } from "../shared/id-card";
import { idCardHtml, imagesToPdfHtml, mergePdfsToBase64 } from "../shared/pdf-documents";
import { base64ToBytes, bytesToBase64 } from "../shared/pdf-encoding";

const pdfWithPages = async (count: number) => {
  const doc = await PDFDocument.create();
  for (let index = 0; index < count; index++) doc.addPage([200, 300]);
  return bytesToBase64(await doc.save());
};

describe("mergePdfsToBase64", () => {
  it("joins the files in order and reports each one", async () => {
    const files = [await pdfWithPages(1), await pdfWithPages(2), await pdfWithPages(3)];
    const seen: number[] = [];
    const result = await mergePdfsToBase64({
      pdfLib: { PDFDocument },
      count: files.length,
      readBase64: async (index) => files[index],
      onEach: (index) => seen.push(index),
    });
    expect(seen).toEqual([0, 1, 2]);
    expect(result.pages).toBe(6);
    const reopened = await PDFDocument.load(base64ToBytes(result.base64));
    expect(reopened.getPageCount()).toBe(6);
  });

  it("fails instead of writing a broken file when an input is not a PDF", async () => {
    await expect(
      mergePdfsToBase64({ pdfLib: { PDFDocument }, count: 1, readBase64: async () => bytesToBase64(new Uint8Array([1, 2, 3])) }),
    ).rejects.toThrow();
  });
});

describe("imagesToPdfHtml", () => {
  it("makes one section per image with its rotation and mime type", () => {
    const html = imagesToPdfHtml([{ base64: "AAA", mimeType: "image/png", rotation: 90 }, { base64: "BBB" }], "fit");
    expect(html.match(/<section/g)).toHaveLength(2);
    expect(html).toContain('class="rotate-90"><img src="data:image/png;base64,AAA"');
    expect(html).toContain("data:image/jpeg;base64,BBB");
    expect(html).toContain("object-fit:contain");
  });

  it("crops to cover when the fill option is chosen", () => {
    expect(imagesToPdfHtml([{ base64: "A" }], "fill")).toContain("object-fit:cover");
  });
});

describe("idCardHtml", () => {
  const layout = createIdCardLayout(2, 5, "long");
  const html = (isArabic: boolean) =>
    idCardHtml({ layout, frontDataUri: "data:image/jpeg;base64,F", backDataUri: "data:image/jpeg;base64,B", frontRotation: 90, backRotation: 0, isArabic });

  it("repeats each face once per copy and mirrors the back for duplex", () => {
    const output = html(false);
    expect(output.match(/<div class="card">/g)).toHaveLength(layout.copies * 2);
    expect(output).toContain("rotate(90deg)");
    expect(output).toContain(layout.backTransform);
    expect(output).toContain(`Front — ${layout.copies} copies`);
  });

  it("labels the faces in Arabic when asked", () => {
    expect(html(true)).toContain("الوجه الأمامي");
  });
});
