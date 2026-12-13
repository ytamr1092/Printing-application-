import {
  buildIppRequest,
  IPP_OPERATION,
  ippHttpUrl,
  ippPrinterUri,
  parseIppPrinterAttributes,
  parseIppResponse,
  type IppJobOptions,
} from "./ipp";
import { esclBaseUrl, type EsclSettings } from "./escl";
import { findEsclBase, runEsclScan, type EsclScanPage } from "./escl-scanner";
import { logEvent } from "./diagnostic-log";
import { scanErrorCode, type ScanOutcomeCode, type ScanTrace } from "./scan-diagnostics";
import { base64ToBytes } from "./pdf-encoding";
import { hasWsdScanService, runWsdScan, wsdFailureMessage, type WsdScanStatusEvent, type WsdScanTaskUpdate, type WsdScannerBridge, type WsdScannerDevice } from "./wsd-scanner";

export const IPP_PATHS = ["/ipp/print", "/ipp", "/ipp/printer"];

/**
 * How many addresses the /24 sweep probes at once. Printer web servers are tiny:
 * 64 parallel probes make them drop requests and report false timeouts, so the
 * sweep is deliberately slow and steady instead of fast and wrong.
 */
export const LAN_SWEEP_CONCURRENCY = 12;

export async function fetchWithTimeout(url: string, init: RequestInit = {}, ms = 4000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/** Keeps the timeout active until the response body has been fully consumed. */
async function fetchBytesWithTimeout(
  url: string,
  init: RequestInit = {},
  ms = 4000,
): Promise<{ response: Response; body: Uint8Array }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    const response = await fetch(url, { ...init, signal: controller.signal });
    const body = new Uint8Array(await response.arrayBuffer());
    return { response, body };
  } finally {
    clearTimeout(timer);
  }
}

async function ippCall(
  ip: string,
  path: string,
  operation: number,
  options: IppJobOptions,
  document: Uint8Array | undefined,
  ms: number,
): Promise<{ ok: boolean; statusCode: number; timedOut?: boolean; attributes?: Record<string, string[]> } | null> {
  try {
    const { body } = await fetchBytesWithTimeout(
      ippHttpUrl(ip, 631, path),
      {
        method: "POST",
        headers: {
          Accept: "application/ipp",
          "Content-Type": "application/ipp",
          "User-Agent": "PrintPilot-LAN/1.0",
        },
        body: buildIppRequest(operation, ippPrinterUri(ip, 631, path), options, document) as any,
      },
      ms,
    );
    const parsed = parseIppResponse(body);
    const detailed = parsed ? parseIppPrinterAttributes(body) : null;
    return parsed ? { ok: parsed.ok, statusCode: parsed.statusCode, attributes: detailed?.attributes } : null;
  } catch (error) {
    return error instanceof Error && error.name === "AbortError" ? { ok: false, statusCode: -1, timedOut: true } : null;
  }
}

/** Returns the IPP path the printer answers on, or null. */
export async function probeIpp(ip: string, ms = 1200, paths: string[] = IPP_PATHS): Promise<string | null> {
  for (const path of paths) {
    const result = await ippCall(ip, path, IPP_OPERATION.getPrinterAttributes, {}, undefined, ms);
    if (result?.ok) return path;
  }
  return null;
}

/**
 * One quick eSCL question on the port eSCL is registered on. The 80/443 fallbacks
 * are only probed when a device is actually used, so a /24 sweep stays fast.
 */
async function probeEsclPort(ip: string, ms: number): Promise<string | null> {
  return findEsclBase(ip, ms, fetch, [esclBaseUrl(ip)]);
}

/** Sends a document straight to the printer. Resolves true when the printer accepted the job. */
async function sendIppPrintJob(
  ip: string,
  document: Uint8Array,
  options: IppJobOptions,
  knownPath?: string | null,
): Promise<{ ippPath: string; jobId?: number } | false | "unconfirmed"> {
  const paths = knownPath ? [knownPath, ...IPP_PATHS.filter((path) => path !== knownPath)] : IPP_PATHS;
  for (const path of paths) {
    logEvent("print", `IPP attempt: ${ippHttpUrl(ip, 631, path)}`);
    const result = await ippCall(ip, path, IPP_OPERATION.printJob, options, document, 90000);
    if (result?.ok) {
      logEvent("print", `IPP accepted: ${ippHttpUrl(ip, 631, path)} status=0x${result.statusCode.toString(16)}`);
      const rawJobId = result.attributes?.["job-id"]?.find(Boolean);
      const parsedJobId = rawJobId === undefined ? NaN : Number(rawJobId);
      const jobId = Number.isSafeInteger(parsedJobId) && parsedJobId > 0 ? parsedJobId : undefined;
      return { ippPath: path, ...(jobId ? { jobId } : {}) };
    }
    // The printer took the data but never answered: it may well print, so do not retry or hand over to another path.
    if (result?.timedOut) {
      logEvent("print", `IPP unconfirmed/timeout: ${ippHttpUrl(ip, 631, path)}`);
      return "unconfirmed";
    }
    logEvent("print", `IPP rejected/no IPP response: ${ippHttpUrl(ip, 631, path)} status=${result?.statusCode ?? "none"}`);
  }
  return false;
}

