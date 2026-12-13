import { buildDiagnosticReport, type ReportSection } from "./diagnostic-log";
import type { EsclAdjustment, EsclCapabilities, EsclTicket } from "./escl";

/**
 * Everything one scan attempt produced, kept so a failure can be diagnosed from
 * the first try instead of by guessing: which endpoints answered, what the device
 * advertised, the exact request sent, every HTTP exchange, what came back, and
 * how the attempt ended. The same report is produced when the scan works, so the
 * next change can be built on what actually happened.
 *
 * This module holds no UI and no network code: it defines the record, the
 * classification of an attempt, and the plain-text report the person can copy.
 */

export const SCAN_REPORT_VERSION = 1;
/** A scan is a handful of requests; this only bounds a pathological retry loop. */
export const MAX_HTTP_EVENTS = 60;
/** Device XML is kept verbatim up to this size, then cut with a marker. */
export const MAX_XML_CHARS = 12000;
const MAX_HEADER_CHARS = 120;

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

/** One HTTP exchange, in the order it happened. */
export type ScanHttpEvent = {
  /** Milliseconds since the attempt started. */
  at: number;
  method: string;
  url: string;
  /** null when no response arrived at all. */
  status: number | null;
  ms: number;
  ok: boolean;
  requestHeaders?: Record<string, string>;
  responseHeaders?: Record<string, string>;
  requestBytes?: number;
  error?: string;
};

/** One candidate eSCL endpoint that was probed before the scan. */
export type ScanProbe = {
  url: string;
  status: number | null;
  ms: number;
  answered: boolean;
  note?: string;
};

export type ScanPageInfo = {
  index: number;
  mimeType: string;
  bytes: number;
};

/** What the person saw happen at the printer. The app cannot observe these. */
export type ScanUserObservations = {
  /** The printer pulled paper or made its scan noise. */
  paperPulled?: boolean;
  /** The panel moved to the scanner screen without anyone touching it. */
  panelChangedByItself?: boolean;
  /** The scan was started from the printer panel. */
  startedFromPanel?: boolean;
  note?: string;
};

export type ScanEnvironment = {
  appVersion: string;
  platform: string;
  platformVersion: string;
  runtime?: string;
  deviceAddress: string;
  deviceName?: string;
  deviceModel?: string;
  networkType?: string;
  networkConnected?: boolean | null;
  localIp?: string;
};

export type ScanDiscoveryInfo = {
  /** How the device list was produced, e.g. "lan sweep + WSD discovery". */
  method: string;
  searched: boolean;
  found: number;
  devices: string[];
  selected?: string;
};

export type ScanSaveResult = {
  attempted: boolean;
  ok: boolean;
  format?: string;
  files?: number;
  error?: string;
};

export type ScanAttemptInput = {
  startedAt: number;
  durationMs: number;
  environment: ScanEnvironment;
  discovery: ScanDiscoveryInfo;
  /** Which transport the attempt actually used. */
  transport: "eSCL" | "WSD" | "none";
  transportReason?: string;
  esclBaseUrl?: string | null;
  probes: ScanProbe[];
  capabilitiesXml?: string | null;
  capabilities?: EsclCapabilities | null;
  settingsXml?: string | null;
  ticket?: EsclTicket | null;
  adjustments?: EsclAdjustment[];
  http: ScanHttpEvent[];
  httpDropped?: number;
  pages: ScanPageInfo[];
  jobUrl?: string | null;
  jobDelete?: "deleted" | "failed" | "not-created" | "unknown";
  save?: ScanSaveResult;
  error?: { name: string; message: string } | null;
  observations?: ScanUserObservations;
  /** Session log lines, newest last, so a report stands on its own. */
  sessionLog?: string[];
};

export type ScanStage = "discovery" | "preflight" | "job-create" | "page-transfer" | "save" | "done";

/**
 * Every way a scan attempt can end. These are the codes the scanner client
 * attaches to its own errors, so classification never depends on message text.
 */
