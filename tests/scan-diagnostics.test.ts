import { describe, expect, it, vi } from "vitest";
import { copy } from "../shared/copy";
import { runEsclScan } from "../shared/escl-scanner";
import {
  MAX_HTTP_EVENTS,
  classifyScanAttempt,
  createScanTrace,
  formatScanReport,
  guessOutcomeFromMessage,
  scanErrorCode,
  scanReportFileName,
  tagScanError,
  traceFetch,
  type ScanAttemptInput,
  type ScanOutcomeCode,
} from "../shared/scan-diagnostics";

const capabilitiesXml = `<?xml version="1.0" encoding="UTF-8"?>
<scan:ScannerCapabilities xmlns:scan="http://schemas.hp.com/imaging/escl/2011/05/03" xmlns:pwg="http://www.pwg.org/schemas/2010/12/sm">
  <pwg:Version>2.6</pwg:Version>
  <pwg:MakeAndModel>Kyocera TASKalfa 306ci</pwg:MakeAndModel>
  <scan:Platen>
    <scan:PlatenInputCaps>
      <scan:MaxWidth>2551</scan:MaxWidth>
      <scan:MaxHeight>3508</scan:MaxHeight>
      <scan:SettingProfiles><scan:SettingProfile>
        <scan:ColorModes><scan:ColorMode>RGB24</scan:ColorMode><scan:ColorMode>Grayscale8</scan:ColorMode></scan:ColorModes>
        <scan:DocumentFormats><pwg:DocumentFormat>image/jpeg</pwg:DocumentFormat></scan:DocumentFormats>
        <scan:SupportedResolutions><scan:DiscreteResolutions>
          <scan:DiscreteResolution><scan:XResolution>300</scan:XResolution><scan:YResolution>300</scan:YResolution></scan:DiscreteResolution>
        </scan:DiscreteResolutions></scan:SupportedResolutions>
      </scan:SettingProfile></scan:SettingProfiles>
    </scan:PlatenInputCaps>
  </scan:Platen>
</scan:ScannerCapabilities>`;

const statusXml = `<scan:ScannerStatus xmlns:scan="http://schemas.hp.com/imaging/escl/2011/05/03" xmlns:pwg="http://www.pwg.org/schemas/2010/12/sm">
  <pwg:State>Idle</pwg:State>
</scan:ScannerStatus>`;

type FakeResponse = {
  ok: boolean;
  status: number;
  headers: Headers;
  text: () => Promise<string>;
  arrayBuffer: () => Promise<ArrayBuffer>;
};

function response(status: number, body: string | Uint8Array = "", headers: Record<string, string> = {}): FakeResponse {
  const bytes = typeof body === "string" ? new TextEncoder().encode(body) : body;
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(headers),
    text: async () => (typeof body === "string" ? body : new TextDecoder().decode(bytes)),
    arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer,
  };
}

const baseInput = (over: Partial<ScanAttemptInput> = {}): ScanAttemptInput => ({
  startedAt: Date.parse("2026-12-13T13:00:00Z"),
  durationMs: 4200,
  environment: {
    appVersion: "1.2.4",
    platform: "android",
    platformVersion: "34",
    deviceAddress: "192.168.1.102",
    deviceName: "Kyocera TASKalfa 306ci",
  },
  discovery: {
    method: "LAN sweep (IPP + eSCL) and WSD discovery",
    searched: true,
    found: 1,
    devices: ["192.168.1.102 eSCL"],
    selected: "http://192.168.1.102:9095/eSCL",
  },
  transport: "eSCL",
  probes: [{ url: "http://192.168.1.102:9095/eSCL/ScannerCapabilities", status: 200, ms: 120, answered: true }],
  http: [],
  pages: [],
  ...over,
});

