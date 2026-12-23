import { describe, expect, it } from "vitest";
// @ts-ignore pdf-lib ships no types for its ESM bundle path
import { PDFDocument } from "pdf-lib/dist/pdf-lib.esm.js";
import { buildCutFiles } from "../shared/pdf-cut-output";
import { CutCancelled } from "../shared/pdf-cut-errors";
import { base64ToBytes, bytesToBase64 } from "../shared/pdf-encoding";

const sourcePdf = async (pages: number) => {
  const doc = await PDFDocument.create();
  for (let index = 0; index < pages; index++) doc.addPage([200, 400]);
  return bytesToBase64(await doc.save());
};

const harness = () => {
  const files = new Map<string, string>();
  return { files, writeBase64: async (uri: string, base64: string) => void files.set(uri, base64) };
};

const pagesOf = async (base64: string) => (await PDFDocument.load(base64ToBytes(base64))).getPageCount();

describe("buildCutFiles", () => {
  it("splits into one named file per range", async () => {
    const { files, writeBase64 } = harness();
    let saving = 0;
    const uris = await buildCutFiles({
      pdfLib: { PDFDocument },
      sourceBase64: await sourcePdf(6),
      request: { mode: "split", ranges: [{ from: 1, to: 2 }, { from: 4, to: 6 }] },
      folder: "mem://",
      stamp: 7,
      writeBase64,
      onSaving: () => saving++,
    });
    expect(uris).toEqual(["mem://PrintPilot-Part1-p1-2-7.pdf", "mem://PrintPilot-Part2-p4-6-7.pdf"]);
    expect(await pagesOf(files.get(uris[0])!)).toBe(2);
    expect(await pagesOf(files.get(uris[1])!)).toBe(3);
    expect(saving).toBe(2);
  });

  it("keeps the chosen pages together in one file", async () => {
    const { files, writeBase64 } = harness();
    const uris = await buildCutFiles({
      pdfLib: { PDFDocument },
      sourceBase64: await sourcePdf(8),
      request: { mode: "keep", ranges: [{ from: 1, to: 2 }, { from: 7, to: 7 }] },
      folder: "mem://",
      stamp: 7,
      writeBase64,
    });
    expect(uris).toEqual(["mem://PrintPilot-Selected-7.pdf"]);
    expect(await pagesOf(files.get(uris[0])!)).toBe(3);
  });

  it("crops one page into its own file", async () => {
    const { files, writeBase64 } = harness();
    const uris = await buildCutFiles({
      pdfLib: { PDFDocument },
      sourceBase64: await sourcePdf(3),
      request: { mode: "crop", rect: { x: 0, y: 0, w: 0.5, h: 0.5 }, scope: "page", pageIndex: 1 },
      folder: "mem://",
      stamp: 7,
      writeBase64,
    });
    expect(uris).toEqual(["mem://PrintPilot-Crop-p2-7.pdf"]);
    const cropped = await PDFDocument.load(base64ToBytes(files.get(uris[0])!));
    expect(cropped.getPageCount()).toBe(1);
    const box = cropped.getPage(0).getMediaBox();
    expect(box.width).toBeCloseTo(100, 0);
    expect(box.height).toBeCloseTo(200, 0);
  });

  it("crops every page of the document in place when the scope is all", async () => {
    const { files, writeBase64 } = harness();
    const uris = await buildCutFiles({
      pdfLib: { PDFDocument },
      sourceBase64: await sourcePdf(3),
      request: { mode: "crop", rect: { x: 0, y: 0, w: 0.5, h: 0.5 }, scope: "all", pageIndex: 0 },
      folder: "mem://",
      stamp: 7,
      writeBase64,
    });
    expect(uris).toEqual(["mem://PrintPilot-Crop-7.pdf"]);
    expect(await pagesOf(files.get(uris[0])!)).toBe(3);
  });
  it("reports progress for every file it writes", async () => {
    const { writeBase64 } = harness();
    const seen: [number, number][] = [];
    await buildCutFiles({
      pdfLib: { PDFDocument },
      sourceBase64: await sourcePdf(4),
      request: { mode: "split", ranges: [{ from: 1, to: 1 }, { from: 2, to: 3 }, { from: 4, to: 4 }] },
      folder: "mem://",
      stamp: 7,
      writeBase64,
      onProgress: (done, total) => seen.push([done, total]),
    });
    expect(seen).toEqual([[0, 3], [1, 3], [2, 3], [3, 3]]);
  });

  it("stops between files when the person cancels, and removes what it wrote", async () => {
    const { files, writeBase64 } = harness();
    const removed: string[] = [];
    await expect(
      buildCutFiles({
        pdfLib: { PDFDocument },
        sourceBase64: await sourcePdf(6),
        request: { mode: "split", ranges: [{ from: 1, to: 2 }, { from: 3, to: 4 }, { from: 5, to: 6 }] },
        folder: "mem://",
        stamp: 7,
        writeBase64,
        isCancelled: () => files.size >= 1,
        remove: async (uri: string) => void removed.push(uri),
      }),
    ).rejects.toBeInstanceOf(CutCancelled);
    expect(files.size).toBe(1);
    expect(removed).toEqual(["mem://PrintPilot-Part1-p1-2-7.pdf"]);
  });
});