export type ScanOutcomeCode =
  | "no-device"
  | "escl-unreachable"
  | "escl-capabilities-invalid"
  | "escl-job-refused"
  | "escl-job-no-location"
  | "escl-page-timeout"
  | "escl-page-error"
  | "escl-no-pages"
  | "escl-incomplete"
  | "wsd-no-service"
  | "wsd-refused"
  | "wsd-failed"
  | "save-failed"
  | "saved"
  | "saved-with-adjustments"
  | "unknown-failure";

export type Bilingual = { ar: string; en: string };

export type ScanVerdict = {
  outcome: ScanOutcomeCode;
  stage: ScanStage;
  /** success = pages saved; partial = the printer did something but the app did not get a usable result. */
  severity: "success" | "partial" | "failure";
  panelInteraction: "none" | "likely-required" | "used";
  headline: Bilingual;
  nextStep: Bilingual;
};

const OUTCOME_TEXT: Record<ScanOutcomeCode, { headline: Bilingual; nextStep: Bilingual }> = {
  "no-device": {
    headline: { ar: "لم يُحدَّد ماسح قبل بدء المسح", en: "No scanner was selected before the scan" },
    nextStep: {
      ar: "ابحث عن الماسح واختره من القائمة، ثم ابدأ المسح.",
      en: "Search for the scanner, select it in the list, then start the scan.",
    },
  },
  "escl-unreachable": {
    headline: { ar: "الطابعة لم ترد على eSCL على أي منفذ جُرِّب", en: "The printer did not answer eSCL on any port tried" },
    nextStep: {
      ar: "تأكد أن الهاتف على نفس شبكة الطابعة، وأن eSCL مفعّل في Command Center RX (Scanner > eSCL)، وأن المنفذ 9095 غير محجوب.",
      en: "Confirm the phone is on the printer's network, eSCL is on in Command Center RX (Scanner > eSCL), and port 9095 is not blocked.",
    },
  },
  "escl-capabilities-invalid": {
    headline: { ar: "الجهاز رد على eSCL لكن قائمة إمكاناته غير مفهومة أو بلا مصدر مسح", en: "The device answered eSCL but its capabilities listed no usable input source" },
    nextStep: {
      ar: "أرسل هذا التقرير كما هو: فيه ملف الإمكانات كما وصل بالحرف، وهو ما يحدد سبب رفض القراءة.",
      en: "Send this report as it is: it holds the capabilities document exactly as received, which is what shows why it could not be read.",
    },
  },
  "escl-job-refused": {
    headline: { ar: "الطابعة رفضت إنشاء مهمة المسح", en: "The printer refused to create the scan job" },
    nextStep: {
      ar: "اقرأ السبب من شاشة الطابعة وأغلق أي رسالة عليها، ثم أعد المحاولة. لو تكرر: أعد تشغيل الطابعة وجرّب مرة أخرى.",
      en: "Read the reason on the printer panel, clear any message there, and retry. If it repeats, restart the printer and try again.",
    },
  },
  "escl-job-no-location": {
    headline: { ar: "الطابعة قبلت المهمة لكنها لم ترجع رابط المهمة", en: "The printer accepted the job but returned no job URL" },
    nextStep: {
      ar: "أعد المحاولة مرة. لو تكرر، أعد تشغيل خدمة المسح في الطابعة (إعادة تشغيل الجهاز) وأرسل التقرير.",
      en: "Retry once. If it repeats, restart the printer's scan service (power-cycle the device) and send the report.",
    },
  },
  "escl-page-timeout": {
    headline: { ar: "الطابعة توقفت عن الرد أثناء إرسال الصفحة", en: "The printer stopped answering while sending a page" },
    nextStep: {
      ar: "افحص شاشة الطابعة بحثًا عن رسالة ورق أو مغذي، ثم أعد المحاولة.",
      en: "Check the printer panel for a paper or feeder message, then retry.",
    },
  },
  "escl-page-error": {
    headline: { ar: "الطابعة أعادت خطأ أثناء إرسال الصفحة", en: "The printer returned an error while sending a page" },
    nextStep: {
      ar: "افحص شاشة الطابعة، ثم أعد المحاولة. السبب الذي أعاده الجهاز موجود في هذا التقرير.",
      en: "Check the printer panel, then retry. The device's own reason is in this report.",
    },
  },
  "escl-no-pages": {
    headline: { ar: "المهمة قُبلت ولم تصل أي صفحة إلى التطبيق", en: "The job was accepted but no page reached the app" },
    nextStep: {
      ar: "لو الطابعة سحبت الورقة فعلًا فالصفحة ضاعت بعد المسح. ضع الورقة على الزجاج واختر «الزجاج» كمصدر، ثم أعد المحاولة.",
      en: "If the printer did pull the paper, the page was lost after scanning. Put the sheet on the glass, choose \"glass\" as the source, and retry.",
    },
  },
  "escl-incomplete": {
    headline: { ar: "المسح لم يكتمل: وصلت بعض الصفحات فقط", en: "The scan did not finish: only some pages arrived" },
    nextStep: {
      ar: "افحص المغذي والورق، ثم أعد المسح. الصفحات التي وصلت محفوظة في التقرير بعددها.",
      en: "Check the feeder and the paper, then scan again. The pages that arrived are counted in the report.",
    },
  },
  "wsd-no-service": {
    headline: { ar: "لا eSCL ولا خدمة مسح WSD متاحة على هذا العنوان", en: "Neither eSCL nor a WSD scan service answered at this address" },
    nextStep: {
      ar: "أعد البحث عن الماسح. لو ظهر، فالمشكلة في المنفذ 9095 أو في تفعيل WSD Scan.",
      en: "Search for the scanner again. If it appears, the problem is port 9095 or WSD Scan being disabled.",
    },
  },
  "wsd-refused": {
    headline: { ar: "خدمة WSD رفضت المهمة (ServerErrorNotAcceptingJobs)", en: "The WSD service refused the job (ServerErrorNotAcceptingJobs)" },
    nextStep: {
      ar: "على شاشة الطابعة: [إرسال] > [مسح WSD] > [من الكمبيوتر]، ثم ابدأ المسح من التطبيق والشاشة تنتظر.",
      en: "On the printer panel: [Send] > [WSD Scan] > [From Computer], then start the scan from the app while that screen waits.",
    },
  },
  "wsd-failed": {
    headline: { ar: "فشل المسح عبر WSD", en: "The WSD scan failed" },
    nextStep: {
      ar: "راجع السبب في التقرير، وتأكد من الشبكة المحلية ومن أن WSD Scan مفعّل.",
      en: "Check the reason in the report, and confirm the local network and that WSD Scan is enabled.",
    },
  },
  "save-failed": {
    headline: { ar: "تم المسح لكن حفظ الملف فشل", en: "The scan worked but saving the file failed" },
    nextStep: {
      ar: "الصفحات وصلت من الطابعة، والمشكلة في التطبيق. أرسل هذا التقرير كما هو.",
      en: "The pages came from the printer and the problem is in the app. Send this report as it is.",
    },
  },
  saved: {
    headline: { ar: "تم المسح بنجاح", en: "The scan succeeded" },
    nextStep: {
      ar: "لا حاجة لأي خطوة. التقرير يوضح ما نجح حتى يُبنى عليه.",
      en: "Nothing to do. This report records what worked so it can be built on.",
    },
  },
  "saved-with-adjustments": {
    headline: { ar: "تم المسح بنجاح بعد تعديل إعدادات غير مدعومة", en: "The scan succeeded after unsupported settings were adjusted" },
    nextStep: {
      ar: "راجع الإعدادات المعدَّلة في التقرير؛ لو تحتاجها بالضبط فالماسح لا يدعمها.",
      en: "Check the adjusted settings in the report; the scanner does not support them exactly as asked.",
    },
  },
  "unknown-failure": {
    headline: { ar: "فشل المسح بسبب غير مصنَّف", en: "The scan failed for an unclassified reason" },
    nextStep: {
      ar: "أرسل هذا التقرير كما هو؛ فيه تسلسل الطلبات والردود كاملًا.",
      en: "Send this report as it is; it holds the full request and response sequence.",
    },
  },
};

