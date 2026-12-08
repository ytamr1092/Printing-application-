export type NumberWhich = "all" | "odd" | "even";
export type NumberNumerals = "latin" | "indic" | "roman-l" | "roman-u";

function toRoman(value: number, upper = false): string {
  const table: [number, string][] = [[1000, "M"], [900, "CM"], [500, "D"], [400, "CD"], [100, "C"], [90, "XC"], [50, "L"], [40, "XL"], [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]];
  let result = "";
  let remaining = Math.max(1, Math.floor(value));
  for (const [unit, glyph] of table) {
    while (remaining >= unit) {
      result += glyph;
      remaining -= unit;
    }
  }
  return upper ? result : result.toLowerCase();
}

export function formatNumberValue(value: number, numerals: NumberNumerals): string {
  if (numerals === "roman-l") return toRoman(value);
  if (numerals === "roman-u") return toRoman(value, true);
  const text = String(value);
  return numerals === "indic" ? text.replace(/\d/g, (digit) => "٠١٢٣٤٥٦٧٨٩"[Number(digit)]) : text;
}

/**
 * Reads a list of pages such as "1, 5-6" (commas, Arabic commas or spaces between items) into a set
 * of page numbers inside 1..totalPages. Anything that is not a page or a range is ignored.
 */
export function parsePageList(text: string, totalPages: number): Set<number> {
  const pages = new Set<number>();
  for (const part of text.split(/[،,;\s]+/)) {
    const match = part.trim().match(/^(\d+)(?:[-–](\d+))?$/);
    if (!match) continue;
    const first = Number(match[1]);
    const last = match[2] === undefined ? first : Number(match[2]);
    for (let page = Math.max(1, Math.min(first, last)); page <= Math.min(totalPages, Math.max(first, last)); page += 1) {
      pages.add(page);
    }
  }
  return pages;
}

export function getNumberingPages(
  totalPages: number,
  from: number,
  to: number,
  which: NumberWhich,
  skip: ReadonlySet<number> = new Set(),
): number[] {
  const start = Math.max(1, Math.floor(from) || 1);
  const end = Math.min(totalPages, Math.max(start, Math.floor(to) || totalPages));
  return Array.from({ length: Math.max(0, end - start + 1) }, (_, index) => start + index)
    .filter((page) => which === "all" || (which === "odd" ? page % 2 === 1 : page % 2 === 0))
    .filter((page) => !skip.has(page));
}

/** Ready-made number formats, as in the browser tool. {n} is the number and {t} the last number. */
export const NUMBER_FORMAT_PRESETS: { value: string; ar: string; en: string }[] = [
  { value: "{n}", ar: "1", en: "1" },
  { value: "- {n} -", ar: "- 1 -", en: "- 1 -" },
  { value: "{n} / {t}", ar: "1 / 10", en: "1 / 10" },
  { value: "صفحة {n}", ar: "صفحة 1", en: "صفحة 1" },
  { value: "صفحة {n} من {t}", ar: "صفحة 1 من 10", en: "صفحة 1 من 10" },
  { value: "Page {n}", ar: "Page 1", en: "Page 1" },
  { value: "Page {n} of {t}", ar: "Page 1 of 10", en: "Page 1 of 10" },
];
