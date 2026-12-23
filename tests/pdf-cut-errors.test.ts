import { describe, expect, it } from "vitest";
import { classifyCutError, CutCancelled, isCutCancelled } from "../shared/pdf-cut-errors";

describe("classifying a failed cut", () => {
  it("recognises the native engine's own reasons", () => {
    expect(classifyCutError(new Error("ENCRYPTED"))).toBe("encrypted");
    expect(classifyCutError({ code: "PDF_EXTRACT_FAILED", message: "RANGE_OUT_OF_BOUNDS" })).toBe("range");
    expect(classifyCutError(new Error("PDF_OPEN_FAILED"))).toBe("open");
    expect(classifyCutError(new Error("NATIVE_UNAVAILABLE"))).toBe("native-missing");
  });

  it("recognises a full disk", () => {
    expect(classifyCutError(new Error("No space left on device"))).toBe("no-space");
    expect(classifyCutError({ code: "ENOSPC", message: "write failed" })).toBe("no-space");
  });

  it("recognises running out of memory and Hermes' string cap", () => {
    expect(classifyCutError(new Error("String length exceeds limit: 268435456"))).toBe("too-big");
    expect(classifyCutError(new Error("java.lang.OutOfMemoryError: Failed to allocate"))).toBe("memory");
  });

  it("falls back to unknown instead of guessing", () => {
    expect(classifyCutError(new Error("Cannot cut this PDF"))).toBe("unknown");
    expect(classifyCutError(null)).toBe("unknown");
    expect(classifyCutError("")).toBe("unknown");
  });
});

describe("telling a cancel apart from a failure", () => {
  it("sees its own cancellation", () => {
    const cancelled = new CutCancelled();
    expect(isCutCancelled(cancelled)).toBe(true);
    expect(classifyCutError(cancelled)).toBe("cancelled");
  });

  it("does not treat a real failure as a cancel", () => {
    expect(isCutCancelled(new Error("ENCRYPTED"))).toBe(false);
    expect(isCutCancelled(undefined)).toBe(false);
  });
});

import { technicalDetail } from "../shared/pdf-cut-errors";
describe("technicalDetail", () => {
  it("joins code and message and trims long text", () => {
    expect(technicalDetail({ code: "PDF_OPEN_FAILED", message: "SecurityException: denied" })).toBe("PDF_OPEN_FAILED SecurityException: denied");
    expect(technicalDetail("x".repeat(500)).length).toBe(160);
    expect(technicalDetail(null)).toBe("");
  });
});
