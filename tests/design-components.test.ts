import React from "react";
import { act, create, type ReactTestInstance } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";
import { createDesignTokens } from "@/design-system";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("react-native", async () => {
  const reactModule = await import("react");
  const ReactApi = reactModule.default ?? reactModule;
  const host =
    (tag: string) =>
    ({ children, onPress, ...props }: Record<string, any>) =>
      ReactApi.createElement(tag, { ...props, ...(onPress ? { onClick: onPress } : {}) }, children);
  return {
    Platform: { OS: "android" },
    Pressable: host("button"),
    StyleSheet: { create: (s: unknown) => s },
    Text: host("span"),
    TextInput: host("input"),
    View: host("div"),
    useWindowDimensions: () => ({ width: 390, height: 800 }),
  };
});

let current = createDesignTokens("charcoal", "dark", false);
vi.mock("@/design-system/use-design-tokens", () => ({ useDesignTokens: () => current }));

import { Button, Card, Field, Pill, SectionHeader, SectionTitle, Segmented, Tile, TileGrid } from "@/design-system/components";
import { sectionHeaderRowStyle, tileGridStyle, tileStyle, tileTitleStyle, withAlpha, fieldStyle, segmentStyle, segmentedStyle, buttonStyle, buttonTextStyle, cardStyle, pillStyle, sectionTitleStyle } from "@/design-system/components/styles";

function nodeText(node: ReactTestInstance | string): string {
  return typeof node === "string" ? node : node.children.map(nodeText).join("");
}
function render(el: React.ReactElement) {
  let r!: ReturnType<typeof create>;
  act(() => {
    r = create(el);
  });
  return r;
}