const STAGE_TEXT: Record<ScanStage, Bilingual> = {
  discovery: { ar: "البحث عن الجهاز", en: "discovery" },
  preflight: { ar: "فحص الجهاز", en: "preflight" },
  "job-create": { ar: "إنشاء المهمة", en: "job create" },
  "page-transfer": { ar: "نقل الصفحات", en: "page transfer" },
  save: { ar: "حفظ الملف", en: "save" },
  done: { ar: "اكتمل", en: "done" },
};

const SEVERITY_TEXT: Record<ScanVerdict["severity"], Bilingual> = {
  success: { ar: "نجاح", en: "success" },
  partial: { ar: "نجاح جزئي", en: "partial" },
  failure: { ar: "فشل", en: "failure" },
};

const PANEL_TEXT: Record<ScanVerdict["panelInteraction"], Bilingual> = {
  none: { ar: "لم يُلمس", en: "not needed" },
  "likely-required": { ar: "غالبًا مطلوب لمس الشاشة", en: "panel action likely required" },
  used: { ar: "تم البدء من شاشة الطابعة", en: "started from the printer panel" },
};

/** The stage a code belongs to, so a report says where the attempt stopped. */
export function stageForOutcome(outcome: ScanOutcomeCode, pages: number): ScanStage {
  switch (outcome) {
    case "no-device":
      return "discovery";
    case "escl-unreachable":
    case "escl-capabilities-invalid":
    case "wsd-no-service":
      return "preflight";
    case "escl-job-refused":
    case "escl-job-no-location":
    case "wsd-refused":
      return "job-create";
    case "escl-page-timeout":
    case "escl-page-error":
    case "escl-no-pages":
    case "escl-incomplete":
    case "wsd-failed":
      return "page-transfer";
    case "save-failed":
      return "save";
    case "saved":
    case "saved-with-adjustments":
      return "done";
    default:
      return pages > 0 ? "save" : "preflight";
  }
}

