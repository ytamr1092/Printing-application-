import { describe, expect, it } from "vitest";
import {
  bookletSides,
  gridForPerSheet,
  imposePdf,
  layoutCells,
  selectPrintPages,
} from "../shared/pdf-impose";

describe("selectPrintPages", () => {
  it("returns all pages for an empty range", () => {
    expect(selectPrintPages(4, "")).toEqual([0, 1, 2, 3]);
  });
  it("parses ranges, including Arabic digits", () => {
    expect(selectPrintPages(10, "1-3, 5")).toEqual([0, 1, 2, 4]);
    expect(selectPrintPages(10, "٢-٣")).toEqual([1, 2]);
  });
  it("returns null for an invalid range", () => {
    expect(selectPrintPages(3, "1-9")).toBeNull();
    expect(selectPrintPages(3, "abc")).toBeNull();
  });
  it("filters odd and even by original page number", () => {
    expect(selectPrintPages(6, "", "odd")).toEqual([0, 2, 4]);
    expect(selectPrintPages(6, "", "even")).toEqual([1, 3, 5]);
    expect(selectPrintPages(6, "2-5", "odd")).toEqual([2, 4]);
  });
  it("reverses after filtering", () => {
    expect(selectPrintPages(5, "", "odd", true)).toEqual([4, 2, 0]);
  });
});

describe("bookletSides", () => {
  it("orders 8 pages for saddle stitch", () => {
    expect(bookletSides(8)).toEqual([[7, 0], [1, 6], [5, 2], [3, 4]]);
  });
  it("pads with blanks", () => {
    expect(bookletSides(5)).toEqual([[null, 0], [1, null], [null, 2], [3, 4]]);
  });
  it("handles empty input", () => {
    expect(bookletSides(0)).toEqual([]);
  });
});

describe("layoutCells", () => {
  it("fits cells inside the sheet without overlap", () => {
    const { cols, rows } = gridForPerSheet(4);
    const cells = layoutCells(595, 842, cols, rows, 18, 10, 595, 842);
    expect(cells).toHaveLength(4);
    for (const c of cells) {
      expect(c.x).toBeGreaterThanOrEqual(18 - 1e-6);
      expect(c.x + c.width).toBeLessThanOrEqual(595 - 18 + 1e-6);
      expect(c.y).toBeGreaterThanOrEqual(18 - 1e-6);
      expect(c.y + c.height).toBeLessThanOrEqual(842 - 18 + 1e-6);
    }
    expect(cells[0].y).toBeGreaterThan(cells[2].y);
    expect(cells[0].x).toBeLessThan(cells[1].x);
  });
});

describe("imposePdf", () => {
  it("builds the expected sheet counts", async () => {
    const lib = await import("pdf-lib");
    const source = await lib.PDFDocument.create();
    for (let i = 0; i < 9; i++) source.addPage([595, 842]);
    const pages = Array.from({ length: 9 }, (_, i) => i);
    const twoUp = await imposePdf(lib, source, { pages, perSheet: 2, booklet: false });
    expect(twoUp.getPageCount()).toBe(5);
    expect(twoUp.getPage(0).getWidth()).toBeGreaterThan(twoUp.getPage(0).getHeight());
    const nine = await imposePdf(lib, source, { pages, perSheet: 9, booklet: false });
    expect(nine.getPageCount()).toBe(1);
    const booklet = await imposePdf(lib, source, { pages, perSheet: 1, booklet: true });
    expect(booklet.getPageCount()).toBe(6);
    await expect(imposePdf(lib, source, { pages: [], perSheet: 2, booklet: false })).rejects.toThrow();
  });
});
