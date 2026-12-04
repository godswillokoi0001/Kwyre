import type {
  ArtDirection,
  ArtPalette,
  DesignSpec,
  EditorialArchetypeId,
  PublicationBlueprintId,
} from "@/lib/types";
import { isPublicationBlueprintId } from "@/lib/types";
import { accessiblePalette, contrastReport, ensureContrast } from "./artDirection";
import { generateTopicEyebrow } from "./archetypes";
import {
  BLUEPRINT_IDS,
  PUBLICATION_BLUEPRINTS,
  blueprintById,
  resolveBlueprint,
} from "./blueprints";
import type { PublicationBlueprint } from "./blueprints/types";

export interface BookDirection {
  blueprint: PublicationBlueprintId;
  palette: ArtPalette;
  displayFont: string;
  bodyFont: string;
  eyebrow: string;
  visualStyleBible: string;
  seed: number;
  note: string;
}

const BIBLE_SUBJECT: Record<PublicationBlueprintId, string> = {
  monocle_magazine:
    "documentary editorial still-life photography with calm window light, tactile natural materials and generous negative space, Kinfolk and Monocle print aesthetic",
  stripe_monograph:
    "architectural still-life photography with crisp north daylight, precise Swiss composition and considered material detail, Stripe Press monograph aesthetic",
  atelier_wellness:
    "soft gallery still-life photography with diffused morning light, quiet botanical and clay textures, slow-living print aesthetic",
  bold_playbook:
    "high-contrast editorial photography with one bold focal subject, punchy directional light and decisive negative space, direct-response poster aesthetic",
  modern_zine:
    "contemporary studio editorial photography with controlled duotone colour, graphic framing and confident asymmetric composition, modern studio zine aesthetic",
  executive_dossier:
    "restrained documentary photography with cool daylight, measured composition and fine material detail, research report aesthetic",
};

const BIBLE_TONAL: Record<PublicationBlueprintId, string> = {
  monocle_magazine: "warm alabaster paper with deep ink blacks and terracotta accents",
  stripe_monograph: "cool off-white paper with deep slate ink and one confident accent",
  atelier_wellness: "warm ivory paper with soft sage and clay accents",
  bold_playbook: "clean white paper with near-black ink and one punchy accent",
  modern_zine: "bright paper with ink blacks and a controlled teal accent",
  executive_dossier: "quiet parchment paper with navy-black ink and brass accents",
};

const TOPIC_BLUEPRINT: { pattern: RegExp; blueprint: PublicationBlueprintId }[] = [
  {
    pattern:
      /\b(mckinsey|hbr|research|evidence|report|audit|policy|compliance|systematic|analysis|whitepaper|thesis|benchmark|survey)\b/i,
    blueprint: "executive_dossier",
  },
  {
    pattern:
      /\b(luxury|magazine|editorial|cook|recipe|sourdough|coffee|wine|travel|interior|architecture|fashion|hospitality|restaurant|food)\b/i,
    blueprint: "monocle_magazine",
  },
  {
    pattern:
      /\b(finance|pricing|bookkeep|tax|invoice|cash|revenue|b2b|strategy|saas|software|api|automation|system|ops|operations|workflow|data)\b/i,
    blueprint: "stripe_monograph",
  },
  {
    pattern:
      /\b(wellness|habit|sleep|stress|mindful|meditat|self-care|burnout|yoga|health|nutrition|journal|slow|garden)\b/i,
    blueprint: "atelier_wellness",
  },
  {
    pattern:
      /\b(creator|youtube|tiktok|instagram|newsletter|podcast|marketing|funnel|conversion|sales|copywriting|offer|launch|client|freelance|ecommerce|growth)\b/i,
    blueprint: "bold_playbook",
  },
  {
    pattern:
      /\b(design|studio|ai\b|code|coding|brand|content|media|community|photography|film|video|visual|type|typography)\b/i,
    blueprint: "modern_zine",
  },
];