/** Reads the code the scanner client attached to an error, when there is one. */
export function scanErrorCode(error: unknown): ScanOutcomeCode | null {
  if (!error || typeof error !== "object") return null;
  const code = (error as { scanCode?: unknown }).scanCode;
  if (typeof code !== "string") return null;
  return code in OUTCOME_TEXT ? (code as ScanOutcomeCode) : null;
}

/** Attaches a machine code to an error without changing its message or class. */
export function tagScanError<T extends Error>(error: T, code: ScanOutcomeCode): T {
  (error as T & { scanCode?: ScanOutcomeCode }).scanCode = code;
  return error;
}

/**
 * Last-resort classification for an error that arrived without a code (a third
 * party throwing, a JS error). Codes set by the scanner client always win.
 */
export function guessOutcomeFromMessage(message: string): ScanOutcomeCode | null {
  const text = message.toLowerCase();
  if (/no escl service answered|did not answer on 9095/.test(text)) return "escl-unreachable";
  if (/listed no usable input source|scanner capabilities answered http/.test(text)) return "escl-capabilities-invalid";
  if (/refused the escl job/.test(text)) return "escl-job-refused";
  if (/no location header/.test(text)) return "escl-job-no-location";
  if (/returned no pages/.test(text)) return "escl-no-pages";
  if (/did not finish within/.test(text)) return "escl-incomplete";
  if (/stopped answering while sending page/.test(text)) return "escl-page-timeout";
  if (/failed while sending page/.test(text)) return "escl-page-error";
  if (/servererrornotacceptingjobs/.test(text)) return "wsd-refused";
  if (/wsd scan failed/.test(text)) return "wsd-failed";
  if (/no scan service answered/.test(text)) return "wsd-no-service";
  return null;
}

