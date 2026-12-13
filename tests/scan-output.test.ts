import { describe, expect, it } from "vitest";
// @ts-ignore pdf-lib ships no types for its ESM bundle path
import { PDFDocument, degrees } from "pdf-lib/dist/pdf-lib.esm.js";
import { base64ToBytes } from "../shared/pdf-encoding";
import { saveReviewedScan, storeScannedPages, type ScanFileIo } from "../shared/scan-output";

const JPEG = "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAAIAAgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD3+iiigD//2Q==";

const memoryIo = () => {
  const files = new Map<string, string>();
  const io: ScanFileIo = {
    readBase64: async (uri) => {
      const value = files.get(uri);
      if (value === undefined) throw new Error(`missing ${uri}`);
      return value;
    },
    writeBase64: async (uri, base64) => {
      files.set(uri, base64);
    },
  };
  return { files, io };
};

describe("storeScannedPages", () => {
  it("writes numbered files and keeps the page order and ids", async () => {
    const { files, io } = memoryIo();
    const pages = await storeScannedPages({
      pages: [{ bytes: base64ToBytes(JPEG), mimeType: "image/jpeg" }, { bytes: new Uint8Array([1, 2, 3]), mimeType: "image/png" }],
      directory: "mem://",
      stamp: 5,
      io,
    });
    expect(pages.map((page) => page.uri)).toEqual(["mem://PrintPilot-ScanPage-5-01.jpg", "mem://PrintPilot-ScanPage-5-02.png"]);
    expect(pages[0].id).toBe("5-0");
    expect(pages[1]).toMatchObject({ blank: false, skew: 0, rotation: 0 });
    expect(files.size).toBe(2);
  });
});

describe("saveReviewedScan", () => {
  const prepare = async () => {
    const env = memoryIo();
    const pages = await storeScannedPages({
      pages: [1, 2].map(() => ({ bytes: base64ToBytes(JPEG), mimeType: "image/jpeg" })),
      directory: "mem://",
      stamp: 1,
      io: env.io,
    });
    return { ...env, pages };
  };
  const base = { dpi: 300, deskew: false, directory: "mem://out/", stamp: 9, pdfLib: { PDFDocument, degrees } };

  it("builds one PDF with a page per scan", async () => {
    const { io, files, pages } = await prepare();
    const saved = await saveReviewedScan({ ...base, pages, dropBlank: false, format: "pdf", io });
    expect(saved).toMatchObject({ uris: ["mem://out/PrintPilot-Scan-9.pdf"], mimeType: "application/pdf", pageCount: 2 });
    const pdf = await PDFDocument.load(base64ToBytes(files.get(saved.uris[0])!));
    expect(pdf.getPageCount()).toBe(2);
  });

  it("writes numbered JPEG files", async () => {
    const { io, pages } = await prepare();
    const saved = await saveReviewedScan({ ...base, pages, dropBlank: false, format: "jpg", io });
    expect(saved.uris).toEqual(["mem://out/PrintPilot-Scan-9-01.jpg", "mem://out/PrintPilot-Scan-9-02.jpg"]);
    expect(saved.mimeType).toBe("image/jpeg");
  });

  it("refuses to save when every page was dropped", async () => {
    const { io, pages } = await prepare();
    await expect(
      saveReviewedScan({ ...base, pages: pages.map((page) => ({ ...page, blank: true })), dropBlank: true, format: "pdf", io }),
    ).rejects.toThrow(/No pages/);
  });
});
