import { describe, expect, it } from "vitest";
import { MAX_PDF_BYTES, isTooLargeForPdfTools, tooLargeMessage } from "../shared/file-limits";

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