/**
 * Turns one attempt into a verdict: what happened, how bad it was, and the one
 * next step that applies. "Partial" is the case worth naming out loud: the
 * printer scanned but the app never got a usable page.
 */
export function classifyScanAttempt(input: ScanAttemptInput): ScanVerdict {
  const pages = input.pages.length;
  const observations = input.observations ?? {};
  let outcome: ScanOutcomeCode;
  if (!input.error) {
    if (input.save?.attempted && !input.save.ok) outcome = "save-failed";
    else if (pages > 0) outcome = input.adjustments && input.adjustments.length ? "saved-with-adjustments" : "saved";
    else outcome = "escl-no-pages";
  } else {
    outcome = scanErrorCode(input.error) ?? guessOutcomeFromMessage(input.error.message) ?? "unknown-failure";
  }

  const printerWorked = observations.paperPulled === true;
  let severity: ScanVerdict["severity"];
  if (outcome === "saved" || outcome === "saved-with-adjustments") severity = "success";
  else if (pages > 0) severity = "partial";
  else if (printerWorked) severity = "partial";
  else severity = "failure";

  const panelInteraction: ScanVerdict["panelInteraction"] = observations.startedFromPanel
    ? "used"
    : outcome === "wsd-refused" || outcome === "escl-job-refused" || outcome === "escl-no-pages"
      ? "likely-required"
      : "none";

  const text = OUTCOME_TEXT[outcome];
  return {
    outcome,
    stage: stageForOutcome(outcome, pages),
    severity,
    panelInteraction,
    headline: text.headline,
    nextStep: text.nextStep,
  };
}

/** What the scan client fills in while an attempt runs. */
export type ScanTrace = {
  startedAt: number;
  http: ScanHttpEvent[];
  httpDropped: number;
  probes: ScanProbe[];
  capabilitiesXml: string | null;
  capabilities: EsclCapabilities | null;
  settingsXml: string | null;
  ticket: EsclTicket | null;
  adjustments: EsclAdjustment[];
  transport: "eSCL" | "WSD" | "none";
  transportReason: string | null;
  esclBaseUrl: string | null;
  pages: ScanPageInfo[];
  jobUrl: string | null;
  jobDelete: "deleted" | "failed" | "not-created" | "unknown";
  notes: string[];
};

export function createScanTrace(startedAt = Date.now()): ScanTrace {
  return {
    startedAt,
    http: [],
    httpDropped: 0,
    probes: [],
    capabilitiesXml: null,
    capabilities: null,
    settingsXml: null,
    ticket: null,
    adjustments: [],
    transport: "none",
    transportReason: null,
    esclBaseUrl: null,
    pages: [],
    jobUrl: null,
    jobDelete: "unknown",
    notes: [],
  };
}

/** A short, ordered note in the report (decisions the HTTP log cannot show). */
export function traceNote(trace: ScanTrace, message: string): void {
  if (trace.notes.length < 40) trace.notes.push(`${Date.now() - trace.startedAt}ms ${message}`);
}

const INTERESTING_HEADERS = [
  "content-type",
  "content-length",
  "location",
  "server",
  "transfer-encoding",
  "accept-ranges",
  "retry-after",
  "connection",
];