describe("scan outcome classification", () => {
  const cases: { code: ScanOutcomeCode; stage: string; panel: string; severity: string }[] = [
    { code: "no-device", stage: "discovery", panel: "none", severity: "failure" },
    { code: "escl-unreachable", stage: "preflight", panel: "none", severity: "failure" },
    { code: "escl-capabilities-invalid", stage: "preflight", panel: "none", severity: "failure" },
    { code: "escl-job-refused", stage: "job-create", panel: "likely-required", severity: "failure" },
    { code: "escl-job-no-location", stage: "job-create", panel: "none", severity: "failure" },
    { code: "escl-page-timeout", stage: "page-transfer", panel: "none", severity: "failure" },
    { code: "escl-page-error", stage: "page-transfer", panel: "none", severity: "failure" },
    { code: "escl-no-pages", stage: "page-transfer", panel: "likely-required", severity: "failure" },
    { code: "escl-incomplete", stage: "page-transfer", panel: "none", severity: "failure" },
    { code: "wsd-no-service", stage: "preflight", panel: "none", severity: "failure" },
    { code: "wsd-refused", stage: "job-create", panel: "likely-required", severity: "failure" },
    { code: "wsd-failed", stage: "page-transfer", panel: "none", severity: "failure" },
    { code: "unknown-failure", stage: "preflight", panel: "none", severity: "failure" },
  ];

  for (const expected of cases) {
    it(`classifies ${expected.code} as a ${expected.severity} at ${expected.stage}`, () => {
      const error = tagScanError(new Error("something happened"), expected.code);
      const verdict = classifyScanAttempt(baseInput({ error: { name: error.name, message: error.message } }));
      const withCode = classifyScanAttempt(baseInput({ error }));
      expect(withCode.outcome).toBe(expected.code);
      expect(withCode.stage).toBe(expected.stage);
      expect(withCode.panelInteraction).toBe(expected.panel);
      expect(withCode.severity).toBe(expected.severity);
      // Without the code the message alone cannot place every case; it must still answer.
      expect(verdict.outcome).toBeTypeOf("string");
      expect(withCode.headline.ar.length).toBeGreaterThan(0);
      expect(withCode.nextStep.en.length).toBeGreaterThan(0);
    });
  }

  it("calls a scan that produced pages a success", () => {
    const verdict = classifyScanAttempt(baseInput({ pages: [{ index: 1, mimeType: "image/jpeg", bytes: 400_000 }] }));
    expect(verdict.outcome).toBe("saved");
    expect(verdict.severity).toBe("success");
    expect(verdict.stage).toBe("done");
  });

  it("names adjusted settings instead of hiding them", () => {
    const verdict = classifyScanAttempt(baseInput({
      pages: [{ index: 1, mimeType: "image/jpeg", bytes: 1000 }],
      adjustments: ["resolution", "format"],
    }));
    expect(verdict.outcome).toBe("saved-with-adjustments");
    expect(verdict.severity).toBe("success");
  });

  it("calls pages that arrived but could not be saved a partial success", () => {
    const verdict = classifyScanAttempt(baseInput({
      pages: [{ index: 1, mimeType: "image/jpeg", bytes: 1000 }],
      save: { attempted: true, ok: false, error: "Expected JPEG" },
    }));
    expect(verdict.outcome).toBe("save-failed");
    expect(verdict.severity).toBe("partial");
    expect(verdict.stage).toBe("save");
  });

  it("treats 'the printer scanned and nothing arrived' as a partial success, not a plain failure", () => {
    const error = tagScanError(new Error("The scanner accepted the job but returned no pages."), "escl-no-pages");
    const verdict = classifyScanAttempt(baseInput({
      error,
      observations: { paperPulled: true, panelChangedByItself: true },
    }));
    expect(verdict.outcome).toBe("escl-no-pages");
    expect(verdict.severity).toBe("partial");
    expect(verdict.panelInteraction).toBe("likely-required");
  });

  it("records that the panel was used when the person says they started the scan there", () => {
    const error = tagScanError(new Error("ServerErrorNotAcceptingJobs"), "wsd-refused");
    const verdict = classifyScanAttempt(baseInput({ error, transport: "WSD", observations: { startedFromPanel: true } }));
    expect(verdict.panelInteraction).toBe("used");
  });

  it("prefers the client's own code over the wording of the message", () => {
    const error = tagScanError(new Error("The scanner refused the eSCL job"), "escl-no-pages");
    expect(classifyScanAttempt(baseInput({ error })).outcome).toBe("escl-no-pages");
    expect(scanErrorCode(error)).toBe("escl-no-pages");
    expect(scanErrorCode(new Error("plain"))).toBeNull();
  });

  it("falls back to the message when an error arrives without a code", () => {
    expect(guessOutcomeFromMessage("The scanner refused the eSCL job: POST http://x answered HTTP 503")).toBe("escl-job-refused");
    expect(guessOutcomeFromMessage("No eSCL service answered at 192.168.1.102:9095/eSCL/ScannerCapabilities.")).toBe("escl-unreachable");
    expect(guessOutcomeFromMessage("The scanner accepted the job but returned no pages.")).toBe("escl-no-pages");
    expect(guessOutcomeFromMessage("something else entirely")).toBeNull();
    expect(classifyScanAttempt(baseInput({ error: new Error("something else entirely") })).outcome).toBe("unknown-failure");
  });
});

