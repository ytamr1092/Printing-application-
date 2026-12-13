import { describe, expect, it } from "vitest";
import { buildBackupJson, parseBackup, type BackupSettings } from "../shared/backup";

const settings: BackupSettings = {
  selectedPaper: "A4",
  selectedWeight: "80",
  orientation: "portrait",
  copies: "2",
  selectedProfile: "office",
  colorMode: "bw",
  duplex: true,
  duplexEdge: "long",
  advanced: { scannerFormat: "png", numberStart: "3" },
};

describe("settings backup", () => {
  it("round-trips the settings and fills missing advanced fields with defaults", () => {
    const parsed = parseBackup(buildBackupJson(settings, ["a", "b"], new Date("2026-12-13T00:00:00Z")))!;
    expect(parsed.settings).toMatchObject({ selectedPaper: "A4", copies: "2", duplex: true, duplexEdge: "long" });
    expect(parsed.advanced?.scannerFormat).toBe("png");
    expect(parsed.advanced?.numberStart).toBe("3");
    expect(typeof parsed.advanced?.printScale).toBe("string");
    expect(parsed.activity).toEqual(["a", "b"]);
  });

  it("writes the version and creation time", () => {
    const written = JSON.parse(buildBackupJson(settings, [], new Date("2026-12-13T00:00:00Z")));
    expect(written).toMatchObject({ version: 2, createdAt: "2026-12-13T00:00:00.000Z" });
  });

  it("accepts the older version 1 files", () => {
    expect(parseBackup(JSON.stringify({ version: 1, settings: { copies: "5" } }))?.settings.copies).toBe("5");
  });

  it("rejects files that are not backups", () => {
    expect(parseBackup(JSON.stringify({ version: 9, settings: {} }))).toBeNull();
    expect(parseBackup(JSON.stringify({ version: 2 }))).toBeNull();
    expect(parseBackup("null")).toBeNull();
  });

  it("throws on invalid JSON so the caller can show the restore error", () => {
    expect(() => parseBackup("{nope")).toThrow();
  });

  it("keeps at most four activity lines and only strings", () => {
    const parsed = parseBackup(JSON.stringify({ version: 2, settings: {}, activity: ["1", 2, "3", "4", "5", "6"] }))!;
    expect(parsed.activity).toEqual(["1", "3", "4", "5"]);
  });
});
