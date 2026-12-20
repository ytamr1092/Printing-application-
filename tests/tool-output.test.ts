import { describe, expect, it } from "vitest";
import { toolOutputUri } from "@/shared/tool-output";

describe("toolOutputUri", () => {
  it("keeps the established file-name shape", () => {
    expect(toolOutputUri("file:///docs/", "Merged", 123, "pdf")).toBe("file:///docs/PrintPilot-Merged-123.pdf");
    expect(toolOutputUri("file:///c/", "ID-Card", 5, "pdf")).toBe("file:///c/PrintPilot-ID-Card-5.pdf");
    expect(toolOutputUri("file:///c/", "diagnosis", 7, "txt")).toBe("file:///c/PrintPilot-diagnosis-7.txt");
  });
  it("does not print the word null when no folder is available", () => {
    expect(toolOutputUri(null, "X", 1, "pdf")).toBe("PrintPilot-X-1.pdf");
  });
  it("adds the missing slash when the folder does not end with one", () => {
    expect(toolOutputUri("file:///docs", "Merged", 1, "pdf")).toBe("file:///docs/PrintPilot-Merged-1.pdf");
    expect(toolOutputUri("file:///docs//", "Merged", 1, "pdf")).toBe("file:///docs//PrintPilot-Merged-1.pdf");
  });
  it("treats an empty folder like no folder", () => {
    expect(toolOutputUri("", "X", 1, "pdf")).toBe("PrintPilot-X-1.pdf");
    expect(toolOutputUri(undefined, "X", 1, "pdf")).toBe("PrintPilot-X-1.pdf");
  });
});
