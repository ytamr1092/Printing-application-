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
  };
});

vi.mock("@/design-system/use-design-tokens", async () => {
  const { createDesignTokens } = await import("../design-system");
  const tokens = createDesignTokens("charcoal", "dark", false);
  return { useDesignTokens: () => tokens };
});

import {
  PdfNumberingCard,
  PdfToolsPanel,
  type PdfNumberingLabels,
  type PdfNumberingValues,
  type PdfToolsLabels,
} from "../components/home/pdf-panels";

function nodeText(node: ReactTestInstance | string): string {
  return typeof node === "string" ? node : node.children.map(nodeText).join("");
}

const toolLabels: PdfToolsLabels = {
  merge: "Merge", mergeHint: "m", images: "Images", imagesHint: "i", extract: "Extract", extractHint: "e",
  numbering: "Numbering", numberingHint: "n", pageEditor: "Pages", pageEditorHint: "p", advanced: "Advanced",
  imageFit: "Image fit", contain: "Contain", fill: "Fill", extractFormat: "Extract format",
};

function setupTools(over: Partial<React.ComponentProps<typeof PdfToolsPanel>> = {}) {
  const spies = {
    onStartTool: vi.fn(),
    onOpenMediaTool: vi.fn(),
    onChangeImageFit: vi.fn(),
    onChangeExtractFormat: vi.fn(),
  };
  const props = {
    labels: toolLabels,
    isArabic: false,
    imageFit: "contain" as const,
    extractFormat: "jpg" as const,
    ...spies,
    ...over,
  };
  let renderer!: ReturnType<typeof create>;
  act(() => {
    renderer = create(React.createElement(PdfToolsPanel, props));
  });
  return { renderer, props: spies };
}

const tile = (renderer: ReturnType<typeof create>, title: string) =>
  renderer.root.findAll((node) => node.props["data-tile"] === title)[0];
/** A Segmented option (radio button) found by its visible label. */
const option = (renderer: ReturnType<typeof create>, label: string) =>
  renderer.root.findAllByType("button").find((b) => nodeText(b) === label)!;

describe("PDF tools panel", () => {
  it("opens the in-app tools from the first five tiles", () => {
    const { renderer, props } = setupTools();
    const order: [string, string][] = [["Merge", "merge"], ["Images", "images"], ["Extract", "extract"], ["Numbering", "numbering"], ["Pages", "pages"]];
    for (const [title] of order) act(() => tile(renderer, title).props.onClick());
    expect(props.onStartTool.mock.calls.map((call: unknown[]) => call[0])).toEqual(order.map(([, kind]) => kind));
    expect(props.onOpenMediaTool).not.toHaveBeenCalled();
  });

  it("opens the media tools from the other four tiles, in either language", () => {
    const english = setupTools();
    for (const title of ["Compress PDF", "Convert images", "PDF to Word", "PDF to PowerPoint"]) {
      act(() => tile(english.renderer, title).props.onClick());
    }
    expect(english.props.onOpenMediaTool.mock.calls.map((call: unknown[]) => call[0])).toEqual(["compress", "convert", "toword", "topptx"]);
    const arabic = setupTools({ isArabic: true });
    expect(tile(arabic.renderer, "ضغط PDF")).toBeDefined();
    expect(tile(arabic.renderer, "PDF إلى Word")).toBeDefined();
  });

  it("forwards image fit and extract format", () => {
    const { renderer, props } = setupTools();
    act(() => option(renderer, "Fill").props.onClick());
    act(() => option(renderer, "PNG").props.onClick());
    expect(props.onChangeImageFit).toHaveBeenCalledWith("fill");
    expect(props.onChangeExtractFormat).toHaveBeenCalledWith("png");
  });
});

const numLabels: PdfNumberingLabels = {
  numberingSettings: "Numbering settings", numberLeft: "Left", numberCenter: "Centre", numberRight: "Right",
  advanced: "Advanced", orientation: "Vertical", numberTop: "Top", numberMiddle: "Middle", numberBottom: "Bottom",
  numberMargin: "Margin", numberSize: "Size", numberFrom: "From", numberTo: "To", numberStart: "Start",
  numberWhich: "Which", numberAll: "All", numberOdd: "Odd", numberEven: "Even", numberNumerals: "Numerals",
  numberFont: "Font", numberBold: "Bold", numberMirror: "Mirror", runNumbering: "Number now",
};

