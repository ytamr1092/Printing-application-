import { describe, expect, it } from "vitest";
import { getNumberingPages, NUMBER_FORMAT_PRESETS, parsePageList } from "../shared/numbering";

describe("numbering page lists", () => {
  it("reads single pages and ranges", () => {
    expect([...parsePageList("1, 5-6", 10)].sort((a, b) => a - b)).toEqual([1, 5, 6]);
    expect([...parsePageList("3–4،8 9", 10)].sort((a, b) => a - b)).toEqual([3, 4, 8, 9]);
  });

  it("ignores junk, pages outside the file, and reversed ranges", () => {
    expect(parsePageList("", 10).size).toBe(0);
    expect(parsePageList("abc, 0, 99", 10).size).toBe(0);
    expect([...parsePageList("6-4", 10)].sort((a, b) => a - b)).toEqual([4, 5, 6]);
    expect([...parsePageList("8-20", 10)].sort((a, b) => a - b)).toEqual([8, 9, 10]);
  });

  it("leaves skipped pages out of the numbered pages", () => {
    expect(getNumberingPages(6, 1, 6, "all", new Set([1, 4]))).toEqual([2, 3, 5, 6]);
    expect(getNumberingPages(6, 1, 6, "odd", new Set([3]))).toEqual([1, 5]);
  });

  it("offers formats that all use the number", () => {
    expect(NUMBER_FORMAT_PRESETS.length).toBeGreaterThanOrEqual(7);
    for (const preset of NUMBER_FORMAT_PRESETS) expect(preset.value).toContain("{n}");
  });
});
