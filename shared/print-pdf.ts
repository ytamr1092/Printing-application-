import { imposePdf, needsImposition, PER_SHEET_OPTIONS, selectPrintPages, type PerSheet, type PrintParity } from "./pdf-impose";

export type PrintPdfOptions = {
  /** Page range text such as "1-3, 5"; empty means every page. */
  pages: string;
  parity: PrintParity;
  reverse: boolean;
  /** Pages per sheet as stored in the settings ("1", "2", "4", "6", "9"). */
  perSheet: string;
  booklet: boolean;
  /** Numbers the pages of the loaded source document, before any page is picked or laid out. */
  numbering?: (document: any) => Promise<unknown>;
};

export type PrintPdfResult =
  | { ok: true; bytes: Uint8Array }
  | { ok: false; reason: "empty-selection"; pageCount: number };

function layoutOf(options: Pick<PrintPdfOptions, "perSheet" | "booklet">) {
  const perSheet = (PER_SHEET_OPTIONS.find((n) => String(n) === options.perSheet) ?? 1) as PerSheet;
  return { perSheet, booklet: options.booklet };
}

/** True when the file must be rewritten before printing (numbering, page picking or layout). */
export function needsPrintPreparation(options: PrintPdfOptions): boolean {
  return (
    Boolean(options.numbering) ||
    options.pages.trim() !== "" ||
    options.parity !== "all" ||
    options.reverse ||
    needsImposition(layoutOf(options))
  );
}

/**
 * Builds the PDF to send to the printer: numbers the pages, applies the page range, odd/even and
 * reverse choices, then lays pages out several per sheet or as a booklet.
 * `lib` is the loaded pdf-lib module.
 */
export async function preparePrintPdf(
  lib: { PDFDocument: any; rgb: (r: number, g: number, b: number) => any },
  sourceBytes: Uint8Array,
  options: PrintPdfOptions,
): Promise<PrintPdfResult> {
  let document = await lib.PDFDocument.load(sourceBytes);
  if (options.numbering) await options.numbering(document);
  const layout = layoutOf(options);
  const picksPages =
    options.pages.trim() !== "" || options.parity !== "all" || options.reverse || needsImposition(layout);
  if (picksPages) {
    const selected = selectPrintPages(document.getPageCount(), options.pages, options.parity, options.reverse);
    if (!selected || !selected.length) return { ok: false, reason: "empty-selection", pageCount: document.getPageCount() };
    if (needsImposition(layout)) {
      document = await imposePdf(lib, document, { pages: selected, ...layout });
    } else {
      const trimmed = await lib.PDFDocument.create();
      const copied = await trimmed.copyPages(document, selected);
      copied.forEach((page: any) => trimmed.addPage(page));
      document = trimmed;
    }
  }
  return { ok: true, bytes: await document.save() };
}
