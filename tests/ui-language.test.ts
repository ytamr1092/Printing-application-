import { describe, expect, it } from "vitest";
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
