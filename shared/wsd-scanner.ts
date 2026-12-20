import type { EsclSettings } from "./escl";

export const WSD_SCAN_ELEMENT_NAMESPACE = "http://schemas.microsoft.com/windows/2006/08/wdp/scan";
export const WSD_SCAN_ACTION_BASE = "http://schemas.microsoft.com/windows/2006/08/wdp/scan";
export type WsdScanOperation = "CreateScanJob" | "GetJobElements" | "RetrieveImage" | "CancelJob";
export type WsdServiceType = { namespace: string; localName: string };

export function hasWsdScanService(serviceTypes?: WsdServiceType[] | null): boolean {
  return serviceTypes?.some((type) =>
    type.namespace === WSD_SCAN_ELEMENT_NAMESPACE && type.localName === "ScanDeviceType",
  ) ?? false;
}

export function wsdScanActionUri(operation: WsdScanOperation): string {
  return `${WSD_SCAN_ACTION_BASE}/${operation}`;
}

export type WsdScannerDevice = {
  serviceUrl: string;
  name?: string;
  model?: string;
  address: string;
  /** QName values from the matching WS-Discovery ProbeMatch, with prefixes resolved to namespaces. */
  serviceTypes?: WsdServiceType[];
};

export type DiscoveredWsdScanner = WsdScannerDevice & {
  supportsScan: true;
  /** True only when the local IPP probe receives a valid IPP response. */
  supportsPrint: boolean;
};

export type WsdScanPageFile = {
  uri: string;
  name: string;
  mimeType: string;
  size: number;
};

export type WsdScanTaskState = "connecting" | "in-progress" | "completed" | "failed" | "awaiting-confirmation";
export type WsdScanTaskUpdate = {
  state: WsdScanTaskState;
  message?: string;
  failureKind?: "result-delivery";
  /** eSCL only: how many pages have been received so far (page-by-page progress). */
  pagesReceived?: number;
};
export type WsdScanStatusEvent = WsdScanTaskUpdate & { requestId: string };

/** Chooses a terminal UI state when a scan workflow throws outside its native status stream. */
export function scanFailureStatus(lastState: WsdScanTaskState): "failed" | "awaiting-confirmation" | null {
  if (lastState === "connecting" || lastState === "completed") return "failed";
  if (lastState === "in-progress") return "awaiting-confirmation";
  return null;
}

export type WsdScannerBridge = {
  discover(): Promise<WsdScannerDevice[]>;
  scan(
    serviceUrl: string,
    inputSource: "ADF" | "Platen",
    dpi: number,
    color: "color" | "bw",
    duplex: boolean,
    outputFormat: "jpg" | "png",
    requestId: string,
  ): Promise<{ pages: WsdScanPageFile[] }>;
};

/** Runs WS-Scan only through the exact scanner selected by the user. */
export async function runWsdScan(
  bridge: WsdScannerBridge,
  scanner: WsdScannerDevice,
  settings: EsclSettings,
  readLocalPage: (uri: string) => Promise<Uint8Array>,
  requestId: string,
): Promise<Uint8Array[]> {
  if (!scanner?.serviceUrl || !scanner.address) {
    throw new Error("Choose a discovered WSD scanner before starting the scan.");
  }

  const result = await bridge.scan(
    scanner.serviceUrl,
    settings.source === "adf" ? "ADF" : "Platen",
    settings.dpi,
    settings.color,
    settings.source === "adf" && settings.duplex,
    settings.format === "png" ? "png" : "jpg",
    requestId,
  );
  if (!Array.isArray(result.pages) || result.pages.length === 0) {
    throw new Error("The local WSD scan returned no pages.");
  }

  const pages: Uint8Array[] = [];
  for (const page of result.pages) {
    if (!page.uri.startsWith("file://")) {
      throw new Error("WSD scan returned a non-local file; the scan was stopped.");
    }
    const bytes = await readLocalPage(page.uri);
    if (!(bytes instanceof Uint8Array) || bytes.length === 0) {
      throw new Error(`Could not read the local WSD scan page ${page.name}.`);
    }
    pages.push(bytes);
  }
  return pages;
}

/**
 * The panel path that makes a Kyocera accept a scan job from a computer. WSD Scan
 * being on in Command Center RX is not enough: unless the panel is waiting on
 * [From Computer], the scanner answers ServerErrorNotAcceptingJobs with
 * ScannerState=Stopped, so "enable WSD Scan" and "check paper" are the wrong advice.
 */
export function wsdPanelInstruction(): string {
  return "On the printer panel open [Send] > [WSD Scan] > [From Computer], then start the scan in the app while that screen is waiting.";
}

/** The WSD failure the person sees: the device's own reason, then the one panel step that unblocks it. */
export function wsdFailureMessage(address: string, cause: string): string {
  return `WSD scan failed for ${address}: ${cause}\nNext: ${wsdPanelInstruction()}`;
}

export function wsdScannerSetupHint(): string {
  return "No WSD Scan service was discovered on the local network. Check that the phone and printer are on the same Wi-Fi/LAN and that the access point allows WS-Discovery multicast (UDP 3702) without client isolation. This scan path uses the local network only and does not require Internet access.";
}