describe("scan trace", () => {
  it("records every exchange without touching the response body", async () => {
    const trace = createScanTrace(0);
    const fetchImpl = vi.fn(async () => response(201, "", { Location: "/eSCL/ScanJobs/7", "Content-Type": "text/xml" }));
    const traced = traceFetch(fetchImpl as unknown as typeof fetch, trace);
    const result = await traced("http://192.168.1.102:9095/eSCL/ScanJobs", {
      method: "post",
      headers: { "Content-Type": "text/xml" },
      body: "<scan:ScanSettings/>",
    });
    expect(result.status).toBe(201);
    expect(trace.http).toHaveLength(1);
    expect(trace.http[0]).toMatchObject({ method: "POST", status: 201, ok: true, requestBytes: 20 });
    expect(trace.http[0]?.requestHeaders?.["content-type"]).toBe("text/xml");
    expect(trace.http[0]?.responseHeaders?.location).toBe("/eSCL/ScanJobs/7");
  });

  it("records a request that never answered, then rethrows it", async () => {
    const trace = createScanTrace(0);
    const failure = Object.assign(new Error("Network request failed"), { name: "TypeError" });
    const traced = traceFetch((async () => { throw failure; }) as unknown as typeof fetch, trace);
    await expect(traced("http://192.168.1.102:9095/eSCL/ScannerCapabilities")).rejects.toThrow("Network request failed");
    expect(trace.http[0]).toMatchObject({ status: null, ok: false, error: "TypeError: Network request failed" });
  });

  it("keeps the report bounded when a device answers forever", async () => {
    const trace = createScanTrace(0);
    const traced = traceFetch((async () => response(503, "")) as unknown as typeof fetch, trace);
    for (let index = 0; index < MAX_HTTP_EVENTS + 5; index += 1) await traced("http://192.168.1.102:9095/eSCL/ScanJobs/1/NextDocument");
    expect(trace.http).toHaveLength(MAX_HTTP_EVENTS);
    expect(trace.httpDropped).toBe(5);
  });
});