function headerRecord(headers: RequestInit["headers"]): Record<string, string> | undefined {
  if (!headers) return undefined;
  const out: Record<string, string> = {};
  const put = (name: string, value: string) => {
    const clean = value.trim().slice(0, MAX_HEADER_CHARS);
    if (clean) out[name.toLowerCase()] = clean;
  };
  if (typeof headers === "object" && "forEach" in headers && typeof (headers as Headers).forEach === "function") {
    (headers as Headers).forEach((value, name) => put(name, value));
  } else if (Array.isArray(headers)) {
    for (const [name, value] of headers) put(String(name), String(value));
  } else {
    for (const [name, value] of Object.entries(headers as Record<string, string>)) put(name, String(value));
  }
  return Object.keys(out).length ? out : undefined;
}

function pickResponseHeaders(headers: Headers | undefined): Record<string, string> | undefined {
  if (!headers || typeof headers.get !== "function") return undefined;
  const out: Record<string, string> = {};
  for (const name of INTERESTING_HEADERS) {
    const value = headers.get(name);
    if (value) out[name] = value.trim().slice(0, MAX_HEADER_CHARS);
  }
  return Object.keys(out).length ? out : undefined;
}

function bodySize(body: RequestInit["body"]): number | undefined {
  if (typeof body === "string") return body.length;
  if (body && typeof body === "object" && "byteLength" in body && typeof (body as ArrayBuffer).byteLength === "number") {
    return (body as ArrayBuffer).byteLength;
  }
  return undefined;
}

function errorText(error: unknown): string {
  if (error instanceof Error) return `${error.name}: ${error.message}`.slice(0, 200);
  return String(error).slice(0, 200);
}

/**
 * Wraps a fetch so every exchange lands in the trace. It never reads a response
 * body: page bytes must reach the caller untouched, and a snippet is not worth
 * risking that.
 */
export function traceFetch(fetchImpl: FetchLike, trace: ScanTrace): FetchLike {
  return async (url, init) => {
    const started = Date.now();
    const method = (init?.method ?? "GET").toUpperCase();
    const at = started - trace.startedAt;
    const requestHeaders = headerRecord(init?.headers);
    const requestBytes = bodySize(init?.body);
    try {
      const response = await fetchImpl(url, init);
      const event: ScanHttpEvent = {
        at,
        method,
        url,
        status: response.status,
        ms: Date.now() - started,
        ok: response.ok,
        ...(requestHeaders ? { requestHeaders } : {}),
        ...(requestBytes === undefined ? {} : { requestBytes }),
      };
      const responseHeaders = pickResponseHeaders(response.headers);
      if (responseHeaders) event.responseHeaders = responseHeaders;
      recordHttp(trace, event);
      return response;
    } catch (error) {
      recordHttp(trace, {
        at,
        method,
        url,
        status: null,
        ms: Date.now() - started,
        ok: false,
        ...(requestHeaders ? { requestHeaders } : {}),
        ...(requestBytes === undefined ? {} : { requestBytes }),
        error: errorText(error),
      });
      throw error;
    }
  };
}

/** Keeps the first events and counts the rest, so a retry loop cannot bloat the report. */
export function recordHttp(trace: ScanTrace, event: ScanHttpEvent): void {
  if (trace.http.length < MAX_HTTP_EVENTS) trace.http.push(event);
  else trace.httpDropped += 1;
}

function clipXml(xml: string | null | undefined): string {
  if (!xml) return "(not received)";
  return xml.length > MAX_XML_CHARS ? `${xml.slice(0, MAX_XML_CHARS)}\n… (${xml.length - MAX_XML_CHARS} characters cut)` : xml;
}

function pageList(pages: ScanPageInfo[]): string[] {
  if (!pages.length) return ["(no pages received)"];
  return pages.map((page) => `#${page.index} ${page.mimeType} ${page.bytes} bytes`);
}

