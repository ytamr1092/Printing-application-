import { describe, expect, it, vi } from "vitest";

// app-text only needs the two native components to exist; the real package is Flow source.
vi.mock("react-native", () => ({ Text: () => null, TextInput: () => null }));

import { defaultTextDirection, getUiLanguage, setUiLanguage } from "../shared/ui-language";
import { withAppFont } from "../components/app-text";

describe("interface language direction", () => {
  it("aligns Arabic from the right and English from the left", () => {
    expect(defaultTextDirection("ar")).toEqual({ textAlign: "right", writingDirection: "rtl" });
    expect(defaultTextDirection("en")).toEqual({ textAlign: "left", writingDirection: "ltr" });
  });

  it("gives app text the current language's alignment unless the style sets one", () => {
    setUiLanguage("ar");
    expect(getUiLanguage()).toBe("ar");
    expect(withAppFont({ fontSize: 14 })).toMatchObject({ textAlign: "right", writingDirection: "rtl" });
    setUiLanguage("en");
    expect(withAppFont({ fontSize: 14 })).toMatchObject({ textAlign: "left", writingDirection: "ltr" });
    expect(withAppFont([{ fontSize: 14 }, { textAlign: "center" }])).toMatchObject({ textAlign: "center" });
    setUiLanguage("ar");
  });
});

describe("logical alignment for Text", () => {
  it("aligns Arabic text to the reading start whatever physical side a style names", () => {
    setUiLanguage("ar");
    expect(withAppFont({ textAlign: "right" }, { logicalAlign: true })).toMatchObject({ textAlign: "auto", writingDirection: "rtl" });
    expect(withAppFont({ textAlign: "left" }, { logicalAlign: true })).toMatchObject({ textAlign: "auto" });
    expect(withAppFont({}, { logicalAlign: true })).toMatchObject({ textAlign: "auto" });
    expect(withAppFont({ textAlign: "center" }, { logicalAlign: true })).toMatchObject({ textAlign: "center" });
    setUiLanguage("en");
    expect(withAppFont({ textAlign: "right" }, { logicalAlign: true })).toMatchObject({ textAlign: "right" });
    setUiLanguage("ar");
  });
});
