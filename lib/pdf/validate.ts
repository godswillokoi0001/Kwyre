import { inflateSync } from "node:zlib";
import { isValidPdfBuffer } from "./browserRender";

/** A4 is 210 × 297 mm = 595.28 × 841.89 pt. */
export const A4_WIDTH_PT = 595.28;
export const A4_HEIGHT_PT = 841.89;
/** US Letter is 612 × 792 pt — the exact wrong size the audit found. */
export const LETTER_WIDTH_PT = 612;
export const LETTER_HEIGHT_PT = 792;

const SIZE_TOLERANCE_PT = 6;

export interface PdfPageSize {
  widthPt: number;
  heightPt: number;
  pages: number;
}

export interface PdfInspection {
  pageCount: number;
  sizes: PdfPageSize[];
  fontCount: number;
  imageCount: number;
  /** True when a text-showing operator (BT … Tj/TJ) was found. */
  hasTextOperators: boolean;
  /** True when inflatable content streams exist or text operators were found. */
  hasTextLayer: boolean;
}

export interface PdfValidation {
  ok: boolean;
  problems: string[];
  warnings: string[];
  inspection: PdfInspection;
}

function isNear(value: number, target: number): boolean {
  return Math.abs(value - target) <= SIZE_TOLERANCE_PT;
}

function isA4(width: number, height: number): boolean {
  return (
    (isNear(width, A4_WIDTH_PT) && isNear(height, A4_HEIGHT_PT)) ||
    // Some producers emit the MediaBox with swapped axes for landscape pages.
    (isNear(width, A4_HEIGHT_PT) && isNear(height, A4_WIDTH_PT))
  );
}

function isLetter(width: number, height: number): boolean {
  return (
    (isNear(width, LETTER_WIDTH_PT) && isNear(height, LETTER_HEIGHT_PT)) ||
    (isNear(width, LETTER_HEIGHT_PT) && isNear(height, LETTER_WIDTH_PT))
  );
}

/** Counts page objects (`/Type /Page`, excluding the `/Pages` tree nodes). */
export function countPdfPages(text: string): number {
  const matches = text.match(/\/Type\s*\/Page(?![sA-Za-z])/g);
  return matches ? matches.length : 0;
}

/**
 * Reads every `/MediaBox [x0 y0 x1 y1]` and turns it into distinct page sizes.
 * Chrome writes one MediaBox per page; inherited page trees are handled by
 * repeating the first box when fewer boxes than pages are found.
 */
