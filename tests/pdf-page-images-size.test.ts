import { describe, expect, it } from "vitest";
import { pageImageSize } from "../shared/pdf-page-images";

describe("pageImageSize", () => {
  it("maps each preset and falls back to high", () => {
    expect(pageImageSize("standard")).toEqual({ maxWidth: 1400, maxHeight: 1960 });
    expect(pageImageSize("max").maxWidth).toBe(3000);
    expect(pageImageSize("nonsense")).toEqual({ maxWidth: 2000, maxHeight: 2800 });
  });
});
