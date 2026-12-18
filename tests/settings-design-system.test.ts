import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const src = readFileSync("components/printpilot-shell/components/settings-screen.tsx", "utf8");

describe("settings screen on the design system", () => {
  it("uses the shared Card, SectionTitle and Button", () => {
    expect(src).toContain('from "@/design-system/components"');
    expect(src).toContain("<SectionTitle compact>");
    expect(src).toContain("<Button");
    expect(src).not.toContain("function Card(");
    expect(src).not.toContain("function SectionLabel(");
  });

  it("uses the shared Field and Segmented instead of local copies", () => {
    expect(src).toContain("<Field");
    expect(src).toContain("<Segmented");
    expect(src).not.toContain("function Segmented");
    expect(src).not.toContain("<TextInput");
  });

  it("keeps the flat look: cards have no shadow", () => {
    expect(src).toContain("<Card elevated={false}>");
  });

  it("does not set a native RTL direction on the screen (the app base is LTR and rows are flipped by hand)", () => {
    expect(src).not.toMatch(/direction:\s*direction\.dir/);
  });
});