export type IppPrintAttempt =
  | { status: "accepted"; ippPath: string; jobId?: number }
  | { status: "unconfirmed" }
  | { status: "failed" }
  | { status: "unconfirmed-capability" }
  | { status: "unsupported-operation" }
  | { status: "unsupported-format" };

/** Sends only when Print-Job and the requested app format are both advertised by the exact selected device. */
export async function sendIppPrintJobToDevice(
  device: Pick<NetworkPrinterDevice, "address" | "ippPath" | "supportedOperations" | "supportedFormats" | "supportsPrint">,
  document: Uint8Array,
  options: IppJobOptions,
): Promise<IppPrintAttempt> {
  const mimeType = options.mimeType?.toLowerCase();
  if (!mimeType || !APP_PRINT_FORMATS.includes(mimeType)) return { status: "unsupported-format" };
  if (!device.supportedOperations) return { status: "unconfirmed-capability" };
  if (!device.supportedOperations.includes(IPP_OPERATION.printJob)) return { status: "unsupported-operation" };
  if (device.supportsPrint === false) return { status: "unsupported-format" };
  if (device.supportsPrint !== true || !device.supportedFormats) return { status: "unconfirmed-capability" };
  if (!device.supportedFormats.includes(mimeType)) return { status: "unsupported-format" };
  const result = await sendIppPrintJob(device.address, document, options, device.ippPath);
  if (result === "unconfirmed") return { status: "unconfirmed" };
  return result ? { status: "accepted", ...result } : { status: "failed" };
}

export type IppPrintJobState = "pending" | "processing" | "paused" | "completed" | "canceled" | "failed" | "unknown";
export type IppPrintMonitorUpdate = { jobState: IppPrintJobState };
export type IppPrintMonitorResult = {
  state: "completed" | "canceled" | "failed" | "unavailable" | "timeout";
  lastUpdate?: IppPrintMonitorUpdate;
};

/** A thrown print error is ambiguous only after a submission call was started. */
export function printFailureStatus(submissionAttempted: boolean): "failed" | "awaiting-confirmation" {
  return submissionAttempted ? "awaiting-confirmation" : "failed";
}

function parseIppJobState(value?: string): IppPrintJobState {
  const state = value?.trim().toLowerCase();
  if (state === "3" || state === "pending" || state === "4" || state === "pending-held") return "pending";
  if (state === "5" || state === "processing") return "processing";
  if (state === "6" || state === "processing-stopped") return "paused";
  if (state === "7" || state === "canceled" || state === "cancelled") return "canceled";
  if (state === "8" || state === "aborted") return "failed";
  if (state === "9" || state === "completed") return "completed";
  return "unknown";
}

/** Polls only the exact accepted IPP job. It never requests page or impression counters. */
export async function monitorIppPrintJob(
  device: Pick<NetworkPrinterDevice, "address" | "ippPath" | "supportedOperations">,
  jobId: number,
  onUpdate?: (update: IppPrintMonitorUpdate) => void,
  options: { pollIntervalMs?: number; maxDurationMs?: number } = {},
): Promise<IppPrintMonitorResult> {
  if (!Number.isSafeInteger(jobId) || jobId < 1 || !isPrivateIpv4Literal(device.address)
    || !device.supportedOperations?.includes(IPP_OPERATION.getJobAttributes)) {
    return { state: "unavailable" };
  }
  const path = device.ippPath || IPP_PATHS[0];
  const duration = Math.max(1000, options.maxDurationMs ?? 15 * 60 * 1000);
  const pollIntervalMs = Math.max(0, options.pollIntervalMs ?? 2000);
  const deadline = Date.now() + duration;
  let misses = 0;
  let lastUpdate: IppPrintMonitorUpdate | undefined;

  while (Date.now() < deadline) {
    const result = await ippCall(device.address, path, IPP_OPERATION.getJobAttributes, {
      jobId,
      requestedAttributes: ["job-id", "job-name", "job-state", "job-state-reasons"],
    }, undefined, 4000);
    const state = result?.ok ? parseIppJobState(result.attributes?.["job-state"]?.[0]) : "unknown";
    if (state === "unknown") {
      misses += 1;
      if (misses >= 3) return { state: "unavailable", ...(lastUpdate ? { lastUpdate } : {}) };
    } else {
      misses = 0;
      lastUpdate = { jobState: state };
      onUpdate?.(lastUpdate);
      if (state === "completed" || state === "canceled" || state === "failed") {
        return { state, lastUpdate };
      }
    }
    if (Date.now() < deadline && pollIntervalMs) {
      await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));
    }
  }
  return { state: "timeout", ...(lastUpdate ? { lastUpdate } : {}) };
}

/** A chosen destination must never be replaced by Android's print dialog without user confirmation. */
export function requiresDestinationChangeConfirmation(attempt: IppPrintAttempt): boolean {
  return attempt.status === "unsupported-format" || attempt.status === "unsupported-operation" || attempt.status === "unconfirmed-capability" || attempt.status === "failed";
}

