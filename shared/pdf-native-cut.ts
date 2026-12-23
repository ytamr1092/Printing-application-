import type { MediaToolsBridge } from "./media-tools";
import type { PageRange } from "./pdf-cut";
import { CutCancelled } from "./pdf-cut-errors";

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
  /** Called with the number of finished files and the total, so a progress bar can follow the work. */
  onProgress?: (done: number, total: number) => void;
  /** Checked before every file; a true answer stops the cut. */
  isCancelled?: () => boolean;
  /** Deletes the files already written when the cut is cancelled. */
  remove?: (uri: string) => Promise<void>;
}): Promise<string[]> {
  const { bridge, uri, mode, ranges, folder, stamp, move } = options;
  if (!bridge.extractPdfPages) throw new Error("NATIVE_UNAVAILABLE");
  const jobs =
    mode === "keep"
      ? [{ ranges, name: `PrintPilot-Selected-${stamp}.pdf` }]
      : ranges.map((range, index) => ({ ranges: [range], name: `PrintPilot-Part${index + 1}-p${range.from}-${range.to}-${stamp}.pdf` }));
  const outputs: string[] = [];
  const stopIfCancelled = async () => {
    if (!options.isCancelled?.()) return;
    for (const written of outputs) {
      try {
        await options.remove?.(written);
      } catch {
        // A file that cannot be deleted is left for the storage cleanup tool.
      }
    }
    outputs.length = 0;
    throw new CutCancelled();
  };
  options.onProgress?.(0, jobs.length);
  for (const [index, job] of jobs.entries()) {
    await stopIfCancelled();
    const temporary = await bridge.extractPdfPages(uri, job.ranges.map((range) => [range.from, range.to]));
    const target = `${folder}${job.name}`;
    await move(temporary, target);
    outputs.push(target);
    options.onEach?.();
    options.onProgress?.(index + 1, jobs.length);
  }
  return outputs;
}
