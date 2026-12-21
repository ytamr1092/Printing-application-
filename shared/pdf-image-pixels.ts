/** Turns the raw sample data of a PDF image into 8-bit pixels. Pure functions, no PDF library needed. */

export type ImageColorSpace =
  | { kind: "gray" | "rgb" | "cmyk" }
  | { kind: "indexed"; base: "gray" | "rgb" | "cmyk"; palette: Uint8Array };

export const componentCount = (kind: "gray" | "rgb" | "cmyk"): number => (kind === "gray" ? 1 : kind === "rgb" ? 3 : 4);

/** Reverses a PDF /Predictor: 2 = TIFF horizontal differencing (8-bit), 10-15 = PNG row filters. */
export function undoPredictor(
  data: Uint8Array,
  options: { predictor: number; colors: number; bitsPerComponent: number; columns: number },
): Uint8Array | null {
  const { predictor, colors, bitsPerComponent, columns } = options;
  if (predictor <= 1) return data;
  const rowBytes = Math.ceil((columns * colors * bitsPerComponent) / 8);
  const bytesPerPixel = Math.max(1, Math.ceil((colors * bitsPerComponent) / 8));
  if (predictor === 2) {
    if (bitsPerComponent !== 8) return null;
    const out = data.slice();
    const rows = Math.floor(out.length / rowBytes);
    for (let y = 0; y < rows; y += 1) {
      const base = y * rowBytes;
      for (let x = colors; x < rowBytes; x += 1) out[base + x] = (out[base + x] + out[base + x - colors]) & 0xff;
    }
    return out;
  }
  if (predictor < 10) return null;
  const stride = rowBytes + 1;
  const rows = Math.ceil(data.length / stride);
  const out = new Uint8Array(rows * rowBytes);
  for (let y = 0; y < rows; y += 1) {
    const type = data[y * stride] ?? 0;
    const src = y * stride + 1;
    const dst = y * rowBytes;
    const prev = dst - rowBytes;
    for (let x = 0; x < rowBytes; x += 1) {
      const raw = data[src + x] ?? 0;
      const left = x >= bytesPerPixel ? out[dst + x - bytesPerPixel] : 0;
      const above = y > 0 ? out[prev + x] : 0;
      const aboveLeft = y > 0 && x >= bytesPerPixel ? out[prev + x - bytesPerPixel] : 0;
      let value: number;
      switch (type) {
        case 1:
          value = raw + left;
          break;
        case 2:
          value = raw + above;
          break;
        case 3:
          value = raw + ((left + above) >> 1);
          break;
        case 4: {
          const p = left + above - aboveLeft;
          const pa = Math.abs(p - left);
          const pb = Math.abs(p - above);
          const pc = Math.abs(p - aboveLeft);
          value = raw + (pa <= pb && pa <= pc ? left : pb <= pc ? above : aboveLeft);
          break;
        }
        default:
          value = raw;
      }
      out[dst + x] = value & 0xff;
    }
  }
  return out;
}

/**
 * Unpacks packed samples to one byte each. With `scale` the value is stretched to 0-255 (colour data);
 * without it the raw sample is kept (palette indices). Missing data reads as zero.
 */
export function unpackSamples(
  data: Uint8Array,
  options: { width: number; height: number; components: number; bitsPerComponent: number; scale: boolean },
): Uint8Array {
  const { width, height, components, bitsPerComponent: bpc, scale } = options;
  const perRow = width * components;
  const rowBytes = Math.ceil((perRow * bpc) / 8);
  const out = new Uint8Array(perRow * height);
  const max = (1 << Math.min(bpc, 8)) - 1;
  for (let y = 0; y < height; y += 1) {
    const src = y * rowBytes;
    const dst = y * perRow;
    if (bpc === 8) {
      for (let i = 0; i < perRow; i += 1) out[dst + i] = data[src + i] ?? 0;
    } else if (bpc === 16) {
      for (let i = 0; i < perRow; i += 1) out[dst + i] = data[src + i * 2] ?? 0;
    } else {
      for (let i = 0; i < perRow; i += 1) {
        const bit = i * bpc;
        const byte = data[src + (bit >> 3)] ?? 0;
        const value = (byte >> (8 - bpc - (bit & 7))) & max;
        out[dst + i] = scale ? Math.round((value * 255) / max) : value;
      }
    }
  }
  return out;
}