function hexToRgb(hex: string): [number, number, number] | null {
  if (!/^#[0-9a-f]{6}$/i.test(hex ?? "")) return null;
  return [
    Number.parseInt(hex.slice(1, 3), 16),
    Number.parseInt(hex.slice(3, 5), 16),
    Number.parseInt(hex.slice(5, 7), 16),
  ];
}

function rgbToHex(rgb: [number, number, number]): string {
  const channel = (value: number) =>
    Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, "0");
  return `#${channel(rgb[0])}${channel(rgb[1])}${channel(rgb[2])}`;
}

function rgbToHsl([r, g, b]: [number, number, number]): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h =
    max === rn
      ? ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6
      : max === gn
        ? ((bn - rn) / d + 2) / 6
        : ((rn - gn) / d + 4) / 6;
  return [h, s, l];
}

function hslToRgb([h, s, l]: [number, number, number]): [number, number, number] {
  if (s === 0) {
    const v = Math.round(l * 255);
    return [v, v, v];
  }
  const hue = (p: number, q: number, t: number) => {
    let value = t;
    if (value < 0) value += 1;
    if (value > 1) value -= 1;
    if (value < 1 / 6) return p + (q - p) * 6 * value;
    if (value < 1 / 2) return q;
    if (value < 2 / 3) return p + (q - p) * (2 / 3 - value) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [
    Math.round(hue(p, q, h + 1 / 3) * 255),
    Math.round(hue(p, q, h) * 255),
    Math.round(hue(p, q, h - 1 / 3) * 255),
  ];
}

/** Rotates a colour's hue while keeping its print weight, so palettes stay usable. */
function shiftHue(hex: string, degrees: number, saturation = 1, lightness = 0): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return hex;
  const [h, s, l] = rgbToHsl(rgb);
  const shifted: [number, number, number] = [
    (((h * 360 + degrees) % 360 + 360) % 360) / 360,
    Math.max(0, Math.min(1, s * saturation)),
    Math.max(0, Math.min(1, l + lightness)),
  ];
  return rgbToHex(hslToRgb(shifted));
}

/**
 * Keeps the blueprint's paper and inks (already WCAG-checked) and rebuilds the
 * accent family from the seed, so every regeneration reads as a new palette
 * without ever dropping below 4.5:1 for text.
 */
export function tunePalette(base: ArtPalette, seed: number): ArtPalette {
  if (seed <= 0) return accessiblePalette(base);
  const rotation = (seed * 41) % 360;
  const accent = ensureContrast(shiftHue(base.accent, rotation, 1.04), base.paper, 4.5);
  return accessiblePalette({
    paper: base.paper,
    ink: base.ink,
    muted: base.muted,
    accent,
    rule: shiftHue(base.rule, rotation, 0.9, -0.01),
    soft: shiftHue(base.soft, rotation, 0.7, 0.01),
  });
}

export function buildVisualStyleBible(input: {
  blueprint: PublicationBlueprintId;
  palette: ArtPalette;
  niche: string;
  seed: number;
}): string {
  const subject = BIBLE_SUBJECT[input.blueprint] ?? BIBLE_SUBJECT.monocle_magazine;
  const niche = (input.niche ?? "").replace(/\s+/g, " ").trim();
  const grounding = niche
    ? `grounded in authentic ${niche.slice(0, 64)} objects, tools and materials`
    : "grounded in authentic everyday objects and tactile materials";
  const variant = ["", "slightly closer framing", "softer shadow detail", "wider breathing room"][
    input.seed % 4
  ];
  return [
    subject,
    BIBLE_TONAL[input.blueprint] ?? BIBLE_TONAL.monocle_magazine,
    grounding,
    `palette anchored on ${input.palette.paper} paper and ${input.palette.accent} accents`,
    variant,
    "zero text, zero letters, zero numbers, zero logos, zero watermarks",
  ]
    .filter(Boolean)
    .join(", ");
}