describe("a real attempt fills the report", () => {
  const settings = { dpi: 300, color: "color" as const, source: "glass" as const, duplex: false, format: "jpg" as const };
  const base = "http://192.168.1.102:9095/eSCL";

  const deviceFetch = (options: { pageStatus?: number } = {}) => {
    let served = 0;
    return vi.fn(async (url: string, init: RequestInit = {}) => {
      const method = init.method ?? "GET";
      if (url.endsWith("/ScannerCapabilities")) return response(200, capabilitiesXml);
      if (url.endsWith("/ScannerStatus")) return response(200, statusXml);
      if (url === `${base}/ScanJobs` && method === "POST") {
        return response(201, "", { Location: `${base}/ScanJobs/urn:uuid:1` });
      }
      if (url.endsWith("/NextDocument")) {
        if (options.pageStatus) return response(options.pageStatus, "<e:Fault><e:FaultReason>Paper jam</e:FaultReason></e:Fault>");
        if (served === 0) {
          served += 1;
          return response(200, Uint8Array.from([255, 216, 1, 2, 3]), { "Content-Type": "image/jpeg" });
        }
        return response(404, "");
      }
      if (method === "DELETE") return response(200, "");
      throw new Error(`unexpected ${method} ${url}`);
    });
  };

  it("records the settings sent, the job, the pages and the DELETE on success", async () => {
    const trace = createScanTrace();
    const fetchImpl = deviceFetch();
    const result = await runEsclScan({ ip: "192.168.1.102", baseUrl: base, settings, trace, fetchImpl: fetchImpl as unknown as typeof fetch });
    expect(result.pages).toHaveLength(1);
    expect(trace.transport).toBe("eSCL");
    expect(trace.capabilities?.makeAndModel).toBe("Kyocera TASKalfa 306ci");
    expect(trace.capabilitiesXml).toContain("PlatenInputCaps");
    expect(trace.settingsXml).toContain("<pwg:InputSource>Platen</pwg:InputSource>");
    expect(trace.settingsXml).toContain("<scan:XResolution>300</scan:XResolution>");
    expect(trace.ticket?.documentFormat).toBe("image/jpeg");
    expect(trace.jobUrl).toBe(`${base}/ScanJobs/urn:uuid:1`);
    expect(trace.jobDelete).toBe("deleted");
    expect(trace.pages).toEqual([{ index: 1, mimeType: "image/jpeg", bytes: 5 }]);
    expect(trace.http.map((event) => event.method)).toEqual(["GET", "GET", "POST", "GET", "DELETE"]);

    const verdict = classifyScanAttempt(baseInput({ pages: trace.pages, http: trace.http, capabilities: trace.capabilities }));
    expect(verdict.outcome).toBe("saved");
  });

  it("records a refused job with its code, and the report says where it stopped", async () => {
    const trace = createScanTrace();
    const fetchImpl = vi.fn(async (url: string, init: RequestInit = {}) => {
      if (url.endsWith("/ScannerCapabilities")) return response(200, capabilitiesXml);
      if (url.endsWith("/ScannerStatus")) return response(200, statusXml);
      if (init.method === "POST") return response(503, "<e:Fault><e:FaultReason>Busy</e:FaultReason></e:Fault>");
      throw new Error("should not get here");
    });
    const error = await runEsclScan({ ip: "192.168.1.102", baseUrl: base, settings, trace, createRetryDelayMs: 0, fetchImpl: fetchImpl as unknown as typeof fetch })
      .catch((thrown: unknown) => thrown);
    expect(scanErrorCode(error)).toBe("escl-job-refused");
    expect(trace.jobDelete).toBe("not-created");
    expect(trace.http.some((event) => event.method === "POST" && event.status === 503)).toBe(true);
    expect(trace.notes.join(" ")).toContain("Busy");

    const verdict = classifyScanAttempt(baseInput({ error: error as Error, http: trace.http }));
    expect(verdict.outcome).toBe("escl-job-refused");
    expect(verdict.stage).toBe("job-create");
  });

  it("records a page error and still deletes the job", async () => {
    const trace = createScanTrace();
    const fetchImpl = deviceFetch({ pageStatus: 500 });
    const error = await runEsclScan({ ip: "192.168.1.102", baseUrl: base, settings, trace, fetchImpl: fetchImpl as unknown as typeof fetch })
      .catch((thrown: unknown) => thrown);
    expect(scanErrorCode(error)).toBe("escl-page-error");
    expect(trace.jobDelete).toBe("deleted");
    expect(trace.http.some((event) => event.method === "DELETE")).toBe(true);
  });
});

