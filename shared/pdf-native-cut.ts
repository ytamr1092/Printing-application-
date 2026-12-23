import type { MediaToolsBridge } from "./media-tools";
import type { PageRange } from "./pdf-cut";

/**
 * Split / keep pages of a very large PDF with the native engine, which streams the file instead of
 * loading it into JavaScript memory. Each result is moved from the engine's cache next to the other outputs.
 */
export async function buildNativeCuts(options: {
  bridge: Pick<MediaToolsBridge, "extractPdfPages">;
  uri: string;
  mode: "keep" | "split";
  ranges: PageRange[];
  folder: string;
  stamp: number;
  /** Moves the engine's temporary file to its final location. */
  move: (from: string, to: string) => Promise<void>;
  onEach?: () => void;
}): Promise<string[]> {
  const { bridge, uri, mode, ranges, folder, stamp, move } = options;
  if (!bridge.extractPdfPages) throw new Error("NATIVE_UNAVAILABLE");
  const jobs =
    mode === "keep"
      ? [{ ranges, name: `PrintPilot-Selected-${stamp}.pdf` }]
      : ranges.map((range, index) => ({ ranges: [range], name: `PrintPilot-Part${index + 1}-p${range.from}-${range.to}-${stamp}.pdf` }));
  const outputs: string[] = [];
  for (const job of jobs) {
    const temporary = await bridge.extractPdfPages(uri, job.ranges.map((range) => [range.from, range.to]));
    const target = `${folder}${job.name}`;
    await move(temporary, target);
    outputs.push(target);
    options.onEach?.();
  }
  return outputs;
}
