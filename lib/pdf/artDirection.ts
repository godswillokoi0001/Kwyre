import type {
  ArtDirection,
  ArtDirectionInput,
  ArtPalette,
  ArtTopic,
  ThemeId,
} from "@/lib/types";
import { isPublicationBlueprintId } from "@/lib/types";
import { paletteFor, type ThemePalette } from "@/lib/themePalettes";

export interface ArtDirectionPreset {
  id: string;
  label: string;
  topic: ArtTopic;
  blurb: string;
  palette: ArtPalette;
  displayFont: string;
  bodyFont: string;
  displayStack: string;
  bodyStack: string;
}

const SANS_FALLBACK = '"Helvetica Neue", Arial, sans-serif';
const SERIF_FALLBACK = 'Georgia, "Times New Roman", serif';

function stack(family: string, serif: boolean): string {
  return `"${family}", ${serif ? SERIF_FALLBACK : SANS_FALLBACK}`;
}

function preset(input: {
  id: string;
  label: string;
  topic: ArtTopic;
  blurb: string;
  palette: ArtPalette;
  displayFont: string;
  bodyFont: string;
  displaySerif: boolean;
}): ArtDirectionPreset {
  return {
    id: input.id,
    label: input.label,
    topic: input.topic,
    blurb: input.blurb,
    palette: input.palette,
    displayFont: input.displayFont,
    bodyFont: input.bodyFont,
    displayStack: stack(input.displayFont, input.displaySerif),
    bodyStack: stack(input.bodyFont, false),
  };
}

/**
 * Six curated editorial palettes. Each one is checked against WCAG AA (4.5:1)
 * for body ink and accent text on paper before it ever reaches a PDF.
 */
export const ART_DIRECTION_PRESETS: ArtDirectionPreset[] = [
  preset({
    id: "terracotta_cream",
    label: "Terracotta & Cream",
    topic: "food",
    blurb: "Warm clay, cream paper, and a serif display for food and nutrition guides.",
    palette: {
      paper: "#FBF6EE",
      ink: "#241C15",
      muted: "#6B5A4B",
      accent: "#A6553A",
      rule: "#E5D7C6",
      soft: "#F4E9DC",
    },
    displayFont: "Fraunces",
    bodyFont: "DM Sans",
    displaySerif: true,
  }),
  preset({
    id: "slate_brass",
    label: "Slate & Brass",
    topic: "finance",
    blurb: "Quiet slate ink with brass accents for money, business, and pricing guides.",
    palette: {
      paper: "#F7F6F2",
      ink: "#17202A",
      muted: "#5B6472",
      accent: "#7C5E29",
      rule: "#DCD9D1",
      soft: "#EEEDE7",
    },
    displayFont: "Playfair Display",
    bodyFont: "Plus Jakarta Sans",
    displaySerif: true,
  }),
  preset({
    id: "obsidian_vermilion",
    label: "Obsidian & Vermilion",
    topic: "fitness",
    blurb: "Obsidian ink and vermilion signals for training and performance plans.",
    palette: {
      paper: "#FAF8F4",
      ink: "#14120F",
      muted: "#66605A",
      accent: "#B4341F",
      rule: "#E3DCD3",
      soft: "#F1EBE3",
    },
    displayFont: "Space Grotesk",
    bodyFont: "Inter",
    displaySerif: false,
  }),
  preset({
    id: "clay_sage",
    label: "Clay & Sage",
    topic: "wellness",
    blurb: "Clay, sage, and soft ivory for wellness, habits, and slow-living guides.",
    palette: {
      paper: "#F7F5EF",
      ink: "#1F2A22",
      muted: "#5A665C",
      accent: "#55694C",
      rule: "#DCDCCF",
      soft: "#EEEFE6",
    },
    displayFont: "Lora",
    bodyFont: "Source Sans 3",
    displaySerif: true,
  }),
  preset({
    id: "indigo_coral",
    label: "Indigo & Coral",
    topic: "creator",
    blurb: "Indigo ink with coral accents for creator, tech, and publishing playbooks.",
    palette: {
      paper: "#F8F7F5",
      ink: "#1B1F3B",
      muted: "#555B76",
      accent: "#B4472F",
      rule: "#DEDCE4",
      soft: "#EEEDF3",
    },
    displayFont: "Space Grotesk",
    bodyFont: "Inter",
    displaySerif: false,
  }),
  preset({
    id: "harvest_olive",
    label: "Harvest Olive",
    topic: "general",
    blurb: "Harvest olive on cream, a calm and general-purpose editorial default.",
    palette: {
      paper: "#FBF7EE",
      ink: "#23261A",
      muted: "#5D6152",
      accent: "#686530",
      rule: "#E2DEC9",
      soft: "#F1EDDD",
    },
    displayFont: "Fraunces",
    bodyFont: "DM Sans",
    displaySerif: true,
  }),
];

