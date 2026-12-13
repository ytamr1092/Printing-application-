/** The settings backup file: what is written, and what is accepted back. */
import { normalizeAdvancedSettings, type AdvancedSettings } from "./advanced-settings";

export type BackupSettings = {
  selectedPaper: string;
  selectedWeight: string;
  orientation: "portrait" | "landscape";
  copies: string;
  selectedProfile: string;
  colorMode: "color" | "bw";
  duplex: boolean;
  duplexEdge: "long" | "short";
  advanced: unknown;
};

export const BACKUP_VERSION = 2;
const ACCEPTED_VERSIONS = [1, 2];
const MAX_ACTIVITY = 4;

export function buildBackupJson(settings: BackupSettings, activity: string[], now: Date = new Date()): string {
  return JSON.stringify({ version: BACKUP_VERSION, createdAt: now.toISOString(), settings, activity }, null, 2);
}

export type ParsedBackup = {
  settings: Partial<Omit<BackupSettings, "advanced">>;
  advanced?: AdvancedSettings;
  activity?: string[];
};

/** Returns null when the file is not a PrintPilot backup. Throws only on invalid JSON. */
export function parseBackup(raw: string): ParsedBackup | null {
  const backup = JSON.parse(raw) as { version?: number; settings?: Record<string, unknown>; activity?: unknown };
  if (!backup || typeof backup !== "object" || !ACCEPTED_VERSIONS.includes(backup.version ?? 0) || !backup.settings) return null;
  const { advanced, ...rest } = backup.settings as Partial<BackupSettings> & { advanced?: unknown };
  return {
    settings: rest,
    ...(advanced ? { advanced: normalizeAdvancedSettings(advanced) } : {}),
    ...(Array.isArray(backup.activity) ? { activity: backup.activity.filter((item) => typeof item === "string").slice(0, MAX_ACTIVITY) } : {}),
  };
}
