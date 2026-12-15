import {
  buildEsclScanSettings,
  esclBaseUrls,
  esclPageExtension,
  parseEsclCapabilities,
  parseEsclScannerStatus,
  esclJobUrlCandidates,
  resolveEsclJobUrl,
  resolveEsclSettings,
  type EsclAdjustment,
  type EsclCapabilities,
  type EsclScannerStatus,
  type EsclSettings,
  type EsclTicket,
} from "./escl";
import { logEvent } from "./diagnostic-log";
import { tagScanError, traceFetch, type ScanTrace } from "./scan-diagnostics";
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
/** A scanner that is busy for a moment is asked again instead of failing the scan. */
export const ESCL_CREATE_ATTEMPTS = 4;
export const ESCL_CREATE_RETRY_DELAY_MS = 3000;
/** The first page should start arriving quickly; an empty feeder otherwise looks like a hang. */
export const ESCL_FIRST_PAGE_DEADLINE_MS = 60000;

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
  createAttempts?: number;
  createRetryDelayMs?: number;
  firstPageDeadlineMs?: number;
  /** When given, every request, page and decision is recorded into the scan report. */
  trace?: ScanTrace;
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
  trace?: ScanTrace,
): Promise<string | null> {
  for (const base of bases) {
    const url = `${base}/ScannerCapabilities`;
    const started = Date.now();
    try {
      const response = await request(
        url,
        { headers: { Accept: "application/xml, text/xml, */*", "User-Agent": "PrintPilot-LAN/1.0" } },
        ms,
        fetchImpl,
      );
      const elapsed = Date.now() - started;
      if (!response.ok) {
        trace?.probes.push({ url, status: response.status, ms: elapsed, answered: false });
        continue;
      }
      const body = await response.text();
      const usable = /ScannerCapabilities|MakeAndModel/i.test(body);
      trace?.probes.push({
        url,
        status: response.status,
        ms: elapsed,
        answered: usable,
        ...(usable ? {} : { note: "answered, but the body did not look like eSCL capabilities" }),
      });
      if (usable) return base;
    } catch (error) {
      trace?.probes.push({
        url,
        status: null,
        ms: Date.now() - started,
        answered: false,
        note: error instanceof Error ? error.name : "error",
      });
      // Try the next local endpoint.
    }
  }
  return null;
}

export async function readEsclCapabilities(
  baseUrl: string,
  fetchImpl: FetchLike = fetch,
  ms = ESCL_CAPABILITIES_TIMEOUT_MS,
  onRawXml?: (xml: string) => void,
): Promise<EsclCapabilities> {
  const url = `${baseUrl}/ScannerCapabilities`;
  let response: Response;
  try {
    response = await request(url, { headers: { Accept: "application/xml, text/xml, */*" } }, ms, fetchImpl);
  } catch (error) {
    const name = error instanceof Error ? error.name : "error";
    throw tagScanError(
      new Error(
        `${url} did not answer${name === "AbortError" ? " (timed out)" : ""}. ` +
          "Next: confirm the printer is on the same Wi-Fi as the phone, and that eSCL is on in Command Center RX (Scanner > eSCL).",
      ),
      "escl-unreachable",
    );
  }
  if (!response.ok) {
    throw tagScanError(
      new Error(
        `${url} answered HTTP ${response.status}. ` +
          "Next: confirm eSCL is enabled on the printer (Command Center RX > Scanner > eSCL) and that port 9095 is not blocked.",
      ),
      "escl-capabilities-invalid",
    );
  }
  const xml = await response.text();
  onRawXml?.(xml);
  const capabilities = parseEsclCapabilities(xml);
  if (!capabilities.sources.length) {
    throw tagScanError(
      new Error(
        `${url} listed no usable input source. ` +
          "Next: check the scanner in Command Center RX; the device answered eSCL but reported nothing it can scan from.",
      ),
      "escl-capabilities-invalid",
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
  trace?: ScanTrace;
}): Promise<EsclPreflight> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const trace = options.trace;
  const baseUrl = options.baseUrl ?? await findEsclBase(options.ip, 2500, fetchImpl, esclBaseUrls(options.ip), trace);
  if (!baseUrl) {
    throw tagScanError(
      new Error(
        `No eSCL service answered at ${options.ip}:9095/eSCL/ScannerCapabilities. ` +
          "Next: confirm the printer is on the same Wi-Fi and that eSCL is on in Command Center RX (Scanner > eSCL).",
      ),
      "escl-unreachable",
    );
  }
  const capabilities = await readEsclCapabilities(baseUrl, fetchImpl, options.capabilitiesTimeoutMs, (xml) => {
    if (trace) trace.capabilitiesXml = xml;
  });
  const status = await readEsclScannerStatus(baseUrl, fetchImpl);
  if (trace) {
    trace.esclBaseUrl = baseUrl;
    trace.capabilities = capabilities;
  }
  logEvent("scan", `eSCL preflight ok: ${baseUrl}, ${capabilities.makeAndModel ?? "unknown model"}, ${describeEsclStatus(status)}`);
  return { baseUrl, capabilities, status };
}

