import type {
  ArtDirection,
  ArtPalette,
  DesignSpec,
  EbookChapter,
  EbookProject,
  EditorialArchetypeId,
  ThemeId,
} from "@/lib/types";
import { isEditorialArchetypeId } from "@/lib/types";
import {
  accessiblePalette,
  autoArtDirection,
  googleFontsUrl,
} from "./artDirection";

export interface EditorialArchetypeMeta {
  id: EditorialArchetypeId;
  label: string;
  feel: string;
  description: string;
  displayFont: string;
  bodyFont: string;
  displaySerif: boolean;
  displayStack: string;
  bodyStack: string;
  palette: ArtPalette;
  coverTone: "dark" | "light" | "split";
  themeFallback: ThemeId;
}

const SANS_FALLBACK = '"Helvetica Neue", Arial, sans-serif';
const SERIF_FALLBACK = 'Georgia, "Times New Roman", serif';

function stack(family: string, serif: boolean): string {
  return `"${family}", ${serif ? SERIF_FALLBACK : SANS_FALLBACK}`;
}

export const EDITORIAL_ARCHETYPES: EditorialArchetypeMeta[] = [
  {
    id: "glossy_magazine",
    label: "Dark Luxe Editorial",
    feel: "Kinfolk · Monocle · Vogue Business",
    description:
      "Full-bleed moody cover over bottom editorial scrim, dramatic serif masthead, asymmetric two-column openers, and dark-ink stat bands.",
    displayFont: "Playfair Display",
    bodyFont: "DM Sans",
    displaySerif: true,
    displayStack: stack("Playfair Display", true),
    bodyStack: stack("DM Sans", false),
    palette: accessiblePalette({
      paper: "#FAF7F2",
      ink: "#151412",
      muted: "#5A534A",
      accent: "#8F4A2B",
      rule: "#E3DBD0",
      soft: "#F1EAE0",
    }),
    coverTone: "dark",
    themeFallback: "editorial_serif",
  },
  {
    id: "modern_playbook",
    label: "Modern Playbook",
    feel: "Stripe Press · Silicon Bestseller",
    description:
      "Obsidian & deep indigo framed cover, geometric grotesque display type, bento metric cards, and tactical breakdown blueprints.",
    displayFont: "Space Grotesk",
    bodyFont: "Inter",
    displaySerif: false,
    displayStack: stack("Space Grotesk", false),
    bodyStack: stack("Inter", false),
    palette: accessiblePalette({
      paper: "#F7F8FC",
      ink: "#121629",
      muted: "#4C536E",
      accent: "#2E40C8",
      rule: "#DCE0EE",
      soft: "#ECEFF8",
    }),
    coverTone: "dark",
    themeFallback: "modern_minimal",
  },
  {
    id: "editorial_monograph",
    label: "Editorial Monograph",
    feel: "Boutique Luxury · Print Book",
    description:
      "Alabaster stone cover with museum hairline borders, gallery-framed artwork plate, Cormorant Garamond serif, and balanced spreads.",
    displayFont: "Cormorant Garamond",
    bodyFont: "Plus Jakarta Sans",
    displaySerif: true,
    displayStack: stack("Cormorant Garamond", true),
    bodyStack: stack("Plus Jakarta Sans", false),
    palette: accessiblePalette({
      paper: "#F7F4ED",
      ink: "#1D1B17",
      muted: "#5E574D",
      accent: "#6B4E37",
      rule: "#DDD5C8",
      soft: "#EEE9DE",
    }),
    coverTone: "light",
    themeFallback: "editorial_serif",
  },
  {
    id: "bold_bestseller",
    label: "Bold Bestseller",
    feel: "Direct-Response · Creator Playbook",
    description:
      "High-impact poster cover engineered to pop at thumbnail scale, Key Insight ribbons, Before vs. After split cards, and action playbooks.",
    displayFont: "Space Grotesk",
    bodyFont: "Plus Jakarta Sans",
    displaySerif: false,
    displayStack: stack("Space Grotesk", false),
    bodyStack: stack("Plus Jakarta Sans", false),
    palette: accessiblePalette({
      paper: "#FFFFFF",
      ink: "#111318",
      muted: "#4E5563",
      accent: "#B8371E",
      rule: "#E2E4EA",
      soft: "#F4F5F8",
    }),
    coverTone: "dark",
    themeFallback: "bold_playbook",
  },
  {
    id: "visual_zine",
    label: "Visual Studio Zine",
    feel: "High-Creativity Studio Magazine",
    description:
      "60/40 asymmetric split cover, scannable multi-beat visual rhythm, full-bleed accent dividers, floating spotlights, and case-study cards.",
    displayFont: "Fraunces",
    bodyFont: "Inter",
    displaySerif: true,
    displayStack: stack("Fraunces", true),
    bodyStack: stack("Inter", false),
    palette: accessiblePalette({
      paper: "#FBF9F5",
      ink: "#17161B",
      muted: "#54505F",
      accent: "#0E6859",
      rule: "#E1DDD4",
      soft: "#EFECE4",
    }),
    coverTone: "split",
    themeFallback: "modern_minimal",
  },
];

