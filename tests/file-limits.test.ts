import { describe, expect, it, vi } from "vitest";
import {
  estimatedOutputBytes,
  freeSpaceProblem,
  isTooLargeForNativePath,
  isTooLargeForPdfTools,
  MAX_NATIVE_PDF_BYTES,
  MAX_PDF_BYTES,
  MAX_SPLIT_FILES,
  nativeTooLargeMessage,
  ONE_FILE_PER_PAGE_MAX_PAGES,
  oneFilePerPageAllowed,
  pdfSizeVerdict,
  resolveFileSize,
  sizeUnknownMessage,
  splitFileProblem,
  tooLargeMessage,
  updateAppMessage,
} from "../shared/file-limits";

const MB = 1024 * 1024;

describe("file limits", () => {
  it("flags only files above the limit", () => {
    expect(isTooLargeForPdfTools(undefined)).toBe(false);
    expect(isTooLargeForPdfTools(MAX_PDF_BYTES)).toBe(false);
    expect(isTooLargeForPdfTools(MAX_PDF_BYTES + 1)).toBe(true);
  });
  it("states the size and the limit", () => {
    expect(tooLargeMessage(200 * 1024 * 1024, false)).toContain("200 MB");
    expect(tooLargeMessage(200 * 1024 * 1024, true)).toContain("60");
  });
});

describe("the native path's own ceiling", () => {
  it("is well above the JavaScript limit", () => {
    expect(MAX_PDF_BYTES).toBe(60 * MB);
    expect(MAX_NATIVE_PDF_BYTES).toBeGreaterThan(MAX_PDF_BYTES * 10);
  });

  it("flags only files above the native ceiling", () => {
    expect(isTooLargeForNativePath(undefined)).toBe(false);
    expect(isTooLargeForNativePath(MAX_NATIVE_PDF_BYTES)).toBe(false);
    expect(isTooLargeForNativePath(MAX_NATIVE_PDF_BYTES + 1)).toBe(true);
  });

  it("says the size, the ceiling and what to do", () => {
    expect(nativeTooLargeMessage(3 * 1024 * MB, false)).toContain("3072 MB");
    expect(nativeTooLargeMessage(3 * 1024 * MB, false)).toContain("1024 MB");
    expect(nativeTooLargeMessage(3 * 1024 * MB, true)).toContain("1024");
  });

  it("tells an old build to update the app instead of quoting the JavaScript limit", () => {
    const arabic = updateAppMessage(true);
    expect(arabic).toContain("حدّث التطبيق");
    expect(arabic).not.toContain("الحد الأقصى لهذه الأداة");
    expect(updateAppMessage(false).toLowerCase()).toContain("update the app");
    expect(sizeUnknownMessage(true)).toContain("تعذر قراءة حجم الملف");
  });
});

describe("choosing an engine from the size", () => {
  it("sends small files to the JavaScript engine", () => {
    expect(pdfSizeVerdict(1 * MB, true)).toBe("js");
    expect(pdfSizeVerdict(MAX_PDF_BYTES, false)).toBe("js");
  });

  it("sends big files to the native engine only when the build has it", () => {
    expect(pdfSizeVerdict(200 * MB, true)).toBe("native");
    expect(pdfSizeVerdict(200 * MB, false)).toBe("native-missing");
  });

  it("refuses anything above the native ceiling", () => {
    expect(pdfSizeVerdict(MAX_NATIVE_PDF_BYTES + 1, true)).toBe("too-large");
  });

  it("never reads an unknown size as small", () => {
    expect(pdfSizeVerdict(null, false)).toBe("unknown");
    expect(pdfSizeVerdict(null, true)).toBe("native");
  });
});

describe("reading the real size", () => {
  it("trusts the picker's number and does not stat the file", async () => {
    const stat = vi.fn(async () => ({ exists: true, size: 999 }));
    expect(await resolveFileSize(12 * MB, stat)).toBe(12 * MB);
    expect(stat).not.toHaveBeenCalled();
  });

  it("reads the size from disk when the picker gave none", async () => {
    const stat = vi.fn(async () => ({ exists: true, isDirectory: false, size: 200 * MB }));
    expect(await resolveFileSize(undefined, stat)).toBe(200 * MB);
    expect(stat).toHaveBeenCalledTimes(1);
  });

  it("returns null when the size cannot be read", async () => {
    expect(await resolveFileSize(undefined, async () => ({ exists: false }))).toBeNull();
    expect(await resolveFileSize(0, async () => ({ exists: true, isDirectory: true, size: 0 }))).toBeNull();
    expect(
      await resolveFileSize(undefined, async () => {
        throw new Error("unreadable");
      }),
    ).toBeNull();
    expect(await resolveFileSize(undefined, async () => null)).toBeNull();
  });
});

describe("split output caps", () => {
  it("allows a split up to the file cap and refuses one above it", () => {
    expect(MAX_SPLIT_FILES).toBe(50);
    expect(splitFileProblem(MAX_SPLIT_FILES, false)).toBeNull();
    expect(splitFileProblem(MAX_SPLIT_FILES + 1, false)).toContain("51");
    expect(splitFileProblem(MAX_SPLIT_FILES + 1, true)).toContain("50");
  });

  it("offers one file per page only up to the page threshold", () => {
    expect(oneFilePerPageAllowed(ONE_FILE_PER_PAGE_MAX_PAGES)).toBe(true);
    expect(oneFilePerPageAllowed(ONE_FILE_PER_PAGE_MAX_PAGES + 1)).toBe(false);
    expect(oneFilePerPageAllowed(0)).toBe(false);
    expect(oneFilePerPageAllowed(Number.NaN)).toBe(false);
  });
});

describe("free space preflight", () => {
  it("asks for the copied pages plus room per file, and more on the native path", () => {
    expect(estimatedOutputBytes(100 * MB, 1)).toBeGreaterThan(100 * MB);
    expect(estimatedOutputBytes(100 * MB, 10)).toBeGreaterThan(estimatedOutputBytes(100 * MB, 1));
    expect(estimatedOutputBytes(100 * MB, 1, true)).toBeGreaterThan(estimatedOutputBytes(100 * MB, 1));
  });

  it("reports a shortfall and stays quiet otherwise", () => {
    expect(freeSpaceProblem(500 * MB, 100 * MB, false)).toBeNull();
    const short = freeSpaceProblem(20 * MB, 300 * MB, false);
    expect(short).toContain("20 MB");
    expect(short).toContain("300 MB");
    expect(freeSpaceProblem(20 * MB, 300 * MB, true)).toContain("300");
  });

  it("does not block when the free space is unknown", () => {
    expect(freeSpaceProblem(0, 300 * MB, false)).toBeNull();
    expect(freeSpaceProblem(Number.NaN, 300 * MB, false)).toBeNull();
  });
});
