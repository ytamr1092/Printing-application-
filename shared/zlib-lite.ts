/**
 * Small zlib (RFC 1950/1951) inflate and deflate with no dependencies, for reading and writing the
 * image data inside PDFs. Inflate handles stored, fixed and dynamic blocks and returns what it could
 * read when a stream is cut short (PDF files are sometimes truncated). Deflate is LZ77 with the fixed
 * Huffman code: modest compression, always valid.
 */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(bytes: Uint8Array, start = 0, end = bytes.length): number {
  let c = 0xffffffff;
  for (let i = start; i < end; i += 1) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function adler32(bytes: Uint8Array): number {
  let a = 1;
  let b = 0;
  for (let i = 0; i < bytes.length; ) {
    const stop = Math.min(i + 5552, bytes.length);
    for (; i < stop; i += 1) {
      a += bytes[i];
      b += a;
    }
    a %= 65521;
    b %= 65521;
  }
  return ((b << 16) | a) >>> 0;
}

// ---------------------------------------------------------------- inflate

const LENGTH_BASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const LENGTH_EXTRA = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const DIST_BASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
const DIST_EXTRA = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
const CODE_LENGTH_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

type Huffman = { table: Int32Array; bits: number };

/** Builds a lookup table indexed by the next `bits` input bits (LSB first); entries are (length << 16) | symbol. */
function buildHuffman(lengths: ArrayLike<number>, count: number): Huffman {
  let bits = 0;
  for (let i = 0; i < count; i += 1) if (lengths[i] > bits) bits = lengths[i];
  if (bits === 0) bits = 1;
  const lengthCounts = new Int32Array(16);
  for (let i = 0; i < count; i += 1) lengthCounts[lengths[i]] += 1;
  lengthCounts[0] = 0;
  const nextCode = new Int32Array(16);
  let code = 0;
  for (let len = 1; len <= 15; len += 1) {
    code = (code + lengthCounts[len - 1]) << 1;
    nextCode[len] = code;
  }
  const table = new Int32Array(1 << bits).fill(-1);
  for (let symbol = 0; symbol < count; symbol += 1) {
    const len = lengths[symbol];
    if (!len) continue;
    let value = nextCode[len]++;
    let reversed = 0;
    for (let i = 0; i < len; i += 1) {
      reversed = (reversed << 1) | (value & 1);
      value >>= 1;
    }
    for (let fill = reversed; fill < 1 << bits; fill += 1 << len) table[fill] = (len << 16) | symbol;
  }
  return { table, bits };
}

let fixedLiteral: Huffman | undefined;
let fixedDistance: Huffman | undefined;
function fixedTables(): [Huffman, Huffman] {
  if (!fixedLiteral || !fixedDistance) {
    const lengths = new Uint8Array(288);
    for (let i = 0; i < 144; i += 1) lengths[i] = 8;
    for (let i = 144; i < 256; i += 1) lengths[i] = 9;
    for (let i = 256; i < 280; i += 1) lengths[i] = 7;
    for (let i = 280; i < 288; i += 1) lengths[i] = 8;
    fixedLiteral = buildHuffman(lengths, 288);
    fixedDistance = buildHuffman(new Uint8Array(30).fill(5), 30);
  }
  return [fixedLiteral, fixedDistance];
}

/** Inflates a raw deflate stream. Never throws: a damaged or cut-off stream yields the bytes read so far. */
export function inflateRaw(input: Uint8Array, start = 0, sizeHint = 0, maxOutput = 0): Uint8Array {
  let out = new Uint8Array(Math.max(sizeHint, input.length * 4, 1024));
  let outPos = 0;
  let pos = start;
  let bitBuffer = 0;
  let bitCount = 0;
  let broken = false;

  const ensure = (extra: number) => {
    if (outPos + extra <= out.length) return;
    if (maxOutput > 0 && outPos + extra > maxOutput) throw new Error("Compressed data expands past the allowed size");
    const grown = new Uint8Array(Math.max(out.length * 2, outPos + extra));
    grown.set(out.subarray(0, outPos));
    out = grown;
  };
  const need = (count: number) => {
    while (bitCount < count) {
      if (pos >= input.length) {
        // Past the end: pad with zeros but remember the stream was cut short.
        broken = true;
        bitCount += 8;
        continue;
      }
      bitBuffer |= input[pos++] << bitCount;
      bitCount += 8;
    }
  };
  const readBits = (count: number): number => {
    if (count === 0) return 0;
    need(count);
    const value = bitBuffer & ((1 << count) - 1);
    bitBuffer >>>= count;
    bitCount -= count;
    return value;
  };
  const decode = (huffman: Huffman): number => {
    need(huffman.bits);
    const entry = huffman.table[bitBuffer & ((1 << huffman.bits) - 1)];
    if (entry < 0) {
      broken = true;
      return -1;
    }
    const length = entry >>> 16;
    bitBuffer >>>= length;
    bitCount -= length;
    return entry & 0xffff;
  };

  let last = false;
  while (!last && !broken) {
    last = readBits(1) === 1;
    const type = readBits(2);
    if (broken) break;
    if (type === 0) {
      bitBuffer = 0;
      bitCount = 0;
      if (pos + 4 > input.length) break;
      const length = input[pos] | (input[pos + 1] << 8);
      pos += 4;
      const available = Math.min(length, input.length - pos);
      ensure(available);
      out.set(input.subarray(pos, pos + available), outPos);
      outPos += available;
      pos += available;
      if (available < length) break;
      continue;
    }
    let literal: Huffman;
    let distance: Huffman;
    if (type === 1) {
      [literal, distance] = fixedTables();
    } else if (type === 2) {
      const literalCount = readBits(5) + 257;
      const distanceCount = readBits(5) + 1;
      const codeLengthCount = readBits(4) + 4;
      const codeLengths = new Uint8Array(19);
      for (let i = 0; i < codeLengthCount; i += 1) codeLengths[CODE_LENGTH_ORDER[i]] = readBits(3);
      const lengthTable = buildHuffman(codeLengths, 19);
      const lengths = new Uint8Array(literalCount + distanceCount);
      for (let i = 0; i < lengths.length && !broken; ) {
        const symbol = decode(lengthTable);
        if (symbol < 0) break;
        if (symbol < 16) {
          lengths[i++] = symbol;
        } else {
          let repeat: number;
          let value = 0;
          if (symbol === 16) {
            repeat = 3 + readBits(2);
            value = i > 0 ? lengths[i - 1] : 0;
          } else if (symbol === 17) {
            repeat = 3 + readBits(3);
          } else {
            repeat = 11 + readBits(7);
          }
          while (repeat-- > 0 && i < lengths.length) lengths[i++] = value;
        }
      }
      if (broken) break;
      literal = buildHuffman(lengths.subarray(0, literalCount), literalCount);
      distance = buildHuffman(lengths.subarray(literalCount), distanceCount);
    } else {
      break;
    }
    while (!broken) {
      const symbol = decode(literal);
      if (symbol < 0 || symbol === 256) break;
      if (symbol < 256) {
        ensure(1);
        out[outPos++] = symbol;
        continue;
      }
      const lengthIndex = symbol - 257;
      if (lengthIndex >= 29) {
        broken = true;
        break;
      }
      const length = LENGTH_BASE[lengthIndex] + readBits(LENGTH_EXTRA[lengthIndex]);
      const distanceSymbol = decode(distance);
      if (distanceSymbol < 0 || distanceSymbol >= 30) {
        broken = true;
        break;
      }
      const back = DIST_BASE[distanceSymbol] + readBits(DIST_EXTRA[distanceSymbol]);
      if (back > outPos) {
        broken = true;
        break;
      }
      ensure(length);
      for (let i = 0; i < length; i += 1, outPos += 1) out[outPos] = out[outPos - back];
    }
  }
  return out.subarray(0, outPos);
}

/** Inflates a zlib stream (2-byte header, deflate data, checksum). A missing or odd header is tolerated. */
export function inflateZlib(input: Uint8Array, sizeHint = 0, maxOutput = 0): Uint8Array {
  const looksZlib = input.length >= 2 && (input[0] & 0x0f) === 8 && ((input[0] << 8) | input[1]) % 31 === 0;
  return inflateRaw(input, looksZlib ? ((input[1] & 0x20) !== 0 ? 6 : 2) : 0, sizeHint, maxOutput);
}

// ---------------------------------------------------------------- deflate

function reverseBits(value: number, length: number): number {
  let result = 0;
  for (let i = 0; i < length; i += 1) {
    result = (result << 1) | (value & 1);
    value >>= 1;
  }
  return result;
}

const FIXED_LITERAL_CODES = (() => {
  const codes = new Uint16Array(288);
  const lengths = new Uint8Array(288);
  for (let symbol = 0; symbol < 288; symbol += 1) {
    let code: number;
    let length: number;
    if (symbol < 144) {
      code = 0x30 + symbol;
      length = 8;
    } else if (symbol < 256) {
      code = 0x190 + (symbol - 144);
      length = 9;
    } else if (symbol < 280) {
      code = symbol - 256;
      length = 7;
    } else {
      code = 0xc0 + (symbol - 280);
      length = 8;
    }
    codes[symbol] = reverseBits(code, length);
    lengths[symbol] = length;
  }
  return { codes, lengths };
})();

const LENGTH_SYMBOL = (() => {
  const table = new Uint8Array(259);
  for (let symbol = 0; symbol < 29; symbol += 1) {
    const span = 1 << LENGTH_EXTRA[symbol];
    for (let i = 0; i < span; i += 1) {
      const length = LENGTH_BASE[symbol] + i;
      if (length <= 258) table[length] = symbol;
    }
  }
  table[258] = 28;
  return table;
})();

function distanceSymbol(distance: number): number {
  let low = 0;
  let high = 29;
  while (low < high) {
    const mid = (low + high + 1) >> 1;
    if (DIST_BASE[mid] <= distance) low = mid;
    else high = mid - 1;
  }
  return low;
}

/** Compresses to a zlib stream: LZ77 matches coded with the fixed Huffman table. */
export function deflateZlib(data: Uint8Array): Uint8Array {
  let out = new Uint8Array(Math.max(64, (data.length >> 1) + 64));
  let outPos = 0;
  let bitBuffer = 0;
  let bitCount = 0;
  const grow = () => {
    const grown = new Uint8Array(out.length * 2);
    grown.set(out);
    out = grown;
  };
  const put = (value: number, count: number) => {
    bitBuffer |= value << bitCount;
    bitCount += count;
    while (bitCount >= 8) {
      if (outPos >= out.length) grow();
      out[outPos++] = bitBuffer & 0xff;
      bitBuffer >>>= 8;
      bitCount -= 8;
    }
  };
  out[outPos++] = 0x78;
  out[outPos++] = 0x9c;
  put(1, 1); // final block
  put(1, 2); // fixed Huffman

  const HASH_BITS = 15;
  const head = new Int32Array(1 << HASH_BITS).fill(-1);
  const previous = new Int32Array(data.length);
  const WINDOW = 32768;
  const MAX_CHAIN = 24;
  const hashAt = (i: number) => ((data[i] << 10) ^ (data[i + 1] << 5) ^ data[i + 2]) & ((1 << HASH_BITS) - 1);

  let i = 0;
  while (i < data.length) {
    let bestLength = 0;
    let bestDistance = 0;
    if (i + 2 < data.length) {
      const hash = hashAt(i);
      let candidate = head[hash];
      let chain = 0;
      const limit = Math.min(258, data.length - i);
      while (candidate >= 0 && i - candidate <= WINDOW && chain < MAX_CHAIN) {
        let length = 0;
        while (length < limit && data[candidate + length] === data[i + length]) length += 1;
        if (length > bestLength) {
          bestLength = length;
          bestDistance = i - candidate;
          if (length === limit) break;
        }
        candidate = previous[candidate];
        chain += 1;
      }
      previous[i] = head[hash];
      head[hash] = i;
    }
    if (bestLength >= 3) {
      const lengthSymbol = LENGTH_SYMBOL[bestLength];
      put(FIXED_LITERAL_CODES.codes[257 + lengthSymbol], FIXED_LITERAL_CODES.lengths[257 + lengthSymbol]);
      put(bestLength - LENGTH_BASE[lengthSymbol], LENGTH_EXTRA[lengthSymbol]);
      const dSymbol = distanceSymbol(bestDistance);
      put(reverseBits(dSymbol, 5), 5);
      put(bestDistance - DIST_BASE[dSymbol], DIST_EXTRA[dSymbol]);
      for (let k = 1; k < bestLength; k += 1) {
        const at = i + k;
        if (at + 2 < data.length) {
          const hash = hashAt(at);
          previous[at] = head[hash];
          head[hash] = at;
        }
      }
      i += bestLength;
    } else {
      put(FIXED_LITERAL_CODES.codes[data[i]], FIXED_LITERAL_CODES.lengths[data[i]]);
      i += 1;
    }
  }
  put(FIXED_LITERAL_CODES.codes[256], FIXED_LITERAL_CODES.lengths[256]);
  if (bitCount > 0) put(0, 8 - bitCount);
  const checksum = adler32(data);
  while (outPos + 4 > out.length) grow();
  out[outPos++] = checksum >>> 24;
  out[outPos++] = (checksum >>> 16) & 0xff;
  out[outPos++] = (checksum >>> 8) & 0xff;
  out[outPos++] = checksum & 0xff;
  return out.slice(0, outPos);
}
