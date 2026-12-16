import { parsePageRanges } from "./pdf-cut";

export type PrintParity = "all" | "odd" | "even";
export type PerSheet = 1 | 2 | 4 | 6 | 9;

export const PER_SHEET_OPTIONS: PerSheet[] = [1, 2, 4, 6, 9];

/**
 * Picks the source pages to print (0-based indexes).
 * `range` is a "1-3, 5" list ("" = every page), `parity` filters by the
 * original page number, and `reverse` flips the final order.
 * Returns null when the range text is invalid.
 */
export function selectPrintPages(
  total: number,
  range: string,
  parity: PrintParity = "all",
  reverse = false,
): number[] | null {
  if (!(total > 0)) return [];
  let pages: number[];
  if (!range.trim()) {
    pages = Array.from({ length: total }, (_, i) => i);
  } else {
    const ranges = parsePageRanges(range, total);
    if (!ranges) return null;
    pages = [];
    for (const { from, to } of ranges) {
      for (let n = from; n <= to; n++) pages.push(n - 1);
    }
  }
  if (parity === "odd") pages = pages.filter((i) => (i + 1) % 2 === 1);
  if (parity === "even") pages = pages.filter((i) => (i + 1) % 2 === 0);
  return reverse ? [...pages].reverse() : pages;
}

/**
 * Saddle-stitch booklet order. Returns the sequence of sheet sides, each as a
 * [left, right] pair of positions in `pages` (null = blank filler page).
 * Print the result double-sided (flip on the short edge), fold in half.
 */
export function bookletSides(count: number): Array<[number | null, number | null]> {
  if (!(count > 0)) return [];
  const padded = Math.ceil(count / 4) * 4;
  const at = (i: number) => (i < count ? i : null);
  const sides: Array<[number | null, number | null]> = [];
  for (let sheet = 0; sheet < padded / 4; sheet++) {
    sides.push([at(padded - 1 - 2 * sheet), at(2 * sheet)]);
    sides.push([at(2 * sheet + 1), at(padded - 2 - 2 * sheet)]);
  }
  return sides;
}

export function gridForPerSheet(perSheet: PerSheet): { cols: number; rows: number } {
  switch (perSheet) {
    case 2: return { cols: 2, rows: 1 };
    case 4: return { cols: 2, rows: 2 };
    case 6: return { cols: 3, rows: 2 };
    case 9: return { cols: 3, rows: 3 };
    default: return { cols: 1, rows: 1 };
  }
}

export type CellPlacement = { x: number; y: number; width: number; height: number };

/**
 * Fits a (srcW x srcH) page into each grid cell, centred, keeping aspect.
 * Cells are returned row-major starting at the top-left; PDF y runs upward.
 */
export function layoutCells(
  sheetW: number,
  sheetH: number,
  cols: number,
  rows: number,
  margin: number,
  gap: number,
  srcW: number,
  srcH: number,
): CellPlacement[] {
  const cellW = (sheetW - 2 * margin - gap * (cols - 1)) / cols;
  const cellH = (sheetH - 2 * margin - gap * (rows - 1)) / rows;
  const scale = Math.min(cellW / srcW, cellH / srcH);
  const width = srcW * scale;
  const height = srcH * scale;
  const cells: CellPlacement[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cellX = margin + c * (cellW + gap);
      const cellTop = sheetH - margin - r * (cellH + gap);
      cells.push({
        x: cellX + (cellW - width) / 2,
        y: cellTop - cellH + (cellH - height) / 2,
        width,
        height,
      });
    }
  }
  return cells;
}

export type ImposeOptions = {
  /** 0-based source page indexes, in print order. */
  pages: number[];
  perSheet: PerSheet;
  booklet: boolean;
  /** Sheet margin / gap in PDF points. */
  margin?: number;
  gap?: number;
  border?: boolean;
};

export function needsImposition(options: Pick<ImposeOptions, "perSheet" | "booklet">): boolean {
  return options.booklet || options.perSheet > 1;
}

/**
 * Builds a new PDF with several source pages per sheet (or a booklet).
 * `lib` is the loaded pdf-lib module. Source page /Rotate is not applied
 * to embedded pages.
 */
export async function imposePdf(
  lib: { PDFDocument: any; rgb: (r: number, g: number, b: number) => any },
  source: any,
  options: ImposeOptions,
): Promise<any> {
  const output = await lib.PDFDocument.create();
  const sourcePages = source.getPages();
  const usable = options.pages.filter((i) => i >= 0 && i < sourcePages.length);
  if (!usable.length) throw new Error("No pages to print");
  // pdf-lib refuses to embed a page that has no content stream (a truly blank page); give it an empty one.
  for (const index of usable) {
    const page = sourcePages[index];
    if (!page.node.Contents()) page.getContentStream();
  }
  const embedded = await output.embedPages(usable.map((i: number) => sourcePages[i]));

  const first = sourcePages[usable[0]].getSize();
  const portrait = { width: Math.min(first.width, first.height), height: Math.max(first.width, first.height) };
  const margin = options.margin ?? 18;
  const gap = options.gap ?? 10;

  const { cols, rows } = options.booklet ? { cols: 2, rows: 1 } : gridForPerSheet(options.perSheet);
  const landscape = cols > rows;
  const sheetW = landscape ? portrait.height : portrait.width;
  const sheetH = landscape ? portrait.width : portrait.height;
  const border = options.border ?? !options.booklet;

  const slots: Array<Array<number | null>> = [];
  if (options.booklet) {
    for (const [left, right] of bookletSides(usable.length)) slots.push([left, right]);
  } else {
    const perSheet = cols * rows;
    for (let i = 0; i < usable.length; i += perSheet) {
      const sheet: Array<number | null> = [];
      for (let k = 0; k < perSheet; k++) sheet.push(i + k < usable.length ? i + k : null);
      slots.push(sheet);
    }
  }

  for (const sheet of slots) {
    const page = output.addPage([sheetW, sheetH]);
    sheet.forEach((position, slot) => {
      if (position === null) return;
      const emb = embedded[position];
      const cells = layoutCells(sheetW, sheetH, cols, rows, margin, gap, emb.width, emb.height);
      const cell = cells[slot];
      page.drawPage(emb, cell);
      if (border) {
        page.drawRectangle({
          ...cell,
          borderColor: lib.rgb(0.75, 0.75, 0.75),
          borderWidth: 0.5,
        });
      }
    });
  }
  return output;
}
