import React from "react";
import { act, create } from "react-test-renderer";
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
    Pressable: host("button"),
    StyleSheet: { create: (styles: unknown) => styles, absoluteFillObject: {} },
    Text: host("span"),
    View: host("div"),
  };
});

vi.mock("@expo/vector-icons/MaterialIcons", async () => {
  const reactModule = await import("react");
  const ReactApi = reactModule.default ?? reactModule;
  return { default: ({ name }: { name: string }) => ReactApi.createElement("i", { "data-icon": name }) };
});

vi.mock("@/components/app-text", async () => {
  const reactModule = await import("react");
  const ReactApi = reactModule.default ?? reactModule;
  return { Text: ({ children }: Record<string, any>) => ReactApi.createElement("span", null, children) };
});

import { FileActionsSheet } from "../components/home/file-actions-sheet";

const colors = { primary: "#00f", border: "#ccc", surface: "#fff", foreground: "#000", muted: "#777" };

function render(file: { uri: string; name: string; mimeType?: string } | null, handlers: Record<string, any> = {}, mode?: "actions" | "start") {
  let renderer!: ReturnType<typeof create>;
  act(() => {
    renderer = create(
      React.createElement(FileActionsSheet, {
        file,
        isArabic: false,
        colors,
        onClose: handlers.onClose ?? vi.fn(),
        onShare: handlers.onShare ?? vi.fn(),
        onUseIn: handlers.onUseIn ?? vi.fn(),
        mode,
      }),
    );
  });
  return renderer;
}

const nodeText = (node: any): string => (typeof node === "string" ? node : (node.children ?? []).map(nodeText).join(""));
const texts = (renderer: ReturnType<typeof create>) => JSON.stringify(renderer.toJSON());

describe("FileActionsSheet", () => {
  it("renders nothing without a file", () => {
    expect(render(null).toJSON()).toBeNull();
  });

  it("offers every PDF tool for a PDF and shares or opens it", () => {
    const onShare = vi.fn();
    const onUseIn = vi.fn();
    const onClose = vi.fn();
    const file = { uri: "file:///a.pdf", name: "a.pdf", mimeType: "application/pdf" };
    const renderer = render(file, { onShare, onUseIn, onClose });
    const shown = texts(renderer);
    for (const label of ["Share file", "Print", "Page numbers", "Merge with files", "Split PDF", "Reorder pages", "Extract embedded images", "PDF pages to images"]) {
      expect(shown).toContain(label);
    }
    const buttons = renderer.root.findAll((node) => node.type === "button" && node.props.onClick);
    const find = (label: string) => buttons.find((button) => nodeText(button).includes(label))!;
    act(() => find("Share file").props.onClick());
    expect(onShare).toHaveBeenCalledWith(file);
    act(() => find("Split PDF").props.onClick());
    expect(onUseIn).toHaveBeenCalledWith("cut", file);
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("offers images-to-PDF and print for a single image", () => {
    const shown = texts(render({ uri: "file:///a.jpg", name: "a.jpg", mimeType: "image/jpeg" }));
    expect(shown).toContain("Images to PDF");
    expect(shown).toContain("Print");
    expect(shown).not.toContain("Split PDF");
  });

  it("as the starting point asks what to do, with no share row", () => {
    const shown = texts(render({ uri: "file:///a.pdf", name: "a.pdf", mimeType: "application/pdf" }, {}, "start"));
    expect(shown).toContain("What do you want to do with this file?");
    expect(shown).toContain("Split PDF");
    expect(shown).not.toContain("Share file");
  });

  it("says so when the chosen file type has no tool", () => {
    const shown = texts(render({ uri: "file:///a.docx", name: "a.docx", mimeType: "application/msword" }, {}, "start"));
    expect(shown).toContain("not supported");
  });
});
