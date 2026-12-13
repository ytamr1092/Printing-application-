import { afterEach, describe, expect, it, vi } from "vitest";
import { runEsclNetworkScan } from "../shared/escl-scan";

const settings = { dpi: 300, color: "color", source: "adf", duplex: false, format: "jpg" } as const;

afterEach(() => vi.unstubAllGlobals());

describe("runEsclNetworkScan", () => {
  it("uses port 9095, downloads pages until 404 and deletes the job", async () => {
    const calls: string[] = [];
    let docs = 0;
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      calls.push(`${init?.method ?? "GET"} ${url}`);
      if (url.endsWith("/ScannerCapabilities")) return new Response("<x/>", { status: 200 });
      if (url.endsWith("/ScanJobs")) return new Response("", { status: 201, headers: { Location: "/eSCL/ScanJobs/7" } });
      if (url.endsWith("/NextDocument")) {
        return docs++ < 2 ? new Response(new Uint8Array([1, 2, 3]), { status: 200 }) : new Response("", { status: 404 });
      }
      return new Response("", { status: 200 });
    });
    const pages = await runEsclNetworkScan("192.168.1.102", settings);
    expect(pages).toHaveLength(2);
    expect(calls[0]).toBe("GET http://192.168.1.102:9095/eSCL/ScannerCapabilities");
    expect(calls).toContain("DELETE http://192.168.1.102:9095/eSCL/ScanJobs/7");
  });

  it("reports a clear error when eSCL is unreachable", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new Error("down");
    });
    await expect(runEsclNetworkScan("192.168.1.102", settings)).rejects.toThrow(/eSCL is not reachable/);
  });
});
