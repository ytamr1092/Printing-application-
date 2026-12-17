import { readFileSync } from "node:fs";
import { fileURLToPath, URL as NodeURL } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildIppRequest, IPP_OPERATION, ippPrinterUri, parseIppPrinterAttributes, parseIppResponse } from "../shared/ipp";

const nativeWsd = vi.hoisted(() => ({
  discover: vi.fn(),
  scan: vi.fn(),
  readAsStringAsync: vi.fn(),
  statusListener: null as null | ((event: { requestId: string; state: string; message?: string }) => void),
}));

vi.mock("react-native", () => ({
  NativeModules: {
    PrintPilotWsdScanner: {
      discover: nativeWsd.discover,
      scan: nativeWsd.scan,
    },
  },
  DeviceEventEmitter: {
    addListener: vi.fn((_name: string, listener: (event: { requestId: string; state: string; message?: string }) => void) => {
      nativeWsd.statusListener = listener;
      return { remove: vi.fn() };
    }),
  },
  Platform: { OS: "android" },
}));

vi.mock("expo-file-system/legacy", () => ({
  EncodingType: { Base64: "base64" },
  readAsStringAsync: nativeWsd.readAsStringAsync,
}));

import { clearEvents, getEvents } from "../shared/diagnostic-log";
import { copy } from "../shared/copy";
import { hasWsdScanService, scanFailureStatus, WSD_SCAN_ELEMENT_NAMESPACE } from "../shared/wsd-scanner";
import { readIppPrinterDevice, retainExplicitSelection, runSingleFlight, monitorIppPrintJob, printFailureStatus } from "../shared/network-devices";
import {
  ScanFailure,
  deviceRowFromLan,
  discoverDevices,
  discoverNetworkDevices,
  devicesForTask,
  isPrivateIpv4Literal,
  mergeDeviceRows,
  parseRememberedDevice,
  requiresDestinationChangeConfirmation,
  runWsdNetworkScan,
  scanNetworkDevice,
  scanTargetFromDevice,
  scanTargetKey,
  sendIppPrintJobToDevice,
} from "../shared/network-devices";

const appSource = ["../app/(tabs)/index.tsx", "../components/home/home-parts.tsx", "../components/home/home-styles.ts", "../components/home/home-types.ts"]
  .map((file) => readFileSync(fileURLToPath(new NodeURL(file, import.meta.url)), "utf8"))
  .join("\n");
const homeQuickActionsSource = readFileSync(fileURLToPath(new NodeURL("../components/home/home-quick-actions.tsx", import.meta.url)), "utf8");
const rawPrintSource = readFileSync(fileURLToPath(new NodeURL("../shared/raw-print.ts", import.meta.url)), "utf8");
const toolWorkflowSource = readFileSync(fileURLToPath(new NodeURL("../components/tool-workflow-screen.tsx", import.meta.url)), "utf8");

const okIpp = () => ({
  ok: true,
  status: 200,
  arrayBuffer: async () => Uint8Array.from([1, 1, 0, 0, 0, 0, 0, 1, 3]).buffer,
  headers: new Headers(),
});

