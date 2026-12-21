import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { contentLayout } from "../shared/layout";

describe("contentLayout", () => {
  it("keeps phones full width with two tile columns", () => {
    for (const width of [320, 390, 430, 599]) {
      expect(contentLayout(width)).toEqual({ maxWidth: undefined, tileColumns: 2, tileWidth: "47%" });
    }
  });
  it("centres content on small tablets and portrait tablets with three columns", () => {
    for (const width of [600, 768, 834, 899]) {
      expect(contentLayout(width)).toEqual({ maxWidth: 720, tileColumns: 3, tileWidth: "31%" });
    }
  });
  it("caps the width on large tablets and landscape with four columns", () => {
    for (const width of [900, 1024, 1280, 1920]) {
      expect(contentLayout(width)).toEqual({ maxWidth: 960, tileColumns: 4, tileWidth: "23%" });
    }
  });
  it("a phone in landscape gets the tablet layout", () => {
    expect(contentLayout(844).tileColumns).toBe(3);
  });
  it("tile widths plus gaps always fit one row", () => {
    for (const width of [390, 768, 1280]) {
      const { tileColumns, tileWidth } = contentLayout(width);
      expect(parseInt(tileWidth) * tileColumns).toBeLessThan(100);
    }
  });
});

describe("app configuration", () => {
  it("does not lock the app to portrait, so tablets and rotation work", () => {
    const config = readFileSync("app.config.ts", "utf8");
    expect(config).toContain('orientation: "default"');
    expect(config).not.toContain('orientation: "portrait"');
    expect(config).toContain("supportsTablet: true");
  });
});

describe("scan page preview", () => {
  it("reads the live window width (rotation) and caps the page width", () => {
    const src = readFileSync("components/scan-page-preview.tsx", "utf8");
    expect(src).toContain("useWindowDimensions()");
    expect(src).not.toContain("Dimensions.get(");
    expect(src).toContain("MAX_PAGE_WIDTH");
  });
});
