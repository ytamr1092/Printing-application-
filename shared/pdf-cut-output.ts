/** Builds the PDF files for the split and crop tools; the caller supplies file writing. */
import { displayRectToPdfBox, rangePageIndexes, type CropRect, type PageRange } from "./pdf-cut";
import { base64ToBytes, bytesToBase64 } from "./pdf-encoding";

export type CutRequest =
  | { mode: "split"; ranges: PageRange[] }
  | { mode: "keep"; ranges: PageRange[] }
  | { mode: "crop"; rect: CropRect; scope: "page" | "all"; pageIndex: number };

/** Returns the written file URIs in order. Writes nothing for an empty split. */
export async function buildCutFiles(options: {
  pdfLib: { PDFDocument: any };
  sourceBase64: string;
  request: CutRequest;
  folder: string;
  stamp: number;
  writeBase64: (uri: string, base64: string) => Promise<void>;
  onSaving?: () => void;
}): Promise<string[]> {
  const { PDFDocument } = options.pdfLib;
  const source = await PDFDocument.load(base64ToBytes(options.sourceBase64));
  const outputs: string[] = [];
  const writePdf = async (document: any, fileName: string) => {
    const uri = `${options.folder}${fileName}`;
    await options.writeBase64(uri, bytesToBase64(await document.save()));
    outputs.push(uri);
  };
  const request = options.request;
  if (request.mode === "keep") {
    // Every chosen range goes into ONE file, in the order written.
    const output = await PDFDocument.create();
    const indexes = request.ranges.flatMap(rangePageIndexes);
    const copied = await output.copyPages(source, indexes);
    copied.forEach((page: any) => output.addPage(page));
    options.onSaving?.();
    await writePdf(output, `PrintPilot-Selected-${options.stamp}.pdf`);
    return outputs;
  }
  if (request.mode === "split") {
    for (const [index, range] of request.ranges.entries()) {
      const output = await PDFDocument.create();
      const copied = await output.copyPages(source, rangePageIndexes(range));
      copied.forEach((page: any) => output.addPage(page));
      options.onSaving?.();
      await writePdf(output, `PrintPilot-Part${index + 1}-p${range.from}-${range.to}-${options.stamp}.pdf`);
    }
    return outputs;
  }
  const applyCrop = (page: any) => {
    const box = displayRectToPdfBox(request.rect, page.getCropBox(), page.getRotation().angle);
    page.setCropBox(box.x, box.y, box.width, box.height);
    page.setMediaBox(box.x, box.y, box.width, box.height);
  };
  if (request.scope === "page") {
    const output = await PDFDocument.create();
    const [page] = await output.copyPages(source, [request.pageIndex]);
    applyCrop(page);
    output.addPage(page);
    options.onSaving?.();
    await writePdf(output, `PrintPilot-Crop-p${request.pageIndex + 1}-${options.stamp}.pdf`);
  } else {
    source.getPages().forEach(applyCrop);
    options.onSaving?.();
    await writePdf(source, `PrintPilot-Crop-${options.stamp}.pdf`);
  }
  return outputs;
}