describe("scan report text", () => {
  const input = baseInput({
    pages: [{ index: 1, mimeType: "image/jpeg", bytes: 399_974 }],
    capabilities: { version: "2.6", makeAndModel: "Kyocera TASKalfa 306ci", sources: [{ kind: "platen", colorModes: ["RGB24"], documentFormats: ["image/jpeg"], resolutions: [300], maxWidth: 2551, maxHeight: 3508 }] },
    capabilitiesXml,
    settingsXml: "<scan:ScanSettings><pwg:InputSource>Platen</pwg:InputSource></scan:ScanSettings>",
    esclBaseUrl: "http://192.168.1.102:9095/eSCL",
    ticket: { inputSource: "Platen", duplex: false, colorMode: "RGB24", xResolution: 300, yResolution: 300, documentFormat: "image/jpeg" },
    http: [{ at: 12, method: "POST", url: "http://192.168.1.102:9095/eSCL/ScanJobs", status: 201, ms: 612, ok: true, requestBytes: 754, responseHeaders: { location: "http://192.168.1.102:9095/eSCL/ScanJobs/urn:uuid:1" } }],
    jobUrl: "http://192.168.1.102:9095/eSCL/ScanJobs/urn:uuid:1",
    jobDelete: "deleted",
    save: { attempted: true, ok: true, format: "pdf", files: 1 },
    observations: { paperPulled: true },
    sessionLog: ["12:00:00 [scan] eSCL start"],
  });

  it("carries every field a diagnosis needs", () => {
    const text = formatScanReport(input);
    for (const expected of [
      "Outcome: saved",
      "Stage: done",
      "Transport: eSCL",
      "Address: 192.168.1.102",
      "eSCL base URL: http://192.168.1.102:9095/eSCL",
      "Job cleanup: deleted",
      "Kyocera TASKalfa 306ci",
      "PlatenInputCaps",
      "<pwg:InputSource>Platen</pwg:InputSource>",
      "POST http://192.168.1.102:9095/eSCL/ScanJobs -> HTTP 201",
      "#1 image/jpeg 399974 bytes",
      "Result: ok",
      "Printer pulled paper: yes",
      "eSCL start",
    ]) {
      expect(text).toContain(expected);
    }
    expect(text).toContain("النتيجة");
    expect(text).toContain("تم المسح بنجاح");
  });

  it("keeps a failure readable in both languages and names the next step", () => {
    const error = tagScanError(new Error("The scanner refused the eSCL job"), "escl-job-refused");
    const text = formatScanReport(baseInput({ error }));
    expect(text).toContain("Outcome: escl-job-refused");
    expect(text).toContain("Stage: job-create");
    expect(text).toContain("الطابعة رفضت إنشاء مهمة المسح");
    expect(text).toContain("Next step:");
    expect(text).toContain("Error: The scanner refused the eSCL job");
  });

  it("marks an unanswered endpoint as such instead of pretending it answered", () => {
    const text = formatScanReport(baseInput({
      probes: [{ url: "http://192.168.1.102/eSCL/ScannerCapabilities", status: null, ms: 2500, answered: false, note: "AbortError" }],
    }));
    expect(text).toContain("http://192.168.1.102/eSCL/ScannerCapabilities -> no answer in 2500ms AbortError");
  });

  it("names the file after the outcome so a shared report explains itself", () => {
    const name = scanReportFileName(classifyScanAttempt(input), new Date(Date.parse("2026-12-13T13:04:05Z")));
    expect(name).toBe("PrintPilot-scan-2026-12-13T13-04-05-saved.txt");
  });
});

describe("bilingual copy for the report card", () => {
  it("has the same keys in Arabic and English", () => {
    const ar = Object.keys(copy.ar).sort();
    const en = Object.keys(copy.en).sort();
    expect(ar).toEqual(en);
  });

  it("carries the report labels in both languages", () => {
    for (const key of ["scanReportTitle", "scanReportCopy", "scanReportShare", "scanReportHelp", "scanReportQPaperPulled"] as const) {
      expect(copy.ar[key].length).toBeGreaterThan(0);
      expect(copy.en[key].length).toBeGreaterThan(0);
    }
    expect(copy.ar.scanReportTitle).not.toBe(copy.en.scanReportTitle);
  });
});