const numValues: PdfNumberingValues = {
  format: "{n} / {t}", position: "center", vertical: "bottom", margin: "10", size: "9", from: "1", to: "",
  start: "1", which: "all", numerals: "latin", font: "helvetica", bold: false, mirror: true,
};

function setupNumbering(over: Partial<React.ComponentProps<typeof PdfNumberingCard>> = {}) {
  const spies = { onChange: vi.fn(), onRun: vi.fn() };
  const props = {
    labels: numLabels,
    isArabic: false,
    file: { name: "doc.pdf", pages: 12 },
    values: numValues,
    ...spies,
    ...over,
  };
  let renderer!: ReturnType<typeof create>;
  act(() => {
    renderer = create(React.createElement(PdfNumberingCard, props));
  });
  return { renderer, props: spies };
}

describe("PDF numbering card", () => {
  it("shows the file name and page count in both languages", () => {
    const texts = (r: ReturnType<typeof create>) => r.root.findAllByType("span").map(nodeText);
    expect(texts(setupNumbering().renderer)).toContain("doc.pdf · 12 pages");
    expect(texts(setupNumbering({ isArabic: true }).renderer)).toContain("doc.pdf · 12 صفحة");
  });

  it("reports each text field as a patch with the typed value", () => {
    const { renderer, props } = setupNumbering();
    const [format, margin, size, from, to, start] = renderer.root.findAllByType("input");
    expect(format.props.value).toBe("{n} / {t}");
    expect(margin.props.keyboardType).toBe("decimal-pad");
    expect(from.props.keyboardType).toBe("number-pad");
    act(() => format.props.onChangeText("{n}"));
    act(() => margin.props.onChangeText("12"));
    act(() => size.props.onChangeText("11"));
    act(() => from.props.onChangeText("2"));
    act(() => to.props.onChangeText("9"));
    act(() => start.props.onChangeText("5"));
    expect(props.onChange.mock.calls.map((call: unknown[]) => call[0])).toEqual([
      { format: "{n}" }, { margin: "12" }, { size: "11" }, { from: "2" }, { to: "9" }, { start: "5" },
    ]);
  });

  it("reports position, vertical, which, numerals and font choices", () => {
    const { renderer, props } = setupNumbering();
    act(() => renderer.root.findAllByType("button").find((b) => nodeText(b) === "Left")!.props.onClick());
    for (const label of ["Top", "Odd", "١٢٣", "Courier"]) act(() => option(renderer, label).props.onClick());
    expect(props.onChange.mock.calls.map((call: unknown[]) => call[0])).toEqual([
      { position: "left" }, { vertical: "top" }, { which: "odd" }, { numerals: "indic" }, { font: "courier" },
    ]);
  });

  it("shows toggle state and flips it", () => {
    const { renderer, props } = setupNumbering();
    const buttons = renderer.root.findAllByType("button").map(nodeText);
    expect(buttons).toEqual(expect.arrayContaining(["Bold: OFF", "Mirror: ON"]));
    act(() => renderer.root.findAllByType("button").find((b) => nodeText(b) === "Bold: OFF")!.props.onClick());
    act(() => renderer.root.findAllByType("button").find((b) => nodeText(b) === "Mirror: ON")!.props.onClick());
    expect(props.onChange.mock.calls.map((call: unknown[]) => call[0])).toEqual([{ bold: true }, { mirror: false }]);
  });

  it("marks the selected option of each choice group", () => {
    const { renderer } = setupNumbering();
    const selected = renderer.root
      .findAllByType("button")
      .filter((b) => b.props.accessibilityRole === "radio" && b.props.accessibilityState?.selected)
      .map(nodeText);
    expect(selected).toEqual(["Centre", "Bottom", "All", "123", "Helvetica"]);
  });

  it("runs numbering from the last button", () => {
    const { renderer, props } = setupNumbering();
    act(() => renderer.root.findAllByType("button").find((b) => nodeText(b) === "Number now")!.props.onClick());
    expect(props.onRun).toHaveBeenCalledTimes(1);
  });
});