export type FoundDevice = { ip: string; ipp: string | null; escl: boolean };

/** Probes every address of the phone's /24 network for a printer or scanner. */
export async function discoverDevices(
  localIp: string,
  onProgress?: (done: number, total: number) => void,
): Promise<FoundDevice[]> {
  if (!isPrivateIpv4Literal(localIp)) return [];
  const parts = localIp.split(".");
  const prefix = parts.slice(0, 3).join(".");
  const hosts = Array.from({ length: 254 }, (_, i) => `${prefix}.${i + 1}`).filter((host) => host !== localIp);
  const found: FoundDevice[] = [];
  let done = 0;
  for (let start = 0; start < hosts.length; start += LAN_SWEEP_CONCURRENCY) {
    const batch = hosts.slice(start, start + LAN_SWEEP_CONCURRENCY);
    await Promise.all(
      batch.map(async (ip) => {
        const [esclBase, ipp] = await Promise.all([probeEsclPort(ip, 900), probeIpp(ip, 900, [IPP_PATHS[0]])]);
        if (esclBase || ipp) found.push({ ip, ipp, escl: Boolean(esclBase) });
        done += 1;
      }),
    );
    onProgress?.(done, hosts.length);
  }
  return found;
}

export function isPrivateIpv4Literal(value: string): boolean {
  const parts = value.trim().split(".").map(Number);
  if (parts.length !== 4 || parts.some((part, index) => !Number.isInteger(part) || part < 0 || part > 255 || String(part) !== value.trim().split(".")[index])) return false;
  return parts[0] === 10 || parts[0] === 192 && parts[1] === 168 || parts[0] === 169 && parts[1] === 254 || parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31;
}

export type IppPrinterDevice = {
  address: string;
  name?: string;
  model?: string;
  ippPath: string;
  supportedOperations: number[] | null;
  supportedFormats: string[] | null;
  supportsPrint: boolean | null;
};

export type NetworkPrinterDevice = {
  address: string;
  name?: string;
  model?: string;
  serviceUrl?: string;
  /** Local eSCL base URL (…/eSCL) when the device answers ScannerCapabilities. */
  esclUrl?: string;
  ippPath?: string;
  supportedOperations: number[] | null;
  supportedFormats: string[] | null;
  /** True when eSCL answers or the WSD ScanDeviceType service is discovered; null means not verified. */
  supportsScan: true | null;
  /** True only when both Print-Job support and a compatible document format were advertised. */
  supportsPrint: boolean | null;
};

export type NetworkDiscoveryResult = {
  devices: NetworkPrinterDevice[];
  wsdError?: string;
};

export function runSingleFlight<T>(
  slot: { current: Promise<T> | null },
  operation: () => Promise<T>,
): Promise<T> {
  if (slot.current) return slot.current;
  const pending = Promise.resolve().then(operation);
  slot.current = pending;
  const clear = () => {
    if (slot.current === pending) slot.current = null;
  };
  void pending.then(clear, clear);
  return pending;
}

/** Keeps only an already explicit selection; candidates never imply a default choice. */
export function retainExplicitSelection<T>(
  selected: T | null,
  candidates: T[],
  isSame: (candidate: T, selected: T) => boolean,
): T | null {
  return selected ? candidates.find((candidate) => isSame(candidate, selected)) ?? null : null;
}

export function devicesForTask(
  devices: NetworkPrinterDevice[],
  task: "print" | "scan",
): NetworkPrinterDevice[] {
  return devices.filter((device) => task === "print"
    ? device.supportsPrint === true
    : device.supportsScan === true && Boolean(device.serviceUrl ?? device.esclUrl));
}

const APP_PRINT_FORMATS = ["application/pdf", "image/jpeg"];

/** Reads identity, supported formats, and operations from a successful local IPP Get-Printer-Attributes response. */
export async function readIppPrinterDevice(ip: string, ms = 900): Promise<IppPrinterDevice | null> {
  if (!isPrivateIpv4Literal(ip)) return null;
  for (const path of IPP_PATHS) {
    try {
      const { response, body } = await fetchBytesWithTimeout(
        ippHttpUrl(ip, 631, path),
        {
          method: "POST",
          headers: { Accept: "application/ipp", "Content-Type": "application/ipp", "User-Agent": "PrintPilot-LAN/1.0" },
          body: buildIppRequest(IPP_OPERATION.getPrinterAttributes, ippPrinterUri(ip, 631, path), {}, undefined) as any,
        },
        ms,
      );
      const parsed = parseIppPrinterAttributes(body);
      if (!response.ok || !parsed?.ok) continue;
      const formats = parsed.attributes["document-format-supported"]?.map((value) => value.trim().toLowerCase()).filter(Boolean) ?? null;
      const operations = parsed.attributes["operations-supported"]?.map(Number).filter(Number.isInteger) ?? null;
      const supportsPrint = operations !== null && formats !== null
        ? operations.includes(IPP_OPERATION.printJob) && formats.some((format) => APP_PRINT_FORMATS.includes(format))
        : null;
      return {
        address: ip,
        name: parsed.attributes["printer-name"]?.find(Boolean),
        model: parsed.attributes["printer-make-and-model"]?.find(Boolean),
        ippPath: path,
        supportedOperations: operations,
        supportedFormats: formats,
        supportsPrint,
      };
    } catch {
      // Try the next standard IPP endpoint, always on the local private address.
    }
  }
  return null;
}

