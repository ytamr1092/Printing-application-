/** Explicit eSCL scan (pull model) used when the user chooses it; never a hidden fallback from WSD. */
import { buildEsclScanSettings, type EsclSettings } from "./escl";
import { fetchWithTimeout } from "./network-devices";

/** Kyocera serves eSCL on 9095; other makes use 80. */
export const ESCL_PORTS = [9095, 80] as const;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function findEsclRoot(ip: string): Promise<string> {
  for (const port of ESCL_PORTS) {
    const root = `http://${ip}${port === 80 ? "" : `:${port}`}/eSCL`;
    try {
      const response = await fetchWithTimeout(`${root}/ScannerCapabilities`, {}, 3000);
      if (response.ok) return root;
    } catch {
      // try next port
    }
  }
  throw new Error(`eSCL is not reachable on ${ip} (tried ports ${ESCL_PORTS.join(", ")}).`);
}

function jobUrl(location: string | null, ip: string, root: string): string {
  if (!location) throw new Error("The scanner accepted the job but sent no job address.");
  const loc = location.trim().replace(/\/$/, "");
  if (/^https?:\/\//i.test(loc)) return loc;
  const origin = /^(http:\/\/[^/]+)/.exec(root)?.[1] ?? `http://${ip}`;
  return loc.startsWith("/") ? `${origin}${loc}` : `${root}/ScanJobs/${loc}`;
}

export async function runEsclNetworkScan(
  ip: string,
  settings: EsclSettings,
  onProgress?: (pages: number) => void,
): Promise<Uint8Array[]> {
  const root = await findEsclRoot(ip);
  let created: Response | null = null;
  for (let attempt = 0; attempt < 4; attempt++) {
    created = await fetchWithTimeout(
      `${root}/ScanJobs`,
      { method: "POST", headers: { "Content-Type": "text/xml" }, body: buildEsclScanSettings(settings) },
      15000,
    );
    if (created.status !== 503) break;
    await sleep(3000);
  }
  if (!created || created.status < 200 || created.status >= 300) {
    throw new Error(`eSCL scan was refused (HTTP ${created?.status ?? "none"}). Check the printer screen and try again.`);
  }
  const job = jobUrl(created.headers.get("Location"), ip, root);
  const pages: Uint8Array[] = [];
  try {
    for (let busy = 0; busy < 40; ) {
      const response = await fetchWithTimeout(`${job}/NextDocument`, {}, 60000);
      if (response.status === 404 || response.status === 410) break;
      if (response.status === 503) {
        busy++;
        await sleep(1500);
        continue;
      }
      if (!response.ok) throw new Error(`eSCL page download failed (HTTP ${response.status}).`);
      busy = 0;
      pages.push(new Uint8Array(await response.arrayBuffer()));
      onProgress?.(pages.length);
      if (settings.source === "glass") break;
    }
  } finally {
    await fetchWithTimeout(job, { method: "DELETE" }, 4000).catch(() => undefined);
  }
  if (!pages.length) throw new Error("The scanner finished without returning a page. Check that paper is loaded.");
  return pages;
}
