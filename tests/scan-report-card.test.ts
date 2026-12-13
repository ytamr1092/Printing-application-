import React from "react";
import { act, create, type ReactTestInstance, type ReactTestRenderer } from "react-test-renderer";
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
  return { default: ({ name }: { name: string }) => ReactApi.createElement("span", { "data-icon": name }) };
});

import { ScanReportCard, type ScanReportState } from "../components/scan-report-card";
import { classifyScanAttempt, formatScanReport, tagScanError, type ScanAttemptInput } from "../shared/scan-diagnostics";

const colors = {
  primary: "#0F62C9",
  primaryFill: "#1473E6",
  accent: "#C8130F",
  accentBright: "#A80F0B",
  background: "#F8F8F8",
  surface: "#FFFFFF",
  surfaceRaised: "#F1F1F1",
  foreground: "#2C2C2C",
  muted: "#6B6B6B",
  border: "#E1E1E1",
  success: "#0F7B55",
  warning: "#8F4A00",
  error: "#C9252D",
  text: "#2C2C2C",
  tint: "#0F62C9",
  icon: "#6B6B6B",
  tabIconDefault: "#6B6B6B",
  tabIconSelected: "#0F62C9",
} as unknown as Parameters<typeof ScanReportCard>[0]["colors"];

const input = (over: Partial<ScanAttemptInput> = {}): ScanAttemptInput => ({
  startedAt: Date.parse("2026-12-13T13:00:00Z"),
  durationMs: 11_500,
  environment: { appVersion: "1.2.4", platform: "android", platformVersion: "34", deviceAddress: "192.168.1.102" },
  discovery: { method: "LAN sweep", searched: true, found: 1, devices: ["192.168.1.102 eSCL"], selected: "192.168.1.102" },
  transport: "eSCL",
  probes: [],
  http: [],
  pages: [],
  ...over,
});

function reportFor(over: Partial<ScanAttemptInput> = {}): ScanReportState {
  const attempt = input(over);
  const verdict = classifyScanAttempt(attempt);
  return { input: attempt, verdict, text: formatScanReport(attempt, verdict) };
}

function nodeText(node: ReactTestInstance | string): string {
  return typeof node === "string" ? node : node.children.map(nodeText).join("");
}

function textOf(renderer: ReactTestRenderer): string {
  return renderer.root.findAllByType("span").filter((instance) => instance.parent?.type !== "span").map(nodeText).join(" | ");
}

function buttonText(button: ReactTestInstance): string {
  return nodeText(button);
}

function render(props: Partial<Parameters<typeof ScanReportCard>[0]> = {}) {
  const onChange = vi.fn();
  const onCopy = vi.fn();
  const onShare = vi.fn();
  const base = {
    report: reportFor({ pages: [{ index: 1, mimeType: "image/jpeg", bytes: 1000 }] }),
    observations: {},
    onObservationsChange: onChange,
    onCopy,
    onShare,
    colors,
    isArabic: false,
    ...props,
  };
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(React.createElement(ScanReportCard, base));
  });
  return { renderer, onChange, onCopy, onShare };
}

describe("scan report card", () => {
  it("shows the verdict and the next step in the language in use", () => {
    const english = render();
    expect(textOf(english.renderer)).toContain("The scan succeeded");
    expect(textOf(english.renderer)).toContain("1 page(s)");

    const arabic = render({ isArabic: true });
    expect(textOf(arabic.renderer)).toContain("تم المسح بنجاح");
  });

  it("says plainly when the printer scanned but nothing reached the app", () => {
    const error = tagScanError(new Error("The scanner accepted the job but returned no pages."), "escl-no-pages");
    const { renderer } = render({ report: reportFor({ error }), observations: { paperPulled: true } });
    expect(textOf(renderer)).toContain("The job was accepted but no page reached the app");
    expect(textOf(renderer)).toContain("escl-no-pages");
  });

  it("turns an answer into an observation the report can record", () => {
    const { renderer, onChange } = render();
    const checkbox = renderer.root.findAllByType("button").find((button) => button.props.accessibilityRole === "checkbox");
    expect(checkbox).toBeTruthy();
    act(() => {
      checkbox?.props.onClick();
    });
    expect(onChange).toHaveBeenCalledWith({ paperPulled: true });
  });

  it("offers copy and share, and hides the full text until asked", () => {
    const { renderer, onCopy, onShare } = render();
    const buttons = renderer.root.findAllByType("button");
    const copyButton = buttons.find((button) => buttonText(button).includes("Copy report"));
    const shareButton = buttons.find((button) => buttonText(button).includes("Share report"));
    expect(copyButton).toBeTruthy();
    expect(shareButton).toBeTruthy();
    act(() => {
      copyButton?.props.onClick();
      shareButton?.props.onClick();
    });
    expect(onCopy).toHaveBeenCalledTimes(1);
    expect(onShare).toHaveBeenCalledTimes(1);
    expect(textOf(renderer)).not.toContain("PrintPilot diagnostic report");
    const details = buttons.find((button) => buttonText(button).includes("Full details"));
    act(() => {
      details?.props.onClick();
    });
    expect(textOf(renderer)).toContain("PrintPilot diagnostic report");
  });
});
