import { describe, expect, it, vi } from "vitest";
import { createScanTrace } from "../shared/scan-diagnostics";
import {
  buildEsclScanSettings,
  esclBaseUrl,
  esclBaseUrls,
  esclJobUrlCandidates,
  parseEsclCapabilities,
  parseEsclScannerStatus,
  summarizeEsclStatusXml,
  resolveEsclJobUrl,
  resolveEsclSettings,
} from "../shared/escl";
import {
  describeEsclStatus,
  findEsclBase,
  preflightEscl,
  runEsclScan,
} from "../shared/escl-scanner";

const capabilitiesXml = `<?xml version="1.0" encoding="UTF-8"?>
<scan:ScannerCapabilities xmlns:scan="http://schemas.hp.com/imaging/escl/2011/05/03" xmlns:pwg="http://www.pwg.org/schemas/2010/12/sm">
  <pwg:Version>2.6</pwg:Version>
  <pwg:MakeAndModel>Kyocera TASKalfa 306ci</pwg:MakeAndModel>
  <scan:Platen>
    <scan:PlatenInputCaps>
      <scan:MaxWidth>2550</scan:MaxWidth>
      <scan:MaxHeight>4200</scan:MaxHeight>
      <scan:SettingProfiles>
        <scan:SettingProfile>
          <scan:ColorModes>
            <scan:ColorMode>RGB24</scan:ColorMode>
            <scan:ColorMode>Grayscale8</scan:ColorMode>
          </scan:ColorModes>
          <scan:DocumentFormats>
            <pwg:DocumentFormat>image/jpeg</pwg:DocumentFormat>
          </scan:DocumentFormats>
          <scan:SupportedResolutions>
            <scan:DiscreteResolutions>
              <scan:DiscreteResolution><scan:XResolution>200</scan:XResolution><scan:YResolution>200</scan:YResolution></scan:DiscreteResolution>
              <scan:DiscreteResolution><scan:XResolution>300</scan:XResolution><scan:YResolution>300</scan:YResolution></scan:DiscreteResolution>
            </scan:DiscreteResolutions>
          </scan:SupportedResolutions>
        </scan:SettingProfile>
      </scan:SettingProfiles>
    </scan:PlatenInputCaps>
  </scan:Platen>
  <scan:Adf>
    <scan:AdfSimplexInputCaps>
      <scan:ColorModes><scan:ColorMode>RGB24</scan:ColorMode><scan:ColorMode>Grayscale8</scan:ColorMode></scan:ColorModes>
      <scan:DocumentFormats><pwg:DocumentFormat>image/jpeg</pwg:DocumentFormat></scan:DocumentFormats>
      <scan:SupportedResolutions>
        <scan:DiscreteResolutions>
          <scan:DiscreteResolution><scan:XResolution>200</scan:XResolution><scan:YResolution>200</scan:YResolution></scan:DiscreteResolution>
          <scan:DiscreteResolution><scan:XResolution>300</scan:XResolution><scan:YResolution>300</scan:YResolution></scan:DiscreteResolution>
        </scan:DiscreteResolutions>
      </scan:SupportedResolutions>
    </scan:AdfSimplexInputCaps>
    <scan:AdfDuplexInputCaps>
      <scan:ColorModes><scan:ColorMode>RGB24</scan:ColorMode></scan:ColorModes>
      <scan:DocumentFormats><pwg:DocumentFormat>image/jpeg</pwg:DocumentFormat></scan:DocumentFormats>
      <scan:SupportedResolutions>
        <scan:DiscreteResolutions>
          <scan:DiscreteResolution><scan:XResolution>300</scan:XResolution><scan:YResolution>300</scan:YResolution></scan:DiscreteResolution>
        </scan:DiscreteResolutions>
      </scan:SupportedResolutions>
    </scan:AdfDuplexInputCaps>
  </scan:Adf>
</scan:ScannerCapabilities>`;

