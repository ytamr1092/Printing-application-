import { describe, expect, it } from "vitest";
import {
  COMPRESS_PRESETS,
  compressPdf,
  pdfToOffice,
  convertedFileName,
  formatBytes,
  savedPercent,
  TRANSFER_LABELS,
  transferTargets,
  workflowTransferTargets,
  worthKeeping,
  type MediaToolsBridge,
} from "../shared/media-tools";

// A 2x2 white JPEG.
const TINY_JPEG = Uint8Array.from(Buffer.from("/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDABALDA4MChAODQ4SERATGCgaGBYWGDEjJR0oOjM9PDkzODdASFxOQERXRTc4UG1RV19iZ2hnPk1xeXBkeFxlZ2P/2wBDARESEhgVGC8aGi9jQjhCY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2P/wAARCAACAAIDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD0CiiigD//2Q==", "base64"));

describe("media tool helpers", () => {
  it("formats sizes", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(2048)).toBe("2.0 KB");
    expect(formatBytes(5 * 1024 * 1024)).toBe("5.00 MB");
    expect(formatBytes(-1)).toBe("—");
  });
  it("computes the saved percentage", () => {
    expect(savedPercent(1000, 400)).toBe(60);
    expect(savedPercent(1000, 1200)).toBe(-20);
    expect(savedPercent(0, 10)).toBe(0);
  });
  it("keeps a compressed copy only when it is clearly smaller", () => {
    expect(worthKeeping(1000, 500)).toBe(true);
    expect(worthKeeping(1000, 990)).toBe(false);
    expect(worthKeeping(1000, 1500)).toBe(false);
  });
  it("renames converted images", () => {
    expect(convertedFileName("photo.PNG", "jpeg")).toBe("photo.jpg");
    expect(convertedFileName("a.b.jpg", "png")).toBe("a.b.png");
    expect(convertedFileName("noext", "png")).toBe("noext.png");
  });
  it("gets stronger from light to strong", () => {
    expect(COMPRESS_PRESETS.light.quality).toBeGreaterThan(COMPRESS_PRESETS.strong.quality);
    expect(COMPRESS_PRESETS.light.maxSide).toBeGreaterThan(COMPRESS_PRESETS.strong.maxSide);
  });
});

describe("transferTargets", () => {
  it("offers PDF tools for a compressed PDF", () => {
    expect(transferTargets("compress", 1)).toEqual(["print", "numbering", "merge", "cut", "pages", "extract", "pageimages"]);
    expect(transferTargets("compress", 0)).toEqual([]);
  });
  it("offers images-to-PDF for converted images, and print only for one image", () => {
    expect(transferTargets("convert", 1)).toEqual(["images", "print"]);
    expect(transferTargets("convert", 3)).toEqual(["images"]);
  });
});

describe("workflowTransferTargets", () => {
  it("offers the other PDF tools for a single PDF result, but not the producing tool", () => {
    const pdf = { uri: "file:///a.pdf", mimeType: "application/pdf" };
    expect(workflowTransferTargets("merge", pdf)).toEqual(["print", "numbering", "cut", "pages", "extract", "pageimages", "compress"]);
    expect(workflowTransferTargets("numbering", pdf)).toEqual(["print", "merge", "cut", "pages", "extract", "pageimages", "compress"]);
    expect(workflowTransferTargets("cut", { uri: "file:///a.pdf" })).toEqual(["print", "numbering", "merge", "pages", "extract", "pageimages", "compress"]);
  });
  it("offers images-to-PDF for extracted images", () => {
    expect(workflowTransferTargets("extract", { uri: "file:///1.png", uris: ["file:///1.png", "file:///2.png"], mimeType: "image/png" })).toEqual(["images"]);
    expect(workflowTransferTargets("images", { uri: "file:///1.png", mimeType: "image/png" })).toEqual(["print"]);
  });
  it("supports results that provide only a URI array", () => {
    expect(workflowTransferTargets("extract", { uris: ["file:///1.png", "file:///2.png"], mimeType: "image/png" })).toEqual(["images"]);
    expect(workflowTransferTargets("merge", { uris: ["file:///result.pdf"], mimeType: "application/pdf" })).toEqual(["print", "numbering", "cut", "pages", "extract", "pageimages", "compress"]);
  });
  it("offers nothing without a file", () => {
    expect(workflowTransferTargets("merge", null)).toEqual([]);
  });
  it("offers only Merge for several PDFs (for example the files of a split)", () => {
    expect(workflowTransferTargets("cut", { uri: "a.pdf", uris: ["a.pdf", "b.pdf"], mimeType: "application/pdf" })).toEqual(["merge"]);
    expect(workflowTransferTargets("merge", { uris: ["a.pdf", "b.pdf"], mimeType: "application/pdf" })).toEqual([]);
  });
});

