/**
 * Draws short labels (page numbers) on a PDF page.
 *
 * PDF's built-in fonts cannot encode Arabic letters or Arabic-Indic digits, and pdf-lib throws
 * when asked to draw them. So Latin text and Western digits are drawn as real text with the font
 * the caller gives, and Arabic letters and Indic digits are drawn from the outlines in
 * arabic-glyphs.ts (joined, shaped and ordered right to left here).
 */
import { ARABIC_FORMS, ARABIC_LIGATURES, ARABIC_SPACE, ARABIC_UPM, type ArabicGlyph } from "./arabic-glyphs";

export type LabelFont = { widthOfTextAtSize(text: string, size: number): number };
export type LabelPage = {
  drawText(text: string, options: { x: number; y: number; size: number; font: any; color?: any }): void;
  drawSvgPath(path: string, options: { x: number; y: number; scale: number; color?: any }): void;
};

const INDIC_DIGIT = /[٠-٩]/;
const ARABIC_RANGE = /[؀-ۿ]/;
const LATIN_RUN = /[A-Za-z0-9]/;
const TASHKEEL = /[ً-ٰٟ]/g;

const isArabicLetter = (ch: string) => ARABIC_RANGE.test(ch) && !INDIC_DIGIT.test(ch) && ch in ARABIC_FORMS && ch !== "،" && ch !== "؟";
const joinsNext = (ch: string) => Boolean(ARABIC_FORMS[ch]?.[1]);
const joinsPrevious = (ch: string) => Boolean(ARABIC_FORMS[ch]?.[3]);

/** True when the text has Arabic letters or Arabic-Indic digits, so it needs the outlines. */
export function needsArabicOutlines(text: string): boolean {
  return ARABIC_RANGE.test(text);
}

type Atom =
  | { kind: "arabic"; glyphs: ArabicGlyph[] }
  | { kind: "digits"; glyphs: ArabicGlyph[] }
  | { kind: "glyph"; glyphs: ArabicGlyph[] }
  | { kind: "latin"; text: string }
  | { kind: "space" };

/** Shapes one Arabic word (letters only) into glyphs in logical order. */
function shapeWord(word: string): ArabicGlyph[] {
  const letters = Array.from(word);
  const out: ArabicGlyph[] = [];
  for (let i = 0; i < letters.length; i += 1) {
    const ch = letters[i];
    const previousJoins = i > 0 && joinsNext(letters[i - 1]);
    const pair = ch + (letters[i + 1] ?? "");
    const ligature = ARABIC_LIGATURES[pair];
    if (ligature) {
      const glyph = ligature[previousJoins ? 1 : 0] ?? ligature[0];
      if (glyph) {
        out.push(glyph);
        i += 1;
        continue;
      }
    }
    const nextJoins = i + 1 < letters.length && joinsPrevious(letters[i + 1]) && joinsNext(ch);
    const previousJoinsHere = previousJoins && joinsPrevious(ch);
    const form = previousJoinsHere && nextJoins ? 2 : previousJoinsHere ? 3 : nextJoins ? 1 : 0;
    const forms = ARABIC_FORMS[ch];
    const glyph = forms?.[form] ?? forms?.[0];
    if (glyph) out.push(glyph);
  }
  return out;
}

function toAtoms(text: string): Atom[] {
  const atoms: Atom[] = [];
  const chars = Array.from(text.replace(TASHKEEL, ""));
  let i = 0;
  while (i < chars.length) {
    const ch = chars[i];
    if (isArabicLetter(ch)) {
      let word = "";
      while (i < chars.length && isArabicLetter(chars[i])) word += chars[i++];
      atoms.push({ kind: "arabic", glyphs: shapeWord(word) });
    } else if (INDIC_DIGIT.test(ch)) {
      const glyphs: ArabicGlyph[] = [];
      while (i < chars.length && INDIC_DIGIT.test(chars[i])) {
        const glyph = ARABIC_FORMS[chars[i]]?.[0];
        if (glyph) glyphs.push(glyph);
        i += 1;
      }
      atoms.push({ kind: "digits", glyphs });
    } else if (ch === "،" || ch === "؟") {
      const glyph = ARABIC_FORMS[ch]?.[0];
      if (glyph) atoms.push({ kind: "glyph", glyphs: [glyph] });
      i += 1;
    } else if (ch === " ") {
      atoms.push({ kind: "space" });
      i += 1;
    } else if (LATIN_RUN.test(ch)) {
      let run = "";
      while (i < chars.length && LATIN_RUN.test(chars[i])) run += chars[i++];
      atoms.push({ kind: "latin", text: run });
    } else {
      atoms.push({ kind: "latin", text: ch });
      i += 1;
    }
  }
  return atoms;
}

