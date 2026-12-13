import { describe, expect, it } from "vitest";
// @ts-ignore pdf-lib ships no types for its ESM bundle path
import { PDFDocument, StandardFonts, rgb } from "pdf-lib/dist/pdf-lib.esm.js";
import { applyPageNumbers, type PageNumberOptions } from "../shared/page-numbering";

const base: PageNumberOptions = {
  font: "helvetica",
  bold: false,
  from: "1",
  to: "",
  start: "1",
  margin: "10",
  size: "10",
  which: "all",
  exclude: "",
  format: "{n}",
  numerals: "latin",
  color: "#000000",
  position: "center",
  vertical: "bottom",
  mirror: false,
};

const documentWith = async (pages: number) => {
  const doc = await PDFDocument.create();
  for (let index = 0; index < pages; index++) doc.addPage([200, 300]);
  return doc;
};

const run = async (pages: number, options: Partial<PageNumberOptions>) => {
  const doc = await documentWith(pages);
  const count = await applyPageNumbers(doc, { StandardFonts, rgb }, { ...base, ...options });
  const sizes = await doc.save();
  return { count, bytes: sizes.length };
};

describe("applyPageNumbers", () => {
  it("numbers every page by default", async () => {
    expect((await run(4, {})).count).toBe(4);
  });

  it("limits the range and the odd/even choice", async () => {
    expect((await run(10, { from: "3", to: "6" })).count).toBe(4);
    expect((await run(10, { which: "odd" })).count).toBe(5);
    expect((await run(10, { which: "even" })).count).toBe(5);
  });

  it("skips excluded pages", async () => {
    expect((await run(5, { exclude: "1,3" })).count).toBe(3);
  });

  it("changes the file when numbers are drawn and leaves it alone when no page qualifies", async () => {
    const plain = await documentWith(2);
    const untouched = (await plain.save()).length;
    expect((await run(2, {})).bytes).toBeGreaterThan(untouched);
    expect((await run(2, { from: "5", to: "6" })).count).toBe(0);
  });

  it("accepts Arabic format text with Indic numerals without throwing", async () => {
    expect((await run(3, { format: "صفحة {n} من {t}", numerals: "indic" })).count).toBe(3);
  });
});
