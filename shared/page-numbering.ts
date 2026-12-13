/** Draws page numbers onto an already loaded pdf-lib document. */
import { formatNumberValue, getNumberingPages, parsePageList, type NumberNumerals, type NumberWhich } from "./numbering";
import { getNumberFont, type NumberFont } from "./pdf-encoding";
import { layoutLabel } from "./pdf-label";

export type PageNumberOptions = {
  font: NumberFont;
  bold: boolean;
  from: string;
  to: string;
  start: string;
  /** Distance from the page edge in millimetres. */
  margin: string;
  size: string;
  which: NumberWhich;
  exclude: string;
  /** Contains {n} for the number and {t} for the last number. */
  format: string;
  numerals: NumberNumerals;
  color: string;
  position: "left" | "center" | "right";
  vertical: "top" | "middle" | "bottom";
  /** Swap left and right on even pages, for double-sided printing. */
  mirror: boolean;
};

const POINTS_PER_MM = 2.83465;

/** Returns how many pages received a number. */
export async function applyPageNumbers(
  document: any,
  pdfLib: { StandardFonts: any; rgb: (r: number, g: number, b: number) => unknown },
  options: PageNumberOptions,
): Promise<number> {
  const font = await document.embedFont(getNumberFont(pdfLib.StandardFonts, options.font, options.bold));
  const pages = document.getPages();
  const from = Math.max(1, Number(options.from) || 1);
  const to = Math.min(pages.length, Number(options.to) || pages.length);
  const firstNumber = Math.max(0, Number(options.start) || 0);
  const margin = Math.max(0, Number(options.margin) || 0) * POINTS_PER_MM;
  const size = Math.max(4, Math.min(72, Number(options.size) || 9));
  const selected = getNumberingPages(pages.length, from, to, options.which, parsePageList(options.exclude, pages.length));
  const total = selected.length;
  let sequence = 0;
  const hex = options.color.replace("#", "");
  const red = parseInt(hex.slice(0, 2) || "52", 16) / 255;
  const green = parseInt(hex.slice(2, 4) || "98", 16) / 255;
  const blue = parseInt(hex.slice(4, 6) || "112", 16) / 255;
  pages.forEach((page: any, index: number) => {
    const pageNo = index + 1;
    if (!selected.includes(pageNo)) return;
    const shown = firstNumber + sequence;
    sequence += 1;
    const label = options.format
      .replace("{n}", formatNumberValue(shown, options.numerals))
      .replace("{t}", formatNumberValue(firstNumber + total - 1, options.numerals));
    // Arabic letters and Indic digits cannot be drawn with the built-in PDF fonts, so the label is
    // laid out here and drawn from outlines where needed.
    const layout = layoutLabel(label, size, font);
    const labelWidth = layout.width;
    const { width, height } = page.getSize();
    const position =
      options.mirror && pageNo % 2 === 0
        ? options.position === "left"
          ? "right"
          : options.position === "right"
            ? "left"
            : "center"
        : options.position;
    const x = position === "left" ? margin : position === "right" ? width - margin - labelWidth : (width - labelWidth) / 2;
    const y = options.vertical === "top" ? height - margin - size : options.vertical === "middle" ? (height - size) / 2 : margin;
    layout.draw(page, { x, y, font, color: pdfLib.rgb(red, green, blue) });
  });
  return selected.length;
}
