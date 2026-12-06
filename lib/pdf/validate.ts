import { inflateSync } from "node:zlib";
import {
  decodePDFRawStream,
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFRawStream,
} from "pdf-lib";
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

export interface PdfPageReport {
  /** 1-based page number as a reader sees it. */
  page: number;
  widthPt: number;
  heightPt: number;
  /** Unescaped characters drawn with Tj/TJ. */
  textChars: number;
  hasTextOps: boolean;
  imageCount: number;
  /** Fonts on this page that carry an embedded font program. */
  embeddedFonts: number;
  /** Vector drawing operators (rules, shapes) — used to spot blank pages. */
  hasGraphics: boolean;
  blank: boolean;
  imageOnly: boolean;
}

export interface PdfInspection {
  pageCount: number;
  sizes: PdfPageSize[];
  /** `/BaseFont` entries, including non-embedded standard fonts. */
  fontCount: number;
  imageCount: number;
  /** True when a text-showing operator (BT … Tj/TJ) was found. */
  hasTextOperators: boolean;
  /** True when inflatable content streams exist or text operators were found. */
  hasTextLayer: boolean;
  /** Deep fields, present when the document was parsed page by page. */
  embeddedFontFileCount?: number;
  pages?: PdfPageReport[];
  mixedSizes?: boolean;
  blankPages?: number[];
  imageOnlyPages?: number[];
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
    (isNear(width, LETTER_HEIGHT_PT) && isNear(width, LETTER_WIDTH_PT))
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

/** Fast structural inspection (no page-by-page parse). Used by unit tests. */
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

// ---------------------------------------------------------------------------
// Deep inspection (pdf-lib)
// ---------------------------------------------------------------------------

function streamSource(stream: unknown): string {
  if (stream instanceof PDFRawStream) {
    try {
      return Buffer.from(decodePDFRawStream(stream).decode()).toString("latin1");
    } catch {
      return "";
    }
  }
  return "";
}

function contentText(doc: PDFDocument, content: unknown): string {
  if (!content) return "";
  if (content instanceof PDFArray) {
    return content
      .asArray()
      .map((entry) => streamSource(doc.context.lookup(entry)))
      .join("\n");
  }
  if (content instanceof PDFRawStream) return streamSource(content);
  return streamSource(doc.context.lookup(content as never));
}

/**
 * Counts text actually drawn by Tj/TJ, including hex strings (`<41 42> Tj`),
 * which is how Chrome and pdf-lib commonly encode glyph runs.
 */
function countLiteralChars(content: string): number {
  let chars = 0;
  const literal = /\(((?:\\.|[^()\\])*)\)\s*(?:Tj|'|")/g;
  let match = literal.exec(content);
  while (match) {
    chars += match[1].replace(/\\([nrtbf()\\])/g, "$1").length;
    match = literal.exec(content);
  }
  const hex = /<([0-9A-Fa-f\s]+)>\s*(?:Tj|'|")/g;
  let hexMatch = hex.exec(content);
  while (hexMatch) {
    const digits = hexMatch[1].replace(/\s+/g, "");
    // Two hex digits per byte; assume single-byte glyphs for a length estimate.
    chars += Math.floor(digits.length / 2);
    hexMatch = hex.exec(content);
  }
  // TJ arrays: count both literal and hex strings inside them.
  const arrayPattern = /\[((?:\\.|[^\]])*)\]\s*TJ/g;
  let array = arrayPattern.exec(content);
  while (array) {
    const items = array[1].match(/\((?:\\.|[^()\\])*\)|<[0-9A-Fa-f\s]+>/g) ?? [];
    for (const item of items) {
      if (item.startsWith("<")) chars += Math.floor(item.slice(1, -1).replace(/\s+/g, "").length / 2);
      else chars += item.slice(1, -1).length;
    }
    array = arrayPattern.exec(content);
  }
  return chars;
}

function resourceDict(doc: PDFDocument, page: ReturnType<PDFDocument["getPage"]>): PDFDict | undefined {
  const resources = page.node.Resources();
  return resources instanceof PDFDict ? resources : undefined;
}

function embeddedFontCount(doc: PDFDocument, fonts: PDFDict | undefined): number {
  if (!fonts) return 0;
  let embedded = 0;
  for (const [, value] of fonts.entries()) {
    const font = doc.context.lookup(value);
    if (!(font instanceof PDFDict)) continue;
    const descriptor = font.lookupMaybe(PDFName.of("FontDescriptor"), PDFDict);
    if (!descriptor) continue;
    if (
      descriptor.has(PDFName.of("FontFile")) ||
      descriptor.has(PDFName.of("FontFile2")) ||
      descriptor.has(PDFName.of("FontFile3"))
    ) {
      embedded += 1;
    }
  }
  return embedded;
}

function imageCountOf(doc: PDFDocument, xobjects: PDFDict | undefined): number {
  if (!xobjects) return 0;
  let images = 0;
  for (const [, value] of xobjects.entries()) {
    const object = doc.context.lookup(value);
    // Image XObjects are streams, not plain dictionaries.
    const dict =
      object instanceof PDFDict
        ? object
        : object instanceof PDFRawStream
          ? object.dict
          : null;
    if (!dict) continue;
    const subtype = dict.get(PDFName.of("Subtype"));
    if (subtype instanceof PDFName && subtype.asString() === "/Image") images += 1;
  }
  return images;
}

/**
 * Parses the real PDF object graph: page count, per-page geometry, embedded
 * font programs, text operators, images and blank pages. Returns null when the
 * file cannot be parsed at all, which is itself a failed export.
 */
export async function inspectPdfDocument(
  bytes: Buffer | Uint8Array,
): Promise<PdfInspection | null> {
  try {
    return await inspectPdfDocumentUnsafe(bytes);
  } catch {
    // A file that parses far enough to throw while walking pages is corrupt.
    return null;
  }
}

async function inspectPdfDocumentUnsafe(
  bytes: Buffer | Uint8Array,
): Promise<PdfInspection | null> {
  let doc: PDFDocument;
  try {
    doc = await PDFDocument.load(bytes, {
      ignoreEncryption: true,
      updateMetadata: false,
      throwOnInvalidObject: false,
    });
  } catch {
    return null;
  }

  const pageCount = doc.getPageCount();
  const pages: PdfPageReport[] = [];
  const sizes = new Map<string, PdfPageSize>();
  let embeddedTotal = 0;
  let imageTotal = 0;
  let baseFontTotal = 0;

  for (let index = 0; index < pageCount; index += 1) {
    const page = doc.getPage(index);
    const { width, height } = page.getSize();
    const widthPt = Math.round(width * 100) / 100;
    const heightPt = Math.round(height * 100) / 100;
    const key = `${widthPt}x${heightPt}`;
    const existing = sizes.get(key);
    if (existing) existing.pages += 1;
    else sizes.set(key, { widthPt, heightPt, pages: 1 });

    const resources = resourceDict(doc, page);
    const fonts = resources?.lookupMaybe(PDFName.of("Font"), PDFDict);
    const xobjects = resources?.lookupMaybe(PDFName.of("XObject"), PDFDict);
    const embedded = embeddedFontCount(doc, fonts);
    if (fonts) baseFontTotal += fonts.entries().length;
    const images = imageCountOf(doc, xobjects);
    embeddedTotal += embedded;
    imageTotal += images;

    const content = contentText(doc, page.node.Contents());
    const hasTextOps = /\b(?:Tj|TJ|'|")\s/.test(content) || /\bT[jJ]\b/.test(content);
    const textChars = countLiteralChars(content);
    // Path painting and XObject painting both count as visible page content.
    const hasGraphics = /\b(?:re|m|l|c|v|y|S|s|f\*|f|F|B|b|Do)\b/.test(content);
    const blank = textChars < 2 && images === 0 && !hasGraphics;
    const imageOnly = images > 0 && textChars < 2;

    pages.push({
      page: index + 1,
      widthPt,
      heightPt,
      textChars,
      hasTextOps,
      imageCount: images,
      embeddedFonts: embedded,
      hasGraphics,
      blank,
      imageOnly,
    });
  }

  const allSizes = [...sizes.values()];
  const hasTextOperators = pages.some((page) => page.hasTextOps && page.textChars > 0);
  return {
    pageCount,
    sizes: allSizes,
    fontCount: baseFontTotal,
    embeddedFontFileCount: embeddedTotal,
    imageCount: imageTotal,
    hasTextOperators,
    hasTextLayer: hasTextOperators && embeddedTotal > 0,
    pages,
    mixedSizes: allSizes.length > 1,
    blankPages: pages.filter((page) => page.blank).map((page) => page.page),
    imageOnlyPages: pages.filter((page) => page.imageOnly).map((page) => page.page),
  };
}

export interface PdfValidationOptions {
  /**
   * Minimum byte size. The deep validator defaults to 256 because a fully
   * parsed page graph plus the %%EOF trailer is stronger evidence than a byte
   * count; the synchronous validator keeps 2048 for legacy callers.
   */
  minBytes?: number;
  /** Require A4 geometry on every page. Defaults to true. */
  requireA4?: boolean;
  /** Require a selectable text layer. Defaults to true. */
  requireText?: boolean;
  /** Allow pages that are only an image. Defaults to false. */
  allowImageOnlyPages?: boolean;
  /** Allow pages with no text, images or vector content. Defaults to false. */
  allowBlankPages?: boolean;
  /** Allow intentional page-size changes. Defaults to false. */
  allowMixedSizes?: boolean;
}

/**
 * Validates a PDF beyond its file signature: it parses the document with
 * pdf-lib and checks every page for geometry, embedded font programs, a real
 * text layer, blank pages and image-only pages. A visually plausible but
 * rasterised or Letter-sized export must not be reported as a success.
 */
export async function validatePdfDocument(
  bytes: Buffer | Uint8Array | null | undefined,
  options: PdfValidationOptions = {},
): Promise<PdfValidation> {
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
  if (!isValidPdfBuffer(bytes, options.minBytes ?? 256)) {
    return {
      ok: false,
      problems: ["The exported file is not a complete PDF (%PDF- header or %%EOF trailer missing)."],
      warnings,
      inspection: empty,
    };
  }

  const inspection = await inspectPdfDocument(bytes);
  if (!inspection) {
    return {
      ok: false,
      problems: ["The exported PDF could not be parsed, so it is incomplete or corrupt."],
      warnings,
      inspection: empty,
    };
  }

  if (inspection.pageCount === 0) problems.push("The PDF contains no pages.");
  if (inspection.sizes.length === 0) problems.push("The PDF exposes no page geometry.");

  if (inspection.pageCount > 0) {
    if (inspection.mixedSizes && options.allowMixedSizes !== true) {
      const found = inspection.sizes
        .map((size) => `${size.widthPt}×${size.heightPt}pt (${size.pages} page(s))`)
        .join(", ");
      problems.push(`The PDF mixes page sizes: ${found}.`);
    }

    const letterPages = (inspection.pages ?? []).filter((page) =>
      isLetter(page.widthPt, page.heightPt),
    );
    if (letterPages.length > 0) {
      problems.push(
        `Page size is US Letter on ${letterPages.length} page(s) (page ${letterPages[0].page}); the publication must print at A4.`,
      );
    } else if (options.requireA4 !== false) {
      const wrong = (inspection.pages ?? []).filter(
        (page) => !isA4(page.widthPt, page.heightPt),
      );
      if (wrong.length > 0) {
        problems.push(
          `Page ${wrong[0].page} is ${wrong[0].widthPt}×${wrong[0].heightPt}pt instead of A4 (${A4_WIDTH_PT}×${A4_HEIGHT_PT}pt).`,
        );
      }
    }
  }

  if (options.allowBlankPages !== true && (inspection.blankPages ?? []).length > 0) {
    const pages = inspection.blankPages ?? [];
    problems.push(
      `The PDF contains ${pages.length} blank page(s): ${pages.slice(0, 8).join(", ")}${pages.length > 8 ? "…" : ""}.`,
    );
  }

  if (options.allowImageOnlyPages !== true && (inspection.imageOnlyPages ?? []).length > 0) {
    const pages = inspection.imageOnlyPages ?? [];
    problems.push(
      `The PDF contains ${pages.length} image-only page(s) with no selectable text: ${pages.slice(0, 8).join(", ")}${pages.length > 8 ? "…" : ""}.`,
    );
  }

  if (options.requireText !== false) {
    if ((inspection.embeddedFontFileCount ?? 0) === 0) {
      problems.push(
        "No embedded font program (FontFile/FontFile2/FontFile3) was found; the text layer is not self-contained.",
      );
    }
    if (!inspection.hasTextOperators) {
      problems.push("No selectable text was found; the pages appear rasterised.");
    }
  } else if (!inspection.hasTextOperators && inspection.imageCount > 0) {
    warnings.push("Some pages appear image-only; verify the text is selectable.");
  }

  return { ok: problems.length === 0, problems, warnings, inspection };
}

/**
 * Synchronous structural check kept for fast paths and older callers. Prefer
 * `validatePdfDocument`, which parses every page.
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

  if (inspection.pageCount === 0) problems.push("The PDF contains no pages.");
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
    const totalPages = inspection.sizes.reduce((sum, size) => sum + size.pages, 0);
    if (totalA4 === 0) {
      const found = inspection.sizes
        .map((size) => `${size.widthPt}×${size.heightPt}pt`)
        .join(", ");
      problems.push(`Page size is not A4 (found ${found}).`);
    } else if (a4Pages.length > 1 || totalA4 !== totalPages) {
      problems.push("The PDF mixes page sizes instead of a single A4 geometry.");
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

  return { ok: problems.length === 0, problems, warnings, inspection };
}

/** Human-readable summary used in API errors and export receipts. */
export function describePdf(pdf: PdfInspection): string {
  const size = pdf.sizes[0]
    ? `${pdf.sizes[0].widthPt}×${pdf.sizes[0].heightPt}pt`
    : "unknown size";
  const fonts = pdf.embeddedFontFileCount !== undefined
    ? `${pdf.embeddedFontFileCount} embedded font file(s)`
    : `${pdf.fontCount} font(s)`;
  return `${pdf.pageCount} page(s), ${size}, ${fonts}, ${
    pdf.hasTextOperators ? "text layer present" : "no text layer"
  }, ${pdf.imageCount} image(s)`;
}