export type LanDevice = {
  address: string;
  ipp: IppPrinterDevice | null;
  /** Local eSCL base URL when the device answers ScannerCapabilities. */
  esclUrl: string | null;
};

/** Reads one address: IPP attributes and eSCL capabilities, both on the local network only. */
export async function readLanDevice(ip: string, ms = 900): Promise<LanDevice | null> {
  if (!isPrivateIpv4Literal(ip)) return null;
  const [ipp, esclUrl] = await Promise.all([readIppPrinterDevice(ip, ms), probeEsclPort(ip, ms)]);
  return ipp || esclUrl ? { address: ip, ipp, esclUrl } : null;
}

/** Finds IPP printers and eSCL scanners in the phone's private IPv4 /24 only. */
export async function discoverLanDevices(
  localIp: string,
  onProgress?: (done: number, total: number) => void,
): Promise<LanDevice[]> {
  if (!isPrivateIpv4Literal(localIp)) return [];
  const parts = localIp.split(".");
  const prefix = parts.slice(0, 3).join(".");
  const hosts = Array.from({ length: 254 }, (_, index) => `${prefix}.${index + 1}`).filter((host) => host !== localIp);
  const found: LanDevice[] = [];
  let done = 0;
  for (let start = 0; start < hosts.length; start += LAN_SWEEP_CONCURRENCY) {
    const batch = hosts.slice(start, start + LAN_SWEEP_CONCURRENCY);
    const results = await Promise.all(batch.map((ip) => readLanDevice(ip, 900)));
    found.push(...results.filter((device): device is LanDevice => Boolean(device)));
    done += batch.length;
    onProgress?.(done, hosts.length);
  }
  return found.sort((left, right) => left.address.localeCompare(right.address, undefined, { numeric: true }));
}

/** One device row from what a single address answered. */
export function deviceRowFromLan(lan: LanDevice): NetworkPrinterDevice {
  return {
    address: lan.address,
    ...(lan.ipp?.name ? { name: lan.ipp.name } : {}),
    ...(lan.ipp?.model ? { model: lan.ipp.model } : {}),
    ...(lan.esclUrl ? { esclUrl: lan.esclUrl } : {}),
    ...(lan.ipp
      ? {
          ippPath: lan.ipp.ippPath,
          supportedOperations: lan.ipp.supportedOperations,
          supportedFormats: lan.ipp.supportedFormats,
          supportsPrint: lan.ipp.supportsPrint,
        }
      : { supportedOperations: null, supportedFormats: null, supportsPrint: null }),
    supportsScan: lan.esclUrl ? true : null,
  };
}

/**
 * The address a row can actually be reached at: an IPv4 literal or a hostname.
 * IPv6 literals are rejected, because a link-local address (fe80::…) cannot be
 * reached once the interface zone id is stripped, and offering it would show a
 * device that can never connect.
 */
export function normalizeDeviceAddress(raw: string | undefined | null): string | null {
  const trimmed = (raw ?? "").trim().replace(/^\[|\]$/g, "");
  if (!trimmed) return null;
  const withoutZone = trimmed.split("%")[0].trim();
  if (!withoutZone || withoutZone.includes(":")) return null;
  return withoutZone;
}

function mergeRow(existing: NetworkPrinterDevice | undefined, row: NetworkPrinterDevice): NetworkPrinterDevice {
  if (!existing) return { ...row };
  const scan = existing.supportsScan === true || row.supportsScan === true
    ? true
    : existing.supportsScan ?? row.supportsScan;
  const print = existing.supportsPrint === true || row.supportsPrint === true
    ? true
    : existing.supportsPrint ?? row.supportsPrint;
  const merged: NetworkPrinterDevice = {
    address: existing.address,
    supportedOperations: row.supportedOperations ?? existing.supportedOperations,
    supportedFormats: row.supportedFormats ?? existing.supportedFormats,
    supportsScan: scan,
    supportsPrint: print,
  };
  const name = existing.name ?? row.name;
  const model = row.model ?? existing.model;
  const serviceUrl = existing.serviceUrl ?? row.serviceUrl;
  const esclUrl = row.esclUrl ?? existing.esclUrl;
  const ippPath = row.ippPath ?? existing.ippPath;
  if (name) merged.name = name;
  if (model) merged.model = model;
  if (serviceUrl) merged.serviceUrl = serviceUrl;
  if (esclUrl) merged.esclUrl = esclUrl;
  if (ippPath) merged.ippPath = ippPath;
  return merged;
}

/**
 * Collapses the rows a discovery pass produced into one row per physical device:
 * IPv4 only, WSD and IPP/eSCL reports of the same device merged, IPv4 preferred.
 */