export const TOPIC_LABELS: Record<ArtTopic, string> = {
  food: "Food & nutrition",
  finance: "Money & business",
  fitness: "Training & performance",
  wellness: "Wellness & habits",
  creator: "Creator & tech",
  general: "General field guide",
};

const TOPIC_PATTERNS: { topic: ArtTopic; pattern: RegExp }[] = [
  {
    topic: "food",
    pattern:
      /\b(food|recipe|recipes|cook\w*|bak\w*|meal\w*|nutrition\w*|diet\w*|kitchen|coffee|chocolate|ferment\w*|sourdough|garden\w*|restaurant\w*)\b/i,
  },
  {
    topic: "fitness",
    pattern:
      /\b(fitness|workout\w*|train\w*|strength|muscle\w*|running|marathon|gym|mobility|yoga|athlet\w*|bodybuilding)\b/i,
  },
  {
    topic: "wellness",
    pattern:
      /\b(wellness|habit\w*|sleep|anxiety|stress|mindful\w*|meditat\w*|journal\w*|self-care|burnout|therapy|calm)\b/i,
  },
  {
    topic: "finance",
    pattern:
      /\b(finance\w*|money|budget\w*|cash|invoice\w*|pricing|price|tax\w*|bookkeep\w*|profit\w*|revenue|business|freelanc\w*|ecommerce|invest\w*)\b/i,
  },
  {
    topic: "creator",
    pattern:
      /\b(creator\w*|content|newsletter\w*|youtube|instagram|tiktok|podcast\w*|audience|marketing|brand\w*|design\w*|writing|author\w*|publish\w*|software|code|coding|ai\b)\b/i,
  },
];

const TOPIC_AFFINITY: Record<ArtTopic, string> = {
  food: "terracotta_cream",
  finance: "slate_brass",
  fitness: "obsidian_vermilion",
  wellness: "clay_sage",
  creator: "indigo_coral",
  general: "harvest_olive",
};

export function classifyArtTopic(text: string): ArtTopic {
  const clean = (text ?? "").toLowerCase();
  if (!clean.trim()) return "general";
  for (const entry of TOPIC_PATTERNS) {
    if (entry.pattern.test(clean)) return entry.topic;
  }
  return "general";
}

function hexToRgb(hex: string): [number, number, number] | null {
  const value = (hex ?? "").trim();
  if (!/^#[0-9a-f]{6}$/i.test(value)) return null;
  return [
    Number.parseInt(value.slice(1, 3), 16),
    Number.parseInt(value.slice(3, 5), 16),
    Number.parseInt(value.slice(5, 7), 16),
  ];
}

function rgbToHex([r, g, b]: [number, number, number]): string {
  const channel = (value: number) =>
    Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, "0");
  return `#${channel(r)}${channel(g)}${channel(b)}`;
}

function channelLuminance(value: number): number {
  const channel = value / 255;
  return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
}

/** WCAG 2.1 relative luminance. Invalid colors return 0, never NaN. */
export function relativeLuminance(hex: string): number {
  const rgb = hexToRgb(hex);
  if (!rgb) return 0;
  return (
    0.2126 * channelLuminance(rgb[0]) +
    0.7152 * channelLuminance(rgb[1]) +
    0.0722 * channelLuminance(rgb[2])
  );
}

/** WCAG contrast ratio between two hex colors, e.g. 4.5:1 for body text. */
export function contrastRatio(foreground: string, background: string): number {
  const lighter = Math.max(relativeLuminance(foreground), relativeLuminance(background));
  const darker = Math.min(relativeLuminance(foreground), relativeLuminance(background));
  return Math.round(((lighter + 0.05) / (darker + 0.05)) * 100) / 100;
}

function mixToward(hex: string, target: [number, number, number], amount: number): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return hex;
  return rgbToHex([
    rgb[0] + (target[0] - rgb[0]) * amount,
    rgb[1] + (target[1] - rgb[1]) * amount,
    rgb[2] + (target[2] - rgb[2]) * amount,
  ]);
}

/** Darkens (light paper) or lightens (dark paper) until the ratio is met. */
export function ensureContrast(foreground: string, background: string, minimum = 4.5): string {
  if (contrastRatio(foreground, background) >= minimum) return foreground;
  const lightPaper = relativeLuminance(background) > 0.35;
  const target: [number, number, number] = lightPaper ? [0, 0, 0] : [255, 255, 255];
  let candidate = foreground;
  for (let step = 1; step <= 24; step += 1) {
    candidate = mixToward(foreground, target, step * 0.05);
    if (contrastRatio(candidate, background) >= minimum) return candidate;
  }
  return candidate;
}

