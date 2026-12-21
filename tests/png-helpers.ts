import zlib from "node:zlib";
import { undoPredictor } from "../shared/pdf-image-pixels";

export type DecodedPng = {
  width: number;
  height: number;
  bitDepth: number;
  colorType: number;
  palette: number[];
  /** Unfiltered scanlines, rows byte-aligned. */
  rows: Uint8Array;
};

/** Minimal PNG reader for tests (non-interlaced), built on node's zlib. */
export function decodePng(bytes: Uint8Array): DecodedPng {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let palette: number[] = [];
  const idat: Buffer[] = [];
  while (offset < bytes.length) {
    const length = view.getUint32(offset);
    const type = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8));
    const body = bytes.subarray(offset + 8, offset + 8 + length);
    if (type === "IHDR") {
      width = view.getUint32(offset + 8);
      height = view.getUint32(offset + 12);
      bitDepth = body[8];
      colorType = body[9];
    } else if (type === "PLTE") palette = Array.from(body);
    else if (type === "IDAT") idat.push(Buffer.from(body));
    offset += 12 + length;
  }
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[colorType as 0 | 2 | 3 | 4 | 6];
  const raw = new Uint8Array(zlib.inflateSync(Buffer.concat(idat)));
  const rows = undoPredictor(raw, { predictor: 15, colors: channels, bitsPerComponent: bitDepth, columns: width })!;
  return { width, height, bitDepth, colorType, palette, rows };
}

/** Applies PNG row filters the way a PDF producer would (types cycle per row). */
export function filterRows(raw: Uint8Array, rowBytes: number, bpp: number, types: number[]) {
  const rows = raw.length / rowBytes;
  const out = new Uint8Array(rows * (rowBytes + 1));
  for (let y = 0; y < rows; y += 1) {
    const type = types[y % types.length];
    out[y * (rowBytes + 1)] = type;
    for (let x = 0; x < rowBytes; x += 1) {
      const c = raw[y * rowBytes + x];
      const a = x >= bpp ? raw[y * rowBytes + x - bpp] : 0;
      const b = y > 0 ? raw[(y - 1) * rowBytes + x] : 0;
      const d = x >= bpp && y > 0 ? raw[(y - 1) * rowBytes + x - bpp] : 0;
      let predicted = 0;
      if (type === 1) predicted = a;
      else if (type === 2) predicted = b;
      else if (type === 3) predicted = (a + b) >> 1;
      else if (type === 4) {
        const p = a + b - d;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - d);
        predicted = pa <= pb && pa <= pc ? a : pb <= pc ? b : d;
      }
      out[y * (rowBytes + 1) + 1 + x] = (c - predicted) & 255;
    }
  }
  return out;
}