export function mergeDeviceRows(rows: NetworkPrinterDevice[]): NetworkPrinterDevice[] {
  const usable = rows
    // An IPv6 literal (link-local included) cannot be reached from the app, and
    // keeping it would offer the same device twice under two addresses.
    .filter((row) => !(row.address ?? "").includes(":"))
    .map((row) => ({ row, address: normalizeDeviceAddress(row.address) }))
    .filter((entry): entry is { row: NetworkPrinterDevice; address: string | null } => Boolean(entry.address || entry.row.name?.trim()));
  const groups = new Map<string, NetworkPrinterDevice[]>();
  for (const { row, address } of usable) {
    const key = address ? `ip:${address}` : `name:${(row.name ?? "").trim().toLowerCase()}`;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  // A device that only advertised a name or a hostname is the same physical device
  // as the IPv4 row that carries that name.
  const nameToKey = new Map<string, string>();
  for (const [key, group] of groups) {
    if (!key.startsWith("ip:")) continue;
    for (const row of group) {
      const name = row.name?.trim().toLowerCase();
      if (name) nameToKey.set(name, key);
    }
  }
  const merged = new Map<string, NetworkPrinterDevice>();
  for (const [key, group] of groups) {
    const target = key.startsWith("name:") ? nameToKey.get(key.slice(5)) ?? key : key;
    for (const row of group) merged.set(target, mergeRow(merged.get(target), row));
  }
  return Array.from(merged.values())
    .map((row) => ({ ...row, address: normalizeDeviceAddress(row.address) ?? row.address }))
    .sort((left, right) => left.address.localeCompare(right.address, undefined, { numeric: true }));
}

/** Combines WSD scan services and IPP printers found on the current private LAN. */
export async function discoverNetworkDevices(localIp: string): Promise<NetworkDiscoveryResult> {
  const { NativeModules, Platform } = await import("react-native");
  if (Platform.OS !== "android") {
    throw new Error("Local WSD/IPP discovery requires the Android app and local Wi-Fi/LAN.");
  }
  const bridge = NativeModules.PrintPilotWsdScanner as WsdScannerBridge | undefined;
  let wsdDevices: WsdScannerDevice[] = [];
  let wsdError: string | undefined;
  if (bridge?.discover) {
    try {
      wsdDevices = await bridge.discover();
    } catch (error) {
      wsdError = error instanceof Error ? error.message : "WSD scanner discovery failed.";
    }
  } else {
    wsdError = "The Android WSD scanner module is missing from this installed app version.";
  }
  const lanDevices = await discoverLanDevices(localIp);
  const rows: NetworkPrinterDevice[] = [];
  for (const device of wsdDevices) {
    if (!hasWsdScanService(device.serviceTypes)) continue;
    const address = normalizeDeviceAddress(device.address);
    if (!address) continue;
    rows.push({
      address,
      ...(device.name?.trim() ? { name: device.name.trim() } : {}),
      ...(device.model?.trim() ? { model: device.model.trim() } : {}),
      serviceUrl: device.serviceUrl,
      supportedOperations: null,
      supportedFormats: null,
      supportsScan: true,
      supportsPrint: null,
    });
  }
  for (const lan of lanDevices) rows.push(deviceRowFromLan(lan));
  return {
    devices: mergeDeviceRows(rows),
    ...(wsdError ? { wsdError } : {}),
  };
}

/**
 * Runs a local WSD/WS-Scan job on the exact discovered scanner selected by the user.
 * This is the fallback transport: scanNetworkDevice() tries eSCL first and only
 * calls this when the device does not answer eSCL capabilities.
 */
export async function runWsdNetworkScan(
  scanner: WsdScannerDevice,
  settings: EsclSettings,
  onStatus?: (update: WsdScanTaskUpdate) => void,
): Promise<Uint8Array[]> {
  const { DeviceEventEmitter, NativeModules, Platform } = await import("react-native");
  if (Platform.OS !== "android") {
    throw new Error("Local WSD scanning requires the Android app. Next: run this scan from the Android app on the printer's local Wi-Fi.");
  }
  const bridge = NativeModules.PrintPilotWsdScanner as WsdScannerBridge | undefined;
  if (!bridge?.discover || !bridge.scan) {
    throw new Error("The Android WSD scanner module is missing from this installed app version. Next: install an Android build that includes the WSD scanner module.");
  }
  if (!scanner?.serviceUrl || !scanner.address) {
    throw new Error("Choose a discovered WSD scanner before starting the scan.");
  }
  const FileSystem = await import("expo-file-system/legacy");
  const requestId = `wsd-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  let latestState: WsdScanTaskUpdate["state"] | undefined;
  let nativeResultReturned = false;
  let localReadFailed = false;
  const publishStatus = (update: WsdScanTaskUpdate) => {
    if ((latestState === "completed" || latestState === "failed") && update.state !== latestState) return;
    latestState = update.state;
    onStatus?.(update);
  };
  publishStatus({ state: "connecting" });
  const subscription = DeviceEventEmitter.addListener("PrintPilotWsdScanStatus", (event: WsdScanStatusEvent) => {
    if (event.requestId !== requestId || event.state === "completed" || latestState === "completed" || latestState === "failed") return;
    publishStatus({ state: event.state, ...(event.message ? { message: event.message } : {}) });
  });
  logEvent("scan", `WSD-only start for ${scanner.name} (${scanner.address}): ${settings.source}, ${settings.dpi}dpi, ${settings.format}`);
  try {
    const trackingBridge: WsdScannerBridge = {
      discover: () => bridge.discover(),
      scan: async (serviceUrl, inputSource, dpi, color, duplex, outputFormat, scanRequestId) => {
        const result = await bridge.scan(serviceUrl, inputSource, dpi, color, duplex, outputFormat, scanRequestId);
        nativeResultReturned = true;
        return result;
      },
    };
    const documents = await runWsdScan(trackingBridge, scanner, settings, async (uri) => {
      try {
        const base64 = await FileSystem.readAsStringAsync(uri, {
          encoding: FileSystem.EncodingType.Base64,
        });
        return base64ToBytes(base64);
      } catch (error) {
        localReadFailed = true;
        throw error;
      }
    }, requestId);
    if (latestState === "failed") throw new Error("The scanner reported a failed WSD job despite returning a result.");
    publishStatus({ state: "completed" });
    logEvent("scan", `WSD-only completed from ${scanner.address}`);
    return documents;
  } catch (error) {
    const cause = error instanceof Error ? error.message : String(error);
    if (nativeResultReturned && (latestState !== "failed" || localReadFailed)) {
      publishStatus({ state: "failed", message: cause, ...(localReadFailed ? { failureKind: "result-delivery" } : {}) });
    } else if (latestState !== "failed" && latestState !== "awaiting-confirmation") {
      publishStatus({ state: "awaiting-confirmation" });
    }
    const message = wsdFailureMessage(scanner.address, cause);
    logEvent("scan", message);
    throw new Error(message);
  } finally {
    subscription.remove();
  }
}

/** The device a scan will run on: eSCL when it answers, WSD as the fallback. */
export type ScanDeviceTarget = {
  address: string;
  name?: string;
  model?: string;
  /** WSD Scan service endpoint (fallback transport). */
  serviceUrl?: string;
  /** eSCL base URL when discovery already found it. */
  esclUrl?: string;
};

export function scanTargetFromDevice(device: NetworkPrinterDevice): ScanDeviceTarget | null {
  if (device.supportsScan !== true) return null;
  const address = normalizeDeviceAddress(device.address);
  if (!address) return null;
  const target: ScanDeviceTarget = { address };
  if (device.name) target.name = device.name;
  if (device.model) target.model = device.model;
  if (device.serviceUrl) target.serviceUrl = device.serviceUrl;
  if (device.esclUrl) target.esclUrl = device.esclUrl;
  return target.serviceUrl || target.esclUrl ? target : null;
}

/** Stable identity of a scan target, used to keep an explicit selection across searches. */
export function scanTargetKey(target: ScanDeviceTarget | null | undefined): string | null {
  if (!target) return null;
  return target.esclUrl ?? target.serviceUrl ?? target.address;
}

/** A scan failure that names the transport, so the app can give the next step that actually applies. */
export class ScanFailure extends Error {
  readonly protocol: "eSCL" | "WSD";
  /** Machine code for the scan report; absent when the cause is not known. */
  readonly scanCode?: ScanOutcomeCode;

  constructor(protocol: "eSCL" | "WSD", message: string, scanCode?: ScanOutcomeCode) {
    super(message);
    this.name = "ScanFailure";
    this.protocol = protocol;
    if (scanCode) this.scanCode = scanCode;
  }
}

export type NetworkScanResult = {
  pages: EsclScanPage[];
  /** Which transport produced the pages; shown and logged so a failure is never ambiguous. */
  protocol: "eSCL" | "WSD";
};

/**
 * Scans from the chosen device: eSCL first, WSD only when the device does not
 * answer eSCL capabilities. A device that answers eSCL is not retried over WSD,
 * because the eSCL answer is the one that describes what actually went wrong.
 */
export async function scanNetworkDevice(
  target: ScanDeviceTarget,
  settings: EsclSettings,
  onStatus?: (update: WsdScanTaskUpdate) => void,
  options: { trace?: ScanTrace } = {},
): Promise<NetworkScanResult> {
  const trace = options.trace;
  const baseUrl = target.esclUrl ?? await findEsclBase(target.address, 2500, fetch, undefined, trace);
  if (baseUrl) {
    if (trace) {
      trace.transport = "eSCL";
      trace.esclBaseUrl = baseUrl;
      trace.transportReason = target.esclUrl ? "eSCL base URL already known for this device" : "eSCL answered on a probed port";
    }
    logEvent("scan", `eSCL start for ${target.name ?? target.address} (${target.address})`);
    let result: Awaited<ReturnType<typeof runEsclScan>>;
    try {
      result = await runEsclScan({
        ip: target.address,
        baseUrl,
        settings,
        ...(onStatus ? { onStatus } : {}),
        ...(trace ? { trace } : {}),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "The eSCL scan failed.";
      throw new ScanFailure("eSCL", message, scanErrorCode(error) ?? undefined);
    }
    return { pages: result.pages, protocol: "eSCL" };
  }
  if (!target.serviceUrl) {
    if (trace) {
      trace.transport = "none";
      trace.transportReason = "eSCL did not answer and no WSD scan service is known for this device";
    }
    throw new ScanFailure(
      "eSCL",
      `No scan service answered at ${target.address}: eSCL did not answer on 9095 and no WSD Scan service is known. ` +
        "Next: search again, and confirm eSCL is on in Command Center RX (Scanner > eSCL).",
      "wsd-no-service",
    );
  }
  if (trace) {
    trace.transport = "WSD";
    trace.transportReason = "eSCL did not answer, so the WSD fallback was used";
  }
  logEvent("scan", `eSCL not available at ${target.address}; using the WSD fallback`);
  const scanner: WsdScannerDevice = {
    serviceUrl: target.serviceUrl,
    address: target.address,
    ...(target.name ? { name: target.name } : {}),
    ...(target.model ? { model: target.model } : {}),
  };
  let documents: Uint8Array[];
  try {
    documents = await runWsdNetworkScan(scanner, settings, onStatus);
  } catch (error) {
    const message = error instanceof Error ? error.message : "The WSD scan failed.";
    throw new ScanFailure("WSD", message, /ServerErrorNotAcceptingJobs/i.test(message) ? "wsd-refused" : "wsd-failed");
  }
  const mimeType = settings.format === "png" ? "image/png" : "image/jpeg";
  const extension = settings.format === "png" ? "png" : "jpg";
  return {
    pages: documents.map((bytes, index) => ({
      name: `page-${String(index + 1).padStart(2, "0")}.${extension}`,
      mimeType,
      bytes,
    })),
    protocol: "WSD",
  };
}

export const LAST_DEVICE_STORAGE_KEY = "printpilot.lastDevice.v1";

/** The last device that answered, kept so a launch can go straight back to it. */
export type RememberedDevice = {
  address: string;
  name?: string;
  model?: string;
  serviceUrl?: string;
  esclUrl?: string;
  savedAt: string;
};

/** Reads the stored device defensively: a corrupt or older record is simply ignored. */
export function parseRememberedDevice(raw: string | null | undefined): RememberedDevice | null {
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object") return null;
  const value = parsed as Record<string, unknown>;
  const address = normalizeDeviceAddress(typeof value.address === "string" ? value.address : null);
  if (!address) return null;
  const device: RememberedDevice = {
    address,
    savedAt: typeof value.savedAt === "string" ? value.savedAt : "",
  };
  for (const key of ["name", "model", "serviceUrl", "esclUrl"] as const) {
    const field = value[key];
    if (typeof field === "string" && field.trim()) device[key] = field.trim();
  }
  return device;
}

/** A remembered device as a device row, so it can stay in the list before a sweep answers. */
export function deviceFromRemembered(device: RememberedDevice): NetworkPrinterDevice {
  const row: NetworkPrinterDevice = {
    address: device.address,
    supportedOperations: null,
    supportedFormats: null,
    supportsScan: device.esclUrl || device.serviceUrl ? true : null,
    supportsPrint: null,
  };
  if (device.name) row.name = device.name;
  if (device.model) row.model = device.model;
  if (device.serviceUrl) row.serviceUrl = device.serviceUrl;
  if (device.esclUrl) row.esclUrl = device.esclUrl;
  return row;
}

type DeviceStorage = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
};

async function deviceStorage(): Promise<DeviceStorage | null> {
  try {
    const module = await import("@react-native-async-storage/async-storage");
    return module.default as unknown as DeviceStorage;
  } catch {
    return null;
  }
}

/** Remembers the device that just worked. Never throws: storage is a convenience, not a dependency. */
export async function rememberDevice(target: ScanDeviceTarget): Promise<void> {
  const address = normalizeDeviceAddress(target.address);
  if (!address) return;
  const storage = await deviceStorage();
  if (!storage) return;
  const device: RememberedDevice = { address, savedAt: new Date().toISOString() };
  if (target.name) device.name = target.name;
  if (target.model) device.model = target.model;
  if (target.serviceUrl) device.serviceUrl = target.serviceUrl;
  if (target.esclUrl) device.esclUrl = target.esclUrl;
  try {
    await storage.setItem(LAST_DEVICE_STORAGE_KEY, JSON.stringify(device));
  } catch {
    // Storage being unavailable must never fail a scan.
  }
}

export async function recallDevice(): Promise<RememberedDevice | null> {
  const storage = await deviceStorage();
  if (!storage) return null;
  try {
    return parseRememberedDevice(await storage.getItem(LAST_DEVICE_STORAGE_KEY));
  } catch {
    return null;
  }
}

/** Probes the usual printer ports and reports, in plain lines, what each one answered. */
export async function diagnoseDevice(ip: string): Promise<string[]> {
  // Printers have tiny web servers: probing everything at once makes them drop
  // requests and report false timeouts, so the probes run one after another.
  let queue: Promise<unknown> = Promise.resolve();
  const describe = (label: string, run: () => Promise<string>): Promise<string> => {
    const result = queue.then(() => describeNow(label, run));
    queue = result.then(() => new Promise((resolve) => setTimeout(resolve, 150)));
    return result;
  };
  const describeNow = async (label: string, run: () => Promise<string>) => {
    const started = Date.now();
    try {
      return `${label}: ${await run()} (${Date.now() - started}ms)`;
    } catch (error) {
      const name = error instanceof Error ? error.name : "error";
      const message = error instanceof Error && error.message ? ` — ${error.message.slice(0, 120)}` : "";
      return `${label}: ${name === "AbortError" ? "timeout/no answer" : `failed (${name})`}${message} (${Date.now() - started}ms)`;
    }
  };
  const ippPort = (port: number) =>
    describe(`IPP ${port}`, async () => {
      const response = await fetchWithTimeout(
        ippHttpUrl(ip, port, "/ipp/print"),
        {
          method: "POST",
          headers: { "Content-Type": "application/ipp" },
          body: buildIppRequest(IPP_OPERATION.getPrinterAttributes, ippPrinterUri(ip, port, "/ipp/print"), {}, undefined) as any,
        },
        6000,
      );
      const parsed = parseIppResponse(new Uint8Array(await response.arrayBuffer()));
      return `HTTP ${response.status}${parsed ? `, IPP 0x${parsed.statusCode.toString(16)}` : ""}`;
    });
  const ippTls = describe("IPP TLS 443", async () => {
    const response = await fetchWithTimeout(
      `https://${ip}/ipp/print`,
      {
        method: "POST",
        headers: { Accept: "application/ipp", "Content-Type": "application/ipp" },
        body: buildIppRequest(IPP_OPERATION.getPrinterAttributes, ippPrinterUri(ip, 443, "/ipp/print"), {}, undefined) as any,
      },
      6000,
    );
    const parsed = parseIppResponse(new Uint8Array(await response.arrayBuffer()));
    return `HTTP ${response.status}${parsed ? `, IPP 0x${parsed.statusCode.toString(16)}` : ""}`;
  });
  const esclPort = (port: number, scheme: "http" | "https" = "http") =>
    describe(`eSCL ${port}`, async () => {
      const host = `${scheme}://${ip}${port === 80 ? "" : `:${port}`}/eSCL`;
      const response = await fetchWithTimeout(
        `${host}/ScannerCapabilities`,
        { headers: { Accept: "application/xml, text/xml, */*", "User-Agent": "PrintPilot-LAN/1.0" } },
        2500,
      );
      return `HTTP ${response.status}`;
    });
  return Promise.all([
    describe("RAW 9100", async () => {
      const { probeRawPort } = await import("./raw-print");
      return `TCP ${await probeRawPort(ip)}`;
    }),
    describe("LPD 515", async () => {
      const { probeLpd } = await import("./raw-print");
      return `LPD ${await probeLpd(ip)}`;
    }),
    describe("IPP printer info", async () => {
      const response = await fetchWithTimeout(
        ippHttpUrl(ip, 631, "/ipp/print"),
        {
          method: "POST",
          headers: { "Content-Type": "application/ipp" },
          body: buildIppRequest(IPP_OPERATION.getPrinterAttributes, ippPrinterUri(ip, 631, "/ipp/print"), {}, undefined) as any,
        },
        6000,
      );
      const { summarizeIppResponse } = await import("./diagnostic-log");
      return summarizeIppResponse(new Uint8Array(await response.arrayBuffer())).join("; ");
    }),
    ippPort(631),
    ippTls,
    ippPort(80),
    ippPort(8000),
    ippPort(8080),
    esclPort(80),
    esclPort(443, "https"),
    esclPort(8080),
    esclPort(9095),
    describe("eSCL status", async () => {
      const response = await fetchWithTimeout(`${esclBaseUrl(ip)}/ScannerStatus`, {}, 2500);
      const body = (await response.text()).replace(/\s+/g, " ");
      const state = /<pwg:State>([^<]+)</.exec(body)?.[1];
      return `HTTP ${response.status}${state ? `, ${state}` : ""}`;
    }),
    describe("eSCL caps", async () => {
      const response = await fetchWithTimeout(`${esclBaseUrl(ip)}/ScannerCapabilities`, {}, 2500);
      const body = (await response.text()).replace(/\s+/g, " ");
      const make = /<pwg:MakeAndModel>([^<]+)</.exec(body)?.[1];
      const formats = Array.from(body.matchAll(/<pwg:DocumentFormat>([^<]+)</g)).map((m) => m[1]).slice(0, 4);
      return `HTTP ${response.status}${make ? `, ${make}` : ""}${formats.length ? `, ${formats.join("/")}` : ""}`;
    }),
    describe("Web 80 /wlmeng/index.htm", async () => `HTTP ${(await fetchWithTimeout(`http://${ip}/wlmeng/index.htm`, {}, 2500)).status}`),
  ]);
}
