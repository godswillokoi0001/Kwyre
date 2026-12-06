import { deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { inspectPdf, validatePdfBuffer } from "@/lib/pdf/validate";

interface FixtureOptions {
  width?: number;
  height?: number;
  pages?: number;
  text?: string | null;
  font?: boolean;
  padTo?: number;
}

/** Builds a real, parseable PDF (uncompressed objects + one Flate content stream). */
function makePdf(options: FixtureOptions = {}): Buffer {
  const {
    width = 595.28,
    height = 841.89,
    pages = 1,
    text = "BT /F1 12 Tf (Hello reader) Tj ET",
    font = true,
    padTo = 4096,
  } = options;

  const fontObj = 3 + pages;
  const contentObj = font ? fontObj + 1 : fontObj;
  const objects: string[] = [];
  const kids = Array.from({ length: pages }, (_, index) => `${3 + index} 0 R`).join(" ");
  objects.push("<< /Type /Catalog /Pages 2 0 R >>");
  objects.push(`<< /Type /Pages /Kids [${kids}] /Count ${pages} >>`);
  for (let index = 0; index < pages; index += 1) {
    const fontRef = font ? `/Font << /F1 ${fontObj} 0 R >>` : "";
    objects.push(
      `<< /Type /Page /Parent 2 0 R /Resources << ${fontRef} >> /MediaBox [0 0 ${width} ${height}] /Contents ${contentObj} 0 R >>`,
    );
  }
  if (font) objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");

  const content = Buffer.from(text ?? "", "latin1");
  const compressed = deflateSync(content);

  const chunks: Buffer[] = [];
  const push = (value: string | Buffer) =>
    chunks.push(Buffer.isBuffer(value) ? value : Buffer.from(value, "latin1"));

  push("%PDF-1.7\n");
  objects.forEach((body, index) => {
    push(`${index + 1} 0 obj\n${body}\nendobj\n`);
  });
  push(`${contentObj} 0 obj\n<< /Length ${compressed.byteLength} /Filter /FlateDecode >>\nstream\n`);
  push(compressed);
  push("\nendstream\nendobj\n");
  const trailer = Buffer.from(
    `trailer\n<< /Root 1 0 R >>\nstartxref\n0\n%%EOF\n`,
    "latin1",
  );

  let pdf = Buffer.concat(chunks);
  // Padding must sit before the trailer so %%EOF stays inside the tail window.
  const padLength = padTo - pdf.byteLength - trailer.byteLength;
  if (padLength > 4) {
    pdf = Buffer.concat([pdf, Buffer.from(`%${"p".repeat(padLength - 3)}\n`, "latin1")]);
  }
  return Buffer.concat([pdf, trailer]);
}

describe("PDF validation beyond the file signature", () => {
  it("accepts an A4 PDF with embedded fonts and a selectable text layer", () => {
    const pdf = makePdf();
    const result = validatePdfBuffer(pdf);
    expect(result.ok).toBe(true);
    expect(result.inspection.pageCount).toBe(1);
    expect(result.inspection.sizes[0].widthPt).toBeCloseTo(595.28, 1);
    expect(result.inspection.sizes[0].heightPt).toBeCloseTo(841.89, 1);
    expect(result.inspection.fontCount).toBeGreaterThan(0);
    expect(result.inspection.hasTextOperators).toBe(true);
  });

  it("counts every page", () => {
    const result = validatePdfBuffer(makePdf({ pages: 6 }));
    expect(result.ok).toBe(true);
    expect(result.inspection.pageCount).toBe(6);
  });

  it("rejects US-Letter page geometry, the exact export bug", () => {
    const result = validatePdfBuffer(makePdf({ width: 612, height: 792 }));
    expect(result.ok).toBe(false);
    expect(result.problems.join(" ")).toContain("US Letter");
  });

  it("rejects a rasterised PDF with no text operators", () => {
    const result = validatePdfBuffer(makePdf({ text: "q 100 0 0 100 0 0 cm /Im1 Do Q" }));
    expect(result.ok).toBe(false);
    expect(result.problems.join(" ")).toMatch(/selectable text|rasterised/i);
  });

  it("rejects a PDF without embedded fonts", () => {
    const result = validatePdfBuffer(makePdf({ font: false }));
    expect(result.ok).toBe(false);
    expect(result.problems.join(" ")).toContain("embedded fonts");
  });

  it("rejects a truncated or empty export", () => {
    expect(validatePdfBuffer(Buffer.alloc(0)).ok).toBe(false);
    expect(validatePdfBuffer(Buffer.from("%PDF-1.7\nno trailer")).ok).toBe(false);
    expect(validatePdfBuffer(makePdf({ padTo: 64 })).ok).toBe(false);
  });

  it("inspects fonts, images and geometry without throwing", () => {
    const inspection = inspectPdf(makePdf({ text: "BT (x) Tj ET" }));
    expect(inspection.hasTextOperators).toBe(true);
    expect(inspection.imageCount).toBe(0);
  });
});
