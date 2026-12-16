import React from "react";
import { act, create, type ReactTestInstance } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";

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
    ScrollView: host("div"),
    StyleSheet: { create: (styles: unknown) => styles, hairlineWidth: 1 },
    Text: host("span"),
    TextInput: host("input"),
    View: host("div"),
  };
});

vi.mock("@/hooks/use-colors", () => ({
  useColors: () => ({
    primary: "#2563EB",
    primaryFill: "#2563EB",
    background: "#FFFFFF",
    surface: "#F8FAFC",
    foreground: "#111111",
    muted: "#5F5F5F",
    border: "#D8E0E8",
    warning: "#8A5300",
  }),
}));

// home-parts pulls in the whole home screen's helpers; the panel only needs these two.
vi.mock("../components/home/home-parts", async () => {
  const reactModule = await import("react");
  const ReactApi = reactModule.default ?? reactModule;
  return {
    Icon: ({ name }: { name: string }) => ReactApi.createElement("i", { "data-icon": name }),
    SettingPills: ({ values, selected, onSelect }: { values: { value: string; label: string }[]; selected: string; onSelect: (value: string) => void }) =>
      ReactApi.createElement(
        "div",
        { "data-selected": selected },
        values.map((item) =>
          ReactApi.createElement("a", { key: item.value, "data-pill": item.value, onClick: () => onSelect(item.value) }, item.label),
        ),
      ),
  };
});

import { IdCardPanel, type IdPanelLabels } from "../components/home/id-card-panel";

const labels: IdPanelLabels = {
  wizard: "ID wizard", wizardHint: "Scan both sides", front: "Front", back: "Back", advanced: "Advanced",
  size: "Size", fit: "Fit", actual: "Actual", margin: "Margin", copies: "Copies", quality: "Quality",
  standard: "Standard", high: "High", preview: "Preview", makePdf: "Make PDF",
};

function nodeText(node: ReactTestInstance | string): string {
  return typeof node === "string" ? node : node.children.map(nodeText).join("");
}

function setup(over: Partial<React.ComponentProps<typeof IdCardPanel>> = {}) {
  const props = {
    labels,
    size: "fit" as const,
    onChangeSize: vi.fn(),
    margin: "12",
    onChangeMargin: vi.fn(),
    copies: "1",
    onChangeCopies: vi.fn(),
    quality: "high" as const,
    onChangeQuality: vi.fn(),
    frontUri: null,
    backUri: null,
    onOpenTool: vi.fn(),
    ...over,
  };
  let renderer!: ReturnType<typeof create>;
  act(() => {
    renderer = create(React.createElement(IdCardPanel, props));
  });
  return { renderer, props };
}

const button = (renderer: ReturnType<typeof create>, text: string) =>
  renderer.root.findAllByType("button").find((node) => nodeText(node) === text)!;

describe("ID card panel", () => {
  it("shows the intro and both side entry points, all opening the tool", () => {
    const { renderer, props } = setup();
    const text = renderer.root.findAllByType("span").map(nodeText);
    expect(text).toContain("ID wizard");
    expect(text).toContain("Scan both sides");
    for (const label of ["Front", "Back", "Preview"]) {
      act(() => button(renderer, label).props.onClick());
    }
    expect(props.onOpenTool).toHaveBeenCalledTimes(3);
  });

  it("disables Make PDF until both sides are chosen", () => {
    const missing = setup({ frontUri: "file:///front.jpg", backUri: null });
    expect(button(missing.renderer, "Make PDF").props.disabled).toBe(true);
    const both = setup({ frontUri: "file:///front.jpg", backUri: "file:///back.jpg" });
    expect(button(both.renderer, "Make PDF").props.disabled).toBe(false);
    act(() => button(both.renderer, "Make PDF").props.onClick());
    expect(both.props.onOpenTool).toHaveBeenCalledTimes(1);
  });

  it("forwards size and quality choices", () => {
    const { renderer, props } = setup();
    const pill = (value: string) => renderer.root.findAll((node) => node.props["data-pill"] === value)[0];
    act(() => pill("actual").props.onClick());
    act(() => pill("standard").props.onClick());
    expect(props.onChangeSize).toHaveBeenCalledWith("actual");
    expect(props.onChangeQuality).toHaveBeenCalledWith("standard");
  });

  it("passes the margin as typed and keeps only digits in copies", () => {
    const { renderer, props } = setup();
    const [margin, copies] = renderer.root.findAllByType("input");
    expect(margin.props.value).toBe("12");
    expect(margin.props.keyboardType).toBe("decimal-pad");
    act(() => margin.props.onChangeText("12.5"));
    expect(props.onChangeMargin).toHaveBeenCalledWith("12.5");
    expect(copies.props.keyboardType).toBe("number-pad");
    act(() => copies.props.onChangeText("3 x2"));
    expect(props.onChangeCopies).toHaveBeenCalledWith("32");
  });
});