function cmykToRgb(c: number, m: number, y: number, k: number, out: Uint8Array, at: number) {
  out[at] = Math.round(((255 - c) * (255 - k)) / 255);
  out[at + 1] = Math.round(((255 - m) * (255 - k)) / 255);
  out[at + 2] = Math.round(((255 - y) * (255 - k)) / 255);
}

/** Palette entries (raw base-space components) as RGB triples. */
export function paletteToRgb(base: "gray" | "rgb" | "cmyk", palette: Uint8Array): Uint8Array {
  const step = componentCount(base);
  const entries = Math.floor(palette.length / step);
  const out = new Uint8Array(entries * 3);
  for (let i = 0; i < entries; i += 1) {
    const at = i * step;
    if (base === "gray") out.fill(palette[at], i * 3, i * 3 + 3);
    else if (base === "rgb") out.set(palette.subarray(at, at + 3), i * 3);
    else cmykToRgb(palette[at], palette[at + 1], palette[at + 2], palette[at + 3], out, i * 3);
  }
  return out;
}

/** Converts decoded sample bytes to 8-bit gray (1 channel) or RGB (3 channels) pixels. */
export function toPixels(options: {
  data: Uint8Array;
  width: number;
  height: number;
  bitsPerComponent: number;
  space: ImageColorSpace;
  /** A /Decode array that runs 1 to 0 on the first component: invert the image. */
  invert?: boolean;
}): { channels: 1 | 3; pixels: Uint8Array } {
  const { data, width, height, bitsPerComponent, space, invert } = options;
  const count = width * height;
  if (space.kind === "indexed") {
    const indices = unpackSamples(data, { width, height, components: 1, bitsPerComponent, scale: false });
    const rgb = paletteToRgb(space.base, space.palette);
    const entries = rgb.length / 3;
    const gray = space.base === "gray";
    const pixels = new Uint8Array(count * (gray ? 1 : 3));
    for (let i = 0; i < count; i += 1) {
      const index = Math.min(indices[i], Math.max(entries - 1, 0));
      if (gray) pixels[i] = rgb[index * 3] ?? 0;
      else {
        pixels[i * 3] = rgb[index * 3] ?? 0;
        pixels[i * 3 + 1] = rgb[index * 3 + 1] ?? 0;
        pixels[i * 3 + 2] = rgb[index * 3 + 2] ?? 0;
      }
    }
    return { channels: gray ? 1 : 3, pixels };
  }
  const components = componentCount(space.kind);
  const samples = unpackSamples(data, { width, height, components, bitsPerComponent, scale: true });
  if (invert) for (let i = 0; i < samples.length; i += 1) samples[i] = 255 - samples[i];
  if (space.kind === "cmyk") {
    const pixels = new Uint8Array(count * 3);
    for (let i = 0; i < count; i += 1) cmykToRgb(samples[i * 4], samples[i * 4 + 1], samples[i * 4 + 2], samples[i * 4 + 3], pixels, i * 3);
    return { channels: 3, pixels };
  }
  return { channels: space.kind === "gray" ? 1 : 3, pixels: samples };
}

/** Adds an alpha channel (nearest-neighbour resized to the image when sizes differ). */
export function addAlpha(
  image: { channels: 1 | 3; pixels: Uint8Array },
  size: { width: number; height: number },
  alpha: { pixels: Uint8Array; width: number; height: number },
): { channels: 2 | 4; pixels: Uint8Array } {
  const { channels } = image;
  const out = new Uint8Array(size.width * size.height * (channels + 1));
  for (let y = 0; y < size.height; y += 1) {
    const sourceY = Math.min(alpha.height - 1, Math.floor((y * alpha.height) / size.height));
    for (let x = 0; x < size.width; x += 1) {
      const sourceX = Math.min(alpha.width - 1, Math.floor((x * alpha.width) / size.width));
      const from = (y * size.width + x) * channels;
      const to = (y * size.width + x) * (channels + 1);
      for (let c = 0; c < channels; c += 1) out[to + c] = image.pixels[from + c];
      out[to + channels] = alpha.pixels[sourceY * alpha.width + sourceX] ?? 255;
    }
  }
  return { channels: (channels + 1) as 2 | 4, pixels: out };
}