describe("design components", () => {
  it("Button renders its title, is a button for screen readers and fires onPress", () => {
    const onPress = vi.fn();
    const r = render(React.createElement(Button, { title: "Print", onPress }));
    const button = r.root.findByType("button");
    expect(nodeText(button)).toBe("Print");
    expect(button.props.accessibilityRole).toBe("button");
    act(() => button.props.onClick());
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("disabled Button reports its state and never looks pressable", () => {
    const r = render(React.createElement(Button, { title: "Print", disabled: true }));
    const button = r.root.findByType("button");
    expect(button.props.accessibilityState).toEqual({ disabled: true });
    expect(button.props.disabled).toBe(true);
  });

  it("Pill exposes selected state", () => {
    const r = render(React.createElement(Pill, { label: "300", selected: true }));
    expect(r.root.findByType("button").props.accessibilityState).toEqual({ selected: true });
  });

  it("SectionTitle is a header and Card wraps its children", () => {
    const r = render(
      React.createElement(Card, null, React.createElement(SectionTitle, null, "Tools")),
    );
    const title = r.root.findByType("span");
    expect(title.props.accessibilityRole).toBe("header");
    expect(nodeText(title)).toBe("Tools");
  });
});

describe("style builders", () => {
  const t = createDesignTokens("gymrise", "light", false);

  it("buttons are at least 44 high and use palette colours", () => {
    const s = buttonStyle(t, "primary", {});
    expect(s.minHeight).toBeGreaterThanOrEqual(44);
    expect(s.backgroundColor).toBe(t.color.action.fill);
    expect(buttonTextStyle(t, "primary").color).toBe(t.color.action.ink);
  });

  it("interaction states change opacity only", () => {
    const rest = buttonStyle(t, "primary", {});
    const pressed = buttonStyle(t, "primary", { pressed: true });
    const disabled = buttonStyle(t, "primary", { disabled: true });
    expect(pressed.opacity).toBeLessThan(rest.opacity);
    expect(disabled.opacity).toBeLessThan(pressed.opacity);
    expect({ ...pressed, opacity: 1 }).toEqual({ ...rest, opacity: 1 });
  });

  it("selected and idle pills differ in colour", () => {
    expect(pillStyle(t, true, {}).backgroundColor).not.toBe(pillStyle(t, false, {}).backgroundColor);
  });

  it("leaves rows to the root direction and flips text alignment for Arabic only", () => {
    const en = createDesignTokens("charcoal", "dark", false);
    const ar = createDesignTokens("charcoal", "dark", true);
    expect(buttonStyle(en, "primary", {}).flexDirection).toBe("row");
    expect(buttonStyle(ar, "primary", {}).flexDirection).toBe("row");
    expect(sectionTitleStyle(en).textAlign).toBe("left");
    expect(sectionTitleStyle(ar).textAlign).toBe("right");
    expect(sectionTitleStyle(ar).writingDirection).toBe("rtl");
    expect(cardStyle(ar).borderRadius).toBe(cardStyle(en).borderRadius);
  });

  it("follows every palette and both schemes", () => {
    for (const id of ["charcoal", "violet", "gymrise"] as const) {
      const dark = cardStyle(createDesignTokens(id, "dark", false)).backgroundColor;
      const light = cardStyle(createDesignTokens(id, "light", false)).backgroundColor;
      expect(dark).not.toBe(light);
    }
  });
});

describe("flat cards and compact titles", () => {
  const t = createDesignTokens("charcoal", "dark", false);
  it("elevated={false} removes the shadow and nothing else", () => {
    const on = cardStyle(t);
    const off = cardStyle(t, { elevated: false });
    expect(on.elevation).toBeGreaterThan(0);
    expect((off as Record<string, unknown>).elevation).toBeUndefined();
    expect(off.borderRadius).toBe(on.borderRadius);
    expect(off.padding).toBe(on.padding);
  });
  it("compact titles drop the bottom margin", () => {
    expect(sectionTitleStyle(t).marginBottom).toBeGreaterThan(0);
    expect(sectionTitleStyle(t, { compact: true }).marginBottom).toBe(0);
  });
});

describe("Field and Segmented", () => {
  it("Segmented marks the selected option and reports a change", () => {
    const onChange = vi.fn();
    const r = render(
      React.createElement(Segmented, {
        label: "Language",
        value: "ar",
        onChange,
        options: [
          { value: "ar", label: "AR" },
          { value: "en", label: "EN" },
        ],
      }),
    );
    expect(r.root.findByProps({ accessibilityRole: "radiogroup" }).props.accessibilityLabel).toBe("Language");
    const buttons = r.root.findAllByType("button");
    expect(buttons.map((b) => b.props.accessibilityState.selected)).toEqual([true, false]);
    act(() => buttons[1].props.onClick());
    expect(onChange).toHaveBeenCalledWith("en");
  });

  it("Field passes input props through and keeps the 44 touch height", () => {
    const r = render(React.createElement(Field, { value: "Sara", placeholder: "Name" }));
    const input = r.root.findByType("input");
    expect(input.props.value).toBe("Sara");
    expect(input.props.placeholder).toBe("Name");
    const t = createDesignTokens("violet", "dark", true);
    expect(fieldStyle(t).minHeight).toBeGreaterThanOrEqual(44);
    expect(fieldStyle(t).textAlign).toBe("right");
    expect(fieldStyle(createDesignTokens("violet", "dark", false)).textAlign).toBe("left");
  });

  it("segment colours and order follow theme and direction", () => {
    const en = createDesignTokens("charcoal", "dark", false);
    const ar = createDesignTokens("charcoal", "dark", true);
    expect(segmentedStyle(en).flexDirection).toBe("row");
    expect(segmentedStyle(ar).flexDirection).toBe("row");
    expect(segmentStyle(en, true).backgroundColor).toBe(en.color.action.fill);
    expect(segmentStyle(en, false).backgroundColor).toBe("transparent");
  });
});

describe("Tile, TileGrid and SectionHeader", () => {
  it("Tile is one button labelled with title and hint, and fires onPress", () => {
    const onPress = vi.fn();
    const r = render(
      React.createElement(Tile, { title: "Print", hint: "Send to printer", tint: "#1F6B47", icon: null, onPress }),
    );
    const button = r.root.findByType("button");
    expect(button.props.accessibilityLabel).toBe("Print. Send to printer");
    act(() => button.props.onClick());
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("SectionHeader is a header; TileGrid renders its tiles", () => {
    const r = render(
      React.createElement(
        React.Fragment,
        null,
        React.createElement(SectionHeader, null, "Tools"),
        React.createElement(TileGrid, null, React.createElement(Tile, { title: "A", hint: "a", tint: "#06B4F0", icon: null, onPress: () => {} })),
      ),
    );
    expect(r.root.findAllByProps({ accessibilityRole: "header" }).length).toBeGreaterThan(0);
    expect(r.root.findAllByType("button")).toHaveLength(1);
  });

  it("the grid and header are plain rows; the root direction makes them start at the reading start", () => {
    const en = createDesignTokens("charcoal", "dark", false);
    const ar = createDesignTokens("charcoal", "dark", true);
    expect(tileGridStyle(en).flexDirection).toBe("row");
    expect(tileGridStyle(ar).flexDirection).toBe("row");
    expect(sectionHeaderRowStyle(ar).flexDirection).toBe("row");
    expect(tileStyle(ar, "#1F6B47", {}).alignItems).toBe("flex-start");
    expect(tileStyle(en, "#1F6B47", {}).alignItems).toBe("flex-start");
    expect(tileTitleStyle(ar).textAlign).toBe("right");
  });

  it("tints a palette colour and leaves non-hex colours alone", () => {
    expect(withAlpha("#1F6B47", "14")).toBe("#1F6B4714");
    expect(withAlpha("rgba(0,0,0,0.5)", "14")).toBe("rgba(0,0,0,0.5)");
  });

  it("pressing only changes scale and opacity", () => {
    const t = createDesignTokens("gymrise", "dark", false);
    const rest = tileStyle(t, "#06B4F0", {});
    const pressed = tileStyle(t, "#06B4F0", { pressed: true });
    expect(pressed.opacity).toBeLessThan(rest.opacity);
    expect({ ...pressed, transform: [], opacity: 1 }).toEqual({ ...rest, transform: [], opacity: 1 });
  });
});

import { bottomNavInk, bottomNavItemStyle, bottomNavStyle } from "../design-system/components/styles";
describe("bottom navigation styles", () => {
  const t = createDesignTokens("charcoal", "dark", true);
  it("fills only the selected tab and keeps a minimum bottom gap", () => {
    expect(bottomNavItemStyle(t, true, false).backgroundColor).toBe(t.color.nav.fill);
    expect(bottomNavItemStyle(t, false, false).backgroundColor).toBe("transparent");
    expect(bottomNavInk(t, true)).toBe(t.color.nav.ink);
    expect(bottomNavInk(t, false)).toBe(t.color.text.muted);
    expect(bottomNavStyle(t, 0).paddingBottom).toBe(8);
    expect(bottomNavStyle(t, 30).paddingBottom).toBe(30);
  });
});
