import { describe, expect, it } from "vitest";
import {
  DEFAULT_CLEAN_AFTER_DAYS,
  formatBytes,
  isCleanableOutput,
  outputStamp,
  selectOldOutputs,
  summarizeOutputs,
} from "@/shared/storage-cleanup";

const DAY = 24 * 60 * 60 * 1000;
const now = 1_800_000_000_000;
const stamp = (daysAgo: number) => now - daysAgo * DAY;

describe("storage cleanup", () => {
  it("recognises the app's finished outputs and nothing else", () => {
    for (const name of [
      `PrintPilot-Merged-${stamp(1)}.pdf`,
      `PrintPilot-ID-Card-${stamp(1)}.pdf`,
      `PrintPilot-Extract-${stamp(1)}-3.png`,
      `PrintPilot-diagnosis-${stamp(1)}.txt`,
    ]) {
      expect(isCleanableOutput(name), name).toBe(true);
    }
    for (const name of [
      `PrintPilot-Backup-${stamp(90)}.json`,
      "notes.pdf",
      "PrintPilot-Merged-123.pdf",
      `PrintPilot-Merged-${stamp(1)}.pdf.bak`,
      `../PrintPilot-Merged-${stamp(1)}.pdf`,
      `PrintPilot-Merged-${stamp(1)}.docx`,
    ]) {
      expect(isCleanableOutput(name), name).toBe(false);
    }
  });

  it("reads the creation time from the name", () => {
    expect(outputStamp(`PrintPilot-Merged-${stamp(5)}.pdf`)).toBe(stamp(5));
    expect(outputStamp("something.pdf")).toBeNull();
  });

  it("counts and sums only cleanable outputs", () => {
    const files = [
      { name: `PrintPilot-Merged-${stamp(1)}.pdf`, size: 1000 },
      { name: `PrintPilot-Images-${stamp(40)}.pdf`, size: 2000 },
      { name: `PrintPilot-Backup-${stamp(40)}.json`, size: 500 },
      { name: "other.txt", size: 9999 },
    ];
    expect(summarizeOutputs(files)).toEqual({ count: 2, bytes: 3000 });
  });

  it("selects only outputs older than the limit and never backups", () => {
    const old = { name: `PrintPilot-Images-${stamp(31)}.pdf`, size: 1 };
    const edge = { name: `PrintPilot-Numbered-${stamp(DEFAULT_CLEAN_AFTER_DAYS - 1)}.pdf`, size: 1 };
    const backup = { name: `PrintPilot-Backup-${stamp(400)}.json`, size: 1 };
    const stranger = { name: "keep-me.pdf", size: 1 };
    expect(selectOldOutputs([old, edge, backup, stranger], now)).toEqual([old]);
    expect(selectOldOutputs([old, edge], now, 7)).toEqual([old, edge]);
  });

  it("formats sizes", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(1536)).toBe("1.5 KB");
    expect(formatBytes(5 * 1024 * 1024)).toBe("5.0 MB");
  });
});
