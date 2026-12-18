import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("forced LTR layout base", () => {
  const src = readFileSync("app/_layout.tsx", "utf8");
  it("pins the root direction and disables native RTL", () => {
    expect(src).toContain('direction: "ltr"');
    expect(src).toContain("I18nManager.allowRTL(false)");
  });
});
