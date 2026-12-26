import { describe, expect, it } from "vitest";
import { dropKindOf, planDrop } from "../shared/drop-files";

const f = (name: string, mimeType?: string) => ({ uri: `file:///${name}`, name, mimeType });

describe("dropKindOf", () => {
  it("uses the mime type and falls back to the extension", () => {
    expect(dropKindOf(f("a", "application/pdf"))).toBe("pdf");
    expect(dropKindOf(f("scan.PDF"))).toBe("pdf");
    expect(dropKindOf(f("p", "image/webp"))).toBe("image");
    expect(dropKindOf(f("p.heic"))).toBe("image");
    expect(dropKindOf(f("clip", "video/mp4"))).toBe("video");
    expect(dropKindOf(f("notes.txt", "text/plain"))).toBe("other");
  });
});

describe("planDrop", () => {
  it("keeps one kind and counts what was left out", () => {
    const plan = planDrop([f("a.pdf"), f("b.png"), f("c.pdf"), f("d.mp4")]);
    expect(plan.kind).toBe("pdf");
    expect(plan.files.map((file) => file.name)).toEqual(["a.pdf", "c.pdf"]);
    expect(plan.skipped).toBe(2);
    expect(plan.onlyVideos).toBe(false);
  });
  it("reports a drop that is only videos or unsupported", () => {
    expect(planDrop([f("v.mp4")])).toMatchObject({ kind: null, files: [], onlyVideos: true });
    expect(planDrop([f("n.txt")])).toMatchObject({ kind: null, onlyVideos: false, skipped: 1 });
    expect(planDrop([])).toMatchObject({ kind: null, onlyVideos: false });
  });
});