/** Deletes the job. Best effort: a job the device already finished may refuse it. */
async function deleteJob(jobUrl: string, fetchImpl: FetchLike, trace?: ScanTrace): Promise<void> {
  try {
    await request(jobUrl, { method: "DELETE" }, 5000, fetchImpl);
    if (trace) trace.jobDelete = "deleted";
    logEvent("scan", `eSCL job deleted: ${jobUrl}`);
  } catch (error) {
    if (trace) trace.jobDelete = "failed";
    logEvent("scan", `eSCL job delete failed: ${error instanceof Error ? error.message : String(error)}`);
  }
}

/**
 * Runs one eSCL scan job: capabilities -> ScanJobs -> NextDocument until the
 * device answers 404 -> DELETE the job on every path, success or failure.
 */
export async function runEsclScan(options: EsclScanOptions): Promise<EsclScanResult> {
  const trace = options.trace;
  const rawFetch = options.fetchImpl ?? fetch;
  const fetchImpl = trace ? traceFetch(rawFetch, trace) : rawFetch;
  const pageTimeoutMs = options.pageTimeoutMs ?? ESCL_PAGE_TIMEOUT_MS;
  const jobDeadlineMs = options.jobDeadlineMs ?? ESCL_JOB_DEADLINE_MS;
  if (trace) {
    trace.transport = "eSCL";
    trace.jobDelete = "not-created";
  }
  options.onStatus?.({ state: "connecting" });
  const { baseUrl, capabilities, status } = await preflightEscl({
    ip: options.ip,
    ...(options.baseUrl ? { baseUrl: options.baseUrl } : {}),
    fetchImpl,
    ...(options.capabilitiesTimeoutMs ? { capabilitiesTimeoutMs: options.capabilitiesTimeoutMs } : {}),
    ...(trace ? { trace } : {}),
  });
  const { ticket, adjustments } = resolveEsclSettings(options.settings, capabilities);
  if (trace) {
    trace.ticket = ticket;
    trace.adjustments = adjustments;
  }
  if (adjustments.length) {
    logEvent("scan", `eSCL settings adjusted (${adjustments.join(", ")}): ${ticket.inputSource}, ${ticket.xResolution}dpi, ${ticket.colorMode}, ${ticket.documentFormat}`);
  }

  const createUrl = `${baseUrl}/ScanJobs`;
  const settingsXml = buildEsclScanSettings(ticket);
  if (trace) trace.settingsXml = settingsXml;
  const attempts = Math.max(1, options.createAttempts ?? ESCL_CREATE_ATTEMPTS);
  const retryDelayMs = options.createRetryDelayMs ?? ESCL_CREATE_RETRY_DELAY_MS;
  let created!: Response;
  for (let attempt = 1; attempt <= attempts; attempt++) {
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
          body: settingsXml,
        },
        pageTimeoutMs,
        fetchImpl,
      );
    } catch (error) {
      const name = error instanceof Error ? error.name : "error";
      throw tagScanError(
        new Error(
          `POST ${createUrl} did not answer${name === "AbortError" ? " (timed out)" : ""}; no scan job was created. ` +
            `Scanner ${describeEsclStatus(status)}. Next: retry once the scanner is idle.`,
        ),
        "escl-unreachable",
      );
    }
    // 503 (and 409) mean "busy right now": the device accepts a job a moment later.
    if ((created.status !== 503 && created.status !== 409) || attempt === attempts) break;
    logEvent("scan", `eSCL scanner busy (HTTP ${created.status}); asking again (${attempt}/${attempts - 1})`);
    await pause(retryDelayMs);
  }
  if (!created.ok) {
    const detail = esclFaultSummary(await created.text().catch(() => ""));
    if (trace && detail) trace.notes.push(`fault: ${detail}`);
    throw tagScanError(
      new Error(
        `The scanner refused the eSCL job: POST ${createUrl} answered HTTP ${created.status}${detail}. ` +
          `Scanner ${describeEsclStatus(status)}. ` +
          "Next: clear any message on the printer panel and retry; if it repeats, restart the printer and scan again.",
      ),
      "escl-job-refused",
    );
  }
  const givenJobUrl = resolveEsclJobUrl(created.headers.get("location"), options.ip, baseUrl);
  if (!givenJobUrl) {
    throw tagScanError(
      new Error(
        `POST ${createUrl} was accepted but returned no Location header, so the pages cannot be collected. ` +
          `Scanner ${describeEsclStatus(status)}. Next: retry the scan; if it repeats, the printer's eSCL service needs restarting.`,
      ),
      "escl-job-no-location",
    );
  }
  const jobCandidates = esclJobUrlCandidates(givenJobUrl, baseUrl);
  let jobUrl = jobCandidates[0];
  if (trace) {
    trace.jobUrl = givenJobUrl;
    if (jobUrl !== givenJobUrl) trace.notes.push(`job address rewritten to ${jobUrl} (the device gave ${givenJobUrl})`);
    trace.jobDelete = "unknown";
  }
  logEvent("scan", `eSCL job created: ${jobUrl} (${ticket.inputSource}, ${ticket.xResolution}dpi, ${ticket.colorMode}, ${ticket.documentFormat})`);

  const pages: EsclScanPage[] = [];
  let failure: unknown = null;
  const startedAt = Date.now();
  const deadline = startedAt + jobDeadlineMs;
  const firstPageDeadline = startedAt + (options.firstPageDeadlineMs ?? ESCL_FIRST_PAGE_DEADLINE_MS);
  try {
    while (pages.length < ESCL_MAX_PAGES) {
      if (!pages.length && Date.now() > firstPageDeadline) {
        throw tagScanError(
          new Error(
            `No page arrived within ${Math.round((options.firstPageDeadlineMs ?? ESCL_FIRST_PAGE_DEADLINE_MS) / 1000)}s. ` +
              (ticket.inputSource === "Feeder"
                ? "The feeder may be empty: load the paper in the feeder, or choose the glass, then scan again."
                : "Next: check the printer panel for a message, then scan again."),
          ),
          "escl-no-pages",
        );
      }
      if (Date.now() > deadline) {
        throw tagScanError(
          new Error(
            `The scan did not finish within ${Math.round(jobDeadlineMs / 1000)}s after ${pages.length} page(s). ` +
              "Next: check the printer panel for a paper or feeder message, then scan again.",
          ),
          "escl-incomplete",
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
        // The rewritten address did not connect: fall back to the one the device gave, once.
        if (!pages.length && jobCandidates.length > 1 && jobUrl === jobCandidates[0]) {
          jobUrl = jobCandidates[1];
          if (trace) trace.notes.push(`falling back to the device's own job address ${jobUrl}`);
          continue;
        }
        const name = error instanceof Error ? error.name : "error";
        throw tagScanError(
          new Error(
            `The scanner stopped answering while sending page ${pages.length + 1}${name === "AbortError" ? " (timed out)" : ""}. ` +
              `Scanner ${describeEsclStatus(status)}. Next: check the printer panel, then scan again.`,
          ),
          "escl-page-timeout",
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
        if (trace && detail) trace.notes.push(`page ${pages.length + 1} fault: ${detail}`);
        throw tagScanError(
          new Error(
            `The scanner failed while sending page ${pages.length + 1}: HTTP ${response.status}${detail}. ` +
              `Scanner ${describeEsclStatus(status)}. Next: check the printer panel, then scan again.`,
          ),
          "escl-page-error",
        );
      }
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (!bytes.length) break;
      const mimeType = (response.headers.get("content-type") ?? ticket.documentFormat).split(";")[0].trim().toLowerCase();
      const index = pages.length + 1;
      pages.push({ name: `page-${String(index).padStart(2, "0")}.${esclPageExtension(mimeType)}`, mimeType, bytes });
      if (trace) trace.pages.push({ index, mimeType, bytes: bytes.length });
      options.onStatus?.({ state: "in-progress" });
      if (ticket.inputSource === "Platen") break;
    }
  } catch (error) {
    failure = error;
  }

  // Always release the job: a job left behind is what makes the next scan fail.
  await deleteJob(jobUrl, fetchImpl, trace);
  if (trace?.jobDelete === "failed" && jobCandidates.length > 1) {
    const other = jobCandidates.find((candidate) => candidate !== jobUrl);
    if (other) await deleteJob(other, fetchImpl, trace);
  }
  if (failure) throw failure;
  if (!pages.length) {
    throw tagScanError(
      new Error(
        `The scanner accepted the job but returned no pages. Scanner ${describeEsclStatus(status)}. ` +
          "Next: put the original on the glass or in the feeder, then scan again.",
      ),
      "escl-no-pages",
    );
  }
  logEvent("scan", `eSCL completed: ${pages.length} page(s) from ${baseUrl}`);
  options.onStatus?.({ state: "completed" });
  return { pages, baseUrl, ticket, adjustments, status };
}
