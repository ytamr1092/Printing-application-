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
    WorkspaceTile: ({ title, hint, onPress }: { title: string; hint: string; onPress: () => void }) =>
      ReactApi.createElement("button", { "data-tile": title, onClick: onPress }, `${title}|${hint}`),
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

import { PrintPanel, type PrintPanelLabels } from "../components/home/print-panel";

const labels: PrintPanelLabels = {
  chooseFile: "Choose file", printHint: "PDF or image", paper: "Paper", portrait: "Portrait", landscape: "Landscape",
  duplex: "Two-sided", oneSided: "One-sided", advanced: "Advanced", copies: "Copies", pageRange: "Pages",
  colorMode: "Colour mode", color: "Colour", bw: "B&W", scale: "Scale", fitPage: "Fit", actualSize: "Actual",
  fillPage: "Fill", duplexEdge: "Edge", longEdge: "Long", shortEdge: "Short", margins: "Margins", collate: "Collate",
  previewPrint: "Preview print",
};

function nodeText(node: ReactTestInstance | string): string {
  return typeof node === "string" ? node : node.children.map(nodeText).join("");
}

function setup(over: Partial<React.ComponentProps<typeof PrintPanel>> = {}) {
  const props = {
    labels,
    isArabic: false,
    deviceSelector: React.createElement("div", { "data-testid": "devices" }),
    paperOptions: [
      { id: "a4", ar: "A4 عربي", en: "A4 English", size: "", weight: "" },
      { id: "a3", ar: "A3 عربي", en: "A3 English", size: "", weight: "" },
    ],
    selectedPaper: "a4",
    onSelectPaper: vi.fn(),
    paperName: "A4 عربي",
    weights: ["70 g/m²", "80 g/m²"],
    selectedWeight: "80 g/m²",
    onSelectWeight: vi.fn(),
    orientation: "portrait" as const,
    onSelectOrientation: vi.fn(),
    duplex: false,
    onToggleDuplex: vi.fn(),
    duplexEdge: "long" as const,
    onChangeDuplexEdge: vi.fn(),
    copies: "1",
    onChangeCopies: vi.fn(),
    pages: "",
    onChangePages: vi.fn(),
    colorMode: "color" as const,
    onChangeColorMode: vi.fn(),
    scale: "fit" as const,
    onChangeScale: vi.fn(),
    margins: "5",
    onChangeMargins: vi.fn(),
    collate: true,
    onToggleCollate: vi.fn(),
    onOpenTool: vi.fn(),
    ...over,
  };
  let renderer!: ReturnType<typeof create>;
  act(() => {
    renderer = create(React.createElement(PrintPanel, props));
  });
  return { renderer, props };
}

const button = (renderer: ReturnType<typeof create>, text: string) =>
  renderer.root.findAllByType("button").find((node) => nodeText(node) === text)!;
const pill = (renderer: ReturnType<typeof create>, value: string) =>
  renderer.root.findAll((node) => node.props["data-pill"] === value)[0];

describe("Print panel", () => {
  it("opens the print tool from the file tile and the preview button", () => {
    const { renderer, props } = setup();
    act(() => renderer.root.findAll((node) => node.props["data-tile"] === "Choose file")[0].props.onClick());
    act(() => button(renderer, "Preview print").props.onClick());
    expect(props.onOpenTool).toHaveBeenCalledTimes(2);
  });

  it("renders the device selector slot as given", () => {
    const { renderer } = setup();
    expect(renderer.root.findAll((node) => node.props["data-testid"] === "devices").length).toBeGreaterThan(0);
  });

  it("lists papers in the chosen language and forwards the choice", () => {
    const english = setup();
    expect(english.renderer.root.findAllByType("button").map(nodeText)).toContain("A3 English");
    act(() => button(english.renderer, "A3 English").props.onClick());
    expect(english.props.onSelectPaper).toHaveBeenCalledWith("a3");
    const arabic = setup({ isArabic: true });
    expect(arabic.renderer.root.findAllByType("button").map(nodeText)).toContain("A3 عربي");
  });

  it("forwards weight, orientation and duplex choices", () => {
    const { renderer, props } = setup();
    act(() => button(renderer, "70 g/m²").props.onClick());
    act(() => button(renderer, "Landscape").props.onClick());
    act(() => button(renderer, "One-sided").props.onClick());
    expect(props.onSelectWeight).toHaveBeenCalledWith("70 g/m²");
    expect(props.onSelectOrientation).toHaveBeenCalledWith("landscape");
    expect(props.onToggleDuplex).toHaveBeenCalledTimes(1);
  });

  it("forwards colour, scale and edge pills", () => {
    const { renderer, props } = setup();
    act(() => pill(renderer, "bw").props.onClick());
    act(() => pill(renderer, "fill").props.onClick());
    act(() => pill(renderer, "short").props.onClick());
    expect(props.onChangeColorMode).toHaveBeenCalledWith("bw");
    expect(props.onChangeScale).toHaveBeenCalledWith("fill");
    expect(props.onChangeDuplexEdge).toHaveBeenCalledWith("short");
  });

  it("passes copies, page range and margins as typed", () => {
    const { renderer, props } = setup({ pages: "2-4" });
    const [copies, pages, margins] = renderer.root.findAllByType("input");
    expect(copies.props.keyboardType).toBe("number-pad");
    expect(pages.props.value).toBe("2-4");
    expect(pages.props.placeholder).toBe("Pages — 1-3,5");
    expect(margins.props.keyboardType).toBe("decimal-pad");
    act(() => copies.props.onChangeText("3"));
    act(() => pages.props.onChangeText("1-2"));
    act(() => margins.props.onChangeText("7.5"));
    expect(props.onChangeCopies).toHaveBeenCalledWith("3");
    expect(props.onChangePages).toHaveBeenCalledWith("1-2");
    expect(props.onChangeMargins).toHaveBeenCalledWith("7.5");
  });

  it("shows the collate state and toggles it", () => {
    const on = setup();
    expect(on.renderer.root.findAllByType("button").map(nodeText)).toContain("Collate: ON");
    act(() => button(on.renderer, "Collate: ON").props.onClick());
    expect(on.props.onToggleCollate).toHaveBeenCalledTimes(1);
    const off = setup({ collate: false });
    expect(off.renderer.root.findAllByType("button").map(nodeText)).toContain("Collate: OFF");
  });

  it("summarises paper, weight, colour and sides in the preview card", () => {
    const { renderer } = setup({ duplex: true, colorMode: "bw" });
    const text = renderer.root.findAllByType("span").map(nodeText);
    expect(text).toContain("A4 عربي · 80 g/m² · B&W · Two-sided");
  });
});