export function accessiblePalette(palette: ArtPalette, minimum = 4.5): ArtPalette {
  const paper = palette.paper;
  return {
    ...palette,
    ink: ensureContrast(palette.ink, paper, minimum),
    muted: ensureContrast(palette.muted, paper, minimum),
    accent: ensureContrast(palette.accent, paper, minimum),
    rule: palette.rule,
    soft: palette.soft,
  };
}

export function contrastReport(palette: ArtPalette): {
  inkOnPaper: number;
  mutedOnPaper: number;
  accentOnPaper: number;
} {
  return {
    inkOnPaper: contrastRatio(palette.ink, palette.paper),
    mutedOnPaper: contrastRatio(palette.muted, palette.paper),
    accentOnPaper: contrastRatio(palette.accent, palette.paper),
  };
}

const GOOGLE_FONT_QUERIES: Record<string, string> = {
  Fraunces: "Fraunces:opsz,wght@9..144,400;9..144,600;9..144,700",
  "DM Sans": "DM+Sans:wght@400;500;600;700",
  "Playfair Display": "Playfair+Display:ital,wght@0,500;0,700;1,500",
  "Plus Jakarta Sans": "Plus+Jakarta+Sans:wght@400;500;600;700",
  "Space Grotesk": "Space+Grotesk:wght@500;700",
  Inter: "Inter:wght@400;500;600;700",
  Lora: "Lora:ital,wght@0,400;0,600;1,400",
  "Source Sans 3": "Source+Sans+3:wght@400;600;700",
  "Cormorant Garamond": "Cormorant+Garamond:ital,wght@0,500;0,600;0,700;1,500",
  "Libre Caslon Text": "Libre+Caslon+Text:ital,wght@0,400;0,700;1,400",
  Syne: "Syne:wght@600;700;800",
  Archivo: "Archivo:wght@400;600;700",
  "IBM Plex Serif": "IBM+Plex+Serif:ital,wght@0,400;0,600;1,400",
  "IBM Plex Sans": "IBM+Plex+Sans:wght@400;500;600;700",
};

const SERIF_DISPLAY_FAMILIES = new Set([
  "Fraunces",
  "Playfair Display",
  "Lora",
  "Cormorant Garamond",
  "Libre Caslon Text",
  "IBM Plex Serif",
]);

/** Builds a safe font stack, keeping serif display faces serif. */
export function fontStack(family: string): string {
  const clean = (family ?? "").trim();
  if (!clean) return SANS_FALLBACK;
  return stack(clean, SERIF_DISPLAY_FAMILIES.has(clean));
}

/** True when the family should fall back to a serif stack. */
export function isSerifDisplay(family: string): boolean {
  return SERIF_DISPLAY_FAMILIES.has((family ?? "").trim());
}

export function googleFontsUrl(displayFont: string, bodyFont: string): string {
  const families = Array.from(new Set([displayFont, bodyFont]))
    .map((family) => GOOGLE_FONT_QUERIES[family])
    .filter((value): value is string => Boolean(value))
    .map((value) => `family=${value}`);
  if (families.length === 0) return "";
  return `https://fonts.googleapis.com/css2?${families.join("&")}&display=swap`;
}

export function presetById(id: string): ArtDirectionPreset | null {
  return ART_DIRECTION_PRESETS.find((entry) => entry.id === id) ?? null;
}

function fromPreset(entry: ArtDirectionPreset, topic: ArtTopic, seed: number, note: string): ArtDirection {
  const palette = accessiblePalette(entry.palette);
  return {
    mode: "auto",
    presetId: entry.id,
    topic,
    palette,
    displayFont: entry.displayFont,
    bodyFont: entry.bodyFont,
    displayStack: entry.displayStack,
    bodyStack: entry.bodyStack,
    googleFontsUrl: googleFontsUrl(entry.displayFont, entry.bodyFont),
    seed,
    note,
  };
}

/**
 * Auto-matches a WCAG-checked palette and Google font pair to the book's topic.
 * Regenerating advances the seed and cycles to the next curated preset, so the
 * match stays topic-aware instead of collapsing to one fixed theme.
 */
export function autoArtDirection(text: string, seed = 0): ArtDirection {
  const topic = classifyArtTopic(text);
  const safeSeed = Math.max(0, Math.floor(seed));
  const primary = ART_DIRECTION_PRESETS.findIndex((entry) => entry.id === TOPIC_AFFINITY[topic]);
  const index = primary < 0 ? safeSeed % ART_DIRECTION_PRESETS.length : (primary + safeSeed) % ART_DIRECTION_PRESETS.length;
  const entry = ART_DIRECTION_PRESETS[index] ?? ART_DIRECTION_PRESETS[0];
  return fromPreset(
    entry,
    topic,
    safeSeed,
    `Auto-matched to ${TOPIC_LABELS[topic].toLowerCase()} · ${entry.label} · WCAG AA checked.`,
  );
}