describe("compressPdf", () => {
  it("rebuilds one page per source page at the original size", async () => {
    const lib = await import("pdf-lib");
    const calls: Array<[number, number, number]> = [];
    const bridge = {
      pdfPageCount: async () => 3,
      renderPdfPage: async (_uri: string, index: number, maxSide: number, quality: number) => {
        calls.push([index, maxSide, quality]);
        return { uri: `file:///p${index}.jpg`, width: 1, height: 1, pointsWidth: 595, pointsHeight: 842, bytes: 10 };
      },
    } as unknown as MediaToolsBridge;
    const progress: number[] = [];
    let written: Uint8Array | null = null;
    const result = await compressPdf({
      bridge,
      pdfLib: lib,
      io: {
        readBytes: async () => TINY_JPEG,
        writeBytes: async (_name, bytes) => {
          written = bytes;
          return "file:///out.pdf";
        },
      },
      uri: "file:///in.pdf",
      level: "medium",
      outputName: "out.pdf",
      onProgress: (done) => progress.push(done),
    });
    expect(result).toMatchObject({ uri: "file:///out.pdf", pages: 3 });
    expect(calls.map((c) => c[0])).toEqual([0, 1, 2]);
    expect(calls[0].slice(1)).toEqual([COMPRESS_PRESETS.medium.maxSide, COMPRESS_PRESETS.medium.quality]);
    expect(progress[progress.length - 1]).toBe(3);
    const reopened = await lib.PDFDocument.load(written!);
    expect(reopened.getPageCount()).toBe(3);
    expect(reopened.getPage(0).getSize()).toEqual({ width: 595, height: 842 });
  });

  it("stops when cancelled", async () => {
    const lib = await import("pdf-lib");
    const bridge = {
      pdfPageCount: async () => 2,
      renderPdfPage: async () => {
        throw new Error("should not render");
      },
    } as unknown as MediaToolsBridge;
    await expect(
      compressPdf({
        bridge,
        pdfLib: lib,
        io: { readBytes: async () => TINY_JPEG, writeBytes: async () => "x" },
        uri: "u",
        level: "light",
        outputName: "o.pdf",
        isCancelled: () => true,
      }),
    ).rejects.toThrow("Cancelled");
  });
});

describe("pdfToOffice", () => {
  const bridge = {
    pdfPageCount: async () => 2,
    renderPdfPage: async (_uri: string, index: number) => ({
      uri: `file:///p${index}.jpg`,
      width: 2,
      height: 2,
      pointsWidth: 595,
      pointsHeight: 842,
      bytes: 10,
    }),
  } as unknown as MediaToolsBridge;
  const run = async (kind: "docx" | "pptx") => {
    let written: Uint8Array | null = null;
    const result = await pdfToOffice({
      bridge,
      io: {
        readBytes: async () => TINY_JPEG,
        writeBytes: async (_name, bytes) => {
          written = bytes;
          return "file:///out";
        },
      },
      uri: "file:///in.pdf",
      kind,
      quality: "normal",
      outputName: `out.${kind}`,
    });
    return { result, written: written! as Uint8Array };
  };
  const names = (zip: Uint8Array) => {
    const text = new TextDecoder("latin1").decode(zip);
    return [...text.matchAll(/(?:word|ppt|_rels|\[Content_Types\])[A-Za-z0-9_\-./\[\]]*/g)].map((m) => m[0]);
  };
  it("builds a .docx zip with one picture per page", async () => {
    const { result, written } = await run("docx");
    expect(result.pages).toBe(2);
    expect(written[0]).toBe(0x50); // PK
    const all = names(written);
    expect(all).toContain("word/document.xml");
    expect(all).toContain("word/media/image2.jpeg");
  });
  it("builds a .pptx zip with one slide per page", async () => {
    const { written } = await run("pptx");
    const all = names(written);
    expect(all).toContain("ppt/slides/slide2.xml");
    expect(all).toContain("ppt/theme/theme1.xml");
  });
});

describe("every transfer target has a label in both languages", () => {
  it("covers all targets a PDF result can offer", () => {
    for (const target of workflowTransferTargets("images", { uri: "file:///a.pdf", mimeType: "application/pdf" })) {
      expect(TRANSFER_LABELS[target][0].length).toBeGreaterThan(0);
      expect(TRANSFER_LABELS[target][1].length).toBeGreaterThan(0);
    }
  });
});
