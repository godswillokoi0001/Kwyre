import type { VisualStyleId } from "@/lib/types";

export interface VisualStyleMeta {
  id: VisualStyleId;
  label: string;
  badge: string;
  blurb: string;
  direction: string;
  negative: string;
}

/**
 * The three art directions a single slot can use. The default stays
 * photographic because that is what the earlier magazine pass produced, so
 * existing projects render exactly as before.
 */
export const VISUAL_STYLES: VisualStyleMeta[] = [
  {
    id: "editorial_illustration",
    label: "Crisp Editorial Illustration",
    badge: "FLUX Illustration",
    blurb: "Refined gouache-and-ink illustration with a limited print palette.",
    direction:
      "Refined editorial illustration in gouache and ink: confident flat shapes, subtle paper grain, limited palette, sophisticated magazine art direction, accurate light and shadow inside the illustration.",
    negative:
      "Illustration only: no photograph, no photorealistic rendering, no 3D render, no clip art, no flat UI icons, no emoji.",
  },
  {
    id: "editorial_photo",
    label: "Editorial Photography",
    badge: "FLUX Photo",
    blurb: "Candid magazine photography with real materials and window light.",
    direction:
      "Candid editorial photograph: real materials and lived-in surfaces, human hands at work, natural window light, shallow depth of field, 35mm film grain, quiet magazine art direction.",
    negative:
      "Photographic only: no cartoon, no illustration, no 3D render, no flat vector graphic, no staged corporate stock photo.",
  },
  {
    id: "minimal_object",
    label: "Minimal Studio",
    badge: "FLUX Studio",
    blurb: "One considered object, generous negative space, museum-catalog calm.",
    direction:
      "Minimal studio still life: one considered object on a quiet surface, generous negative space, soft directional daylight, museum-catalog restraint, precise color and tonal range.",
    negative:
      "Photographic studio still life only: no cartoon, no illustration, no 3D render, no busy composition, no collage.",
  },
];

export const DEFAULT_VISUAL_STYLE: VisualStyleId = "editorial_photo";

export function isVisualStyleId(value: unknown): value is VisualStyleId {
  return (
    typeof value === "string" && VISUAL_STYLES.some((style) => style.id === value)
  );
}

export function visualStyleMeta(id: VisualStyleId | null | undefined): VisualStyleMeta {
  return VISUAL_STYLES.find((style) => style.id === id) ?? VISUAL_STYLES[1];
}
