import { describe, expect, it } from "vitest";
import { inspectPdfDocument, validatePdfDocument } from "@/lib/pdf/validate";

const A4: [number, number] = [595.28, 841.89];
const LETTER: [number, number] = [612, 792];

interface PageSpec {
  size?: [number, number];
  /** Text lines, or false for a page with no text. */
  text?: string[] | false;
  image?: boolean;
}

interface BuildOptions {
  pages: PageSpec[];
  /** Attach a FontFile2 stream to the font. Defaults to true. */
  embeddedFont?: boolean;
}

function escapePdfText(value: string): string {
  return value.replace(/[\\()]/g, (character) => `\\${character}`);
}

function stream(dictionary: string, data: Buffer): Buffer {
  return Buffer.concat([
    Buffer.from(`<< ${dictionary} /Length ${data.length} >>\nstream\n`, "latin1"),
    data,
    Buffer.from("\nendstream", "latin1"),
  ]);
}

/**
 * Writes a real PDF with a correct xref table. Hand-built so the validator is
 * tested against an exact page graph (embedded font program, image XObjects,
 * blank pages, mixed geometry) without depending on a browser.
 */
function buildPdf(options: BuildOptions): Buffer {
  let nextId = 3;
  const pages = options.pages.map((spec) => {
    const pageId = nextId++;
    const contentId = nextId++;
    const xobjectId = spec.image ? nextId++ : null;
    return { spec, pageId, contentId, xobjectId };
  });
  const fontId = nextId++;
  const fontFileId = nextId++;
  const descriptorId = nextId++;

  const bodies = new Map<number, Buffer>();
  bodies.set(
    1,
    Buffer.from("<< /Type /Catalog /Pages 2 0 R >>", "latin1"),
  );
  bodies.set(
    2,
    Buffer.from(
      `<< /Type /Pages /Kids [${pages.map((page) => `${page.pageId} 0 R`).join(" ")}] /Count ${pages.length} >>`,
      "latin1",
    ),
  );

  for (const page of pages) {
    const [width, height] = page.spec.size ?? A4;
    const resources = [
      `<< /Font << /F1 ${fontId} 0 R >>`,
      page.xobjectId ? ` /XObject << /Im1 ${page.xobjectId} 0 R >>` : "",
      " >>",
    ].join("");
    bodies.set(
      page.pageId,
      Buffer.from(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources ${resources} /Contents ${page.contentId} 0 R >>`,
        "latin1",
      ),
    );

    const operations: string[] = [];
    const lines = page.spec.text === false ? [] : page.spec.text ?? ["Body text for the text layer."];
    if (lines.length > 0) {
      operations.push("BT /F1 14 Tf 18 TL 56 780 Td");
      for (const line of lines) operations.push(`(${escapePdfText(line)}) Tj T*`);
      operations.push("ET");
    }
    if (page.spec.image) {
      operations.push("q 200 0 0 200 56 300 cm /Im1 Do Q");
    }
    bodies.set(
      page.contentId,
      stream("", Buffer.from(`${operations.join("\n")}\n`, "latin1")),
    );

    if (page.xobjectId) {
      bodies.set(
        page.xobjectId,
        stream(
          "/Type /XObject /Subtype /Image /Width 1 /Height 1 /ColorSpace /DeviceRGB /BitsPerComponent 8",
          Buffer.from([10, 40, 90]),
        ),
      );
    }
  }

  const descriptor = options.embeddedFont === false
    ? ""
    : ` /FontDescriptor ${descriptorId} 0 R`;
  bodies.set(
    fontId,
    Buffer.from(
      `<< /Type /Font /Subtype /Type1 /BaseFont /OpenSans ${descriptor} >>`,
      "latin1",
    ),
  );
  bodies.set(
    descriptorId,
    Buffer.from(
      `<< /Type /FontDescriptor /FontName /OpenSans /Flags 4 /FontBBox [0 -200 1000 900] /ItalicAngle 0 /Ascent 800 /Descent -200 /CapHeight 700 /StemV 80 /FontFile2 ${fontFileId} 0 R >>`,
      "latin1",
    ),
  );
  bodies.set(
    fontFileId,
    stream("", Buffer.from([0, 1, 0, 0, 0, 2, 0, 3])),
  );

  let output = "%PDF-1.7\n";
  const offsets = new Map<number, number>();
  for (let id = 1; id < nextId; id += 1) {
    const body = bodies.get(id);
    if (!body) throw new Error(`Missing PDF object ${id}`);
    offsets.set(id, Buffer.byteLength(output, "latin1"));
    output += `${id} 0 obj\n${body.toString("latin1")}\nendobj\n`;
  }

  const xrefOffset = Buffer.byteLength(output, "latin1");
  let xref = `xref\n0 ${nextId}\n0000000000 65535 f \n`;
  for (let id = 1; id < nextId; id += 1) {
    xref += `${String(offsets.get(id)).padStart(10, "0")} 00000 n \n`;
  }
  output += `${xref}trailer\n<< /Size ${nextId} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(output, "latin1");
}

describe("deep PDF validation (parsed page graph)", () => {
  it("accepts a complete A4 publication with embedded fonts and selectable text", async () => {
    const pdf = buildPdf({
      pages: Array.from({ length: 6 }, (_, index) => ({
        text: [
          `Chapter ${index + 1}`,
          "A measured publication page with selectable body text.",
        ],
      })),
    });

    const inspection = await inspectPdfDocument(pdf);
    expect(inspection).not.toBeNull();
    expect(inspection?.pageCount).toBe(6);
    expect(inspection?.pages).toHaveLength(6);
    expect(inspection?.embeddedFontFileCount).toBeGreaterThan(0);
    expect(inspection?.hasTextOperators).toBe(true);
    expect(inspection?.blankPages).toEqual([]);

    const result = await validatePdfDocument(pdf);
    expect(result.problems).toEqual([]);
    expect(result.ok).toBe(true);
  });

  it("rejects every non-A4 page, not just files with no A4 page", async () => {
    const pdf = buildPdf({
      pages: [{ text: ["One"], size: LETTER }, { text: ["Two"], size: LETTER }],
    });
    const result = await validatePdfDocument(pdf);
    expect(result.ok).toBe(false);
    expect(result.problems.join(" ")).toContain("US Letter");
  });

  it("detects mixed page sizes", async () => {
    const pdf = buildPdf({
      pages: [{ text: ["One"] }, { text: ["Two"] }, { text: ["Three"], size: LETTER }],
    });
    const result = await validatePdfDocument(pdf);
    expect(result.ok).toBe(false);
    expect(result.problems.join(" ")).toContain("mixes page sizes");
  });

  it("detects a blank page", async () => {
    const pdf = buildPdf({
      pages: [{ text: ["One"] }, { text: false }, { text: ["Three"] }],
    });
    const inspection = await inspectPdfDocument(pdf);
    expect(inspection?.blankPages).toEqual([2]);
    const result = await validatePdfDocument(pdf);
    expect(result.ok).toBe(false);
    expect(result.problems.join(" ")).toContain("blank page");
  });

  it("detects an image-only page with no selectable text", async () => {
    const pdf = buildPdf({
      pages: [{ text: ["One"] }, { text: false, image: true }, { text: ["Three"] }],
    });
    const inspection = await inspectPdfDocument(pdf);
    expect(inspection?.imageOnlyPages).toEqual([2]);
    // An image-only page has content, so it is not blank.
    expect(inspection?.blankPages).toEqual([]);
    const result = await validatePdfDocument(pdf);
    expect(result.ok).toBe(false);
    expect(result.problems.join(" ")).toContain("image-only page");
  });

  it("requires an embedded font program, not just a /BaseFont entry", async () => {
    const pdf = buildPdf({
      pages: [{ text: ["One"] }, { text: ["Two"] }],
      embeddedFont: false,
    });
    const inspection = await inspectPdfDocument(pdf);
    expect(inspection?.fontCount).toBeGreaterThan(0);
    expect(inspection?.embeddedFontFileCount).toBe(0);

    const result = await validatePdfDocument(pdf);
    expect(result.ok).toBe(false);
    expect(result.problems.join(" ")).toMatch(/embedded font program/i);
  });

  it("reports an unparseable or truncated file instead of guessing", async () => {
    const complete = buildPdf({ pages: [{ text: ["One"] }] });
    const truncated = complete.subarray(0, Math.floor(complete.length / 2));
    const truncatedResult = await validatePdfDocument(truncated);
    expect(truncatedResult.ok).toBe(false);
    expect(truncatedResult.problems.length).toBeGreaterThan(0);

    const corrupt = Buffer.concat([
      Buffer.from("%PDF-1.7\n", "utf8"),
      Buffer.alloc(4096, 7),
      Buffer.from("\n%%EOF", "utf8"),
    ]);
    const corruptResult = await validatePdfDocument(corrupt);
    expect(corruptResult.ok).toBe(false);
    expect(corruptResult.problems.length).toBeGreaterThan(0);
  });

  it("handles a long publication without truncating the inspection", async () => {
    const pdf = buildPdf({
      pages: Array.from({ length: 60 }, (_, index) => ({
        text: [`Page ${index + 1}`, "Long publication body text."],
      })),
    });
    const inspection = await inspectPdfDocument(pdf);
    expect(inspection?.pageCount).toBe(60);
    expect(inspection?.pages).toHaveLength(60);

    const result = await validatePdfDocument(pdf);
    expect(result.ok).toBe(true);
    expect(result.inspection.pageCount).toBe(60);
  });
});