export function primaryBlueprintForTopic(topicText: string): PublicationBlueprintId {
  for (const entry of TOPIC_BLUEPRINT) {
    if (entry.pattern.test(topicText ?? "")) return entry.blueprint;
  }
  return "monocle_magazine";
}

/**
 * Picks the publication blueprint, palette, eyebrow and style bible for a book.
 * `excludeBlueprint` guarantees the next regeneration changes the architecture.
 */
export function directBook(input: {
  topicText: string;
  title?: string | null;
  subtitle?: string | null;
  niche?: string | null;
  targetBuyer?: string | null;
  seed?: number;
  excludeBlueprint?: PublicationBlueprintId | null;
  archetype?: EditorialArchetypeId | null;
}): BookDirection {
  const seed = Math.max(0, Math.floor(input.seed ?? 0));
  const primary = primaryBlueprintForTopic(input.topicText);
  const startIdx = Math.max(0, BLUEPRINT_IDS.indexOf(primary));
  let blueprintId = BLUEPRINT_IDS[(startIdx + seed) % BLUEPRINT_IDS.length] ?? primary;

  if (input.excludeBlueprint && blueprintId === input.excludeBlueprint) {
    const nextIdx = (BLUEPRINT_IDS.indexOf(blueprintId) + 1) % BLUEPRINT_IDS.length;
    blueprintId = BLUEPRINT_IDS[nextIdx] ?? blueprintId;
  }

  const blueprint = blueprintById(blueprintId);
  const palette = tunePalette(blueprint.palette, seed);
  const eyebrow = generateTopicEyebrow({
    title: input.title,
    subtitle: input.subtitle,
    niche: input.niche ?? input.topicText,
    topic: input.topicText,
    archetype: blueprint.archetype,
  });
  const contrast = contrastReport(palette);
  const visualStyleBible = buildVisualStyleBible({
    blueprint: blueprint.id,
    palette,
    niche: input.niche ?? input.topicText,
    seed,
  });

  return {
    blueprint: blueprint.id,
    palette,
    displayFont: blueprint.fonts.displayFont,
    bodyFont: blueprint.fonts.bodyFont,
    eyebrow,
    visualStyleBible,
    seed,
    note: `${blueprint.label} · WCAG AA ${Math.min(
      contrast.inkOnPaper,
      contrast.mutedOnPaper,
      contrast.accentOnPaper,
    ).toFixed(1)}:1`,
  };
}

/** Regenerating design always lands on a different blueprint. */
export function regenerateBookDirection(
  current: BookDirection | null | undefined,
  input: Omit<Parameters<typeof directBook>[0], "seed" | "excludeBlueprint">,
): BookDirection {
  const seed = Math.max(0, Math.floor(current?.seed ?? 0)) + 1;
  return directBook({
    ...input,
    seed,
    excludeBlueprint: current?.blueprint ?? null,
  });
}

export function blueprintForDirection(id: PublicationBlueprintId): PublicationBlueprint {
  return resolveBlueprint(id) ?? PUBLICATION_BLUEPRINTS[0];
}

/** Applies a book direction to an art direction row. */
export function applyDirectionToArtDirection(
  base: ArtDirection,
  direction: BookDirection,
): ArtDirection {
  return {
    ...base,
    palette: direction.palette,
    displayFont: direction.displayFont,
    bodyFont: direction.bodyFont,
    blueprint: direction.blueprint,
    visualStyleBible: direction.visualStyleBible,
    seed: direction.seed,
    note: direction.note,
  };
}

export function directionFromSpec(spec: DesignSpec): BookDirection {
  return {
    blueprint: spec.blueprint,
    palette: spec.palette,
    displayFont: spec.displayFont,
    bodyFont: spec.bodyFont,
    eyebrow: spec.eyebrow,
    visualStyleBible: spec.visualStyleBible,
    seed: spec.seed,
    note: spec.note,
  };
}

export function blueprintIdOf(value: unknown): PublicationBlueprintId | null {
  return isPublicationBlueprintId(value) ? value : null;
}
