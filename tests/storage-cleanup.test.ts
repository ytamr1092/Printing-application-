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

import { describeOutput, outputMimeType, recentOutputs } from "@/shared/storage-cleanup";

describe("recent files", () => {
  it("lists the newest outputs first, only app outputs, capped", () => {
    const files = [
      { name: `PrintPilot-Merged-${stamp(10)}.pdf`, size: 1 },
      { name: `PrintPilot-Images-${stamp(1)}.pdf`, size: 1 },
      { name: `PrintPilot-Backup-${stamp(0)}.json`, size: 1 },
      { name: "other.pdf", size: 1 },
      { name: `PrintPilot-Numbered-${stamp(5)}.pdf`, size: 1 },
    ];
    expect(recentOutputs(files).map((f) => f.name.split("-")[1])).toEqual(["Images", "Numbered", "Merged"]);
    expect(recentOutputs(files, 2)).toHaveLength(2);
  });

  it("describes a file in both languages without exposing the raw name", () => {
    const file = { name: `PrintPilot-Merged-${now}.pdf`, size: 2048 };
    expect(describeOutput(file, true).title).toBe("دمج PDF");
    expect(describeOutput(file, false).title).toBe("Merged PDF");
    expect(describeOutput(file, false).detail).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2} · 2\.0 KB$/);
  });

  it("falls back to the file name for an unknown kind", () => {
    const name = `PrintPilot-Strange-${now}.pdf`;
    expect(describeOutput({ name, size: 1 }, false).title).toBe(name);
  });

  it("gives the right mime type for sharing", () => {
    expect(outputMimeType("a.pdf")).toBe("application/pdf");
    expect(outputMimeType("a.PNG")).toBe("image/png");
    expect(outputMimeType("a.jpeg")).toBe("image/jpeg");
    expect(outputMimeType("a.txt")).toBe("text/plain");
  });
});

import { isAppCacheTemp, staleTempEntries, TEMP_MAX_AGE_DAYS } from "@/shared/storage-cleanup";

describe("temporary file cleanup", () => {
  it("only treats the app's own cache temp names as temporary", () => {
    expect(isAppCacheTemp(`PrintPilot-Print-${now}.pdf`)).toBe(true);
    expect(isAppCacheTemp(`PrintPilot-Preview-${now}.pdf`)).toBe(true);
    expect(isAppCacheTemp(`PrintPilot-IDScan-front-${now}.jpg`)).toBe(true);
    expect(isAppCacheTemp(`PrintPilot-Merged-${now}.pdf`)).toBe(false);
    expect(isAppCacheTemp("scan.pdf")).toBe(false);
  });

  it("selects only entries older than the limit and keeps unknown times", () => {
    const entries = [
      { uri: "old", modifiedMs: now - (TEMP_MAX_AGE_DAYS + 1) * DAY },
      { uri: "fresh", modifiedMs: now - DAY },
      { uri: "unknown", modifiedMs: null },
    ];
    expect(staleTempEntries(entries, now).map((e) => e.uri)).toEqual(["old"]);
    expect(staleTempEntries(entries, now, 0.5).map((e) => e.uri)).toEqual(["old", "fresh"]);
  });
});
