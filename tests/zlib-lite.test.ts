import zlib from "node:zlib";
import { describe, expect, it } from "vitest";
import { adler32, crc32, deflateZlib, inflateZlib } from "../shared/zlib-lite";

const noise = (length: number, range: number, seed = 1) => {
  let state = seed;
  return Uint8Array.from({ length }, () => {
    state = (state * 1103515245 + 12345) & 0x7fffffff;
    return state % range;
  });
};

const samples: [string, Uint8Array][] = [
  ["empty", new Uint8Array(0)],
  ["one byte", new Uint8Array([9])],
  ["incompressible", noise(5000, 256)],
  ["few symbols", noise(120_000, 4, 7)],
  ["long run", new Uint8Array(200_000).fill(7)],
  ["pattern", Uint8Array.from({ length: 150_000 }, (_, i) => ((i * i) >> 6) & 255)],
];

describe("zlib-lite", () => {
  it.each(samples)("our deflate output is a valid zlib stream (%s)", (_name, data) => {
    expect(Buffer.from(zlib.inflateSync(deflateZlib(data)))).toEqual(Buffer.from(data));
  });

  it.each(samples)("inflate reads streams written by zlib at every level (%s)", (_name, data) => {
    for (const level of [0, 1, 6, 9]) {
      expect(Buffer.from(inflateZlib(zlib.deflateSync(data, { level })))).toEqual(Buffer.from(data));
    }
  });

  it("compresses repetitive data", () => {
    expect(deflateZlib(new Uint8Array(100_000).fill(1)).length).toBeLessThan(1000);
  });

  it("returns what it could read from a cut-off stream instead of throwing", () => {
    const stream = zlib.deflateSync(noise(8000, 4));
    const partial = inflateZlib(stream.subarray(0, stream.length >> 1));
    expect(partial.length).toBeGreaterThan(0);
  });

  it("computes the standard checksums", () => {
    const text = new TextEncoder().encode("123456789");
    expect(crc32(text)).toBe(0xcbf43926);
    expect(adler32(text)).toBe(0x091e01de);
  });
});

describe("inflate output cap", () => {
  it("stops a small stream that expands far past the allowed size", () => {
    const bomb = zlib.deflateSync(Buffer.alloc(5_000_000));
    expect(bomb.length).toBeLessThan(10_000);
    expect(() => inflateZlib(new Uint8Array(bomb), 0, 100_000)).toThrow(/allowed size/);
  });

  it("still inflates normally under the cap or with no cap", () => {
    const data = zlib.deflateSync(Buffer.from("hello hello hello"));
    expect(Buffer.from(inflateZlib(new Uint8Array(data), 0, 1000)).toString()).toBe("hello hello hello");
    expect(Buffer.from(inflateZlib(new Uint8Array(data))).toString()).toBe("hello hello hello");
  });
});