export function archetypeMeta(id: EditorialArchetypeId): EditorialArchetypeMeta {
  return (
    EDITORIAL_ARCHETYPES.find((item) => item.id === id) ?? EDITORIAL_ARCHETYPES[0]
  );
}

const ARCHETYPE_PATTERNS: { archetype: EditorialArchetypeId; pattern: RegExp }[] = [
  {
    archetype: "modern_playbook",
    pattern:
      /\b(saas|software|ai\b|automation|engineer\w*|system\w*|api|code|coding|tech|finance\w*|pricing|tax\w*|bookkeep\w*|operations|ops|workflow|analytics|b2b|data|protocol)\b/i,
  },
  {
    archetype: "bold_bestseller",
    pattern:
      /\b(conversion|funnel|sales|marketing|ecommerce|freelanc\w*|side hustle|client\w*|revenue|profit|growth|copywriting|offer|launch|fitness|workout\w*|strength|athlet\w*|coach\w*)\b/i,
  },
  {
    archetype: "visual_zine",
    pattern:
      /\b(creator\w*|youtube|tiktok|instagram|newsletter\w*|podcast\w*|brand\w*|content|studio|community|media|audience|visual|film|video)\b/i,
  },
  {
    archetype: "glossy_magazine",
    pattern:
      /\b(food|recipe\w*|cook\w*|bak\w*|sourdough|coffee|wine|restaurant\w*|travel|interior|architecture|fashion|wellness|sleep|mindful\w*|lifestyle|hospitality|airbnb)\b/i,
  },
  {
    archetype: "editorial_monograph",
    pattern:
      /\b(craft|pottery|ceramic\w*|writing|author\w*|philosophy|history|psychology|invest\w*|art|design|essay|research|study|ergonomic\w*|desk|habit\w*)\b/i,
  },
];

/**
 * Selects the strongest editorial archetype for the book's topic.
 * When `seed > 0` or `exclude` is supplied, rotates deterministically to a fresh archetype.
 */
export function selectArchetypeForTopic(
  topicText: string,
  seed = 0,
  exclude?: EditorialArchetypeId | null,
): EditorialArchetypeId {
  const clean = (topicText ?? "").toLowerCase();
  let primary: EditorialArchetypeId = "modern_playbook";

  for (const entry of ARCHETYPE_PATTERNS) {
    if (entry.pattern.test(clean)) {
      primary = entry.archetype;
      break;
    }
  }

  const order = EDITORIAL_ARCHETYPES.map((a) => a.id);
  const startIdx = Math.max(0, order.indexOf(primary));
  const safeSeed = Math.max(0, Math.floor(seed));
  let candidate = order[(startIdx + safeSeed) % order.length] ?? primary;

  if (exclude && candidate === exclude) {
    const nextIdx = (order.indexOf(candidate) + 1) % order.length;
    candidate = order[nextIdx] ?? primary;
  }

  return candidate;
}

