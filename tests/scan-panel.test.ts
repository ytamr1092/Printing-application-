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

vi.mock("@expo/vector-icons/MaterialIcons", async () => {
  const reactModule = await import("react");
  const ReactApi = reactModule.default ?? reactModule;
  return { default: ({ name }: { name: string }) => ReactApi.createElement("i", { "data-icon": name }) };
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

import { ScanPanel, type ScanPanelLabels } from "../components/home/scan-panel";

const labels: ScanPanelLabels = {
  diagnosisTitle: "Diagnose", diagnosisReportShare: "Share report", diagnosisReportCopy: "Copy report",
  diagnosisHistoryClear: "Clear history", importScans: "Import scans", advanced: "Advanced", scanSource: "Source",
  glass: "Glass", adf: "Feeder", outputFormat: "Format", scanDuplex: "Duplex", deskew: "Deskew",
  removeBlanks: "Remove blanks", enabled: "On", disabled: "Off", scannerSettings: "Scanner", dpi: "DPI", colorMode: "Colour mode",
  scanColor: "Colour", scanBw: "B&W", scanReviewOpen: "Review", startScan: "Start scan", fileNameLabel: "File name",
  saveToDevice: "Save", shareFile: "Share",
};

function nodeText(node: ReactTestInstance | string): string {
  return typeof node === "string" ? node : node.children.map(nodeText).join("");
}

function setup(over: Partial<React.ComponentProps<typeof ScanPanel>> = {}) {
  const props = {
    labels,
    isArabic: false,
    deviceSelector: React.createElement("div", { "data-testid": "devices" }),
    reportCard: null,
    discovering: false,
    onRunDiagnosis: vi.fn(),
    hasDiagnosisReport: false,
    onShareDiagnosis: vi.fn(),
    onCopyDiagnosis: vi.fn(),
    onClearDiagnosisHistory: vi.fn(),
    processing: false,
    onImportScans: vi.fn(),
    source: "glass" as const,
    onSelectSource: vi.fn(),
    format: "pdf" as const,
    onChangeFormat: vi.fn(),
    duplex: false,
    onToggleDuplex: vi.fn(),
    deskew: true,
    onToggleDeskew: vi.fn(),
    removeBlanks: false,
    onToggleRemoveBlanks: vi.fn(),
    dpi: "300",
    onChangeDpi: vi.fn(),
    color: "color" as const,
    onChangeColor: vi.fn(),
    adf: false,
    pageCount: 0,
    reviewOpen: false,
    onOpenReview: vi.fn(),
    hasTarget: true,
    onStartScan: vi.fn(),
    result: null,
    fileName: "",
    onChangeFileName: vi.fn(),
    onSave: vi.fn(),
    onShare: vi.fn(),
    ...over,
  };
  let renderer!: ReturnType<typeof create>;
  act(() => {
    renderer = create(React.createElement(ScanPanel, props));
  });
  return { renderer, props };
}

const button = (renderer: ReturnType<typeof create>, text: string) =>
  renderer.root.findAllByType("button").find((node) => nodeText(node) === text);
const pill = (renderer: ReturnType<typeof create>, value: string) =>
  renderer.root.findAll((node) => node.props["data-pill"] === value)[0];
const texts = (renderer: ReturnType<typeof create>) => renderer.root.findAllByType("span").map(nodeText);

describe("Scan panel", () => {
  it("renders the device selector slot and the summary line", () => {
    const { renderer } = setup();
    expect(renderer.root.findAll((node) => node.props["data-testid"] === "devices").length).toBeGreaterThan(0);
    expect(texts(renderer)).toContain("DPI: 300 · Colour · Feeder: Off");
    expect(texts(setup({ color: "bw", adf: true }).renderer)).toContain("DPI: 300 · B&W · Feeder: On");
  });

  it("lets the person choose the resolution and the colour mode", () => {
    const onChangeDpi = vi.fn();
    const { renderer, props } = setup({ onChangeDpi });
    expect(pill(renderer, "300").parent!.props["data-selected"]).toBe("300");
    act(() => pill(renderer, "200").props.onClick());
    act(() => pill(renderer, "600").props.onClick());
    act(() => pill(renderer, "bw").props.onClick());
    expect(onChangeDpi.mock.calls).toEqual([["200"], ["600"]]);
    expect(props.onChangeColor).toHaveBeenCalledWith("bw");
    expect(texts(renderer)).toContain("Colour mode");
  });

  it("runs diagnosis and import, and blocks them while busy", () => {
    const { renderer, props } = setup();
    act(() => button(renderer, "Diagnose")!.props.onClick());
    act(() => button(renderer, "Import scans")!.props.onClick());
    expect(props.onRunDiagnosis).toHaveBeenCalledTimes(1);
    expect(props.onImportScans).toHaveBeenCalledTimes(1);
    const busy = setup({ discovering: true, processing: true });
    expect(button(busy.renderer, "Diagnose")!.props.disabled).toBe(true);
    expect(button(busy.renderer, "Import scans")!.props.disabled).toBe(true);
    expect(button(busy.renderer, "Start scan")!.props.disabled).toBe(true);
  });

  it("shows the diagnosis report buttons only when a report exists", () => {
    expect(button(setup().renderer, "Share report")).toBeUndefined();
    const { renderer, props } = setup({ hasDiagnosisReport: true });
    act(() => button(renderer, "Share report")!.props.onClick());
    act(() => button(renderer, "Copy report")!.props.onClick());
    act(() => button(renderer, "Clear history")!.props.onClick());
    expect(props.onShareDiagnosis).toHaveBeenCalledTimes(1);
    expect(props.onCopyDiagnosis).toHaveBeenCalledTimes(1);
    expect(props.onClearDiagnosisHistory).toHaveBeenCalledTimes(1);
  });

  it("forwards source and format choices", () => {
    const { renderer, props } = setup();
    act(() => pill(renderer, "adf").props.onClick());
    act(() => pill(renderer, "png").props.onClick());
    expect(props.onSelectSource).toHaveBeenCalledWith("adf");
    expect(props.onChangeFormat).toHaveBeenCalledWith("png");
  });

  it("shows each toggle state and flips it", () => {
    const { renderer, props } = setup();
    expect(texts(renderer)).toEqual(expect.arrayContaining(["Duplex: Off", "Deskew: On", "Remove blanks: Off"]));
    act(() => button(renderer, "Duplex: Off")!.props.onClick());
    act(() => button(renderer, "Deskew: On")!.props.onClick());
    act(() => button(renderer, "Remove blanks: Off")!.props.onClick());
    expect(props.onToggleDuplex).toHaveBeenCalledTimes(1);
    expect(props.onToggleDeskew).toHaveBeenCalledTimes(1);
    expect(props.onToggleRemoveBlanks).toHaveBeenCalledTimes(1);
  });

  it("offers review only when pages exist and review is closed", () => {
    expect(button(setup().renderer, "Review (0)")).toBeUndefined();
    const open = setup({ pageCount: 3 });
    act(() => button(open.renderer, "Review (3)")!.props.onClick());
    expect(open.props.onOpenReview).toHaveBeenCalledTimes(1);
    expect(button(setup({ pageCount: 3, reviewOpen: true }).renderer, "Review (3)")).toBeUndefined();
  });

  it("starts a scan only with a target", () => {
    const ready = setup();
    act(() => button(ready.renderer, "Start scan")!.props.onClick());
    expect(ready.props.onStartScan).toHaveBeenCalledTimes(1);
    expect(button(setup({ hasTarget: false }).renderer, "Start scan")!.props.disabled).toBe(true);
  });

  it("renders the report slot", () => {
    const { renderer } = setup({ reportCard: React.createElement("div", { "data-testid": "report" }) });
    expect(renderer.root.findAll((node) => node.props["data-testid"] === "report").length).toBeGreaterThan(0);
  });

  it("shows the finished result with name field, save and share", () => {
    expect(setup().renderer.root.findAllByType("input")).toHaveLength(0);
    const { renderer, props } = setup({
      result: { title: "Scan done", detail: "2 pages", uri: "file:///a.pdf", mimeType: "application/pdf" } as any,
      fileName: "invoice",
    });
    expect(texts(renderer)).toEqual(expect.arrayContaining(["Scan done", "2 pages"]));
    const input = renderer.root.findAllByType("input")[0];
    expect(input.props.value).toBe("invoice");
    act(() => input.props.onChangeText("receipt"));
    expect(props.onChangeFileName).toHaveBeenCalledWith("receipt");
    act(() => button(renderer, "Save")!.props.onClick());
    act(() => button(renderer, "Share")!.props.onClick());
    expect(props.onSave).toHaveBeenCalledTimes(1);
    expect(props.onShare).toHaveBeenCalledTimes(1);
  });

  it("hides Share when the result has several files", () => {
    const { renderer } = setup({
      result: { title: "Done", uri: "file:///1.jpg", uris: ["file:///1.jpg", "file:///2.jpg"], mimeType: "image/jpeg" } as any,
    });
    expect(button(renderer, "Share")).toBeUndefined();
    expect(button(renderer, "Save")).toBeDefined();
  });
});