function capabilityLines(capabilities: EsclCapabilities | null | undefined): string[] {
  if (!capabilities) return ["(capabilities were not read)"];
  const lines = [
    `Make and model: ${capabilities.makeAndModel ?? "unknown"}`,
    `Version: ${capabilities.version ?? "unknown"}`,
    `Input sources: ${capabilities.sources.length ? capabilities.sources.map((source) => source.kind).join(", ") : "none"}`,
  ];
  for (const source of capabilities.sources) {
    lines.push(
      `  ${source.kind}: colour=${source.colorModes.join("/") || "unknown"} formats=${source.documentFormats.join("/") || "unknown"} ` +
        `resolutions=${source.resolutions.join("/") || "unknown"} max=${source.maxWidth ?? "?"}x${source.maxHeight ?? "?"}`,
    );
  }
  return lines;
}

function httpLines(input: ScanAttemptInput): string[] {
  if (!input.http.length) return ["(no HTTP request was made)"];
  const lines = input.http.map((event) => {
    const status = event.status === null ? `no response (${event.error ?? "error"})` : `HTTP ${event.status}`;
    const size = event.requestBytes === undefined ? "" : ` req=${event.requestBytes}B`;
    const headers = event.responseHeaders
      ? Object.entries(event.responseHeaders).map(([name, value]) => `${name}: ${value}`).join(", ")
      : "";
    return `+${event.at}ms ${event.method} ${event.url} -> ${status} in ${event.ms}ms${size}${headers ? ` [${headers}]` : ""}`;
  });
  if (input.httpDropped) lines.push(`(${input.httpDropped} more exchanges not recorded)`);
  return lines;
}