const EYEBROW_RULES: { pattern: RegExp; eyebrow: string }[] = [
  { pattern: /\b(conversion|funnel|landing|checkout|cro)\b/i, eyebrow: "CONVERSION ARCHITECTURE" },
  { pattern: /\b(creator|youtube|tiktok|instagram|newsletter|audience)\b/i, eyebrow: "CREATOR GROWTH PLAYBOOK" },
  { pattern: /\b(cash|invoice|pricing|profit|tax|finance|money|budget)\b/i, eyebrow: "CAPITAL & CASH SYSTEMS" },
  { pattern: /\b(saas|software|ai\b|automation|engineer|api|code|workflow)\b/i, eyebrow: "MODERN SYSTEMS PROTOCOL" },
  { pattern: /\b(airbnb|hosting|rental|hospitality|property)\b/i, eyebrow: "HOSPITALITY REVENUE MANUAL" },
  { pattern: /\b(freelanc|agency|client|consulting|service)\b/i, eyebrow: "OPERATOR CLIENT PLAYBOOK" },
  { pattern: /\b(fitness|workout|strength|training|marathon|gym|mobility)\b/i, eyebrow: "PERFORMANCE TRAINING PROTOCOL" },
  { pattern: /\b(food|recipe|cook|bak|sourdough|coffee|kitchen|nutrition)\b/i, eyebrow: "CULINARY CRAFT EDITION" },
  { pattern: /\b(sleep|wellness|stress|mindful|habit|recovery|burnout)\b/i, eyebrow: "THE MODERN PROTOCOL" },
  { pattern: /\b(pottery|ceramic|ergonomic|desk|workspace|studio|craft)\b/i, eyebrow: "STUDIO CRAFT MONOGRAPH" },
  { pattern: /\b(marketing|brand|sales|copywriting|ecommerce|launch)\b/i, eyebrow: "REVENUE GROWTH BRIEF" },
];

const ARCHETYPE_FALLBACK_EYEBROW: Record<EditorialArchetypeId, string> = {
  glossy_magazine: "CURATED EDITORIAL ISSUE",
  modern_playbook: "THE OPERATOR PLAYBOOK",
  editorial_monograph: "COLLECTOR MONOGRAPH",
  bold_bestseller: "HIGH-LEVERAGE PLAYBOOK",
  visual_zine: "MODERN STUDIO DISPATCH",
};

const STOP_WORDS = new Set([
  "the", "and", "for", "with", "that", "this", "from", "into", "your", "how",
  "guide", "manual", "handbook", "book", "edition", "practical", "field",
  "independent", "step", "days", "day", "system", "blueprint", "complete",
  "ultimate", "modern", "without", "more", "about", "what", "why",
]);

/**
 * Generates a sharp, topic-authentic 2-4 word uppercase series/category eyebrow
 * from the book's actual niche — never "INDEPENDENT EDITION" or "PRACTICAL FIELD GUIDE".
 */
export function generateTopicEyebrow(input: {
  title?: string | null;
  subtitle?: string | null;
  niche?: string | null;
  topic?: string | null;
  archetype?: EditorialArchetypeId | null;
}): string {
  const combined = [input.niche, input.topic, input.title, input.subtitle]
    .filter(Boolean)
    .join(" ");

  for (const rule of EYEBROW_RULES) {
    if (rule.pattern.test(combined)) {
      return rule.eyebrow;
    }
  }

  const source = (input.niche || input.topic || input.title || "").trim();
  const words = source
    .replace(/[^a-zA-Z0-9\s-]/g, " ")
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w.toLowerCase()));

  if (words.length >= 2) {
    return `${words.slice(0, 2).join(" ").toUpperCase()} EDITION`;
  }
  if (words.length === 1) {
    return `${words[0].toUpperCase()} STUDIO BRIEF`;
  }

  return ARCHETYPE_FALLBACK_EYEBROW[input.archetype ?? "modern_playbook"];
}

