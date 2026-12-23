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
    Dimensions: { get: () => ({ width: 400, height: 800 }) },
    Modal: host("modal"),
    Pressable: host("button"),
    StyleSheet: { create: (styles: unknown) => styles, absoluteFillObject: {}, hairlineWidth: 1 },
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

import { TransferMenu } from "../components/home/transfer-menu";

const colors = { primary: "#00f", border: "#ccc", surface: "#fff", foreground: "#000" };
const nodeText = (node: any): string => (typeof node === "string" ? node : (node.children ?? []).map(nodeText).join(""));

describe("TransferMenu", () => {
  it("renders nothing without targets", () => {
    let renderer!: ReturnType<typeof create>;
    act(() => {
      renderer = create(React.createElement(TransferMenu, { targets: [], isArabic: true, onSelect: vi.fn(), colors }));
    });
    expect(renderer.toJSON()).toBeNull();
  });

  it("floats the list above the button, then closes and sends the chosen tool", () => {
    const onSelect = vi.fn();
    let renderer!: ReturnType<typeof create>;
    act(() => {
      renderer = create(React.createElement(TransferMenu, { targets: ["merge", "cut"], isArabic: false, onSelect, colors }));
    });
    expect(renderer.root.findAllByProps({ testID: "transfer-menu" })).toHaveLength(0);
    const button = renderer.root.findAll((n) => n.type === "button" && nodeText(n).includes("Send to another tool"))[0];
    act(() => button.props.onClick());
    const menu = renderer.root.findAllByProps({ testID: "transfer-menu" })[0];
    const items = menu.findAll((n) => n.type === "button");
    expect(items.map(nodeText)).toEqual(["Merge with files", "Split PDF"]);
    act(() => items[1].props.onClick());
    expect(onSelect).toHaveBeenCalledWith("cut");
    expect(renderer.root.findAllByProps({ testID: "transfer-menu" })).toHaveLength(0);
  });
});
