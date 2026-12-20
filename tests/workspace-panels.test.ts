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
    primaryFill: "#2563EB",
    background: "#FFFFFF",
    surface: "#F8FAFC",
    foreground: "#111111",
    muted: "#5F5F5F",
    border: "#D8E0E8",
  }),
}));

import { ResultsPanel, SmartPanel } from "../components/home/workspace-panels";

function nodeText(node: ReactTestInstance | string): string {
  return typeof node === "string" ? node : node.children.map(nodeText).join("");
}

function render(element: React.ReactElement) {
  let renderer!: ReturnType<typeof create>;
  act(() => {
    renderer = create(element);
  });
  return renderer;
}

describe("workspace panels", () => {
  it("lists every finished task in order", () => {
    const renderer = render(React.createElement(ResultsPanel, { tasks: ["Merged 2 files", "Saved scan"], emptyLabel: "Nothing yet" }));
    const lines = renderer.root.findAllByType("span").map(nodeText);
    expect(lines).toEqual(["Merged 2 files", "Saved scan"]);
  });

  it("shows the hint when there are no tasks", () => {
    const renderer = render(React.createElement(ResultsPanel, { tasks: [], emptyLabel: "Nothing yet" }));
    expect(renderer.root.findAllByType("span").map(nodeText)).toEqual(["Nothing yet"]);
  });

  it("offers saving and restoring a backup only when asked to", () => {
    const without = render(React.createElement(ResultsPanel, { tasks: [], emptyLabel: "Nothing yet" }));
    expect(without.root.findAllByType("button")).toHaveLength(0);
    const onCreate = vi.fn();
    const onRestore = vi.fn();
    const withBackup = render(
      React.createElement(ResultsPanel, {
        tasks: ["Saved scan"],
        emptyLabel: "Nothing yet",
        backup: { createTitle: "Back up", createHint: "Save a copy", onCreate, restoreTitle: "Restore", restoreHint: "From a file", onRestore },
      }),
    );
    const buttons = withBackup.root.findAllByType("button");
    expect(buttons.map(nodeText)).toEqual(["Back upSave a copy", "RestoreFrom a file"]);
    act(() => buttons[0].props.onClick());
    act(() => buttons[1].props.onClick());
    expect(onCreate).toHaveBeenCalledTimes(1);
    expect(onRestore).toHaveBeenCalledTimes(1);
  });

  it("shows storage use and cleans only when the button is pressed", () => {
    const onClean = vi.fn();
    const renderer = render(
      React.createElement(ResultsPanel, {
        tasks: [],
        emptyLabel: "Nothing yet",
        storage: { title: "Storage used", summary: "3 files · 1.2 MB", cleanLabel: "Delete old", cleanHint: "Backups are kept", onClean },
      }),
    );
    expect(nodeText(renderer.root.findByProps({ testID: "storage-card" }))).toContain("3 files · 1.2 MB");
    expect(onClean).not.toHaveBeenCalled();
    act(() => renderer.root.findByType("button").props.onClick());
    expect(onClean).toHaveBeenCalledTimes(1);
  });

  it("lists recent files and shares the one that is tapped", () => {
    const first = vi.fn();
    const second = vi.fn();
    const renderer = render(
      React.createElement(ResultsPanel, {
        tasks: [],
        emptyLabel: "Nothing yet",
        recent: {
          title: "Recent files",
          emptyLabel: "No files",
          items: [
            { key: "a", title: "Merged PDF", detail: "2026-12-20 12:00 · 1.0 MB", onPress: first },
            { key: "b", title: "ID card", detail: "2026-12-19 09:00 · 300 KB", onPress: second },
          ],
        },
      }),
    );
    const buttons = renderer.root.findAllByType("button");
    expect(buttons).toHaveLength(2);
    act(() => buttons[1].props.onClick());
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
    const empty = render(
      React.createElement(ResultsPanel, { tasks: [], emptyLabel: "x", recent: { title: "Recent files", emptyLabel: "No files", items: [] } }),
    );
    expect(nodeText(empty.root.findByProps({ testID: "recent-files" }))).toContain("No files");
  });

  it("passes typed text and the run press on to the caller", () => {
    const onChangeCommand = vi.fn();
    const onExecute = vi.fn();
    const renderer = render(
      React.createElement(SmartPanel, {
        title: "Smart",
        hint: "Type a command",
        placeholder: "e.g. print 2 copies",
        executeLabel: "Run",
        command: "print",
        onChangeCommand,
        onExecute,
      }),
    );
    const field = renderer.root.findByType("input");
    expect(field.props.value).toBe("print");
    expect(field.props.placeholder).toBe("e.g. print 2 copies");
    act(() => field.props.onChangeText("print 2 copies"));
    expect(onChangeCommand).toHaveBeenCalledWith("print 2 copies");
    const button = renderer.root.findByType("button");
    expect(nodeText(button)).toBe("Run");
    act(() => button.props.onClick());
    expect(onExecute).toHaveBeenCalledTimes(1);
  });
});