const statusXml = `<scan:ScannerStatus xmlns:scan="http://schemas.hp.com/imaging/escl/2011/05/03" xmlns:pwg="http://www.pwg.org/schemas/2010/12/sm">
  <pwg:Version>2.6</pwg:Version>
  <pwg:State>Idle</pwg:State>
  <pwg:StateReasons><pwg:StateReason>None</pwg:StateReason></pwg:StateReasons>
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

describe("eSCL endpoints", () => {
  it("uses the port eSCL is registered on and keeps 80/443 as fallbacks", () => {
    expect(esclBaseUrl("192.168.1.102")).toBe("http://192.168.1.102:9095/eSCL");
    expect(esclBaseUrl("192.168.1.102", 80)).toBe("http://192.168.1.102/eSCL");
    expect(esclBaseUrls("192.168.1.102")).toEqual([
      "http://192.168.1.102:9095/eSCL",
      "http://192.168.1.102/eSCL",
      "https://192.168.1.102/eSCL",
    ]);
  });

  it("resolves an absolute, a root-relative, and a bare Location header", () => {
    expect(resolveEsclJobUrl("http://192.168.1.102:9095/eSCL/ScanJobs/1234", "192.168.1.102", "http://192.168.1.102:9095/eSCL"))
      .toBe("http://192.168.1.102:9095/eSCL/ScanJobs/1234");
    expect(resolveEsclJobUrl("/eSCL/ScanJobs/1234", "192.168.1.102", "http://192.168.1.102:9095/eSCL"))
      .toBe("http://192.168.1.102:9095/eSCL/ScanJobs/1234");
    expect(resolveEsclJobUrl("1234", "192.168.1.102", "http://192.168.1.102:9095/eSCL"))
      .toBe("http://192.168.1.102:9095/eSCL/ScanJobs/1234");
    expect(resolveEsclJobUrl(null, "192.168.1.102", "http://192.168.1.102:9095/eSCL")).toBeNull();
  });
});

describe("eSCL capabilities", () => {
  it("reads make, model and every usable input source", () => {
    const capabilities = parseEsclCapabilities(capabilitiesXml);
    expect(capabilities.makeAndModel).toBe("Kyocera TASKalfa 306ci");
    expect(capabilities.version).toBe("2.6");
    expect(capabilities.sources.map((source) => source.kind)).toEqual(["platen", "adf-simplex", "adf-duplex"]);
    expect(capabilities.sources[0]).toMatchObject({
      colorModes: ["RGB24", "Grayscale8"],
      documentFormats: ["image/jpeg"],
      resolutions: [200, 300],
      maxWidth: 2550,
      maxHeight: 4200,
    });
  });

  it("reads the scanner state without inventing reasons", () => {
    expect(parseEsclScannerStatus(statusXml)).toEqual({ state: "Idle", reasons: [] });
    expect(parseEsclScannerStatus("<scan:ScannerStatus><pwg:State>Stopped</pwg:State><pwg:StateReasons><pwg:StateReason>None</pwg:StateReason><pwg:StateReason>CoverOpen</pwg:StateReason></pwg:StateReasons></scan:ScannerStatus>"))
      .toEqual({ state: "Stopped", reasons: ["CoverOpen"] });
    expect(describeEsclStatus(null)).toBe("scanner status unavailable");
    expect(describeEsclStatus({ state: "Stopped", reasons: ["CoverOpen"] })).toBe("state=Stopped, reasons=CoverOpen");
  });

  it("adjusts settings the device cannot take instead of asking for them anyway", () => {
    const capabilities = parseEsclCapabilities(capabilitiesXml);
    const { ticket, adjustments } = resolveEsclSettings(
      { dpi: 600, color: "color", source: "adf", duplex: true, format: "png" },
      capabilities,
    );
    expect(ticket).toEqual({
      inputSource: "Feeder",
      duplex: true,
      colorMode: "RGB24",
      xResolution: 300,
      yResolution: 300,
      documentFormat: "image/jpeg",
    });
    expect(adjustments).toContain("resolution");
    expect(adjustments).toContain("format");
    expect(adjustments).not.toContain("source");
    expect(adjustments).not.toContain("duplex");
  });

  it("summarises a ScannerStatus document for the report", () => {
    expect(summarizeEsclStatusXml(statusXml)).toBe("state=Idle");
    const busy = `<scan:ScannerStatus xmlns:scan="s" xmlns:pwg="p"><pwg:State>Processing</pwg:State><scan:AdfState>ScannerAdfEmpty</scan:AdfState>
      <scan:Jobs><scan:JobInfo><pwg:JobState>Processing</pwg:JobState><pwg:ImagesCompleted>2</pwg:ImagesCompleted><pwg:ImagesToTransfer>0</pwg:ImagesToTransfer></scan:JobInfo></scan:Jobs></scan:ScannerStatus>`;
    expect(summarizeEsclStatusXml(busy)).toBe("state=Processing, adf=ScannerAdfEmpty, jobs=Processing, images=2 completed/0 to transfer");
  });

  it("reports a duplex request the feeder cannot do, and a glass request on a feeder-only device", () => {
    const platenOnly = parseEsclCapabilities(`<scan:ScannerCapabilities xmlns:scan="s" xmlns:pwg="p">
      <scan:Platen><scan:PlatenInputCaps>
        <scan:ColorModes><scan:ColorMode>Grayscale8</scan:ColorMode></scan:ColorModes>
        <scan:DocumentFormats><pwg:DocumentFormat>image/jpeg</pwg:DocumentFormat></scan:DocumentFormats>
      </scan:PlatenInputCaps></scan:Platen>
    </scan:ScannerCapabilities>`);
    const resolved = resolveEsclSettings({ dpi: 300, color: "color", source: "adf", duplex: true, format: "jpg" }, platenOnly);
    expect(resolved.ticket.inputSource).toBe("Platen");
    expect(resolved.ticket.duplex).toBe(false);
    expect(resolved.ticket.colorMode).toBe("Grayscale8");
    expect(resolved.adjustments).toEqual(expect.arrayContaining(["source", "duplex", "color-mode"]));
  });

  it("builds a ScanSettings body with the format in the PWG namespace", () => {
    const body = buildEsclScanSettings({
      inputSource: "Feeder",
      duplex: true,
      colorMode: "Grayscale8",
      xResolution: 300,
      yResolution: 300,
      documentFormat: "image/jpeg",
    });
    expect(body).toContain("<pwg:DocumentFormat>image/jpeg</pwg:DocumentFormat>");
    expect(body).toContain("<pwg:InputSource>Feeder</pwg:InputSource>");
    expect(body).toContain("<scan:ColorMode>Grayscale8</scan:ColorMode>");
    expect(body).toContain("<scan:XResolution>300</scan:XResolution>");
    expect(body).toContain("<scan:Duplex>true</scan:Duplex>");
    expect(buildEsclScanSettings({
      inputSource: "Platen",
      duplex: false,
      colorMode: "RGB24",
      xResolution: 200,
      yResolution: 200,
      documentFormat: "image/jpeg",
    })).not.toContain("Duplex");
  });
});

describe("eSCL scan job", () => {
  const base = "http://192.168.1.102:9095/eSCL";

  const jobFetch = (options: { pages?: Uint8Array[]; createStatus?: number; location?: string | null; pageStatus?: number } = {}) => {
    const pages = options.pages ?? [Uint8Array.from([255, 216, 1]), Uint8Array.from([255, 216, 2])];
    let served = 0;
    const calls: { url: string; method: string }[] = [];
    const fetchImpl = vi.fn(async (url: string, init: RequestInit = {}) => {
      const method = init.method ?? "GET";
      calls.push({ url, method });
      if (url.endsWith("/ScannerCapabilities")) return response(200, capabilitiesXml);
      if (url.endsWith("/ScannerStatus")) return response(200, statusXml);
      if (url === `${base}/ScanJobs` && method === "POST") {
        const status = options.createStatus ?? 201;
        const location = options.location === undefined ? `${base}/ScanJobs/1234` : options.location;
        return response(status, status === 201 ? "" : "<e:Fault><e:FaultReason>Busy</e:FaultReason></e:Fault>", location ? { Location: location } : {});
      }
      if (url.endsWith("/NextDocument")) {
        if (options.pageStatus && options.pageStatus !== 200) return response(options.pageStatus, "boom");
        if (served < pages.length) return response(200, pages[served++], { "Content-Type": "image/jpeg" });
        return response(404, "");
      }
      if (method === "DELETE") return response(200, "");
      throw new Error(`unexpected request ${method} ${url}`);
    });
    return { fetchImpl, calls };
  };

  it("collects pages until the device answers 404 and deletes the job", async () => {
    const { fetchImpl, calls } = jobFetch();
    const statuses: string[] = [];
    const result = await runEsclScan({
      ip: "192.168.1.102",
      baseUrl: base,
      settings: { dpi: 300, color: "color", source: "adf", duplex: false, format: "jpg" },
      onStatus: (update) => statuses.push(update.state),
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    expect(result.pages).toHaveLength(2);
    expect(result.pages[0].mimeType).toBe("image/jpeg");
    expect(result.pages[0].name).toBe("page-01.jpg");
    expect(Array.from(result.pages[1].bytes)).toEqual([255, 216, 2]);
    expect(result.ticket).toMatchObject({ inputSource: "Feeder", xResolution: 300, colorMode: "RGB24" });
    expect(calls.filter((call) => call.method === "DELETE")).toEqual([{ url: `${base}/ScanJobs/1234`, method: "DELETE" }]);
    expect(statuses).toEqual(["connecting", "in-progress", "in-progress", "completed"]);
  });

  it("reports the number of pages received after each page", async () => {
    const { fetchImpl } = jobFetch();
    const received: (number | undefined)[] = [];
    await runEsclScan({
      ip: "192.168.1.102",
      baseUrl: base,
      settings: { dpi: 300, color: "color", source: "adf", duplex: false, format: "jpg" },
      onStatus: (update) => {
        if (update.state === "in-progress") received.push(update.pagesReceived);
      },
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(received).toEqual([1, 2]);
  });

  it("deletes the job on the error path too, so the next scan is not blocked", async () => {
    const { fetchImpl, calls } = jobFetch({ pageStatus: 500 });
    await expect(runEsclScan({
      ip: "192.168.1.102",
      baseUrl: base,
      settings: { dpi: 300, color: "color", source: "glass", duplex: false, format: "jpg" },
      fetchImpl: fetchImpl as unknown as typeof fetch,
    })).rejects.toThrow(/HTTP 500[\s\S]*state=Idle/);
    expect(calls.filter((call) => call.method === "DELETE")).toHaveLength(1);
  });

  it("reports a refused job with the device's own status", async () => {
    const { fetchImpl, calls } = jobFetch({ createStatus: 503 });
    await expect(runEsclScan({
      ip: "192.168.1.102",
      baseUrl: base,
      createRetryDelayMs: 0,
      settings: { dpi: 300, color: "color", source: "glass", duplex: false, format: "jpg" },
      fetchImpl: fetchImpl as unknown as typeof fetch,
    })).rejects.toThrow(/refused the eSCL job[\s\S]*HTTP 503[\s\S]*Busy[\s\S]*state=Idle/);
    expect(calls.some((call) => call.method === "DELETE")).toBe(false);
  });

  it("asks again when the scanner is busy and succeeds once it is free", async () => {
    let posts = 0;
    const { fetchImpl: inner } = jobFetch();
    const fetchImpl = vi.fn(async (url: string, init: RequestInit = {}) => {
      if (url === `${base}/ScanJobs` && (init.method ?? "GET") === "POST" && ++posts < 3) {
        return response(503, "<e:Fault><e:FaultReason>Busy</e:FaultReason></e:Fault>");
      }
      return inner(url, init);
    });
    const result = await runEsclScan({
      ip: "192.168.1.102",
      baseUrl: base,
      createRetryDelayMs: 0,
      settings: { dpi: 300, color: "color", source: "glass", duplex: false, format: "jpg" },
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(posts).toBe(3);
    expect(result.pages.length).toBeGreaterThan(0);
  });

  it("does not retry a refusal that is not about being busy", async () => {
    const { fetchImpl, calls } = jobFetch({ createStatus: 500 });
    await expect(runEsclScan({
      ip: "192.168.1.102",
      baseUrl: base,
      createRetryDelayMs: 0,
      settings: { dpi: 300, color: "color", source: "glass", duplex: false, format: "jpg" },
      fetchImpl: fetchImpl as unknown as typeof fetch,
    })).rejects.toThrow(/HTTP 500/);
    expect(calls.filter((call) => call.method === "POST")).toHaveLength(1);
  });

  it("stops waiting and names the feeder when no page arrives for an ADF job", async () => {
    const { fetchImpl: inner, calls } = jobFetch();
    const fetchImpl = vi.fn(async (url: string, init: RequestInit = {}) =>
      url.endsWith("/NextDocument") ? response(503, "") : inner(url, init));
    await expect(runEsclScan({
      ip: "192.168.1.102",
      baseUrl: base,
      firstPageDeadlineMs: 50,
      settings: { dpi: 300, color: "color", source: "adf", duplex: false, format: "jpg" },
      fetchImpl: fetchImpl as unknown as typeof fetch,
    })).rejects.toThrow(/feeder may be empty/);
    expect(calls.filter((call) => call.method === "DELETE")).toHaveLength(1);
  });

  it("uses the plain-HTTP job address when the device gives an https one it cannot be reached on", async () => {
    const seen: string[] = [];
    const { fetchImpl: inner } = jobFetch({ location: "https://192.168.1.102:9096/eSCL/ScanJobs/1234" });
    const fetchImpl = vi.fn(async (url: string, init: RequestInit = {}) => {
      seen.push(`${init.method ?? "GET"} ${url}`);
      if (url.startsWith("https://")) throw new TypeError("Network request failed");
      if (url.includes("/ScanJobs/1234")) return inner(`${base}/ScanJobs/1234${url.endsWith("/NextDocument") ? "/NextDocument" : ""}`, init);
      return inner(url, init);
    });
    const result = await runEsclScan({
      ip: "192.168.1.102",
      baseUrl: base,
      settings: { dpi: 300, color: "color", source: "glass", duplex: false, format: "jpg" },
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(result.pages.length).toBeGreaterThan(0);
    expect(seen.some((call) => call.startsWith("GET https://"))).toBe(false);
    expect(seen).toContain(`DELETE ${base}/ScanJobs/1234`);
  });

  it("falls back to the address the device gave when the rewritten one does not connect", async () => {
    const original = "https://192.168.1.102:9096/eSCL/ScanJobs/1234";
    const { fetchImpl: inner } = jobFetch({ location: original });
    const fetchImpl = vi.fn(async (url: string, init: RequestInit = {}) => {
      if (url.startsWith(`${base}/ScanJobs/1234`)) throw new TypeError("Network request failed");
      if (url.startsWith(original)) return inner(`${base}/ScanJobs/1234${url.slice(original.length)}`, init);
      return inner(url, init);
    });
    const result = await runEsclScan({
      ip: "192.168.1.102",
      baseUrl: base,
      settings: { dpi: 300, color: "color", source: "glass", duplex: false, format: "jpg" },
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(result.pages.length).toBeGreaterThan(0);
  });

  const GIVEN = "https://192.168.1.102:9096/eSCL/ScanJobs/1234";
  const REWRITTEN = `${base}/ScanJobs/1234`;
  const glass = { dpi: 300, color: "color", source: "glass", duplex: false, format: "jpg" } as const;

  it("collects the page from the device's own address when the rewritten one answers 404", async () => {
    const { fetchImpl: inner } = jobFetch({ location: GIVEN });
    const calls: string[] = [];
    const fetchImpl = vi.fn(async (url: string, init: RequestInit = {}) => {
      calls.push(`${init.method ?? "GET"} ${url}`);
      if (url.startsWith(REWRITTEN)) return response(404, "");
      if (url.startsWith(GIVEN)) return inner(`${REWRITTEN}${url.slice(GIVEN.length)}`, init);
      return inner(url, init);
    });
    const result = await runEsclScan({ ip: "192.168.1.102", baseUrl: base, settings: glass, fetchImpl: fetchImpl as unknown as typeof fetch });
    expect(result.pages).toHaveLength(1);
    expect(calls).toContain(`DELETE ${GIVEN}`);
  });

  it("treats a 404 on the first address plus an unreachable second as no pages, not as a timeout", async () => {
    const { fetchImpl: inner } = jobFetch({ location: GIVEN });
    const fetchImpl = vi.fn(async (url: string, init: RequestInit = {}) => {
      if (url.startsWith(REWRITTEN) && url.endsWith("/NextDocument")) return response(404, "");
      if (url.startsWith("https://")) throw new TypeError("Network request failed");
      return inner(url, init);
    });
    await expect(runEsclScan({ ip: "192.168.1.102", baseUrl: base, settings: glass, fetchImpl: fetchImpl as unknown as typeof fetch }))
      .rejects.toThrow(/returned no pages/);
  });

  it("retries a failing DELETE on the other address, reports it and does not throw", async () => {
    const { fetchImpl: inner } = jobFetch({ location: GIVEN });
    const deletes: string[] = [];
    const trace = createScanTrace();
    const fetchImpl = vi.fn(async (url: string, init: RequestInit = {}) => {
      if (init.method === "DELETE") {
        deletes.push(url);
        if (url.startsWith("http://")) throw new TypeError("Network request failed");
        return response(200, "");
      }
      if (url.startsWith(GIVEN)) throw new TypeError("Network request failed");
      return inner(url, init);
    });
    const result = await runEsclScan({ ip: "192.168.1.102", baseUrl: base, settings: glass, trace, fetchImpl: fetchImpl as unknown as typeof fetch });
    expect(result.pages).toHaveLength(1);
    expect(deletes).toEqual([REWRITTEN, REWRITTEN, GIVEN]);
    expect(trace.jobDelete).toBe("deleted");
    expect(trace.notes.join(" ")).toContain("job cleanup deleted");
  });

  it("returns the pages without waiting for a DELETE the printer never answers", async () => {
    const { fetchImpl: inner } = jobFetch({ location: GIVEN });
    const trace = createScanTrace();
    const fetchImpl = vi.fn(async (url: string, init: RequestInit = {}) => {
      if (init.method === "DELETE") return new Promise<Response>(() => {});
      return inner(url, init);
    });
    const startedAt = Date.now();
    const result = await runEsclScan({
      ip: "192.168.1.102", baseUrl: base, settings: glass, trace, cleanupWaitMs: 30, fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(Date.now() - startedAt).toBeLessThan(2000);
    expect(result.pages).toHaveLength(1);
    expect(trace.notes.join(" ")).toContain("job cleanup still running in the background");
  });

  it("says on the failure whether the job was closed, and lists every address tried", async () => {
    const { fetchImpl: inner } = jobFetch({ location: GIVEN });
    const fetchImpl = vi.fn(async (url: string, init: RequestInit = {}) => {
      if (url.endsWith("/NextDocument")) throw new TypeError("Network request failed");
      if (init.method === "DELETE") throw new TypeError("Network request failed");
      return inner(url, init);
    });
    const error = (await runEsclScan({
      ip: "192.168.1.102", baseUrl: base, settings: glass, fetchImpl: fetchImpl as unknown as typeof fetch,
    }).catch((thrown: unknown) => thrown)) as Error;
    expect(error.message).toContain(`Tried: ${REWRITTEN}/NextDocument -> no response`);
    expect(error.message).toContain(`${GIVEN}/NextDocument -> no response`);
    expect(error.message).toContain("could not be closed");
  });

  it("includes both addresses in a page HTTP error message", async () => {
    const { fetchImpl: inner } = jobFetch({ location: GIVEN });
    const fetchImpl = vi.fn(async (url: string, init: RequestInit = {}) => {
      if (url.startsWith(REWRITTEN) && url.endsWith("/NextDocument")) return response(404, "");
      if (url.startsWith(GIVEN) && url.endsWith("/NextDocument")) return response(500, "boom");
      return inner(url, init);
    });
    const error = (await runEsclScan({
      ip: "192.168.1.102", baseUrl: base, settings: glass, fetchImpl: fetchImpl as unknown as typeof fetch,
    }).catch((thrown: unknown) => thrown)) as Error;
    expect(error.message).toContain(`${REWRITTEN}/NextDocument -> HTTP 404`);
    expect(error.message).toContain(`${GIVEN}/NextDocument -> HTTP 500`);
  });

  it("refuses a job response without a Location header instead of guessing the job URL", async () => {
    const { fetchImpl, calls } = jobFetch({ location: null });
    await expect(runEsclScan({
      ip: "192.168.1.102",
      baseUrl: base,
      settings: { dpi: 300, color: "color", source: "glass", duplex: false, format: "jpg" },
      fetchImpl: fetchImpl as unknown as typeof fetch,
    })).rejects.toThrow(/no Location header/);
    expect(calls.some((call) => call.method === "DELETE")).toBe(false);
  });

  it("fails a job that returns no pages instead of saving an empty scan", async () => {
    const { fetchImpl } = jobFetch({ pages: [] });
    await expect(runEsclScan({
      ip: "192.168.1.102",
      baseUrl: base,
      settings: { dpi: 300, color: "color", source: "glass", duplex: false, format: "jpg" },
      fetchImpl: fetchImpl as unknown as typeof fetch,
    })).rejects.toThrow(/returned no pages/);
  });

  it("pre-flights capabilities before creating a job", async () => {
    const fetchImpl = vi.fn(async () => response(404, "not found"));
    await expect(runEsclScan({
      ip: "192.168.1.102",
      baseUrl: base,
      settings: { dpi: 300, color: "color", source: "glass", duplex: false, format: "jpg" },
      fetchImpl: fetchImpl as unknown as typeof fetch,
    })).rejects.toThrow(/ScannerCapabilities answered HTTP 404[\s\S]*Command Center RX/);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("explains that no eSCL service answered on 9095", async () => {
    const fetchImpl = vi.fn(async () => { throw new Error("ECONNREFUSED"); });
    await expect(preflightEscl({ ip: "192.168.1.102", fetchImpl: fetchImpl as unknown as typeof fetch }))
      .rejects.toThrow(/192.168.1.102:9095\/eSCL\/ScannerCapabilities[\s\S]*eSCL is on/);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it("finds the base URL on 9095 before trying the fallback ports", async () => {
    const tried: string[] = [];
    const fetchImpl = vi.fn(async (url: string) => {
      tried.push(url);
      return url.startsWith("http://192.168.1.102:9095/") ? response(200, capabilitiesXml) : response(404, "");
    });
    await expect(findEsclBase("192.168.1.102", 500, fetchImpl as unknown as typeof fetch)).resolves.toBe(base);
    expect(tried).toEqual([`${base}/ScannerCapabilities`]);
  });
});

describe("esclJobUrlCandidates", () => {
  const base = "http://192.168.1.102:9095/eSCL";
  it("prefers the base origin for the same host and keeps the device's address as fallback", () => {
    expect(esclJobUrlCandidates("https://192.168.1.102:9096/eSCL/ScanJobs/7", base)).toEqual([
      "http://192.168.1.102:9095/eSCL/ScanJobs/7",
      "https://192.168.1.102:9096/eSCL/ScanJobs/7",
    ]);
  });
  it("leaves an address on another host or already on the base origin alone", () => {
    expect(esclJobUrlCandidates("https://10.0.0.9:9096/eSCL/ScanJobs/7", base)).toEqual(["https://10.0.0.9:9096/eSCL/ScanJobs/7"]);
    expect(esclJobUrlCandidates(`${base}/ScanJobs/7`, base)).toEqual([`${base}/ScanJobs/7`]);
  });
});
