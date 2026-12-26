import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  incomingFileName,
  isIncomingFileUri,
  offerIncomingFile,
  onIncomingFile,
  sniffIncomingKind,
} from "../shared/incoming-file";

const b64 = (bytes: number[]) => Buffer.from(bytes).toString("base64");

describe("sniffIncomingKind", () => {
  it("recognises PDF, PNG and JPEG from their first bytes", () => {
    expect(sniffIncomingKind(b64([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31]))).toMatchObject({ kind: "pdf", ext: "pdf" });
    expect(sniffIncomingKind(b64([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]))).toMatchObject({ kind: "image", ext: "png" });
    expect(sniffIncomingKind(b64([0xff, 0xd8, 0xff, 0xe0]))).toMatchObject({ kind: "image", mimeType: "image/jpeg" });
  });
  it("refuses anything else", () => {
    expect(sniffIncomingKind(b64([0x50, 0x4b, 0x03, 0x04]))).toBeNull();
    expect(sniffIncomingKind("")).toBeNull();
  });
});

describe("incomingFileName", () => {
  it("keeps a real file name and invents one when the address has none", () => {
    expect(incomingFileName("content://x/y/My%20File.pdf", "pdf")).toBe("My File.pdf");
    expect(incomingFileName("content://media/external/file/1234", "jpg", 99)).toBe("shared-99.jpg");
    expect(incomingFileName("content://docs/document/primary%3ADownload%2Fa.png", "png")).toBe("a.png");
  });
});

describe("isIncomingFileUri", () => {
  it("is true only for content and file addresses", () => {
    expect(isIncomingFileUri("content://a/b")).toBe(true);
    expect(isIncomingFileUri("FILE:///a.pdf")).toBe(true);
    expect(isIncomingFileUri("/settings")).toBe(false);
  });
});

describe("incoming file hand-off", () => {
  beforeEach(() => vi.restoreAllMocks());
  it("holds a launch until the screen listens, then delivers it once", () => {
    offerIncomingFile("content://early");
    const seen = vi.fn();
    const stop = onIncomingFile(seen);
    expect(seen).toHaveBeenCalledWith("content://early");
    stop();
    const again = vi.fn();
    const stopAgain = onIncomingFile(again);
    expect(again).not.toHaveBeenCalled();
    offerIncomingFile("content://later");
    expect(again).toHaveBeenCalledWith("content://later");
    stopAgain();
  });
});
