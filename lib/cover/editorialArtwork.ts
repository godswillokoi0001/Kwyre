import type { ThemeId } from "@/lib/types";

export type ArtworkAspect = "cover" | "banner";

const PALETTES: Record<
  ThemeId,
  { bg: string; bgEnd: string; ink: string; accent: string; rule: string; soft: string }
> = {
  editorial_serif: {
    bg: "#F4EADA",
    bgEnd: "#E7D5BC",
    ink: "#211C15",
    accent: "#A2612C",
    rule: "#C9B292",
    soft: "#FBF5EA",
  },
  modern_minimal: {
    bg: "#F1F3EF",
    bgEnd: "#E3E8E2",
    ink: "#111214",
    accent: "#0F6E4F",
    rule: "#C9D2CB",
    soft: "#FFFFFF",
  },
  bold_playbook: {
    bg: "#0E1B15",
    bgEnd: "#173328",
    ink: "#EAF3ED",
    accent: "#7FD1A8",
    rule: "#315244",
    soft: "#1C3A2D",
  },
};

function hashString(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function mulberry32(seed: number): () => number {
  let state = seed;
  return () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function round(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Bespoke geometric artwork derived from the title/theme. Deliberately contains
 * no text: the book template overlays crisp HTML typography at print quality.
 */
export function buildEditorialArtworkSvg(input: {
  seed: string;
  theme: ThemeId;
  aspect?: ArtworkAspect;
}): string {
  const aspect = input.aspect ?? "cover";
  const palette = PALETTES[input.theme] ?? PALETTES.editorial_serif;
  const width = aspect === "cover" ? 1200 : 1600;
  const height = aspect === "cover" ? 1600 : 800;
  const rand = mulberry32(hashString(`${input.theme}:${input.seed}:${aspect}`));
  const variant = Math.floor(rand() * 3);

  const focalX = round(width * (aspect === "cover" ? 0.68 : 0.7));
  const focalY = round(height * (aspect === "cover" ? 0.26 : 0.42));
  const radius = round(Math.min(width, height) * (aspect === "cover" ? 0.27 : 0.3));
  const ringRadius = round(radius * (1.35 + rand() * 0.25));

  const rotation = Math.round(-18 + rand() * 36);
  const bandHeight = round(height * (aspect === "cover" ? 0.2 : 0.32));
  const bandY = round(height * (0.52 + rand() * 0.16));
  const squareSize = round(Math.min(width, height) * 0.18);
  const squareX = round(width * (0.12 + rand() * 0.08));
  const squareY = round(height * (0.62 + rand() * 0.12));

  const gridStep = aspect === "cover" ? 96 : 80;
  const gridLines: string[] = [];
  for (let x = gridStep; x < width; x += gridStep) {
    gridLines.push(
      `<line x1="${x}" y1="0" x2="${x}" y2="${height}" stroke="${palette.rule}" stroke-width="1" opacity="0.28" />`,
    );
  }
  for (let y = gridStep; y < height; y += gridStep) {
    gridLines.push(
      `<line x1="0" y1="${y}" x2="${width}" y2="${y}" stroke="${palette.rule}" stroke-width="1" opacity="0.28" />`,
    );
  }

  const dots: string[] = [];
  for (let index = 0; index < 22; index += 1) {
    const cx = round(rand() * width);
    const cy = round(rand() * height);
    const r = round(2 + rand() * 4);
    dots.push(
      `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${palette.ink}" opacity="${round(0.08 + rand() * 0.12)}" />`,
    );
  }

  const focalShape =
    variant === 0
      ? `<circle cx="${focalX}" cy="${focalY}" r="${radius}" fill="${palette.accent}" opacity="0.94" />
         <circle cx="${focalX}" cy="${focalY}" r="${ringRadius}" fill="none" stroke="${palette.ink}" stroke-width="2" opacity="0.5" />
         <circle cx="${focalX}" cy="${focalY}" r="${ringRadius + 34}" fill="none" stroke="${palette.ink}" stroke-width="1" opacity="0.28" />`
      : variant === 1
        ? `<rect x="${round(focalX - radius * 0.72)}" y="${round(focalY - radius * 0.72)}" width="${round(radius * 1.44)}" height="${round(radius * 1.44)}" fill="${palette.accent}" opacity="0.92" transform="rotate(${rotation} ${focalX} ${focalY})" />
           <rect x="${round(focalX - radius * 0.96)}" y="${round(focalY - radius * 0.96)}" width="${round(radius * 1.92)}" height="${round(radius * 1.92)}" fill="none" stroke="${palette.ink}" stroke-width="2" opacity="0.45" transform="rotate(${rotation} ${focalX} ${focalY})" />`
        : `<path d="M ${round(focalX - radius)} ${round(focalY + radius * 0.6)} A ${radius} ${radius} 0 0 1 ${round(focalX + radius)} ${round(focalY + radius * 0.6)} Z" fill="${palette.accent}" opacity="0.94" />
           <path d="M ${round(focalX - ringRadius)} ${round(focalY + radius * 0.6)} A ${ringRadius} ${ringRadius} 0 0 1 ${round(focalX + ringRadius)} ${round(focalY + radius * 0.6)}" fill="none" stroke="${palette.ink}" stroke-width="2" opacity="0.45" />
           <line x1="${round(focalX - ringRadius)}" y1="${round(focalY + radius * 0.6)}" x2="${round(focalX + ringRadius)}" y2="${round(focalY + radius * 0.6)}" stroke="${palette.ink}" stroke-width="2" opacity="0.45" />`;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Abstract editorial artwork">
  <defs>
    <linearGradient id="art-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${palette.bg}" />
      <stop offset="100%" stop-color="${palette.bgEnd}" />
    </linearGradient>
    <pattern id="art-dots" width="26" height="26" patternUnits="userSpaceOnUse">
      <circle cx="2" cy="2" r="1.6" fill="${palette.ink}" opacity="0.16" />
    </pattern>
  </defs>
  <rect width="${width}" height="${height}" fill="url(#art-bg)" />
  <rect width="${width}" height="${height}" fill="url(#art-dots)" opacity="0.55" />
  <g>${gridLines.join("")}</g>
  <rect x="0" y="${bandY}" width="${width}" height="${bandHeight}" fill="${palette.soft}" opacity="${input.theme === "bold_playbook" ? 0.1 : 0.55}" transform="rotate(-6 ${width / 2} ${bandY})" />
  ${focalShape}
  <rect x="${squareX}" y="${squareY}" width="${squareSize}" height="${squareSize}" fill="none" stroke="${palette.ink}" stroke-width="2" opacity="0.5" transform="rotate(${rotation + 8} ${squareX + squareSize / 2} ${squareY + squareSize / 2})" />
  <line x1="${round(width * 0.08)}" y1="${round(height * 0.86)}" x2="${round(width * 0.92)}" y2="${round(height * 0.86)}" stroke="${palette.ink}" stroke-width="1.5" opacity="0.35" />
  <g>${dots.join("")}</g>
</svg>`;
}

export function editorialArtworkDataUrl(input: {
  seed: string;
  theme: ThemeId;
  aspect?: ArtworkAspect;
}): string {
  const svg = buildEditorialArtworkSvg(input);
  return `data:image/svg+xml;base64,${Buffer.from(svg, "utf8").toString("base64")}`;
}
