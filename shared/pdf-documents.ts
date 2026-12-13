/** PDF and HTML-to-PDF building blocks used by the merge, images and ID-card tools. */
import { type IdCardLayout } from "./id-card";
import { base64ToBytes, bytesToBase64 } from "./pdf-encoding";
import { normalizeRotation } from "./workflow-files";

type PdfLibLike = { PDFDocument: any };

/** Joins PDFs (given as base64 readers) in order and returns the merged file as base64. */
export async function mergePdfsToBase64(options: {
  pdfLib: PdfLibLike;
  count: number;
  readBase64: (index: number) => Promise<string>;
  onEach?: (index: number) => void;
}): Promise<{ base64: string; pages: number }> {
  const merged = await options.pdfLib.PDFDocument.create();
  for (let index = 0; index < options.count; index++) {
    options.onEach?.(index);
    const source = await options.pdfLib.PDFDocument.load(base64ToBytes(await options.readBase64(index)));
    const pages = await merged.copyPages(source, source.getPageIndices());
    pages.forEach((page: unknown) => merged.addPage(page));
  }
  return { base64: bytesToBase64(await merged.save()), pages: merged.getPageCount() };
}

export type ImagePageInput = { base64: string; mimeType?: string; rotation?: number };

/** One full-bleed page per image; `fill` crops to cover, anything else keeps the whole image. */
export function imagesToPdfHtml(images: ImagePageInput[], fit: "fill" | "fit" | string): string {
  const imageMarkup = images
    .map(
      (image) =>
        `<section class="rotate-${normalizeRotation(image.rotation)}"><img src="data:${image.mimeType || "image/jpeg"};base64,${image.base64}" /></section>`,
    )
    .join("");
  const objectFit = fit === "fill" ? "cover" : "contain";
  return `<html><head><meta name="viewport" content="width=device-width, initial-scale=1"/><style>@page{margin:0}body{margin:0;background:#fff}section{page-break-after:always;width:100%;height:100vh;display:flex;align-items:center;justify-content:center;overflow:hidden}section:last-child{page-break-after:auto}img{width:100%;height:100%;object-fit:${objectFit};transform-origin:center}section.rotate-90 img,section.rotate-270 img{width:100vh;height:100vw}section.rotate-90 img{transform:rotate(90deg)}section.rotate-180 img{transform:rotate(180deg)}section.rotate-270 img{transform:rotate(270deg)}</style></head><body>${imageMarkup}</body></html>`;
}

/** Two A4 pages (front, back) with the card repeated `layout.copies` times on each. */
export function idCardHtml(options: {
  layout: IdCardLayout;
  frontDataUri: string;
  backDataUri: string;
  frontRotation: number;
  backRotation: number;
  isArabic: boolean;
}): string {
  const { layout, isArabic } = options;
  const cards = (uri: string, transform = "none", rotation = 0) => {
    const imageTransform =
      [rotation ? `rotate(${rotation}deg)` : null, transform !== "none" ? transform : null].filter(Boolean).join(" ") || "none";
    return Array.from({ length: layout.copies }, () => `<div class="card"><img style="transform:${imageTransform}" src="${uri}"/></div>`).join("");
  };
  return `<html><head><meta name="viewport" content="width=device-width, initial-scale=1"/><style>@page{size:A4;margin:0}body{margin:0;background:#fff}.page{box-sizing:border-box;width:210mm;height:297mm;padding:${layout.marginMm}mm;display:flex;flex-direction:column;align-items:center;justify-content:center;page-break-after:always;break-after:page}.page:last-child{page-break-after:auto;break-after:auto}.grid{width:100%;height:100%;display:grid;grid-template-columns:repeat(${layout.columns},${layout.cardWidthMm}mm);grid-auto-rows:${layout.cardHeightMm}mm;align-content:center;justify-content:center;gap:0}.card{width:${layout.cardWidthMm}mm;height:${layout.cardHeightMm}mm;display:flex;align-items:center;justify-content:center;border:0.4mm solid #555;border-radius:2mm;overflow:hidden}.card img{width:100%;height:100%;object-fit:cover}.label{font:10px Arial;color:#334155;margin-top:2mm}</style></head><body><main class="page"><div class="grid">${cards(options.frontDataUri, "none", normalizeRotation(options.frontRotation))}</div><div class="label">${isArabic ? `الوجه الأمامي — ${layout.copies} نسخة` : `Front — ${layout.copies} copies`}</div></main><main class="page"><div class="grid">${cards(options.backDataUri, layout.backTransform, normalizeRotation(options.backRotation))}</div><div class="label">${isArabic ? `الوجه الخلفي — ${layout.copies} نسخة` : `Back — ${layout.copies} copies`}</div></main></body></html>`;
}