export function buildDesignSpec(input: {
  topicText: string;
  title?: string | null;
  subtitle?: string | null;
  niche?: string | null;
  seed?: number;
  archetype?: EditorialArchetypeId | null;
  excludeArchetype?: EditorialArchetypeId | null;
}): DesignSpec {
  const safeSeed = Math.max(0, Math.floor(input.seed ?? 0));
  const archetype =
    input.archetype && isEditorialArchetypeId(input.archetype)
      ? input.archetype
      : selectArchetypeForTopic(input.topicText, safeSeed, input.excludeArchetype);

  const meta = archetypeMeta(archetype);
  const topicArt = autoArtDirection(input.topicText, safeSeed);
  // Blend archetype's signature editorial palette on initial match or rotate topic palette on regenerate
  const palette =
    safeSeed === 0
      ? meta.palette
      : accessiblePalette({
          ...meta.palette,
          accent: topicArt.palette.accent,
        });

  const eyebrow = generateTopicEyebrow({
    title: input.title,
    subtitle: input.subtitle,
    niche: input.niche,
    topic: input.topicText,
    archetype,
  });

  return {
    archetype,
    eyebrow,
    palette,
    displayFont: meta.displayFont,
    bodyFont: meta.bodyFont,
    seed: safeSeed,
    note: `${meta.label} · Auto-Matched Palette`,
  };
}

export function designSpecToArtDirection(spec: DesignSpec, topicText: string): ArtDirection {
  const meta = archetypeMeta(spec.archetype);
  const topicArt = autoArtDirection(topicText, spec.seed);
  return {
    mode: "auto",
    presetId: topicArt.presetId,
    topic: topicArt.topic,
    palette: accessiblePalette(spec.palette),
    displayFont: spec.displayFont || meta.displayFont,
    bodyFont: spec.bodyFont || meta.bodyFont,
    displayStack: stack(spec.displayFont || meta.displayFont, meta.displaySerif),
    bodyStack: stack(spec.bodyFont || meta.bodyFont, false),
    googleFontsUrl: googleFontsUrl(
      spec.displayFont || meta.displayFont,
      spec.bodyFont || meta.bodyFont,
    ),
    seed: spec.seed,
    note: spec.note,
  };
}

function isPalette(value: unknown): value is ArtPalette {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return ["paper", "ink", "muted", "accent", "rule", "soft"].every(
    (key) => typeof record[key] === "string" && /^#[0-9a-f]{6}$/i.test(record[key] as string),
  );
}

export function readDesignSpec(value: unknown): DesignSpec | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  if (!isEditorialArchetypeId(record.archetype)) return null;
  const meta = archetypeMeta(record.archetype);
  const palette = isPalette(record.palette)
    ? accessiblePalette(record.palette)
    : meta.palette;
  const eyebrow =
    typeof record.eyebrow === "string" && record.eyebrow.trim()
      ? record.eyebrow.trim().slice(0, 48)
      : ARCHETYPE_FALLBACK_EYEBROW[record.archetype];

  return {
    archetype: record.archetype,
    eyebrow,
    palette,
    displayFont:
      typeof record.displayFont === "string" && record.displayFont.trim()
        ? record.displayFont.trim()
        : meta.displayFont,
    bodyFont:
      typeof record.bodyFont === "string" && record.bodyFont.trim()
        ? record.bodyFont.trim()
        : meta.bodyFont,
    seed: Number.isFinite(Number(record.seed)) ? Math.max(0, Math.floor(Number(record.seed))) : 0,
    note:
      typeof record.note === "string" && record.note.trim()
        ? record.note.trim()
        : `${meta.label} · Auto-Matched Palette`,
  };
}

/**
 * Returns true when entering the Design tab should automatically launch
 * the zero-click design + cover + chapter illustration pipeline.
 */
export function shouldAutoStartDesign(
  project: Pick<EbookProject, "outline" | "designStatus" | "coverImageUrl">,
  chapters: Pick<EbookChapter, "status" | "contentMarkdown" | "chapterVisuals" | "featureImageUrl">[],
): boolean {
  if (!project.outline) return false;
  const written = chapters.filter(
    (ch) => ch.status === "done" || Boolean(ch.contentMarkdown?.trim()),
  );
  if (written.length === 0) return false;

  if (project.designStatus !== "ready") return true;
  if (!project.coverImageUrl) return true;

  const missingChapterVisuals = written.some(
    (ch) => (ch.chapterVisuals?.length ?? 0) === 0 && !ch.featureImageUrl,
  );
  return missingChapterVisuals;
}

