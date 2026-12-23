import { describe, expect, it, vi } from "vitest";
import { buildNativeCuts } from "../shared/pdf-native-cut";
import { CutCancelled } from "../shared/pdf-cut-errors";

function harness() {
  const calls: number[][][] = [];
  const bridge = {
    extractPdfPages: vi.fn(async (_uri: string, ranges: number[][]) => {
      calls.push(ranges);
      return `file:///cache/tmp-${calls.length}.pdf`;
    }),
  };
  const moved: [string, string][] = [];
  const move = async (from: string, to: string) => {
    moved.push([from, to]);
  };
  return { bridge, calls, moved, move };
}

describe("native cuts for very large PDFs", () => {
  it("keeps every range in one file", async () => {
    const { bridge, calls, moved, move } = harness();
    const outputs = await buildNativeCuts({ bridge, uri: "file:///big.pdf", mode: "keep", ranges: [{ from: 1, to: 3 }, { from: 9000, to: 9000 }], folder: "file:///docs/", stamp: 5, move });
    expect(calls).toEqual([[[1, 3], [9000, 9000]]]);
    expect(outputs).toEqual(["file:///docs/PrintPilot-Selected-5.pdf"]);
    expect(moved).toEqual([["file:///cache/tmp-1.pdf", "file:///docs/PrintPilot-Selected-5.pdf"]]);
  });

  it("splits into one file per range, in order", async () => {
    const { bridge, calls, move } = harness();
    const each = vi.fn();
    const outputs = await buildNativeCuts({ bridge, uri: "u", mode: "split", ranges: [{ from: 1, to: 5 }, { from: 6, to: 10 }], folder: "f/", stamp: 1, move, onEach: each });
    expect(calls).toEqual([[[1, 5]], [[6, 10]]]);
    expect(outputs).toEqual(["f/PrintPilot-Part1-p1-5-1.pdf", "f/PrintPilot-Part2-p6-10-1.pdf"]);
    expect(each).toHaveBeenCalledTimes(2);
  });

  it("fails clearly when the native engine is missing (older build)", async () => {
    await expect(buildNativeCuts({ bridge: {}, uri: "u", mode: "keep", ranges: [{ from: 1, to: 1 }], folder: "f/", stamp: 1, move: async () => {} })).rejects.toThrow("NATIVE_UNAVAILABLE");
  });

  it("reports how many files are done out of the total", async () => {
    const { bridge, move } = harness();
    const seen: [number, number][] = [];
    await buildNativeCuts({ bridge, uri: "u", mode: "split", ranges: [{ from: 1, to: 2 }, { from: 3, to: 4 }], folder: "f/", stamp: 1, move, onProgress: (done, total) => seen.push([done, total]) });
    expect(seen).toEqual([[0, 2], [1, 2], [2, 2]]);
  });

  it("stops between files when the person cancels, and removes what it wrote", async () => {
    const { bridge, calls, move } = harness();
    const removed: string[] = [];
    let done = 0;
    await expect(
      buildNativeCuts({
        bridge,
        uri: "u",
        mode: "split",
        ranges: [{ from: 1, to: 2 }, { from: 3, to: 4 }, { from: 5, to: 6 }],
        folder: "f/",
        stamp: 1,
        move,
        isCancelled: () => done >= 1,
        remove: async (uri: string) => void removed.push(uri),
        onEach: () => done++,
      }),
    ).rejects.toBeInstanceOf(CutCancelled);
    expect(calls).toHaveLength(1);
    expect(removed).toEqual(["f/PrintPilot-Part1-p1-2-1.pdf"]);
  });
});
