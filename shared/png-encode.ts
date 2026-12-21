import { crc32, deflateZlib } from "./zlib-lite";

export type PngColorType = 0 | 2 | 3 | 4 | 6;

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i += 1) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out, 4, 8 + data.length));
  return out;
}

/** Wraps zlib-compressed, already filtered scanlines (`idat`) in a PNG file. `palette` is RGB triples for colour type 3. */
export function buildPng(options: {
  width: number;
  height: number;
  bitDepth: 1 | 2 | 4 | 8 | 16;
  colorType: PngColorType;
  idat: Uint8Array;
  palette?: Uint8Array;
}): Uint8Array {
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, options.width);
  view.setUint32(4, options.height);
  header[8] = options.bitDepth;
  header[9] = options.colorType;
  const parts = [new Uint8Array(SIGNATURE), chunk("IHDR", header)];
  if (options.colorType === 3 && options.palette) parts.push(chunk("PLTE", options.palette));
  parts.push(chunk("IDAT", options.idat), chunk("IEND", new Uint8Array(0)));
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

/**
 * Filters (None, Sub or Up per row, whichever looks smallest), compresses and wraps unfiltered scanlines
 * (`rows`, `rowBytes` per line, rows byte-aligned as in PNG and PDF) in a PNG file.
 */
export function encodeScanlines(options: {
  width: number;
  height: number;
  bitDepth: 1 | 2 | 4 | 8 | 16;
  colorType: PngColorType;
  rows: Uint8Array;
  rowBytes: number;
  bytesPerPixel: number;
  palette?: Uint8Array;
}): Uint8Array {
  const { width, height, rows, rowBytes, bytesPerPixel } = options;
  const filtered = new Uint8Array((rowBytes + 1) * height);
  const none = new Uint8Array(rowBytes);
  const sub = new Uint8Array(rowBytes);
  const up = new Uint8Array(rowBytes);
  const cost = (row: Uint8Array) => {
    let sum = 0;
    for (let i = 0; i < row.length; i += 1) {
      const v = row[i];
      sum += v < 128 ? v : 256 - v;
    }
    return sum;
  };
  for (let y = 0; y < height; y += 1) {
    const base = y * rowBytes;
    for (let x = 0; x < rowBytes; x += 1) {
      const current = rows[base + x] ?? 0;
      none[x] = current;
      sub[x] = (current - (x >= bytesPerPixel ? rows[base + x - bytesPerPixel] ?? 0 : 0)) & 0xff;
      up[x] = (current - (y > 0 ? rows[base - rowBytes + x] ?? 0 : 0)) & 0xff;
    }
    let best = none;
    let type = 0;
    let bestCost = cost(none);
    const subCost = cost(sub);
    if (subCost < bestCost) {
      best = sub;
      type = 1;
      bestCost = subCost;
    }
    if (y > 0 && cost(up) < bestCost) {
      best = up;
      type = 2;
    }
    filtered[y * (rowBytes + 1)] = type;
    filtered.set(best, y * (rowBytes + 1) + 1);
  }
  return buildPng({
    width,
    height,
    bitDepth: options.bitDepth,
    colorType: options.colorType,
    palette: options.palette,
    idat: deflateZlib(filtered),
  });
}

const COLOR_TYPE_BY_CHANNELS: Record<number, PngColorType> = { 1: 0, 2: 4, 3: 2, 4: 6 };

/** Encodes 8-bit pixels (1 gray, 2 gray+alpha, 3 RGB, 4 RGBA channels) as a PNG. */
export function encodePng(options: { width: number; height: number; channels: 1 | 2 | 3 | 4; pixels: Uint8Array }): Uint8Array {
  const { width, height, channels, pixels } = options;
  return encodeScanlines({
    width,
    height,
    bitDepth: 8,
    colorType: COLOR_TYPE_BY_CHANNELS[channels],
    rows: pixels,
    rowBytes: width * channels,
    bytesPerPixel: channels,
  });
}
