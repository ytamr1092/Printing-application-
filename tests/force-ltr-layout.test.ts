import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("root layout direction", () => {
  const src = readFileSync("app/_layout.tsx", "utf8");
  it("takes the direction from the in-app language, not the phone's locale", () => {
    expect(src).toContain('direction: language === "ar" ? "rtl" : "ltr"');
    expect(src).toContain("I18nManager.allowRTL(false)");
  });
});

describe("no hand-flipped rows", () => {
  it("does not flip flexDirection or alignItems by language anywhere", () => {
    const files = [
      "app/(tabs)/index.tsx",
      "components/tool-workflow-screen.tsx",
      "components/home/home-parts.tsx",
      "components/home/scan-panel.tsx",
      "components/home/media-tools-screen.tsx",
      "components/home/scan-review-screen.tsx",
      "components/home/workspace-header.tsx",
      "components/scan-report-card.tsx",
      "components/page-grid-editor.tsx",
      "components/scan-page-preview.tsx",
    ];
    for (const f of files) {
      const text = readFileSync(f, "utf8");
      expect(text, f).not.toMatch(/"row-reverse"/);
      expect(text, f).not.toMatch(/\? "flex-end" : "flex-start"/);
    }
  });
});

describe("keyboard", () => {
  it("lifts the whole app above the keyboard (edge-to-edge Android does not resize)", () => {
    const src = readFileSync("app/_layout.tsx", "utf8");
    expect(src).toContain("KeyboardAvoidingView");
    expect(src).toContain('behavior="padding"');
  });
  it("keeps a gap between the field and the keyboard while it is open", () => {
    const src = readFileSync("app/_layout.tsx", "utf8");
    expect(src).toContain("keyboardDidShow");
    expect(src).toContain("paddingBottom: shown ? KEYBOARD_GAP : 0");
  });
});
