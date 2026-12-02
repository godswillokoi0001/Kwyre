import type { ThemeId } from "@/lib/types";

export interface SvgCoverInput {
  title: string;
  subtitle?: string;
  author?: string;
  theme: ThemeId;
  targetBuyer?: string;
}

const PALETTES: Record<
  ThemeId,
  { bg: string; ink: string; muted: string; accent: string; rule: string; display: string }
> = {
  editorial_serif: {
    bg: "#F7F0E3",
    ink: "#1E1B16",
    muted: "#6E6457",
    accent: "#8C5A2B",
    rule: "#D9C9AF",
    display: "Georgia, 'Times New Roman', serif",
  },
  modern_minimal: {
    bg: "#F4F4F1",
    ink: "#111214",
    muted: "#5F625E",
    accent: "#0F6E4F",
    rule: "#D8D8D2",
    display: "'Helvetica Neue', Arial, sans-serif",
  },
  bold_playbook: {
    bg: "#12201A",
    ink: "#F3F5F2",
    muted: "#A9BDB2",
    accent: "#7FD1A8",
    rule: "#2C3F36",
    display: "'Helvetica Neue', Arial, sans-serif",
  },
};

function escapeXml(value: string): string {
  return (value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function wrapCoverText(value: string, maxCharsPerLine: number, maxLines: number): string[] {
  const words = (value ?? "").replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    if (!current) {
      current = word;
      continue;
    }
    if (`${current} ${word}`.length <= maxCharsPerLine) {
      current = `${current} ${word}`;
    } else {
      lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  return lines;
}

/** A crisp, print-ready typographic cover at 1200×1600. No external assets. */
export function buildSvgCover(input: SvgCoverInput): string {
  const palette = PALETTES[input.theme] ?? PALETTES.editorial_serif;
  const titleLines = wrapCoverText(input.title || "Untitled Guide", 18, 4);
  const subtitleLines = wrapCoverText(input.subtitle ?? "", 34, 3);
  const titleSize = titleLines.length >= 4 ? 92 : titleLines.length === 3 ? 104 : 118;
  const lineHeight = Math.round(titleSize * 1.06);
  const titleStart = 640 - ((titleLines.length - 1) * lineHeight) / 2;

  const title = titleLines
    .map(
      (line, index) =>
        `<text x="110" y="${titleStart + index * lineHeight}" font-family="${palette.display}" font-size="${titleSize}" font-weight="700" fill="${palette.ink}" letter-spacing="-2">${escapeXml(
          line,
        )}</text>`,
    )
    .join("");

  const subtitle = subtitleLines
    .map(
      (line, index) =>
        `<text x="112" y="${titleStart + titleLines.length * lineHeight + 64 + index * 42}" font-family="${palette.display}" font-size="30" fill="${palette.muted}">${escapeXml(
          line,
        )}</text>`,
    )
    .join("");

  const motif =
    input.theme === "editorial_serif"
      ? `<circle cx="1010" cy="300" r="190" fill="none" stroke="${palette.rule}" stroke-width="2" />
         <circle cx="1010" cy="300" r="128" fill="none" stroke="${palette.rule}" stroke-width="2" />
         <rect x="760" y="1080" width="330" height="330" fill="none" stroke="${palette.rule}" stroke-width="2" />`
      : input.theme === "modern_minimal"
        ? `<rect x="858" y="150" width="232" height="232" fill="${palette.accent}" opacity="0.14" />
           <rect x="930" y="222" width="232" height="232" fill="none" stroke="${palette.accent}" stroke-width="3" />
           <line x1="110" y1="1210" x2="1090" y2="1210" stroke="${palette.rule}" stroke-width="2" />`
        : `<rect x="0" y="0" width="34" height="1600" fill="${palette.accent}" />
           <text x="940" y="470" font-family="${palette.display}" font-size="360" font-weight="700" fill="${palette.accent}" opacity="0.18">01</text>
           <line x1="110" y1="1180" x2="1090" y2="1180" stroke="${palette.rule}" stroke-width="3" />`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1600" viewBox="0 0 1200 1600" role="img" aria-label="${escapeXml(
    input.title,
  )}">
  <rect width="1200" height="1600" fill="${palette.bg}" />
  ${motif}
  <text x="110" y="132" font-family="${palette.display}" font-size="22" letter-spacing="6" fill="${palette.muted}">${escapeXml(
    (input.author || "INDEPENDENT FIELD EDITION").toUpperCase().slice(0, 42),
  )}</text>
  <line x1="110" y1="168" x2="330" y2="168" stroke="${palette.accent}" stroke-width="5" />
  ${title}
  <rect x="112" y="${titleStart + titleLines.length * lineHeight + 8}" width="120" height="8" fill="${palette.accent}" />
  ${subtitle}
  <text x="110" y="1440" font-family="${palette.display}" font-size="22" letter-spacing="4" fill="${palette.muted}">${escapeXml(
    (input.author || input.targetBuyer || "A PRACTICAL FIELD GUIDE").toUpperCase().slice(0, 64),
  )}</text>
  <text x="110" y="1500" font-family="${palette.display}" font-size="20" fill="${palette.muted}">${escapeXml(
    String(new Date().getFullYear()),
  )}</text>
</svg>`;
}

export function svgCoverDataUrl(input: SvgCoverInput): string {
  const svg = buildSvgCover(input);
  return `data:image/svg+xml;base64,${Buffer.from(svg, "utf8").toString("base64")}`;
}
