import { describe, expect, it, vi } from "vitest";
import { renderPdfPagesToImages } from "../shared/pdf-page-images";

async function setup(pageCount: number, renderUri = (i: number) => `file:///cache/thumb-${i}.png`) {
  const lib = await import("pdf-lib");
  const doc = await lib.PDFDocument.create();
  for (let i = 0; i < pageCount; i++) doc.addPage([200, 300]);
  const pdfBytes = await doc.save();
  const renderPage = vi.fn(async (_uri: string, index: number) => ({ uri: renderUri(index) }));
  const copyFile = vi.fn(async (_from: string, _to: string) => {});
  const base = { lib, pdfBytes, sourceUri: "file:///doc.pdf", directory: "file:///docs/", stamp: 7, renderPage, copyFile };
  return { base, renderPage, copyFile };
}

describe("renderPdfPagesToImages", () => {
  it("renders every page when the range is empty and names files by page number", async () => {
    const { base, renderPage, copyFile } = await setup(3);
    const result = await renderPdfPagesToImages({ ...base, range: "" });
    expect(result).toEqual({
      ok: true,
      mimeType: "image/png",
      uris: [
        "file:///docs/PrintPilot-Page-7-001.png",
        "file:///docs/PrintPilot-Page-7-002.png",
        "file:///docs/PrintPilot-Page-7-003.png",
      ],
    });
    expect(renderPage).toHaveBeenCalledTimes(3);
    expect(copyFile).toHaveBeenCalledTimes(3);
  });

  it("renders only the requested pages, keeping their real numbers in the names", async () => {
    const { base, renderPage } = await setup(6);
    const result = await renderPdfPagesToImages({ ...base, range: "2, 5-6" });
    if (!result.ok) throw new Error("expected pages");
    expect(result.uris.map((uri) => uri.slice(-7))).toEqual(["002.png", "005.png", "006.png"]);
    expect(renderPage.mock.calls.map((call: unknown[]) => call[1])).toEqual([1, 4, 5]);
  });

  it("follows the extension the renderer produced", async () => {
    const { base } = await setup(1, () => "file:///cache/page.JPEG");
    const result = await renderPdfPagesToImages({ ...base, range: "" });
    expect(result).toEqual({ ok: true, mimeType: "image/jpeg", uris: ["file:///docs/PrintPilot-Page-7-001.jpg"] });
  });

  it("reports an out-of-range request with the page count and renders nothing", async () => {
    const { base, renderPage } = await setup(3);
    expect(await renderPdfPagesToImages({ ...base, range: "1-9" })).toEqual({ ok: false, reason: "invalid-range", total: 3 });
    expect(await renderPdfPagesToImages({ ...base, range: "x" })).toEqual({ ok: false, reason: "invalid-range", total: 3 });
    expect(renderPage).not.toHaveBeenCalled();
  });

  it("throws when the platform cannot render pages", async () => {
    const { base } = await setup(2);
    await expect(
      renderPdfPagesToImages({ ...base, range: "", renderPage: async () => null }),
    ).rejects.toThrow("rendering is unavailable");
  });

  it("calls onEach once per page before rendering it", async () => {
    const { base } = await setup(2);
    const onEach = vi.fn();
    await renderPdfPagesToImages({ ...base, range: "", onEach });
    expect(onEach).toHaveBeenCalledTimes(2);
  });
});