export function presetArtDirection(presetId: string, topicText: string): ArtDirection | null {
  const entry = presetById(presetId);
  if (!entry) return null;
  const topic = classifyArtTopic(topicText);
  return {
    ...fromPreset(entry, topic, 0, `${entry.label} preset · WCAG AA checked.`),
    mode: "preset",
  };
}

function isPalette(value: unknown): value is ArtPalette {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return ["paper", "ink", "muted", "accent", "rule", "soft"].every(
    (key) => typeof record[key] === "string" && /^#[0-9a-f]{6}$/i.test(record[key] as string),
  );
}

/** Validates a stored art direction row; anything malformed falls back to auto. */
export function readArtDirection(value: unknown): ArtDirection | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  const entry = typeof record.presetId === "string" ? presetById(record.presetId) : null;
  if (!entry || !isPalette(record.palette)) return null;
  const topic = (typeof record.topic === "string" && record.topic in TOPIC_LABELS
    ? record.topic
    : entry.topic) as ArtTopic;
  const palette = accessiblePalette(record.palette);
  return {
    mode: record.mode === "preset" ? "preset" : "auto",
    presetId: entry.id,
    topic,
    palette,
    displayFont: typeof record.displayFont === "string" ? record.displayFont : entry.displayFont,
    bodyFont: typeof record.bodyFont === "string" ? record.bodyFont : entry.bodyFont,
    displayStack:
      typeof record.displayStack === "string" ? record.displayStack : entry.displayStack,
    bodyStack: typeof record.bodyStack === "string" ? record.bodyStack : entry.bodyStack,
    googleFontsUrl:
      typeof record.googleFontsUrl === "string"
        ? record.googleFontsUrl
        : googleFontsUrl(entry.displayFont, entry.bodyFont),
    seed: Number.isFinite(Number(record.seed)) ? Math.max(0, Math.floor(Number(record.seed))) : 0,
    note: typeof record.note === "string" ? record.note : entry.blurb,
    blueprint: isPublicationBlueprintId(record.blueprint) ? record.blueprint : null,
    visualStyleBible:
      typeof record.visualStyleBible === "string" && record.visualStyleBible.trim()
        ? record.visualStyleBible.trim()
        : null,
  };
}

/** Validates a Design-tab PATCH: auto (with optional seed) or a preset id. */
export function parseArtDirectionInput(value: unknown): ArtDirectionInput | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  if (record.mode === "preset") {
    return typeof record.presetId === "string" && presetById(record.presetId)
      ? { mode: "preset", presetId: record.presetId }
      : null;
  }
  if (record.mode === "auto") {
    const seed = Number(record.seed);
    return { mode: "auto", seed: Number.isFinite(seed) ? Math.max(0, Math.floor(seed)) : 0 };
  }
  return null;
}

export function buildArtDirection(
  input: ArtDirectionInput,
  topicText: string,
): ArtDirection | null {
  if (input.mode === "preset") {
    return input.presetId ? presetArtDirection(input.presetId, topicText) : null;
  }
  return autoArtDirection(topicText, input.seed ?? 0);
}

/** Print palette for either an art direction or one of the legacy themes. */
export function printPalette(art: ArtDirection | null, theme: ThemeId): ThemePalette {
  return art?.palette ?? paletteFor(theme);
}

export function printFonts(
  art: ArtDirection | null,
  theme: ThemeId,
): { display: string; body: string; googleFontsUrl: string } {
  if (art) {
    return {
      display: art.displayStack,
      body: art.bodyStack,
      googleFontsUrl: art.googleFontsUrl,
    };
  }
  return {
    display:
      theme === "editorial_serif"
        ? 'Georgia, "Iowan Old Style", "Times New Roman", serif'
        : SANS_FALLBACK,
    body: SANS_FALLBACK,
    googleFontsUrl: "",
  };
}

/** Human label used in the Design tab and the export summary. */
export function artDirectionLabel(art: ArtDirection | null, theme: ThemeId): string {
  if (art) {
    const entry = presetById(art.presetId);
    return `${entry?.label ?? "Editorial palette"}${art.mode === "auto" ? " · auto" : " · preset"}`;
  }
  const legacy = theme === "editorial_serif" ? "Editorial Serif" : theme === "modern_minimal" ? "Modern Minimal" : "Bold Playbook";
  return legacy;
}
