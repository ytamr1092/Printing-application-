/** eSCL ("AirScan"/Mopria scan): scanning over plain HTTP + XML. */
export type EsclSettings = {
  dpi: number;
  color: "color" | "bw";
  source: "glass" | "adf";
  duplex: boolean;
  format: "pdf" | "jpg" | "png";
};

export const ESCL_MIME: Record<EsclSettings["format"], string> = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  png: "image/png",
};

/**
 * Kyocera (and most AirScan devices) publish eSCL on 9095. Port 80 and 443 are
 * only probed as fallbacks, because an AirScan device that answers on 80 is rare.
 */
export const ESCL_DEFAULT_PORT = 9095;

/** Resolutions the app offers; used when the device does not list its own. */
export const ESCL_DPI_CHOICES = [75, 100, 150, 200, 300, 400, 600];

export function esclBaseUrl(ip: string, port = ESCL_DEFAULT_PORT, root = "eSCL"): string {
  return `http://${ip}${port === 80 ? "" : `:${port}`}/${root}`;
}

/** Local printer endpoints, most likely first; internet connectivity is not required. */
export function esclBaseUrls(ip: string): string[] {
  return [`http://${ip}:${ESCL_DEFAULT_PORT}/eSCL`, `http://${ip}/eSCL`, `https://${ip}/eSCL`];
}

export type EsclInputSourceKind = "platen" | "adf-simplex" | "adf-duplex";

/** One input source as advertised in /eSCL/ScannerCapabilities. */
export type EsclInputSource = {
  kind: EsclInputSourceKind;
  /** eSCL colour modes, e.g. RGB24 / Grayscale8 / BlackAndWhite1. */
  colorModes: string[];
  /** MIME types from pwg:DocumentFormat, e.g. image/jpeg. */
  documentFormats: string[];
  resolutions: number[];
  /** Hundredths of a millimetre, as eSCL reports them; null when not advertised. */
  maxWidth: number | null;
  maxHeight: number | null;
};

export type EsclCapabilities = {
  version: string | null;
  makeAndModel: string | null;
  sources: EsclInputSource[];
};

export type EsclScannerStatus = {
  state: string | null;
  reasons: string[];
};

/** What actually goes into a ScanJobs request, after the device's capabilities are applied. */
export type EsclTicket = {
  inputSource: "Platen" | "Feeder";
  duplex: boolean;
  colorMode: string;
  xResolution: number;
  yResolution: number;
  documentFormat: string;
};

/** Settings the device could not take exactly as asked; reported instead of failing silently. */
export type EsclAdjustment = "source" | "duplex" | "resolution" | "color-mode" | "format";

export type EsclResolvedSettings = {
  ticket: EsclTicket;
  adjustments: EsclAdjustment[];
};

// Device XML comes in several prefix styles (`scan:`, `pwg:`, or none at all),
// so every lookup ignores the prefix.
function elementBlocks(xml: string, name: string): string[] {
  const pattern = new RegExp(`<(?:[\\w.-]+:)?${name}\\b[^>]*>([\\s\\S]*?)</(?:[\\w.-]+:)?${name}>`, "gi");
  return Array.from(xml.matchAll(pattern)).map((match) => match[1]);
}

function elementTexts(xml: string, name: string): string[] {
  const pattern = new RegExp(`<(?:[\\w.-]+:)?${name}\\b[^>]*>([^<]*)</(?:[\\w.-]+:)?${name}>`, "gi");
  return Array.from(xml.matchAll(pattern)).map((match) => match[1].trim()).filter(Boolean);
}

function elementText(xml: string, name: string): string | null {
  return elementTexts(xml, name)[0] ?? null;
}

function readInputSource(block: string, kind: EsclInputSourceKind): EsclInputSource {
  const resolutions = elementTexts(block, "XResolution")
    .map(Number)
    .filter((value) => Number.isFinite(value) && value > 0);
  const maxWidth = Number(elementText(block, "MaxWidth") ?? "");
  const maxHeight = Number(elementText(block, "MaxHeight") ?? "");
  return {
    kind,
    colorModes: Array.from(new Set(elementTexts(block, "ColorMode"))),
    documentFormats: Array.from(new Set(elementTexts(block, "DocumentFormat"))),
    resolutions: Array.from(new Set(resolutions)).sort((left, right) => left - right),
    maxWidth: Number.isFinite(maxWidth) && maxWidth > 0 ? maxWidth : null,
    maxHeight: Number.isFinite(maxHeight) && maxHeight > 0 ? maxHeight : null,
  };
}

