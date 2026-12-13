import {
  buildEsclScanSettings,
  esclBaseUrls,
  esclPageExtension,
  parseEsclCapabilities,
  parseEsclScannerStatus,
  resolveEsclJobUrl,
  resolveEsclSettings,
  type EsclAdjustment,
  type EsclCapabilities,
  type EsclScannerStatus,
  type EsclSettings,
  type EsclTicket,
} from "./escl";
import { logEvent } from "./diagnostic-log";
import type { WsdScanTaskUpdate } from "./wsd-scanner";

/**
 * eSCL ("AirScan") scan client: plain HTTP + XML, so it runs in JavaScript and
 * needs no native module. Scanning stays on the local network.
 */

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export const ESCL_CAPABILITIES_TIMEOUT_MS = 8000;
export const ESCL_PAGE_TIMEOUT_MS = 45000;
/** An ADF job on a slow device can run for minutes; this bounds it. */
export const ESCL_JOB_DEADLINE_MS = 180000;
export const ESCL_MAX_PAGES = 100;

/** A page exactly as the scanner produced it; the caller writes it to a file. */
export type EsclScanPage = { name: string; mimeType: string; bytes: Uint8Array };

export type EsclScanResult = {
  pages: EsclScanPage[];
  baseUrl: string;
  ticket: EsclTicket;
  adjustments: EsclAdjustment[];
  status: EsclScannerStatus | null;
};

