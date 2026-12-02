const ALLOWED_TAGS = new Set([
  "svg",
  "g",
  "path",
  "rect",
  "circle",
  "ellipse",
  "line",
  "polyline",
  "polygon",
  "text",
  "tspan",
  "defs",
  "lineargradient",
  "radialgradient",
  "stop",
  "clippath",
  "marker",
  "title",
  "desc",
]);

const ALLOWED_ATTRS = new Set([
  "viewbox",
  "width",
  "height",
  "preserveaspectratio",
  "xmlns",
  "role",
  "aria-label",
  "fill",
  "fill-opacity",
  "fill-rule",
  "stroke",
  "stroke-width",
  "stroke-opacity",
  "stroke-linecap",
  "stroke-linejoin",
  "stroke-dasharray",
  "stroke-dashoffset",
  "opacity",
  "x",
  "y",
  "x1",
  "y1",
  "x2",
  "y2",
  "cx",
  "cy",
  "r",
  "rx",
  "ry",
  "d",
  "points",
  "transform",
  "font-family",
  "font-size",
  "font-weight",
  "font-style",
  "text-anchor",
  "dominant-baseline",
  "letter-spacing",
  "id",
  "class",
  "clip-path",
  "stop-color",
  "stop-opacity",
  "offset",
  "gradientunits",
  "patternunits",
  "marker-start",
  "marker-mid",
  "marker-end",
  "text-decoration",
]);

const TAG_CASE: Record<string, string> = {
  lineargradient: "linearGradient",
  radialgradient: "radialGradient",
  clippath: "clipPath",
};

const ATTR_CASE: Record<string, string> = {
  viewbox: "viewBox",
  preserveaspectratio: "preserveAspectRatio",
  gradientunits: "gradientUnits",
  patternunits: "patternUnits",
};

function escapeAttribute(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Only solid colors, currentColor, none, and same-document paint servers. */
export function isSafeSvgPaint(value: string): boolean {
  const clean = value.trim();
  if (!clean) return false;
  if (/^(?:none|transparent|currentColor)$/i.test(clean)) return true;
  if (/^#[0-9a-f]{3}(?:[0-9a-f]{3})?(?:[0-9a-f]{2})?$/i.test(clean)) return true;
  if (/^rgba?\(\s*[\d.%\s,]+\)$/i.test(clean)) return true;
  if (/^url\(\s*#[a-zA-Z0-9_-]+\s*\)$/.test(clean)) return true;
  if (/^[a-z]+$/i.test(clean)) return true; // named CSS colors
  return false;
}

function sanitizeAttributes(raw: string): string {
  const out: string[] = [];
  const attributePattern =
    /([a-zA-Z_][a-zA-Z0-9_:.-]*)\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
  let match: RegExpExecArray | null;

  while ((match = attributePattern.exec(raw)) !== null) {
    const original = match[1];
    const key = original.toLowerCase();
    const value = match[3] ?? match[4] ?? match[5] ?? "";

    if (key.startsWith("on")) continue;
    if (key === "href" || key === "xlink:href" || key === "src" || key === "style") continue;
    if (!ALLOWED_ATTRS.has(key)) continue;
    if (
      ["fill", "stroke", "stop-color", "flood-color"].includes(key) &&
      !isSafeSvgPaint(value)
    ) {
      continue;
    }
    if (key === "class" && !/^[a-zA-Z0-9 _-]*$/.test(value)) continue;
    if (key === "id" && !/^[a-zA-Z0-9_-]*$/.test(value)) continue;
    if (key === "clip-path" && !/^url\(\s*#[a-zA-Z0-9_-]+\s*\)$/.test(value)) continue;

    const name = ATTR_CASE[key] ?? original;
    out.push(`${name}="${escapeAttribute(value)}"`);
  }

  return out.length > 0 ? ` ${out.join(" ")}` : "";
}

/**
 * Removes scripts, event handlers, external references, styles and unknown
 * elements. The result is safe to inline into the print document.
 */
export function sanitizeSvg(raw: string): string {
  const source = (raw ?? "").trim();
  if (!source) return "";
  if (source.length > 30_000) return "";

  const match = source.match(/<svg\b[\s\S]*?<\/svg>/i);
  if (!match) return "";

  let svg = match[0];
  svg = svg
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, "")
    .replace(/<\?[\s\S]*?\?>/g, "")
    .replace(/<script\b[\s\S]*?<\/script>/gi, "")
    .replace(/<foreignObject\b[\s\S]*?<\/foreignObject>/gi, "")
    .replace(/<style\b[\s\S]*?<\/style>/gi, "")
    .replace(/<(?:iframe|object|embed|image|use|a)\b[\s\S]*?<\/(?:iframe|object|embed|image|use|a)>/gi, "");

  svg = svg.replace(
    /<\/?([a-zA-Z][a-zA-Z0-9:_-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/g,
    (_full, tagName: string, attrs: string, selfClosing: string) => {
      const key = tagName.toLowerCase();
      if (!ALLOWED_TAGS.has(key)) return "";
      const name = TAG_CASE[key] ?? tagName;
      const closing = _full.startsWith("</");
      if (closing) return `</${name}>`;
      const cleanAttrs = sanitizeAttributes(attrs);
      return `<${name}${cleanAttrs}${selfClosing ? " /" : ""}>`;
    },
  );

  svg = svg.replace(/<svg\b([^>]*)>/i, (_full, attrs: string) => {
    let next = attrs;
    if (!/\bviewBox\s*=/i.test(next)) next += ' viewBox="0 0 680 220"';
    if (!/\bxmlns\s*=/i.test(next)) next += ' xmlns="http://www.w3.org/2000/svg"';
    if (!/\bpreserveAspectRatio\s*=/i.test(next)) {
      next += ' preserveAspectRatio="xMidYMid meet"';
    }
    return `<svg${next}>`;
  });

  // Escape a bare ampersand while leaving existing entities untouched.
  svg = svg.replace(/&(?!(?:[a-zA-Z]+|#\d+|#x[0-9a-fA-F]+);)/g, "&amp;");
  return svg.trim();
}

export interface ExtractedVisual {
  markdown: string;
  visualSvg: string | null;
}

/**
 * Pulls one optional inline SVG out of a chapter, sanitizes it, and removes it
 * from the prose so the markdown renderer can never double-render or escape it.
 */
export function extractVisualSvg(markdown: string): ExtractedVisual {
  const source = markdown ?? "";
  const fenced = source.match(/```(?:svg|html|xml)?\s*(<svg\b[\s\S]*?<\/svg>)\s*```/i);
  const bare = fenced ?? source.match(/<svg\b[\s\S]*?<\/svg>/i);
  if (!bare) return { markdown: source, visualSvg: null };

  const svgSource = fenced ? fenced[1] : bare[0];
  const visualSvg = sanitizeSvg(svgSource);
  const cleaned = source
    .replace(bare[0], "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return { markdown: cleaned, visualSvg: visualSvg || null };
}
