import { describe, expect, it, vi } from "vitest";
import { needsPrintPreparation, preparePrintPdf } from "../shared/print-pdf";

const base = { pages: "", parity: "all" as const, reverse: false, perSheet: "1", booklet: false };

async function makeSource(count: number) {
  const lib = await import("pdf-lib");
  const doc = await lib.PDFDocument.create();
  for (let i = 0; i < count; i++) doc.addPage([300 + i, 400]);
  return { lib, bytes: await doc.save() };
}

async function pageWidths(lib: any, bytes: Uint8Array) {
  const doc = await lib.PDFDocument.load(bytes);
  return doc.getPages().map((page: any) => Math.round(page.getWidth()));
}

describe("needsPrintPreparation", () => {
  it("is false for untouched defaults", () => {
    expect(needsPrintPreparation(base)).toBe(false);
  });
  it("is true for each option that changes the output", () => {
    expect(needsPrintPreparation({ ...base, pages: "1-2" })).toBe(true);
    expect(needsPrintPreparation({ ...base, parity: "odd" })).toBe(true);
    expect(needsPrintPreparation({ ...base, reverse: true })).toBe(true);
    expect(needsPrintPreparation({ ...base, perSheet: "4" })).toBe(true);
    expect(needsPrintPreparation({ ...base, booklet: true })).toBe(true);
    expect(needsPrintPreparation({ ...base, numbering: async () => 0 })).toBe(true);
  });
  it("ignores an unknown pages-per-sheet value", () => {
    expect(needsPrintPreparation({ ...base, perSheet: "7" })).toBe(false);
  });
});

describe("preparePrintPdf", () => {
  it("keeps only the requested pages in order", async () => {
    const { lib, bytes } = await makeSource(5);
    const result = await preparePrintPdf(lib, bytes, { ...base, pages: "2-3, 5" });
    expect(result.ok).toBe(true);
    if (result.ok) expect(await pageWidths(lib, result.bytes)).toEqual([301, 302, 304]);
  });

  it("applies odd/even and reverse", async () => {
    const { lib, bytes } = await makeSource(5);
    const result = await preparePrintPdf(lib, bytes, { ...base, parity: "odd", reverse: true });
    if (!result.ok) throw new Error("expected pages");
    expect(await pageWidths(lib, result.bytes)).toEqual([304, 302, 300]);
  });

  it("lays pages out several per sheet", async () => {
    const { lib, bytes } = await makeSource(5);
    const result = await preparePrintPdf(lib, bytes, { ...base, perSheet: "2" });
    if (!result.ok) throw new Error("expected pages");
    expect((await pageWidths(lib, result.bytes)).length).toBe(3);
  });

  it("builds a booklet", async () => {
    const { lib, bytes } = await makeSource(5);
    const result = await preparePrintPdf(lib, bytes, { ...base, booklet: true });
    if (!result.ok) throw new Error("expected pages");
    expect((await pageWidths(lib, result.bytes)).length).toBe(4);
  });

  it("numbers the source pages before picking them", async () => {
    const { lib, bytes } = await makeSource(3);
    const numbering = vi.fn(async (document: any) => document.getPageCount());
    const result = await preparePrintPdf(lib, bytes, { ...base, pages: "2", numbering });
    expect(numbering).toHaveBeenCalledTimes(1);
    expect(numbering.mock.results[0].value).resolves.toBe(3);
    if (!result.ok) throw new Error("expected pages");
    expect(await pageWidths(lib, result.bytes)).toEqual([301]);
  });

  it("reports an empty selection instead of writing a blank file", async () => {
    const { lib, bytes } = await makeSource(3);
    expect(await preparePrintPdf(lib, bytes, { ...base, pages: "9" })).toMatchObject({ ok: false, reason: "empty-selection" });
    expect(await preparePrintPdf(lib, bytes, { ...base, pages: "1", parity: "even" })).toMatchObject({ ok: false, reason: "empty-selection" });
  });

  it("returns the numbered document untouched when nothing else is requested", async () => {
    const { lib, bytes } = await makeSource(3);
    const result = await preparePrintPdf(lib, bytes, { ...base, numbering: async () => 3 });
    if (!result.ok) throw new Error("expected pages");
    expect(await pageWidths(lib, result.bytes)).toEqual([300, 301, 302]);
  });
});