/** The plain-text report: bilingual labels, machine data in one block per step. */
export function formatScanReport(input: ScanAttemptInput, verdict: ScanVerdict = classifyScanAttempt(input)): string {
  const env = input.environment;
  const observations = input.observations ?? {};
  const sections: ReportSection[] = [
    {
      title: "النتيجة / Outcome",
      lines: [
        `Outcome: ${verdict.outcome} (${SEVERITY_TEXT[verdict.severity].en})`,
        `Stage: ${verdict.stage} (${STAGE_TEXT[verdict.stage].en})`,
        `Panel interaction: ${verdict.panelInteraction}`,
        `Headline: ${verdict.headline.en}`,
        `الخلاصة: ${verdict.headline.ar}`,
        `Next step: ${verdict.nextStep.en}`,
        `الخطوة التالية: ${verdict.nextStep.ar}`,
        `Transport: ${input.transport}${input.transportReason ? ` (${input.transportReason})` : ""}`,
        `Duration: ${input.durationMs}ms`,
        `Report version: ${SCAN_REPORT_VERSION}`,
        ...(input.error ? [`Error: ${input.error.name === "Error" ? input.error.message : `${input.error.name}: ${input.error.message}`}`] : []),
      ],
    },
    {
      title: "Phone and app / الهاتف والتطبيق",
      lines: [
        `App version: ${env.appVersion}`,
        `Platform: ${env.platform} ${env.platformVersion}`,
        ...(env.runtime ? [`Runtime: ${env.runtime}`] : []),
        ...(env.networkType ? [`Network: ${env.networkType}, connected=${String(env.networkConnected)}`] : []),
        ...(env.localIp ? [`Phone IP: ${env.localIp}`] : []),
      ],
    },
    {
      title: "Device / الجهاز",
      lines: [
        `Address: ${env.deviceAddress}`,
        ...(env.deviceName ? [`Name: ${env.deviceName}`] : []),
        ...(env.deviceModel ? [`Model: ${env.deviceModel}`] : []),
        `eSCL base URL: ${input.esclBaseUrl ?? "not resolved"}`,
        `Job URL: ${input.jobUrl ?? "not created"}`,
        `Job cleanup: ${input.jobDelete ?? "unknown"}`,
      ],
    },
    {
      title: "Discovery / البحث",
      lines: [
        `Method: ${input.discovery.method}`,
        `Search run: ${input.discovery.searched ? "yes" : "no"}`,
        `Devices found: ${input.discovery.found}`,
        ...(input.discovery.devices.length ? [`Devices: ${input.discovery.devices.join(", ")}`] : []),
        ...(input.discovery.searched
          ? input.discovery.found === 0
            ? ["Why nothing was found: the search answered no device; see the endpoint probes below for what answered on this address."]
            : []
          : ["No search was run before this attempt; the device was used from the stored selection."]),
        `Selected: ${input.discovery.selected ?? "(none)"}`,
      ],
    },
    {
      title: "eSCL endpoints tried / منافذ eSCL المجرَّبة",
      lines: input.probes.length
        ? input.probes.map((probe) =>
            `${probe.url} -> ${probe.status === null ? "no answer" : `HTTP ${probe.status}`} in ${probe.ms}ms` +
            `${probe.answered ? " (answered)" : ""}${probe.note ? ` ${probe.note}` : ""}`)
        : ["(no endpoint was probed)"],
    },
    {
      title: "Capabilities parsed / الإمكانات المقروءة",
      lines: capabilityLines(input.capabilities),
    },
    {
      title: "Capabilities document as received / ملف الإمكانات كما وصل",
      lines: clipXml(input.capabilitiesXml).split("\n"),
    },
    {
      title: "ScanSettings sent / الطلب المرسل",
      lines: [
        ...(input.ticket ? [`Ticket: ${input.ticket.inputSource} ${input.ticket.xResolution}dpi ${input.ticket.colorMode} ${input.ticket.documentFormat}${input.ticket.duplex ? " duplex" : ""}`] : []),
        ...(input.adjustments && input.adjustments.length ? [`Adjusted: ${input.adjustments.join(", ")}`] : []),
        ...clipXml(input.settingsXml).split("\n"),
      ],
    },
    { title: "HTTP exchange / تبادل HTTP", lines: httpLines(input) },
    { title: "Pages / الصفحات", lines: pageList(input.pages) },
    {
      title: "Saving / الحفظ",
      lines: input.save
        ? [
            `Attempted: ${input.save.attempted ? "yes" : "no"}`,
            `Result: ${input.save.ok ? "ok" : "failed"}`,
            ...(input.save.format ? [`Format: ${input.save.format}`] : []),
            ...(input.save.files === undefined ? [] : [`Files: ${input.save.files}`]),
            ...(input.save.error ? [`Error: ${input.save.error}`] : []),
          ]
        : ["(the attempt ended before saving)"],
    },
    {
      title: "Your answers / إجاباتك",
      lines: [
        `Printer pulled paper: ${answer(observations.paperPulled)}`,
        `Panel changed by itself: ${answer(observations.panelChangedByItself)}`,
        `Started from the panel: ${answer(observations.startedFromPanel)}`,
        ...(observations.note ? [`Note: ${observations.note}`] : []),
      ],
    },
    { title: "Decisions / قرارات", lines: input.probes.length || input.http.length ? traceSection(input) : ["(nothing recorded)"] },
  ];
  if (input.sessionLog && input.sessionLog.length) {
    sections.push({ title: "Session log / سجل الجلسة", lines: input.sessionLog });
  }
  return buildDiagnosticReport(sections, new Date(input.startedAt));
}

function traceSection(input: ScanAttemptInput): string[] {
  const lines = [`Transport chosen: ${input.transport}`];
  if (input.transportReason) lines.push(`Why: ${input.transportReason}`);
  lines.push(`Pages received: ${input.pages.length}`);
  return lines;
}

function answer(value: boolean | undefined): string {
  if (value === undefined) return "not answered";
  return value ? "yes" : "no";
}

/** A file name that says what happened, so a shared file is self-describing. */
export function scanReportFileName(verdict: ScanVerdict, at = new Date()): string {
  const stamp = at.toISOString().replace(/[:.]/g, "-").slice(0, 19);
  return `PrintPilot-scan-${stamp}-${verdict.outcome}.txt`;
}

/** True when the report says nothing can be improved by retrying without a change. */
export function scanVerdictNeedsUserAction(verdict: ScanVerdict): boolean {
  return verdict.severity !== "success";
}
