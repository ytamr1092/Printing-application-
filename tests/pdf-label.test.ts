import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { layoutLabel, needsArabicOutlines } from "../shared/pdf-label";

async function setup() {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([300, 200]);
  return { doc, font, page };
}

describe("PDF labels", () => {
  it("shows that pdf-lib alone cannot draw Arabic, which is why labels use outlines", async () => {
    const { font, page } = await setup();
    expect(() => page.drawText("١٢", { x: 10, y: 10, size: 9, font })).toThrow();
  });

  it("only uses outlines for text with Arabic characters", () => {
    expect(needsArabicOutlines("12 / 30")).toBe(false);
    expect(needsArabicOutlines("Page 1 of 3")).toBe(false);
    expect(needsArabicOutlines("١٢")).toBe(true);
    expect(needsArabicOutlines("صفحة 1")).toBe(true);
  });

  it("draws Latin labels as plain text, left to right, as before", async () => {
    const { font } = await setup();
    const layout = layoutLabel("12 / 30", 9, font);
    expect(layout.rtl).toBe(false);
    expect(layout.items).toHaveLength(1);
    expect(layout.width).toBeCloseTo(font.widthOfTextAtSize("12 / 30", 9), 5);
  });

  it("draws Indic digits without throwing and keeps the order they were written in", async () => {
    const { doc, font, page } = await setup();
    const layout = layoutLabel("١٢ / ٣٠", 12, font);
    expect(layout.rtl).toBe(false);
    expect(layout.items.map((item) => item.kind)).toEqual(["digits", "space", "latin", "space", "digits"]);
    expect(layout.width).toBeGreaterThan(20);
    layout.draw(page, { x: 20, y: 100, font, color: rgb(0, 0, 0) });
    const reloaded = await PDFDocument.load(await doc.save());
    expect(reloaded.getPageCount()).toBe(1);
  });

  it("reads Arabic text right to left with Latin and digits kept left to right inside it", async () => {
    const { font } = await setup();
    const layout = layoutLabel("صفحة 12 من 30", 12, font);
    expect(layout.rtl).toBe(true);
    // Drawn left to right on the page: the last logical word sits at the left edge.
    expect(layout.items.map((item) => item.kind)).toEqual(["latin", "space", "arabic", "space", "latin", "space", "arabic"]);
    expect(layout.items.map((item) => item.text).filter(Boolean)).toEqual(["30", " ", " ", "12", " "]);
    for (let i = 1; i < layout.items.length; i += 1) {
      expect(layout.items[i].x).toBeCloseTo(layout.items[i - 1].x + layout.items[i - 1].width, 5);
    }
  });

  it("joins letters, so a word is narrower than its letters drawn apart", async () => {
    const { font } = await setup();
    const word = layoutLabel("صفحة", 12, font);
    const apart = layoutLabel("ص ف ح ة", 12, font);
    expect(word.items).toHaveLength(1);
    expect(word.width).toBeGreaterThan(10);
    expect(apart.width).toBeGreaterThan(word.width);
  });

  it("draws full Arabic sentences, ligatures and marks onto a real page", async () => {
    const { doc, font, page } = await setup();
    for (const [index, text] of ["الصفحة الأولى، لا إله إلا الله؟", "بلاط لأ ولا", "صفحة ١ من ١٠", "Page ٣ of ١٠"].entries()) {
      layoutLabel(text, 12, font).draw(page, { x: 10, y: 150 - index * 30, font, color: rgb(0.1, 0.1, 0.1) });
    }
    expect((await doc.save()).length).toBeGreaterThan(2000);
  });

  it("drops characters the built-in font cannot encode instead of failing", async () => {
    const { doc, font, page } = await setup();
    const layout = layoutLabel("Page 😀 1", 12, font);
    layout.draw(page, { x: 10, y: 10, font });
    expect(layout.width).toBeGreaterThan(0);
    expect(await doc.save()).toBeInstanceOf(Uint8Array);
  });
});
