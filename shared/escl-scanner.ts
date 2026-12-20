import {
  buildEsclScanSettings,
  esclBaseUrls,
  esclPageExtension,
  parseEsclCapabilities,
  parseEsclScannerStatus,
  summarizeEsclStatusXml,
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
import { tagScanError, traceFetch, traceNote, type ScanTrace } from "./scan-diagnostics";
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
/** Closing the job gets a second chance: a job left open is what makes the next scan fail. */
export const ESCL_DELETE_ATTEMPTS = 2;
export const ESCL_DELETE_RETRY_DELAY_MS = 500;
/**
 * How long the person waits for the job to be closed. A printer that has already dropped a
 * finished job can leave DELETE unanswered for its whole 5 s timeout, twice; closing then
 * carries on in the background instead of holding the scanned pages back.
 */
export const ESCL_CLEANUP_WAIT_MS = 2500;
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
  cleanupWaitMs?: number;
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

/**
 * Feeder jobs end only when the printer answers 404 to "next page", which can take many
 * seconds after the last sheet. One short status read after each page records what the
 * printer says at that moment (state, feeder, job counts) so the report shows whether it
 * already knows the job is finished. Observation only: it never changes what is scanned
 * and never throws.
 */
async function noteStatusAfterPage(baseUrl: string, index: number, fetchImpl: FetchLike, trace?: ScanTrace): Promise<void> {
  try {
    const response = await request(`${baseUrl}/ScannerStatus`, { headers: { Accept: "application/xml, text/xml, */*" } }, 1500, fetchImpl);
    if (!response.ok) return;
    const summary = summarizeEsclStatusXml(await response.text());
    logEvent("scan", `eSCL status after page ${index}: ${summary}`);
    if (trace) traceNote(trace, `status after page ${index}: ${summary}`);
  } catch {
    // Advisory only.
  }
}

export type JobCleanup = "deleted" | "gone" | "failed" | "pending";

/**
 * Closes the job. Tries the preferred address first, then the other candidates, each up to
 * ESCL_DELETE_ATTEMPTS times. Never throws: the outcome is returned and written to the trace.
 */
async function deleteJob(candidates: string[], preferred: string, fetchImpl: FetchLike, trace?: ScanTrace): Promise<JobCleanup> {
  const order = [preferred, ...candidates.filter((candidate) => candidate !== preferred)];
  const tried: string[] = [];
  let outcome: JobCleanup = "failed";
  outer: for (const url of order) {
    for (let attempt = 1; attempt <= ESCL_DELETE_ATTEMPTS; attempt++) {
      try {
        const response = await request(url, { method: "DELETE" }, 5000, fetchImpl);
        tried.push(`${url} -> HTTP ${response.status}`);
        if (response.ok) {
          outcome = "deleted";
          break outer;
        }
        if (response.status === 404 || response.status === 410) {
          // The device no longer has the job at this address; the other address may still hold it.
          outcome = "gone";
          break;
        }
      } catch (error) {
        tried.push(`${url} -> no response (${error instanceof Error ? error.name : "error"}: ${error instanceof Error ? error.message : String(error)})`);
      }
      if (attempt < ESCL_DELETE_ATTEMPTS) await pause(ESCL_DELETE_RETRY_DELAY_MS);
    }
  }
  if (trace) {
    trace.jobDelete = outcome === "failed" ? "failed" : "deleted";
    traceNote(trace, `job cleanup ${outcome}: ${tried.join("; ")}`);
  }
  logEvent("scan", `eSCL job cleanup ${outcome}: ${tried.join("; ")}`);
  return outcome;
}

/** Resolves with the promise's value, or with the fallback once `ms` have passed. */
function settleWithin<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    void promise.then((value) => {
      clearTimeout(timer);
      resolve(value);
    });
  });
}

const CLEANUP_NOTE: Record<JobCleanup, string> = {
  pending: "The printer was still closing the scan job in the background when this finished.",
  deleted: "The scan job was closed on the printer, so the next scan is not blocked.",
  gone: "The printer reports the job is gone, so it is not blocking the next scan.",
  failed: "The scan job could not be closed and may still be open on the printer: restart the printer if the next scan is refused.",
};