/** Reads make/model and the usable input sources from a ScannerCapabilities document. */
export function parseEsclCapabilities(xml: string): EsclCapabilities {
  const sources: EsclInputSource[] = [];
  const platen = elementBlocks(xml, "PlatenInputCaps");
  const adfSimplex = elementBlocks(xml, "AdfSimplexInputCaps");
  const adfDuplex = elementBlocks(xml, "AdfDuplexInputCaps");
  // A few devices put the capabilities straight under Platen / Adf.
  const platenFallback = elementBlocks(xml, "Platen");
  const adfFallback = elementBlocks(xml, "Adf");
  if (platen.length) sources.push(readInputSource(platen[0], "platen"));
  else if (platenFallback.length) sources.push(readInputSource(platenFallback[0], "platen"));
  if (adfSimplex.length) sources.push(readInputSource(adfSimplex[0], "adf-simplex"));
  else if (adfFallback.length) sources.push(readInputSource(adfFallback[0], "adf-simplex"));
  if (adfDuplex.length) sources.push(readInputSource(adfDuplex[0], "adf-duplex"));
  return {
    version: elementText(xml, "Version"),
    makeAndModel: elementText(xml, "MakeAndModel"),
    sources,
  };
}

/** Reads the scanner state and its reasons from a ScannerStatus document. */
export function parseEsclScannerStatus(xml: string): EsclScannerStatus {
  return {
    state: elementText(xml, "State"),
    reasons: elementTexts(xml, "StateReason").filter((reason) => reason.toLowerCase() !== "none"),
  };
}

/**
 * One line describing a ScannerStatus document, for the scan report: state, feeder state,
 * job states and image counts when the device publishes them. Observation only.
 */
export function summarizeEsclStatusXml(xml: string): string {
  const parts = [`state=${elementText(xml, "State") ?? "?"}`];
  const adf = elementText(xml, "AdfState");
  if (adf) parts.push(`adf=${adf}`);
  const reasons = elementTexts(xml, "StateReason").filter((reason) => reason.toLowerCase() !== "none");
  if (reasons.length) parts.push(`reasons=${reasons.join(",")}`);
  const jobs = elementTexts(xml, "JobState");
  if (jobs.length) parts.push(`jobs=${jobs.join(",")}`);
  const completed = elementText(xml, "ImagesCompleted");
  const toTransfer = elementText(xml, "ImagesToTransfer");
  if (completed !== null || toTransfer !== null) parts.push(`images=${completed ?? "?"} completed/${toTransfer ?? "?"} to transfer`);
  return parts.join(", ");
}

function nearestResolution(requested: number, supported: number[]): number {
  if (!supported.length) return requested;
  let best = supported[0];
  for (const value of supported) {
    const better = Math.abs(value - requested) - Math.abs(best - requested);
    if (better < 0 || (better === 0 && value < best)) best = value;
  }
  return best;
}

function pickColorMode(requested: EsclSettings["color"], supported: string[]): string {
  const wanted = requested === "bw" ? ["Grayscale8", "Grayscale16", "BlackAndWhite1"] : ["RGB24", "RGB48"];
  for (const mode of wanted) if (supported.includes(mode)) return mode;
  const loose = supported.find((mode) => requested === "bw"
    ? /gray|blackandwhite/i.test(mode)
    : /rgb|color/i.test(mode));
  if (loose) return loose;
  // A device that only lists modes it can actually do wins over the requested one.
  if (supported.length) return supported[0];
  return requested === "bw" ? "Grayscale8" : "RGB24";
}

function pickFormat(requested: EsclSettings["format"], supported: string[]): string {
  const mime = ESCL_MIME[requested];
  if (!supported.length || supported.includes(mime)) return mime;
  // JPEG is the one format every eSCL device must produce.
  if (supported.includes(ESCL_MIME.jpg)) return ESCL_MIME.jpg;
  if (supported.includes(ESCL_MIME.pdf)) return ESCL_MIME.pdf;
  return supported[0];
}

/**
 * Applies the device's advertised capabilities to the requested settings, so a
 * request never asks for a resolution, colour mode or format the scanner will reject.
 */