const ippAttributesResponse = (entries: { tag: number; name: string; values: (string | number)[] }[]) => {
  const encoder = new TextEncoder();
  const bytes = [1, 1, 0, 0, 0, 0, 0, 1, 4];
  for (const entry of entries) {
    entry.values.forEach((value, index) => {
      const name = index === 0 ? encoder.encode(entry.name) : new Uint8Array();
      const encoded = typeof value === "number"
        ? Uint8Array.from([(value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255])
        : encoder.encode(value);
      bytes.push(entry.tag, (name.length >> 8) & 255, name.length & 255, ...name, (encoded.length >> 8) & 255, encoded.length & 255, ...encoded);
    });
  }
  bytes.push(3);
  const body = Uint8Array.from(bytes);
  return { ok: true, status: 200, arrayBuffer: async () => body.buffer, headers: new Headers() };
};

const ippPrinterResponse = (name: string, model: string, formats: string[] | null, operations: number[] | null = [IPP_OPERATION.printJob]) => {
  const entries: { tag: number; name: string; values: (string | number)[] }[] = [
    { tag: 0x42, name: "printer-name", values: [name] },
    { tag: 0x41, name: "printer-make-and-model", values: [model] },
  ];
  if (formats !== null) entries.push({ tag: 0x49, name: "document-format-supported", values: formats });
  if (operations !== null) entries.push({ tag: 0x23, name: "operations-supported", values: operations });
  return ippAttributesResponse(entries);
};

describe("IPP", () => {
  it("builds a Print-Job request with the document appended", () => {
    const doc = Uint8Array.from([37, 80, 68, 70]);
    const body = buildIppRequest(IPP_OPERATION.printJob, ippPrinterUri("192.168.1.50"), { copies: 2, sides: "two-sided-long-edge", colorMode: "monochrome" }, doc);
    expect(Array.from(body.slice(0, 4))).toEqual([1, 1, 0, 2]);
    const text = new TextDecoder().decode(body);
    expect(text).toContain("ipp://192.168.1.50:631/ipp/print");
    expect(text).toContain("document-format");
    expect(text).toContain("two-sided-long-edge");
    expect(Array.from(body.slice(-4))).toEqual([37, 80, 68, 70]);
    expect(body.includes(0x03)).toBe(true);
  });

  it("omits job attributes for a single plain copy and for attribute queries", () => {
    const body = buildIppRequest(IPP_OPERATION.printJob, "ipp://x/ipp/print", { copies: 1 });
    expect(new TextDecoder().decode(body)).not.toContain("copies");
    const query = buildIppRequest(IPP_OPERATION.getPrinterAttributes, "ipp://x/ipp/print");
    expect(Array.from(query.slice(0, 4))).toEqual([1, 1, 0, 11]);
    expect(new TextDecoder().decode(query)).toContain("requested-attributes");
    expect(new TextDecoder().decode(query)).toContain("document-format-supported");
    expect(new TextDecoder().decode(query)).toContain("operations-supported");
    expect(new TextDecoder().decode(query)).not.toContain("application/pdf");
  });
  it("builds a Get-Job-Attributes request for one job without requesting counters", () => {
    const query = buildIppRequest(IPP_OPERATION.getJobAttributes, "ipp://192.168.1.50:631/ipp/print", { jobId: 42 });
    const text = new TextDecoder().decode(query);
    expect(Array.from(query.slice(0, 4))).toEqual([1, 1, 0, 9]);
    expect(text).toContain("job-id");
    expect(text).toContain("job-state");
    expect(text).not.toMatch(/page-count|pages-printed|impressions-completed/);
    expect(() => buildIppRequest(IPP_OPERATION.getJobAttributes, "ipp://printer", {})).toThrow("positive job-id");
  });

  it("reads the status code and rejects non-IPP bodies", () => {
    expect(parseIppResponse(Uint8Array.from([1, 1, 0, 0, 0, 0, 0, 1, 3]))).toEqual({ statusCode: 0, ok: true });
    expect(parseIppResponse(Uint8Array.from([1, 1, 4, 0, 0, 0, 0, 1, 3]))?.ok).toBe(false);
    expect(parseIppResponse(Uint8Array.from([1, 1]))).toBeNull();
    expect(parseIppResponse(new TextEncoder().encode("<html>HTTP 500</html>"))).toBeNull();
  });

  it("parses printer identity, repeated supported formats, and numeric operation enum values", async () => {
    const response = ippPrinterResponse("Office printer", "Example 9000", ["application/pdf", "image/jpeg"]);
    const parsed = parseIppPrinterAttributes(new Uint8Array(await response.arrayBuffer()));
    expect(parsed).toMatchObject({
      ok: true,
      attributes: {
        "printer-name": ["Office printer"],
        "printer-make-and-model": ["Example 9000"],
        "document-format-supported": ["application/pdf", "image/jpeg"],
        "operations-supported": ["2"],
      },
    });
  });
});

describe("network devices", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
    nativeWsd.statusListener = null;
    clearEvents();
  });

  it("tries IPP paths only through a capability-verified device and stays on its address", async () => {
    const calls: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      calls.push(url);
      return url.endsWith("/ipp") ? okIpp() : { ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0), headers: new Headers() };
    }));
    expect(await sendIppPrintJobToDevice({
      address: "10.0.0.9", ippPath: "/ipp/print", supportedOperations: [IPP_OPERATION.printJob], supportedFormats: ["application/pdf"], supportsPrint: true,
    }, Uint8Array.from([1]), { mimeType: "application/pdf" })).toEqual({ status: "accepted", ippPath: "/ipp" });
    expect(calls).toEqual(["http://10.0.0.9:631/ipp/print", "http://10.0.0.9:631/ipp"]);
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("offline"); }));
    expect(await sendIppPrintJobToDevice({
      address: "10.0.0.9", ippPath: "/ipp/print", supportedOperations: [IPP_OPERATION.printJob], supportedFormats: ["application/pdf"], supportsPrint: true,
    }, Uint8Array.from([1]), { mimeType: "application/pdf" })).toEqual({ status: "failed" });
  });

  it("times out IPP requests when response bodies stop loading", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => ({
      ok: true,
      status: 200,
      headers: new Headers(),
      arrayBuffer: () => new Promise<ArrayBuffer>((_resolve, reject) => {
        init.signal?.addEventListener("abort", () => {
          reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
        }, { once: true });
      }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    try {
      const pending = readIppPrinterDevice("192.168.1.90", 10);
      await vi.advanceTimersByTimeAsync(40);
      await expect(pending).resolves.toBeNull();
      expect(fetchMock).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it("shares one in-flight discovery and clears the single-flight gate after completion", async () => {
    let finish!: () => void;
    const operation = vi.fn(() => new Promise<void>((resolve) => { finish = resolve; }));
    const slot: { current: Promise<void> | null } = { current: null };
    const first = runSingleFlight(slot, operation);
    const second = runSingleFlight(slot, operation);
    expect(second).toBe(first);
    await Promise.resolve();
    expect(operation).toHaveBeenCalledTimes(1);
    finish();
    await Promise.all([first, second]);
    expect(slot.current).toBeNull();
  });

  it("preserves only an explicit device selection and never defaults to the first discovered device", () => {
    const candidates = [{ address: "192.168.1.101" }, { address: "192.168.1.102" }];
    expect(retainExplicitSelection(null, candidates, (candidate, selected) => candidate.address === selected.address)).toBeNull();
    expect(retainExplicitSelection({ address: "192.168.1.102" }, candidates, (candidate, selected) => candidate.address === selected.address)).toBe(candidates[1]);
    expect(retainExplicitSelection({ address: "192.168.1.103" }, candidates, (candidate, selected) => candidate.address === selected.address)).toBeNull();
  });

  it("finds printers and scanners on the local /24 network", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.startsWith("http://192.168.1.50:9095/eSCL")) return { ok: true, status: 200, text: async () => "<scan:ScannerCapabilities><pwg:MakeAndModel>Example</pwg:MakeAndModel></scan:ScannerCapabilities>", headers: new Headers() };
      if (url.startsWith("http://192.168.1.50:631/ipp/print")) return okIpp();
      throw new Error("no route");
    });
    vi.stubGlobal("fetch", fetchMock);
    const found = await discoverDevices("192.168.1.20");
    expect(found).toEqual([{ ip: "192.168.1.50", ipp: "/ipp/print", escl: true }]);
    fetchMock.mockClear();
    expect(await discoverDevices("bad")).toEqual([]);
    expect(await discoverDevices("8.8.8.8")).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("merges scanner-only, print-only, dual-capability, and unsupported-format devices from local WSD and IPP", async () => {
    nativeWsd.discover.mockResolvedValue([
      { serviceUrl: "http://192.168.1.101/scan", name: "Scanner One", model: "ScanModel A", address: "192.168.1.101", serviceTypes: [{ namespace: WSD_SCAN_ELEMENT_NAMESPACE, localName: "ScanDeviceType" }] },
      { serviceUrl: "http://192.168.1.102/wsd/scan", name: "Kyocera TASKalfa 306ci", model: "TASKalfa 306ci", address: "192.168.1.102", serviceTypes: [{ namespace: WSD_SCAN_ELEMENT_NAMESPACE, localName: "ScanDeviceType" }] },
      { serviceUrl: "http://192.168.1.103/printer", name: "Printer-only responder", address: "192.168.1.103", serviceTypes: [{ namespace: "http://schemas.xmlsoap.org/ws/2005/04/discovery", localName: "Device" }] },
      { serviceUrl: "http://192.168.1.104/unknown", name: "Typeless responder", address: "192.168.1.104" },
    ]);
    const calls: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      calls.push(url);
      if (url === "http://192.168.1.50:631/ipp/print") return ippPrinterResponse("Office Printer", "Example 9000", ["application/pdf"]);
      if (url === "http://192.168.1.60:631/ipp/print") return ippPrinterResponse("Legacy Printer", "Legacy 10", ["application/postscript"]);
      if (url === "http://192.168.1.102:631/ipp/print") return ippPrinterResponse("TASKalfa 306ci", "Kyocera TASKalfa 306ci", ["application/pdf", "image/jpeg"]);
      throw new Error("no local IPP response");
    }));

    const result = await discoverNetworkDevices("192.168.1.20");
    const byIp = new Map(result.devices.map((device) => [device.address, device]));
    expect(devicesForTask(result.devices, "print").map((device) => device.address)).toEqual(["192.168.1.50", "192.168.1.102"]);
    expect(devicesForTask(result.devices, "scan").map((device) => device.address)).toEqual(["192.168.1.101", "192.168.1.102"]);

    expect(byIp.get("192.168.1.101")).toMatchObject({
      name: "Scanner One", model: "ScanModel A", supportsScan: true, supportsPrint: null, supportedOperations: null, supportedFormats: null,
    });
    expect(byIp.get("192.168.1.102")).toMatchObject({
      name: "Kyocera TASKalfa 306ci", model: "Kyocera TASKalfa 306ci", supportsScan: true, supportsPrint: true,
      supportedOperations: [IPP_OPERATION.printJob],
      supportedFormats: ["application/pdf", "image/jpeg"],
    });
    expect(byIp.get("192.168.1.50")).toMatchObject({
      name: "Office Printer", model: "Example 9000", supportsScan: null, supportsPrint: true,
      supportedOperations: [IPP_OPERATION.printJob],
      supportedFormats: ["application/pdf"],
    });
    expect(byIp.get("192.168.1.60")).toMatchObject({
      name: "Legacy Printer", model: "Legacy 10", supportsScan: null, supportsPrint: false, supportedFormats: ["application/postscript"],
    });
    expect(byIp.has("192.168.1.103")).toBe(false);
    expect(byIp.has("192.168.1.104")).toBe(false);
    expect(byIp.has("192.168.1.70")).toBe(false);
    expect(calls.every((url) => url.startsWith("http://192.168.1."))).toBe(true);
    const esclProbes = calls.filter((url) => url.includes("eSCL"));
    expect(esclProbes.length).toBeGreaterThan(0);
    expect(esclProbes.every((url) => url.startsWith("http://192.168.1.") && url.includes(":9095/eSCL/ScannerCapabilities"))).toBe(true);
    expect(isPrivateIpv4Literal("192.168.1.20")).toBe(true);
    expect(isPrivateIpv4Literal("8.8.8.8")).toBe(false);
  });

  it.each([
    { formats: ["application/pdf"], operations: [IPP_OPERATION.printJob], expected: true },
    { formats: ["application/pdf"], operations: [IPP_OPERATION.getPrinterAttributes], expected: false },
    { formats: ["application/postscript"], operations: [IPP_OPERATION.printJob], expected: false },
    { formats: ["application/pdf"], operations: null, expected: null },
    { formats: null, operations: [IPP_OPERATION.printJob], expected: null },
  ])("verifies IPP operation and format before setting supportsPrint: %o", async ({ formats, operations, expected }) => {
    vi.stubGlobal("fetch", vi.fn(async () => ippPrinterResponse("Test printer", "Test model", formats, operations)));
    const device = await readIppPrinterDevice("192.168.1.90");
    expect(device?.supportsPrint).toBe(expected);
    expect(device?.supportedOperations).toEqual(operations);
  });

  it("rejects unsupported formats without sending and requires confirmation before changing destination", async () => {
    const fetchMock = vi.fn(async () => okIpp());
    vi.stubGlobal("fetch", fetchMock);
    const result = await sendIppPrintJobToDevice({
      address: "192.168.1.50", ippPath: "/ipp/print", supportedOperations: [IPP_OPERATION.printJob], supportedFormats: ["application/pdf"], supportsPrint: true,
    }, Uint8Array.from([1]), { mimeType: "image/jpeg" });

    expect(result).toEqual({ status: "unsupported-format" });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(requiresDestinationChangeConfirmation(result)).toBe(true);
  });

  it.each([
    { supportsPrint: null, supportedOperations: null, supportedFormats: null },
    { supportsPrint: true, supportedOperations: null, supportedFormats: ["application/pdf"] },
    { supportsPrint: null, supportedOperations: [IPP_OPERATION.printJob], supportedFormats: null },
    { supportsPrint: null, supportedOperations: [IPP_OPERATION.printJob], supportedFormats: ["application/pdf"] },
  ])("does not send direct IPP when capability is unconfirmed: %o", async (capability) => {
    const fetchMock = vi.fn(async () => okIpp());
    vi.stubGlobal("fetch", fetchMock);
    const result = await sendIppPrintJobToDevice({
      address: "192.168.1.50", ippPath: "/ipp/print", ...capability,
    }, Uint8Array.from([1]), { mimeType: "application/pdf" });

    expect(result).toEqual({ status: "unconfirmed-capability" });
    expect(requiresDestinationChangeConfirmation(result)).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects direct IPP when Print-Job is explicitly not advertised", async () => {
    const fetchMock = vi.fn(async () => okIpp());
    vi.stubGlobal("fetch", fetchMock);
    const result = await sendIppPrintJobToDevice({
      address: "192.168.1.50", ippPath: "/ipp/print", supportedOperations: [IPP_OPERATION.getPrinterAttributes],
      supportedFormats: ["application/pdf"], supportsPrint: false,
    }, Uint8Array.from([1]), { mimeType: "application/pdf" });

    expect(result).toEqual({ status: "unsupported-operation" });
    expect(requiresDestinationChangeConfirmation(result)).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("keeps direct IPP printing on the selected target and requires explicit system-dialog confirmation on failure", async () => {
    const calls: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      calls.push(url);
      return { ok: false, status: 503, arrayBuffer: async () => new TextEncoder().encode("unavailable").buffer, headers: new Headers() };
    }));
    const result = await sendIppPrintJobToDevice({
      address: "192.168.1.50", ippPath: "/ipp/print", supportedOperations: [IPP_OPERATION.printJob], supportedFormats: ["application/pdf"], supportsPrint: true,
    }, Uint8Array.from([1]), { mimeType: "application/pdf" });

    expect(result).toEqual({ status: "failed" });
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.every((url) => url.startsWith("http://192.168.1.50:631/"))).toBe(true);
    expect(requiresDestinationChangeConfirmation(result)).toBe(true);
  });

  it("sends accepted IPP jobs to the selected device's verified endpoint", async () => {
    const calls: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      calls.push(url);
      return ippAttributesResponse([{ tag: 0x21, name: "job-id", values: [42] }]);
    }));
    const result = await sendIppPrintJobToDevice({
      address: "192.168.1.55", ippPath: "/ipp/printer", supportedOperations: [IPP_OPERATION.printJob], supportedFormats: ["application/pdf"], supportsPrint: true,
    }, Uint8Array.from([1]), { mimeType: "application/pdf" });

    expect(result).toEqual({ status: "accepted", ippPath: "/ipp/printer", jobId: 42 });
    expect(calls).toEqual(["http://192.168.1.55:631/ipp/printer"]);
  });

  it("polls only the accepted job and requires an explicit completed job-state", async () => {
    const requestBodies: Uint8Array[] = [];
    const updates: string[] = [];
    let jobPolls = 0;
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
      const body = init?.body as Uint8Array;
      requestBodies.push(body);
      const operation = (body[2] << 8) | body[3];
      expect(operation).toBe(IPP_OPERATION.getJobAttributes);
      jobPolls += 1;
      return ippAttributesResponse([{ tag: 0x23, name: "job-state", values: [jobPolls === 1 ? 5 : 9] }]);
    }));

    const result = await monitorIppPrintJob(
      { address: "192.168.1.55", ippPath: "/ipp/printer", supportedOperations: [IPP_OPERATION.getJobAttributes] },
      42,
      (update) => updates.push(update.jobState),
      { pollIntervalMs: 0, maxDurationMs: 1000 },
    );

    expect(result.state).toBe("completed");
    expect(updates).toEqual(["processing", "completed"]);
    const query = new TextDecoder().decode(requestBodies[0]);
    expect(query).toContain("job-state");
    expect(query).not.toMatch(/page-count|pages-printed|impressions-completed/);
  });

  it("keeps completion unconfirmed when a printer does not return a usable job-state", async () => {
    const fetchMock = vi.fn(async () => ippAttributesResponse([]));
    vi.stubGlobal("fetch", fetchMock);
    const result = await monitorIppPrintJob(
      { address: "192.168.1.55", ippPath: "/ipp/printer", supportedOperations: [IPP_OPERATION.getJobAttributes] },
      42,
      undefined,
      { pollIntervalMs: 0, maxDurationMs: 1000 },
    );
    expect(result.state).toBe("unavailable");
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it.each([
    { value: 7, expected: "canceled" },
    { value: 8, expected: "failed" },
  ])("reports explicit IPP terminal state $value as $expected", async ({ value, expected }) => {
    vi.stubGlobal("fetch", vi.fn(async () => ippAttributesResponse([{ tag: 0x23, name: "job-state", values: [value] }])));
    const result = await monitorIppPrintJob(
      { address: "192.168.1.55", ippPath: "/ipp/printer", supportedOperations: [IPP_OPERATION.getJobAttributes] },
      42,
      undefined,
      { pollIntervalMs: 0, maxDurationMs: 1000 },
    );
    expect(result.state).toBe(expected);
  });

  it("does not query an untrusted public IP or accept an invalid job id", async () => {
    const fetchMock = vi.fn(async () => ippAttributesResponse([]));
    vi.stubGlobal("fetch", fetchMock);
    await expect(monitorIppPrintJob({ address: "8.8.8.8", ippPath: "/ipp/print", supportedOperations: [IPP_OPERATION.getJobAttributes] }, 42)).resolves.toEqual({ state: "unavailable" });
    await expect(monitorIppPrintJob({ address: "192.168.1.55", ippPath: "/ipp/print", supportedOperations: [IPP_OPERATION.getJobAttributes] }, 0)).resolves.toEqual({ state: "unavailable" });
    await expect(monitorIppPrintJob({ address: "192.168.1.55", ippPath: "/ipp/print", supportedOperations: [IPP_OPERATION.printJob] }, 42)).resolves.toEqual({ state: "unavailable" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("requires a destination-choice confirmation and discloses Android may change destinations", () => {
    const noTargetBranch = appSource.match(/if \(!target\) \{([\s\S]*?)\n\s{4}\}/)?.[1] ?? "";
    expect(noTargetBranch.indexOf("confirmSystemPrintWithoutTarget")).toBeGreaterThanOrEqual(0);
    expect(noTargetBranch.indexOf("confirmSystemPrintWithoutTarget")).toBeLessThan(noTargetBranch.indexOf("Print.printAsync"));
    expect(noTargetBranch).toContain('if (!confirmed) return "cancelled"');
    expect(copy.en.printNoTargetPrompt).toContain("must choose a destination there");
    expect(copy.en.printNoTargetPrompt).toContain("may differ");
    expect(copy.en.printTargetFallbackPrompt).toContain("may use a different destination");
    expect(copy.en.directPrintFallback).toContain("destination may differ from the selected printer");
    expect(copy.en.directPrintFallback).not.toContain("sent to the selected printer");
    expect(copy.en.systemPrintDialogOpened).toContain("choose the destination there");
    expect(appSource).toContain("monitorIppPrintJob");
    expect(appSource).not.toContain("Did the page print?");
    expect(copy.en.printStatusHint).toContain("no page totals");
  });

  it("searches for devices only when the person presses search, and exports no raw print bypass", () => {
    const printEntry = appSource.match(/const startTool = \(kind: PreviewKind\) => \{([\s\S]*?)\n  \};/)?.[1] ?? "";
    const workspaceEntry = appSource.match(/const enterWorkspace = \(next: Workspace\) => \{([\s\S]*?)\n  \};/)?.[1] ?? "";
    // Opening Print or Scan must not start a background sweep; the search button does.
    expect(printEntry).not.toContain("searchNetworkDevices");
    expect(workspaceEntry).not.toContain("searchNetworkDevices");
    expect(appSource).toContain('onOpenScan={() => enterWorkspace("scan")}');
    expect(homeQuickActionsSource).toContain("onPress={onOpenScan}");
    expect(appSource).toContain("const searchNetworkDevices = () => runSingleFlight(networkDiscoveryPromise");
    expect(appSource).toContain("setSelectedPrintDevice((selected) => retainExplicitSelection(");
    expect(appSource).toContain('networkDevicePicker={previewKind === "print"');
    expect(appSource).toContain('onDiscover={() => { void searchNetworkDevices(); }}');
    expect(appSource).not.toContain("setSelectedPrintDevice(result.devices[0])");
    expect(appSource).not.toContain("setSelectedWsdScanner(result.devices[0])");
    expect(rawPrintSource).not.toMatch(/export\s+(?:async\s+)?function\s+sendRawPrintJob/);
    expect(rawPrintSource).not.toContain("sendRawPrintJob");
  });

  it("describes local IPP verification and the confirmed Android-dialog fallback", () => {
    expect(toolWorkflowSource).not.toContain("Leave empty to use system printing");
    expect(toolWorkflowSource).toContain("Android's print dialog");
    expect(toolWorkflowSource).toContain("local IP address");
  });

  it("does not report a pre-submission print error as possibly sent", () => {
    expect(printFailureStatus(false)).toBe("failed");
    expect(printFailureStatus(true)).toBe("awaiting-confirmation");
    const continuePrint = appSource.match(/const continuePrint = async \(\) => \{([\s\S]*?)\n  \};/)?.[1] ?? "";
    const printDocument = appSource.match(/const printDocument = async \([\s\S]*?\n  \};/)?.[0] ?? "";
    const ippSubmission = printDocument.slice(printDocument.indexOf("const ippTarget"));
    expect(continuePrint).toContain("let submissionAttempted = false");
    expect(continuePrint).toContain("printFailureStatus(submissionAttempted)");
    expect(continuePrint).toContain("() => { submissionAttempted = true; }");
    expect(ippSubmission.indexOf("if (ippTarget) onSubmissionAttempt?.();")).toBeLessThan(
      ippSubmission.indexOf("await sendIppPrintJobToDevice"),
    );
  });

  it("settles app scan errors that occur before a native status event or after native completion", () => {
    expect(scanFailureStatus("connecting")).toBe("failed");
    expect(scanFailureStatus("completed")).toBe("failed");
    const startScan = appSource.match(/const startScan = async \(\) => \{([\s\S]*?)\n  \};/)?.[1] ?? "";
    const scanIdFace = appSource.match(/const scanIdFaceFromKyocera = async \(side: "front" \| "back"\) => \{([\s\S]*?)\n  \};/)?.[1] ?? "";
    for (const handler of [startScan, scanIdFace]) {
      expect(handler).toContain("scanFailureStatus(latestScanState)");
      expect(handler).toContain("if (failureState) updateScanTask({");
      expect(handler).toContain('failureKind: "result-delivery"');
    }
    expect(appSource).toContain('update.failureKind === "result-delivery" ? t.scanResultReadFailed');
  });

  it("scans only through the exact selected WSD service and reads locally saved page files", async () => {
    nativeWsd.scan.mockImplementation(async (_url: string, _source: string, _dpi: number, _color: string, _duplex: boolean, _format: string, requestId: string) => {
      nativeWsd.statusListener?.({ requestId, state: "in-progress" });
      return { pages: [{ uri: "file:///data/user/0/com.app.printpilotsmart/files/scan-01.jpg", name: "scan-01.jpg", mimeType: "image/jpeg", size: 2 }] };
    });
    nativeWsd.readAsStringAsync.mockResolvedValue("CQg=");
    const fetchMock = vi.fn(async () => { throw new Error("unexpected non-WSD network request"); });
    vi.stubGlobal("fetch", fetchMock);

    const statuses: string[] = [];
    const pages = await runWsdNetworkScan({
      serviceUrl: "http://192.168.1.102/wsd/scan", name: "Kyocera", address: "192.168.1.102",
    }, {
      dpi: 300, color: "bw", source: "adf", duplex: true, format: "jpg",
    }, (update) => statuses.push(update.state));

    expect(fetchMock).not.toHaveBeenCalled();
    expect(nativeWsd.discover).not.toHaveBeenCalled();
    expect(nativeWsd.scan).toHaveBeenCalledWith("http://192.168.1.102/wsd/scan", "ADF", 300, "bw", true, "jpg", expect.any(String));
    expect(nativeWsd.readAsStringAsync).toHaveBeenCalledWith(
      "file:///data/user/0/com.app.printpilotsmart/files/scan-01.jpg",
      { encoding: "base64" },
    );
    expect(Array.from(pages[0])).toEqual([9, 8]);
    expect(getEvents().join("\n")).toContain("WSD-only completed");
    expect(statuses).toEqual(["connecting", "in-progress", "completed"]);
  });

  it("fails local result delivery when the native completion event is missing", async () => {
    nativeWsd.scan.mockImplementation(async () => {
      return { pages: [{ uri: "file:///data/user/0/com.app.printpilotsmart/files/scan-01.jpg", name: "scan-01.jpg", mimeType: "image/jpeg", size: 2 }] };
    });
    nativeWsd.readAsStringAsync.mockRejectedValue(new Error("local page read failed"));

    const updates: { state: string; failureKind?: string }[] = [];
    await expect(
      runWsdNetworkScan({ serviceUrl: "http://192.168.1.102/wsd/scan", name: "Kyocera", address: "192.168.1.102" }, { dpi: 300, color: "color", source: "glass", duplex: false, format: "jpg" }, (update) => updates.push(update)),
    ).rejects.toThrow(/local page read failed/);
    expect(updates.map((update) => update.state)).toEqual(["connecting", "failed"]);
    expect(updates.at(-1)).toMatchObject({ state: "failed", failureKind: "result-delivery" });
  });

  it("does not publish a delayed native completion event before local reads succeed", async () => {
    let requestIdSeen = "";
    nativeWsd.scan.mockImplementation(async (_url: string, _source: string, _dpi: number, _color: string, _duplex: boolean, _format: string, requestId: string) => {
      requestIdSeen = requestId;
      nativeWsd.statusListener?.({ requestId, state: "in-progress" });
      return { pages: [{ uri: "file:///data/user/0/com.app.printpilotsmart/files/scan-01.jpg", name: "scan-01.jpg", mimeType: "image/jpeg", size: 2 }] };
    });
    nativeWsd.readAsStringAsync.mockImplementation(async () => {
      nativeWsd.statusListener?.({ requestId: requestIdSeen, state: "completed" });
      throw new Error("local page read failed after delayed completion event");
    });

    const updates: { state: string; failureKind?: string }[] = [];
    await expect(
      runWsdNetworkScan({ serviceUrl: "http://192.168.1.102/wsd/scan", name: "Kyocera", address: "192.168.1.102" }, { dpi: 300, color: "color", source: "glass", duplex: false, format: "jpg" }, (update) => updates.push(update)),
    ).rejects.toThrow(/local page read failed after delayed completion event/);
    expect(updates.map((update) => update.state)).toEqual(["connecting", "in-progress", "failed"]);
    expect(updates.at(-1)).toMatchObject({ state: "failed", failureKind: "result-delivery" });
  });

  it("ignores late events after Completed has been confirmed from the native result and local reads", async () => {
    let requestIdSeen = "";
    nativeWsd.scan.mockImplementation(async (_url: string, _source: string, _dpi: number, _color: string, _duplex: boolean, _format: string, requestId: string) => {
      requestIdSeen = requestId;
      nativeWsd.statusListener?.({ requestId, state: "in-progress" });
      return { pages: [{ uri: "file:///data/user/0/com.app.printpilotsmart/files/scan-01.jpg", name: "scan-01.jpg", mimeType: "image/jpeg", size: 2 }] };
    });
    nativeWsd.readAsStringAsync.mockResolvedValue("CQg=");
    const statuses: string[] = [];
    await runWsdNetworkScan({ serviceUrl: "http://192.168.1.102/wsd/scan", name: "Kyocera", address: "192.168.1.102" }, { dpi: 300, color: "color", source: "glass", duplex: false, format: "jpg" }, (update) => {
      statuses.push(update.state);
      if (update.state === "completed") {
        nativeWsd.statusListener?.({ requestId: requestIdSeen, state: "failed" });
        nativeWsd.statusListener?.({ requestId: requestIdSeen, state: "in-progress" });
      }
    });
    expect(statuses).toEqual(["connecting", "in-progress", "completed"]);
  });

  it("preserves a terminal Failed state against later progress/completion events", async () => {
    nativeWsd.scan.mockImplementation(async (_url: string, _source: string, _dpi: number, _color: string, _duplex: boolean, _format: string, requestId: string) => {
      nativeWsd.statusListener?.({ requestId, state: "failed" });
      nativeWsd.statusListener?.({ requestId, state: "in-progress" });
      nativeWsd.statusListener?.({ requestId, state: "completed" });
      return { pages: [{ uri: "file:///data/user/0/com.app.printpilotsmart/files/scan-01.jpg", name: "scan-01.jpg", mimeType: "image/jpeg", size: 2 }] };
    });
    nativeWsd.readAsStringAsync.mockResolvedValue("CQg=");
    const statuses: string[] = [];
    await expect(
      runWsdNetworkScan({ serviceUrl: "http://192.168.1.102/wsd/scan", name: "Kyocera", address: "192.168.1.102" }, { dpi: 300, color: "color", source: "glass", duplex: false, format: "jpg" }, (update) => statuses.push(update.state)),
    ).rejects.toThrow(/reported a failed WSD job/);
    expect(statuses).toEqual(["connecting", "failed"]);
  });

  it("settles a WSD fault with the printer-panel step and never touches the network itself", async () => {
    nativeWsd.discover.mockResolvedValue([
      { serviceUrl: "http://192.168.1.102/wsd/scan", name: "Kyocera", address: "192.168.1.102" },
    ]);
    nativeWsd.scan.mockRejectedValue(new Error("WSD CreateScanJob HTTP 500: Scanner busy"));
    const fetchMock = vi.fn(async () => { throw new Error("unexpected network request from the WSD path"); });
    vi.stubGlobal("fetch", fetchMock);

    const statuses: string[] = [];
    await expect(
      runWsdNetworkScan({ serviceUrl: "http://192.168.1.102/wsd/scan", name: "Kyocera", address: "192.168.1.102" }, { dpi: 300, color: "color", source: "glass", duplex: false, format: "jpg" }, (update) => statuses.push(update.state)),
    ).rejects.toThrow(/WSD CreateScanJob HTTP 500: Scanner busy[\s\S]*Next:[\s\S]*\[Send\] > \[WSD Scan\] > \[From Computer\]/);
    await expect(
      runWsdNetworkScan({ serviceUrl: "http://192.168.1.102/wsd/scan", name: "Kyocera", address: "192.168.1.102" }, { dpi: 300, color: "color", source: "glass", duplex: false, format: "jpg" }, (update) => statuses.push(update.state)),
    ).rejects.toThrow(expect.not.stringContaining("No eSCL fallback"));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(statuses).toEqual(["connecting", "awaiting-confirmation", "connecting", "awaiting-confirmation"]);
    expect(statuses.at(-1)).not.toBe("connecting");
  });

  it("returns an empty combined result while keeping discovery on the local network only", async () => {
    nativeWsd.discover.mockResolvedValue([]);
    const calls: string[] = [];
    const fetchMock = vi.fn(async (url: string) => {
      calls.push(url);
      throw new Error("no local IPP printer or eSCL scanner");
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(discoverNetworkDevices("192.168.1.20")).resolves.toEqual({ devices: [] });
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.every((url) => url.startsWith("http://192.168.1."))).toBe(true);
    expect(calls.every((url) => !url.includes("8.8.8.8"))).toBe(true);
  });
});

describe("eSCL-first scanning and device memory", () => {
  const esclBase = "http://192.168.1.102:9095/eSCL";
  const capabilities = `<scan:ScannerCapabilities xmlns:scan="s" xmlns:pwg="p">
    <pwg:MakeAndModel>Kyocera TASKalfa 306ci</pwg:MakeAndModel>
    <scan:Platen><scan:PlatenInputCaps>
      <scan:ColorModes><scan:ColorMode>RGB24</scan:ColorMode></scan:ColorModes>
      <scan:DocumentFormats><pwg:DocumentFormat>image/jpeg</pwg:DocumentFormat></scan:DocumentFormats>
      <scan:SupportedResolutions><scan:DiscreteResolutions>
        <scan:DiscreteResolution><scan:XResolution>300</scan:XResolution><scan:YResolution>300</scan:YResolution></scan:DiscreteResolution>
      </scan:DiscreteResolutions></scan:SupportedResolutions>
    </scan:PlatenInputCaps></scan:Platen>
  </scan:ScannerCapabilities>`;

  const esclFetch = () => {
    let served = false;
    const calls: string[] = [];
    const fetchMock = vi.fn(async (url: string, init: RequestInit = {}) => {
      calls.push(`${init.method ?? "GET"} ${url}`);
      if (url.endsWith("/ScannerCapabilities")) return { ok: true, status: 200, headers: new Headers(), text: async () => capabilities };
      if (url.endsWith("/ScannerStatus")) return { ok: true, status: 200, headers: new Headers(), text: async () => "<pwg:State>Idle</pwg:State>" };
      if (url === `${esclBase}/ScanJobs`) return { ok: true, status: 201, headers: new Headers({ Location: `${esclBase}/ScanJobs/7` }), text: async () => "" };
      if (url.endsWith("/NextDocument")) {
        if (served) return { ok: false, status: 404, headers: new Headers(), text: async () => "", arrayBuffer: async () => new ArrayBuffer(0) };
        served = true;
        return { ok: true, status: 200, headers: new Headers({ "Content-Type": "image/jpeg" }), text: async () => "", arrayBuffer: async () => Uint8Array.from([255, 216, 9]).buffer };
      }
      return { ok: true, status: 200, headers: new Headers(), text: async () => "" };
    });
    return { fetchMock, calls };
  };

  it("scans over eSCL when the device answers capabilities and never starts a WSD job", async () => {
    const { fetchMock, calls } = esclFetch();
    vi.stubGlobal("fetch", fetchMock);
    const statuses: string[] = [];

    const result = await scanNetworkDevice(
      { address: "192.168.1.102", name: "Kyocera TASKalfa 306ci", serviceUrl: "http://192.168.1.102/wsd/scan", esclUrl: esclBase },
      { dpi: 300, color: "color", source: "glass", duplex: false, format: "jpg" },
      (update) => statuses.push(update.state),
    );

    expect(result.protocol).toBe("eSCL");
    expect(result.pages).toHaveLength(1);
    expect(result.pages[0].mimeType).toBe("image/jpeg");
    expect(Array.from(result.pages[0].bytes)).toEqual([255, 216, 9]);
    expect(nativeWsd.scan).not.toHaveBeenCalled();
    expect(calls).toContain(`DELETE ${esclBase}/ScanJobs/7`);
    expect(statuses).toEqual(["connecting", "in-progress", "completed"]);
  });

  it("falls back to WSD when the device does not answer eSCL", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("no eSCL here"); }));
    nativeWsd.scan.mockImplementation(async (_url: string, _source: string, _dpi: number, _color: string, _duplex: boolean, _format: string, requestId: string) => {
      nativeWsd.statusListener?.({ requestId, state: "in-progress" });
      return { pages: [{ uri: "file:///data/user/0/com.app.printpilotsmart/files/scan-01.jpg", name: "scan-01.jpg", mimeType: "image/jpeg", size: 2 }] };
    });
    nativeWsd.readAsStringAsync.mockResolvedValue("CQg=");

    const result = await scanNetworkDevice(
      { address: "192.168.1.102", serviceUrl: "http://192.168.1.102/wsd/scan" },
      { dpi: 300, color: "bw", source: "adf", duplex: true, format: "jpg" },
    );

    expect(result.protocol).toBe("WSD");
    expect(Array.from(result.pages[0].bytes)).toEqual([9, 8]);
    expect(nativeWsd.scan).toHaveBeenCalledWith("http://192.168.1.102/wsd/scan", "ADF", 300, "bw", true, "jpg", expect.any(String));
  });

  it("names the transport that failed so the app can give the matching next step", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("no eSCL here"); }));
    nativeWsd.scan.mockRejectedValue(new Error("WSD CreateScanJob HTTP 500: Scanner busy"));

    await expect(scanNetworkDevice(
      { address: "192.168.1.102", serviceUrl: "http://192.168.1.102/wsd/scan" },
      { dpi: 300, color: "color", source: "glass", duplex: false, format: "jpg" },
    )).rejects.toMatchObject({ name: "ScanFailure", protocol: "WSD" });

    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("no eSCL here"); }));
    await expect(scanNetworkDevice(
      { address: "192.168.1.103" },
      { dpi: 300, color: "color", source: "glass", duplex: false, format: "jpg" },
    )).rejects.toThrow(/No scan service answered at 192.168.1.103/);
    expect(new ScanFailure("eSCL", "x").protocol).toBe("eSCL");
  });

  it("keeps one row per physical device and drops link-local IPv6 addresses", () => {
    const rows = mergeDeviceRows([
      {
        address: "192.168.1.102", name: "Kyocera TASKalfa 306ci", model: "TASKalfa 306ci",
        serviceUrl: "http://192.168.1.102/wsd/scan", supportedOperations: null, supportedFormats: null,
        supportsScan: true, supportsPrint: null,
      },
      {
        address: "fe80::1%wlan0", name: "Kyocera TASKalfa 306ci", model: "TASKalfa 306ci",
        serviceUrl: "http://[fe80::1%25wlan0]/wsd/scan", supportedOperations: null, supportedFormats: null,
        supportsScan: true, supportsPrint: null,
      },
      {
        address: "192.168.1.102", name: "TASKalfa 306ci", model: "Kyocera TASKalfa 306ci", esclUrl: esclBase,
        supportedOperations: [IPP_OPERATION.printJob], supportedFormats: ["application/pdf"],
        supportsScan: true, supportsPrint: true,
      },
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      address: "192.168.1.102",
      name: "Kyocera TASKalfa 306ci",
      model: "Kyocera TASKalfa 306ci",
      serviceUrl: "http://192.168.1.102/wsd/scan",
      esclUrl: esclBase,
      supportsScan: true,
      supportsPrint: true,
    });
  });

  it("offers an eSCL-only device for scanning and keys the selection without a WSD URL", () => {
    const device = deviceRowFromLan({ address: "192.168.1.102", ipp: null, esclUrl: esclBase });
    expect(devicesForTask([device], "scan")).toEqual([device]);
    const target = scanTargetFromDevice(device);
    expect(target).toEqual({ address: "192.168.1.102", esclUrl: esclBase });
    expect(scanTargetKey(target)).toBe(esclBase);
    expect(scanTargetFromDevice({ ...device, supportsScan: null })).toBeNull();
  });

  it("reads a remembered device defensively", () => {
    expect(parseRememberedDevice(JSON.stringify({ address: "192.168.1.102", name: "Kyocera", esclUrl: esclBase, savedAt: "2026-12-12T17:00:00.000Z" })))
      .toEqual({ address: "192.168.1.102", name: "Kyocera", esclUrl: esclBase, savedAt: "2026-12-12T17:00:00.000Z" });
    expect(parseRememberedDevice("not json")).toBeNull();
    expect(parseRememberedDevice(null)).toBeNull();
    expect(parseRememberedDevice(JSON.stringify({ address: "fe80::1%wlan0" }))).toBeNull();
    expect(parseRememberedDevice(JSON.stringify({ address: "  " }))).toBeNull();
  });
});