/** Appends the cleanup result to the error's message; the tagged scan code is kept. */
function withCleanupNote<T extends Error>(error: T, cleanup: JobCleanup): T {
  error.message = `${error.message} ${CLEANUP_NOTE[cleanup]}`;
  return error;
}

type PageAttempt = { url: string; status: number | null; error?: string };

function triedSummary(attempts: PageAttempt[]): string {
  if (!attempts.length) return "";
  const parts = attempts.map((attempt) =>
    attempt.status === null ? `${attempt.url} -> no response (${attempt.error ?? "error"})` : `${attempt.url} -> HTTP ${attempt.status}`,
  );
  return ` Tried: ${parts.join("; ")}.`;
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
  let cleanup: JobCleanup = "failed";
  let firstAddressGone = false;
  const pageAttempts: PageAttempt[] = [];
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
      const pageUrl = `${jobUrl}/NextDocument`;
      try {
        response = await request(
          pageUrl,
          { headers: { Accept: ticket.documentFormat, "User-Agent": "PrintPilot-LAN/1.0" } },
          pageTimeoutMs,
          fetchImpl,
        );
      } catch (error) {
        pageAttempts.push({ url: pageUrl, status: null, error: error instanceof Error ? `${error.name}: ${error.message}` : String(error) });
        // The first address already said "no job here": an unreachable second one means no page at all.
        if (firstAddressGone && jobUrl === jobCandidates[1]) break;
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
              `Scanner ${describeEsclStatus(status)}.${triedSummary(pageAttempts)} Next: check the printer panel, then scan again.`,
          ),
          "escl-page-timeout",
        );
      }
      // "Still preparing" answers repeat every 400 ms; they are not listed as attempts.
      if (response.status !== 409 && response.status !== 503) pageAttempts.push({ url: pageUrl, status: response.status });
      // A job that lives only on the device's own address answers 404 on the rewritten one.
      if ((response.status === 404 || response.status === 410) && !pages.length && jobCandidates.length > 1 && jobUrl === jobCandidates[0]) {
        const next = jobCandidates[1];
        if (trace) traceNote(trace, `${jobUrl} answered HTTP ${response.status} before any page; trying ${next}`);
        firstAddressGone = true;
        jobUrl = next;
        continue;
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
              `Scanner ${describeEsclStatus(status)}.${triedSummary(pageAttempts)} Next: check the printer panel, then scan again.`,
          ),
          "escl-page-error",
        );
      }
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (!bytes.length) break;
      pageAttempts.length = 0;
      const mimeType = (response.headers.get("content-type") ?? ticket.documentFormat).split(";")[0].trim().toLowerCase();
      const index = pages.length + 1;
      pages.push({ name: `page-${String(index).padStart(2, "0")}.${esclPageExtension(mimeType)}`, mimeType, bytes });
      if (trace) trace.pages.push({ index, mimeType, bytes: bytes.length });
      options.onStatus?.({ state: "in-progress", pagesReceived: pages.length });
      if (ticket.inputSource === "Platen") break;
      await noteStatusAfterPage(baseUrl, index, fetchImpl, trace);
    }
  } catch (error) {
    failure = error;
  } finally {
    // Always release the job: a job left behind is what makes the next scan fail.
    cleanup = await settleWithin(
      deleteJob(jobCandidates, jobUrl, fetchImpl, trace),
      options.cleanupWaitMs ?? ESCL_CLEANUP_WAIT_MS,
      "pending" as JobCleanup,
    );
    if (cleanup === "pending" && trace) traceNote(trace, "job cleanup still running in the background; the pages were not held back");
  }
  if (failure) throw failure instanceof Error ? withCleanupNote(failure, cleanup) : failure;
  if (!pages.length) {
    throw withCleanupNote(
      tagScanError(
        new Error(
          `The scanner accepted the job but returned no pages. Scanner ${describeEsclStatus(status)}.${triedSummary(pageAttempts)} ` +
            "Next: put the original on the glass or in the feeder, then scan again.",
        ),
        "escl-no-pages",
      ),
      cleanup,
    );
  }
  logEvent("scan", `eSCL completed: ${pages.length} page(s) from ${baseUrl}`);
  options.onStatus?.({ state: "completed" });
  return { pages, baseUrl, ticket, adjustments, status };
}
