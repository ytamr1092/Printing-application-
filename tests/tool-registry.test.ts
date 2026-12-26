import { describe, expect, it } from "vitest";
import { TOOL_INPUTS, fileKindOf, toolsAccepting } from "../shared/tool-registry";
import { TRANSFER_LABELS } from "../shared/media-tools";

describe("tool registry", () => {
  it("declares an input rule and a label for every tool", () => {
    expect(Object.keys(TOOL_INPUTS).sort()).toEqual(Object.keys(TRANSFER_LABELS).sort());
  });

  it("recognises PDFs and images by type or by extension", () => {
    expect(fileKindOf({ mimeType: "application/pdf" })).toBe("pdf");
    expect(fileKindOf({ uri: "file:///a.PDF" })).toBe("pdf");
    expect(fileKindOf({ uri: "file:///a.jpeg" })).toBe("image");
    expect(fileKindOf({ mimeType: "image/png" })).toBe("image");
    expect(fileKindOf({ uri: "file:///a.txt" })).toBeNull();
  });

  it("routes a single PDF to every PDF tool except the one that made it", () => {
    expect(toolsAccepting([{ mimeType: "application/pdf" }])).toEqual(["print", "numbering", "merge", "cut", "pages", "extract", "pageimages", "compress"]);
    expect(toolsAccepting([{ mimeType: "application/pdf" }], "cut")).not.toContain("cut");
  });

  it("routes images to Images to PDF, and a single image also to Print", () => {
    expect(toolsAccepting([{ mimeType: "image/png" }])).toEqual(["images", "print"]);
    expect(toolsAccepting([{ mimeType: "image/png" }, { mimeType: "image/jpeg" }])).toEqual(["images"]);
  });

  it("only merges several PDFs, and offers nothing for mixed or unknown files", () => {
    expect(toolsAccepting([{ uri: "a.pdf" }, { uri: "b.pdf" }])).toEqual(["merge"]);
    expect(toolsAccepting([{ uri: "a.pdf" }, { uri: "b.png" }])).toEqual([]);
    expect(toolsAccepting([{ uri: "notes.txt" }])).toEqual([]);
    expect(toolsAccepting([])).toEqual([]);
  });
});

describe("compress as a destination", () => {
  it("is offered for one PDF, never to itself, and not for several files or images", () => {
    expect(toolsAccepting([{ mimeType: "application/pdf" }], "cut")).toContain("compress");
    expect(toolsAccepting([{ mimeType: "application/pdf" }], "compress")).not.toContain("compress");
    expect(toolsAccepting([{ mimeType: "application/pdf" }, { mimeType: "application/pdf" }])).toEqual(["merge"]);
    expect(toolsAccepting([{ mimeType: "image/png" }])).not.toContain("compress");
  });
});