export function readPdfPageSizes(text: string, pageCount: number): PdfPageSize[] {
  const counts = new Map<string, PdfPageSize>();
  const boxPattern =
    /\/MediaBox\s*\[\s*(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s*\]/g;
  let match = boxPattern.exec(text);
  while (match) {
    const x0 = Number(match[1]);
    const y0 = Number(match[2]);
    const x1 = Number(match[3]);
    const y1 = Number(match[4]);
    if ([x0, y0, x1, y1].every((value) => Number.isFinite(value))) {
      const width = Math.round(Math.abs(x1 - x0) * 100) / 100;
      const height = Math.round(Math.abs(y1 - y0) * 100) / 100;
      const key = `${width}x${height}`;
      counts.set(key, { widthPt: width, heightPt: height, pages: 1 });
    }
    match = boxPattern.exec(text);
  }

  const sizes = [...counts.values()];
  if (sizes.length === 0) return [];
  const boxes = sizes.length;
  if (pageCount > boxes) {
    sizes[0].pages += pageCount - boxes;
  }
  return sizes;
}

const MAX_STREAMS = 400;
const MAX_INFLATE_BYTES = 24 * 1024 * 1024;

/**
 * Looks inside Flate-compressed content streams for text-showing operators, so
 * a PDF of rasterised pages (no selectable text) is detected rather than
 * accepted because the file opens.
 */
export function detectPdfTextLayer(text: string): boolean {
  if (/\bBT\b[\s\S]{0,4000}?\b(?:Tj|TJ)\b/.test(text)) return true;

  const streamPattern = /stream\r?\n/g;
  let scanned = 0;
  let match = streamPattern.exec(text);
  while (match && scanned < MAX_STREAMS) {
    const start = match.index + match[0].length;
    const end = text.indexOf("endstream", start);
    if (end === -1) break;
    scanned += 1;
    const raw = Buffer.from(text.slice(start, end), "latin1");
    if (raw.byteLength > 0 && raw.byteLength < MAX_INFLATE_BYTES) {
      try {
        const inflated = inflateSync(raw).toString("latin1");
        if (/\bBT\b/.test(inflated) && /\b(?:Tj|TJ)\b/.test(inflated)) return true;
      } catch {
        // Uncompressed or non-Flate stream: check it directly.
        const plain = raw.toString("latin1");
        if (/\bBT\b/.test(plain) && /\b(?:Tj|TJ)\b/.test(plain)) return true;
      }
    }
    match = streamPattern.exec(text);
  }
  return false;
}

export function inspectPdf(bytes: Buffer | Uint8Array): PdfInspection {
  const buf = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
  const text = buf.toString("latin1");
  const pageCount = countPdfPages(text);
  const fontCount = (text.match(/\/BaseFont\s*\/[A-Za-z0-9+._-]+/g) ?? []).length;
  const imageCount = (text.match(/\/Subtype\s*\/Image\b/g) ?? []).length;
  const hasTextOperators = detectPdfTextLayer(text);
  return {
    pageCount,
    sizes: readPdfPageSizes(text, pageCount),
    fontCount,
    imageCount,
    hasTextOperators,
    hasTextLayer: hasTextOperators || fontCount > 0,
  };
}

export interface PdfValidationOptions {
  /** Defaults to 2048 bytes. */
  minBytes?: number;
  /** Require A4 geometry. Defaults to true. */
  requireA4?: boolean;
  /** Require a selectable text layer. Defaults to true. */
  requireText?: boolean;
  /** Warn (not fail) when a page appears image-only. */
  allowImageOnlyPages?: boolean;
}

/**
 * Validates a PDF beyond its file signature: structure, page count, page
 * geometry, embedded fonts and a real text layer. A visually plausible but
 * rasterised or Letter-sized export must not be reported as a success.
 */
export function validatePdfBuffer(
  bytes: Buffer | Uint8Array | null | undefined,
  options: PdfValidationOptions = {},
): PdfValidation {
  const problems: string[] = [];
  const warnings: string[] = [];
  const empty: PdfInspection = {
    pageCount: 0,
    sizes: [],
    fontCount: 0,
    imageCount: 0,
    hasTextOperators: false,
    hasTextLayer: false,
  };

  if (!bytes || bytes.byteLength === 0) {
    return { ok: false, problems: ["The exported file is empty."], warnings, inspection: empty };
  }
  if (!isValidPdfBuffer(bytes, options.minBytes ?? 2048)) {
    return {
      ok: false,
      problems: ["The exported file is not a complete PDF (%PDF- header or %%EOF trailer missing)."],
      warnings,
      inspection: empty,
    };
  }

  const inspection = inspectPdf(bytes);

  if (inspection.pageCount === 0) {
    problems.push("The PDF contains no pages.");
  }
  if (inspection.sizes.length === 0) {
    problems.push("The PDF exposes no page geometry (no /MediaBox).");
  }

  const letterPages = inspection.sizes.filter((size) => isLetter(size.widthPt, size.heightPt));
  if (letterPages.length > 0) {
    const total = letterPages.reduce((sum, size) => sum + size.pages, 0);
    problems.push(
      `Page size is US Letter (${letterPages[0].widthPt}×${letterPages[0].heightPt}pt) on ${total} page(s); the publication must print at A4.`,
    );
  }

  if (options.requireA4 !== false && inspection.sizes.length > 0) {
    const a4Pages = inspection.sizes.filter((size) => isA4(size.widthPt, size.heightPt));
    const totalA4 = a4Pages.reduce((sum, size) => sum + size.pages, 0);
    if (totalA4 === 0) {
      const found = inspection.sizes
        .map((size) => `${size.widthPt}×${size.heightPt}pt`)
        .join(", ");
      problems.push(`Page size is not A4 (found ${found}).`);
    }
  }

  if (options.requireText !== false) {
    if (inspection.fontCount === 0) {
      problems.push("No embedded fonts were found, so the text layer is missing.");
    }
    if (!inspection.hasTextOperators) {
      problems.push("No selectable text was found; the pages appear rasterised.");
    }
  } else if (!inspection.hasTextOperators && inspection.imageCount > 0) {
    warnings.push("Some pages appear image-only; verify the text is selectable.");
  }

  if (options.allowImageOnlyPages !== true && inspection.hasTextOperators === false && inspection.imageCount > 0) {
    warnings.push("The file contains page images but no detected text operators.");
  }

  return { ok: problems.length === 0, problems, warnings, inspection };
}

/** Human-readable summary used in API errors and export receipts. */
export function describePdf(pdf: PdfInspection): string {
  const size = pdf.sizes[0]
    ? `${pdf.sizes[0].widthPt}×${pdf.sizes[0].heightPt}pt`
    : "unknown size";
  return `${pdf.pageCount} page(s), ${size}, ${pdf.fontCount} font(s), ${
    pdf.hasTextOperators ? "text layer present" : "no text layer"
  }, ${pdf.imageCount} image(s)`;
}