export function resolveEsclSettings(requested: EsclSettings, capabilities?: EsclCapabilities): EsclResolvedSettings {
  const adjustments: EsclAdjustment[] = [];
  const sources = capabilities?.sources ?? [];
  const platen = sources.find((source) => source.kind === "platen");
  const adf = sources.find((source) => source.kind === "adf-simplex") ?? sources.find((source) => source.kind === "adf-duplex");
  const adfDuplex = sources.find((source) => source.kind === "adf-duplex");
  const wantAdf = requested.source === "adf";
  const chosen = wantAdf ? adf ?? platen : platen ?? adf;
  if (wantAdf && !adf && platen) adjustments.push("source");
  if (!wantAdf && !platen && adf) adjustments.push("source");
  const duplex = wantAdf && Boolean(adfDuplex) && requested.duplex;
  if (requested.duplex && !duplex) adjustments.push("duplex");
  const supportedResolutions = chosen?.resolutions ?? [];
  const requestedDpi = ESCL_DPI_CHOICES.includes(requested.dpi)
    ? requested.dpi
    : nearestResolution(requested.dpi, ESCL_DPI_CHOICES);
  const xResolution = nearestResolution(requestedDpi, supportedResolutions);
  if (supportedResolutions.length && xResolution !== requested.dpi) adjustments.push("resolution");
  const colorMode = pickColorMode(requested.color, chosen?.colorModes ?? []);
  const wantedMode = requested.color === "bw" ? ["Grayscale8", "Grayscale16", "BlackAndWhite1"] : ["RGB24", "RGB48"];
  if (chosen?.colorModes.length && !wantedMode.includes(colorMode)) adjustments.push("color-mode");
  const documentFormat = pickFormat(requested.format, chosen?.documentFormats ?? []);
  if (documentFormat !== ESCL_MIME[requested.format]) adjustments.push("format");
  const useAdf = chosen ? chosen.kind !== "platen" : wantAdf;
  return {
    ticket: {
      inputSource: useAdf ? "Feeder" : "Platen",
      duplex,
      colorMode,
      xResolution,
      yResolution: xResolution,
      documentFormat,
    },
    adjustments: Array.from(new Set(adjustments)),
  };
}

/** The ScannerSettings document sent to POST /eSCL/ScanJobs. */
export function buildEsclScanSettings(ticket: EsclTicket): string {
  return (
    `<?xml version="1.0" encoding="UTF-8"?>` +
    `<scan:ScanSettings xmlns:scan="http://schemas.hp.com/imaging/escl/2011/05/03" xmlns:pwg="http://www.pwg.org/schemas/2010/12/sm">` +
    `<pwg:Version>2.0</pwg:Version>` +
    `<pwg:InputSource>${ticket.inputSource}</pwg:InputSource>` +
    `<pwg:DocumentFormat>${ticket.documentFormat}</pwg:DocumentFormat>` +
    `<scan:ColorMode>${ticket.colorMode}</scan:ColorMode>` +
    `<scan:XResolution>${ticket.xResolution}</scan:XResolution>` +
    `<scan:YResolution>${ticket.yResolution}</scan:YResolution>` +
    (ticket.duplex ? `<scan:Duplex>true</scan:Duplex>` : "") +
    `</scan:ScanSettings>`
  );
}

/** The job URL comes back in the Location header (absolute or relative). */
export function resolveEsclJobUrl(location: string | null | undefined, ip: string, base: string): string | null {
  if (!location) return null;
  const trimmed = location.trim().replace(/\/$/, "");
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith("/")) return `${esclOrigin(base, ip)}${trimmed}`;
  return `${base}/ScanJobs/${trimmed}`;
}

/**
 * Kyocera answers the job request on its plain-HTTP eSCL port but puts an https://host:9096 address in the
 * Location header, a certificate the app cannot validate. The same job path on the working base origin is
 * tried first; the address the device gave stays as the fallback.
 */
export function esclJobUrlCandidates(jobUrl: string, base: string): string[] {
  const job = /^(https?):\/\/([^/:]+)(?::\d+)?(\/.*)$/i.exec(jobUrl);
  const origin = /^(https?:\/\/([^/:]+)(?::\d+)?)/i.exec(base);
  if (!job || !origin || job[2].toLowerCase() !== origin[2].toLowerCase()) return [jobUrl];
  const rewritten = `${origin[1]}${job[3]}`;
  return rewritten === jobUrl ? [jobUrl] : [rewritten, jobUrl];
}

/** Scheme + host + port of the eSCL base URL, so relative Location headers keep the working port. */
function esclOrigin(base: string, ip: string): string {
  const match = /^(https?:\/\/[^/]+)/i.exec(base);
  return match ? match[1] : `http://${ip}`;
}

/** Extension for a scanned page, from the MIME type the device actually returned. */
export function esclPageExtension(mimeType: string): "pdf" | "jpg" | "png" {
  const normalized = mimeType.split(";")[0].trim().toLowerCase();
  if (normalized === ESCL_MIME.pdf) return "pdf";
  if (normalized === ESCL_MIME.png) return "png";
  return "jpg";
}