export type EsclScanOptions = {
  ip: string;
  /** Known eSCL base URL; probed from the IP when omitted. */
  baseUrl?: string;
  settings: EsclSettings;
  /** Shares the app's scan-task state machine with the WSD transport. */
  onStatus?: (update: WsdScanTaskUpdate) => void;
  fetchImpl?: FetchLike;
  capabilitiesTimeoutMs?: number;
  pageTimeoutMs?: number;
  jobDeadlineMs?: number;
};

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function request(
  url: string,
  init: RequestInit,
  ms: number,
  fetchImpl: FetchLike,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetchImpl(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/** Plain lines from a SOAP/XML fault body, so the person sees the device's own reason. */
export function esclFaultSummary(body: string): string {
  const matches = Array.from(body.matchAll(/<(?:[\w.-]+:)?(?:FaultReason|faultstring|Reason|Detail|error)[^>]*>([^<]{1,200})</gi))
    .map((match) => match[1].trim())
    .filter(Boolean);
  const unique = Array.from(new Set(matches)).slice(0, 2);
  return unique.length ? ` (${unique.join("; ")})` : "";
}

export function describeEsclStatus(status: EsclScannerStatus | null): string {
  if (!status) return "scanner status unavailable";
  const state = status.state ?? "unknown";
  return status.reasons.length ? `state=${state}, reasons=${status.reasons.join(",")}` : `state=${state}`;
}

/**
 * Finds the local eSCL base URL that answers. The default candidates start at 9095
 * and fall back to 80/443; a /24 sweep passes just the registered port so it stays fast.
 */
export async function findEsclBase(
  ip: string,
  ms = 2500,
  fetchImpl: FetchLike = fetch,
  bases: string[] = esclBaseUrls(ip),
): Promise<string | null> {
  for (const base of bases) {
    try {
      const response = await request(
        `${base}/ScannerCapabilities`,
        { headers: { Accept: "application/xml, text/xml, */*", "User-Agent": "PrintPilot-LAN/1.0" } },
        ms,
        fetchImpl,
      );
      if (!response.ok) continue;
      const body = await response.text();
      if (/ScannerCapabilities|MakeAndModel/i.test(body)) return base;
    } catch {
      // Try the next local endpoint.
    }
  }
  return null;
}

export async function readEsclCapabilities(
  baseUrl: string,
  fetchImpl: FetchLike = fetch,
  ms = ESCL_CAPABILITIES_TIMEOUT_MS,
): Promise<EsclCapabilities> {
  const url = `${baseUrl}/ScannerCapabilities`;
  let response: Response;
  try {
    response = await request(url, { headers: { Accept: "application/xml, text/xml, */*" } }, ms, fetchImpl);
  } catch (error) {
    const name = error instanceof Error ? error.name : "error";
    throw new Error(
      `${url} did not answer${name === "AbortError" ? " (timed out)" : ""}. ` +
        "Next: confirm the printer is on the same Wi-Fi as the phone, and that eSCL is on in Command Center RX (Scanner > eSCL).",
    );
  }
  if (!response.ok) {
    throw new Error(
      `${url} answered HTTP ${response.status}. ` +
        "Next: confirm eSCL is enabled on the printer (Command Center RX > Scanner > eSCL) and that port 9095 is not blocked.",
    );
  }
  const capabilities = parseEsclCapabilities(await response.text());
  if (!capabilities.sources.length) {
    throw new Error(
      `${url} listed no usable input source. ` +
        "Next: check the scanner in Command Center RX; the device answered eSCL but reported nothing it can scan from.",
    );
  }
  return capabilities;
}

export async function readEsclScannerStatus(
  baseUrl: string,
  fetchImpl: FetchLike = fetch,
  ms = 4000,
): Promise<EsclScannerStatus | null> {
  try {
    const response = await request(`${baseUrl}/ScannerStatus`, { headers: { Accept: "application/xml, text/xml, */*" } }, ms, fetchImpl);
    if (!response.ok) return null;
    return parseEsclScannerStatus(await response.text());
  } catch {
    // Status is advisory: a device that does not publish it can still scan.
    return null;
  }
}

export type EsclPreflight = {
  baseUrl: string;
  capabilities: EsclCapabilities;
  status: EsclScannerStatus | null;
};

/**
 * Confirms the device is a scanner and that it can take a job before anything is
 * started, so a failure is reported with the device's own state instead of a
 * generic "scan failed".
 */
export async function preflightEscl(options: {
  ip: string;
  baseUrl?: string;
  fetchImpl?: FetchLike;
  capabilitiesTimeoutMs?: number;
}): Promise<EsclPreflight> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const baseUrl = options.baseUrl ?? await findEsclBase(options.ip, 2500, fetchImpl);
  if (!baseUrl) {
    throw new Error(
      `No eSCL service answered at ${options.ip}:9095/eSCL/ScannerCapabilities. ` +
        "Next: confirm the printer is on the same Wi-Fi and that eSCL is on in Command Center RX (Scanner > eSCL).",
    );
  }
  const capabilities = await readEsclCapabilities(baseUrl, fetchImpl, options.capabilitiesTimeoutMs);
  const status = await readEsclScannerStatus(baseUrl, fetchImpl);
  logEvent("scan", `eSCL preflight ok: ${baseUrl}, ${capabilities.makeAndModel ?? "unknown model"}, ${describeEsclStatus(status)}`);
  return { baseUrl, capabilities, status };
}

/** Deletes the job. Best effort: a job the device already finished may refuse it. */
async function deleteJob(jobUrl: string, fetchImpl: FetchLike): Promise<void> {
  try {
    await request(jobUrl, { method: "DELETE" }, 5000, fetchImpl);
    logEvent("scan", `eSCL job deleted: ${jobUrl}`);
  } catch (error) {
    logEvent("scan", `eSCL job delete failed: ${error instanceof Error ? error.message : String(error)}`);
  }
}

/**
 * Runs one eSCL scan job: capabilities -> ScanJobs -> NextDocument until the
 * device answers 404 -> DELETE the job on every path, success or failure.
 */
export async function runEsclScan(options: EsclScanOptions): Promise<EsclScanResult> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const pageTimeoutMs = options.pageTimeoutMs ?? ESCL_PAGE_TIMEOUT_MS;
  const jobDeadlineMs = options.jobDeadlineMs ?? ESCL_JOB_DEADLINE_MS;
  options.onStatus?.({ state: "connecting" });
  const { baseUrl, capabilities, status } = await preflightEscl({
    ip: options.ip,
    ...(options.baseUrl ? { baseUrl: options.baseUrl } : {}),
    fetchImpl,
    ...(options.capabilitiesTimeoutMs ? { capabilitiesTimeoutMs: options.capabilitiesTimeoutMs } : {}),
  });
  const { ticket, adjustments } = resolveEsclSettings(options.settings, capabilities);
  if (adjustments.length) {
    logEvent("scan", `eSCL settings adjusted (${adjustments.join(", ")}): ${ticket.inputSource}, ${ticket.xResolution}dpi, ${ticket.colorMode}, ${ticket.documentFormat}`);
  }

  const createUrl = `${baseUrl}/ScanJobs`;
  let created: Response;
  try {
    created = await request(
      createUrl,
      {
        method: "POST",
        headers: {
          "Content-Type": "text/xml",
          Accept: "image/jpeg, application/pdf, image/png, */*",
          "User-Agent": "PrintPilot-LAN/1.0",
        },
        body: buildEsclScanSettings(ticket),
      },
      pageTimeoutMs,
      fetchImpl,
    );
  } catch (error) {
    const name = error instanceof Error ? error.name : "error";
    throw new Error(
      `POST ${createUrl} did not answer${name === "AbortError" ? " (timed out)" : ""}; no scan job was created. ` +
        `Scanner ${describeEsclStatus(status)}. Next: retry once the scanner is idle.`,
    );
  }
  if (!created.ok) {
    const detail = esclFaultSummary(await created.text().catch(() => ""));
    throw new Error(
      `The scanner refused the eSCL job: POST ${createUrl} answered HTTP ${created.status}${detail}. ` +
        `Scanner ${describeEsclStatus(status)}. ` +
        "Next: clear any message on the printer panel and retry; if it repeats, restart the printer and scan again.",
    );
  }
  const jobUrl = resolveEsclJobUrl(created.headers.get("location"), options.ip, baseUrl);
  if (!jobUrl) {
    throw new Error(
      `POST ${createUrl} was accepted but returned no Location header, so the pages cannot be collected. ` +
        `Scanner ${describeEsclStatus(status)}. Next: retry the scan; if it repeats, the printer's eSCL service needs restarting.`,
    );
  }
  logEvent("scan", `eSCL job created: ${jobUrl} (${ticket.inputSource}, ${ticket.xResolution}dpi, ${ticket.colorMode}, ${ticket.documentFormat})`);

  const pages: EsclScanPage[] = [];
  let failure: unknown = null;
  const deadline = Date.now() + jobDeadlineMs;
  try {
    while (pages.length < ESCL_MAX_PAGES) {
      if (Date.now() > deadline) {
        throw new Error(
          `The scan did not finish within ${Math.round(jobDeadlineMs / 1000)}s after ${pages.length} page(s). ` +
            "Next: check the printer panel for a paper or feeder message, then scan again.",
        );
      }
      let response: Response;
      try {
        response = await request(
          `${jobUrl}/NextDocument`,
          { headers: { Accept: ticket.documentFormat, "User-Agent": "PrintPilot-LAN/1.0" } },
          pageTimeoutMs,
          fetchImpl,
        );
      } catch (error) {
        const name = error instanceof Error ? error.name : "error";
        throw new Error(
          `The scanner stopped answering while sending page ${pages.length + 1}${name === "AbortError" ? " (timed out)" : ""}. ` +
            `Scanner ${describeEsclStatus(status)}. Next: check the printer panel, then scan again.`,
        );
      }
      // 404 is how eSCL says "no more documents" for this job.
      if (response.status === 404 || response.status === 410) break;
      if (response.status === 409 || response.status === 503) {
        // The device is still preparing the page.
        await pause(400);
        continue;
      }
      if (!response.ok) {
        const detail = esclFaultSummary(await response.text().catch(() => ""));
        throw new Error(
          `The scanner failed while sending page ${pages.length + 1}: HTTP ${response.status}${detail}. ` +
            `Scanner ${describeEsclStatus(status)}. Next: check the printer panel, then scan again.`,
        );
      }
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (!bytes.length) break;
      const mimeType = (response.headers.get("content-type") ?? ticket.documentFormat).split(";")[0].trim().toLowerCase();
      const index = pages.length + 1;
      pages.push({ name: `page-${String(index).padStart(2, "0")}.${esclPageExtension(mimeType)}`, mimeType, bytes });
      options.onStatus?.({ state: "in-progress" });
      if (ticket.inputSource === "Platen") break;
    }
  } catch (error) {
    failure = error;
  }

  // Always release the job: a job left behind is what makes the next scan fail.
  await deleteJob(jobUrl, fetchImpl);
  if (failure) throw failure;
  if (!pages.length) {
    throw new Error(
      `The scanner accepted the job but returned no pages. Scanner ${describeEsclStatus(status)}. ` +
        "Next: put the original on the glass or in the feeder, then scan again.",
    );
  }
  logEvent("scan", `eSCL completed: ${pages.length} page(s) from ${baseUrl}`);
  options.onStatus?.({ state: "completed" });
  return { pages, baseUrl, ticket, adjustments, status };
}