export type PlacedItem = { kind: Atom["kind"]; text: string; x: number; width: number };
export type LabelLayout = {
  width: number;
  items: PlacedItem[];
  rtl: boolean;
  draw(page: LabelPage, options: { x: number; y: number; font: any; color?: any }): void;
};

/**
 * Lays a label out and returns how wide it is and how to draw it. Text without Arabic letters is
 * laid out left to right in the order it was written, exactly as before ("- ٧ -", "١٢ / ٣٠"),
 * so the page looks like the format the person typed. Text with Arabic letters reads right to
 * left ("صفحة ١٢ من ٣٠"); Latin words and numbers stay left to right inside it.
 */
export function layoutLabel(text: string, size: number, font: LabelFont): LabelLayout {
  const scale = size / ARABIC_UPM;
  const atoms = needsArabicOutlines(text) ? toAtoms(text) : [{ kind: "latin", text } as Atom];
  const hasLetters = atoms.some((atom) => atom.kind === "arabic");
  const rtl = hasLetters;
  const glyphWidth = (glyphs: ArabicGlyph[]) => glyphs.reduce((sum, glyph) => sum + glyph.w, 0) * scale;
  const spaceWidth = ARABIC_SPACE * scale;

  // PDF's built-in fonts throw on characters they cannot encode (emoji, other scripts). Drop those
  // instead of failing the whole document.
  const encodable = (value: string) => {
    try {
      font.widthOfTextAtSize(value, size);
      return true;
    } catch {
      return false;
    }
  };
  const safe = (value: string) => (encodable(value) ? value : Array.from(value).filter(encodable).join(""));
  for (const atom of atoms) if (atom.kind === "latin") atom.text = safe(atom.text);

  const measured = atoms
    .filter((atom) => atom.kind !== "latin" || atom.text.length > 0)
    .map((atom) => ({
      atom,
      width:
        atom.kind === "space"
          ? spaceWidth
          : atom.kind === "latin"
            ? font.widthOfTextAtSize(atom.text, size)
            : glyphWidth(atom.glyphs),
    }));
  const ordered = rtl ? [...measured].reverse() : measured;
  let cursor = 0;
  const items: PlacedItem[] = ordered.map(({ atom, width }) => {
    const item: PlacedItem = {
      kind: atom.kind,
      text: atom.kind === "latin" ? atom.text : atom.kind === "space" ? " " : "",
      x: cursor,
      width,
    };
    cursor += width;
    return item;
  });
  const lookup = new Map<PlacedItem, Atom>(items.map((item, index): [PlacedItem, Atom] => [item, ordered[index].atom]));

  return {
    width: cursor,
    items,
    rtl,
    draw(page, { x, y, font: pdfFont, color }) {
      for (const item of items) {
        const atom = lookup.get(item)!;
        if (atom.kind === "space") continue;
        if (atom.kind === "latin") {
          page.drawText(atom.text, { x: x + item.x, y, size, font: pdfFont, color });
          continue;
        }
        // Arabic words read right to left, so the first letter sits at the right edge of the word.
        // Digits and single marks read left to right.
        let pen = atom.kind === "arabic" ? item.x + item.width : item.x;
        for (const glyph of atom.glyphs) {
          if (atom.kind === "arabic") pen -= glyph.w * scale;
          if (glyph.d) page.drawSvgPath(glyph.d, { x: x + pen, y, scale, color });
          if (atom.kind !== "arabic") pen += glyph.w * scale;
        }
      }
    },
  };
}
