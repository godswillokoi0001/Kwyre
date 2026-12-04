import type { EditorialArchetypeId, PublicationBlueprintId } from "@/lib/types";
import { isPublicationBlueprintId } from "@/lib/types";
import { escapeHtml, stripDisallowedSvgMarkup } from "@/lib/pdf/markdown";
import { atelierWellness } from "./atelierWellness";
import { boldPlaybook } from "./boldPlaybook";
import { executiveDossier } from "./executiveDossier";
import { modernZine } from "./modernZine";
import { monocleMagazine } from "./monocleMagazine";
import { stripeMonograph } from "./stripeMonograph";
import type { BlueprintBook, PublicationBlueprint } from "./types";

/** All six publication blueprints, in auto-selection priority order. */
export const PUBLICATION_BLUEPRINTS: PublicationBlueprint[] = [
  monocleMagazine,
  stripeMonograph,
  atelierWellness,
  boldPlaybook,
  modernZine,
  executiveDossier,
];

export const BLUEPRINT_IDS: PublicationBlueprintId[] = PUBLICATION_BLUEPRINTS.map(
  (blueprint) => blueprint.id,
);

export function blueprintById(id: PublicationBlueprintId): PublicationBlueprint {
  return PUBLICATION_BLUEPRINTS.find((blueprint) => blueprint.id === id) ?? monocleMagazine;
}

export function resolveBlueprint(value: unknown): PublicationBlueprint | null {
  if (!isPublicationBlueprintId(value)) return null;
  return PUBLICATION_BLUEPRINTS.find((blueprint) => blueprint.id === value) ?? null;
}

/** Stable mapping from the persisted `design_archetype` to a blueprint. */
export function blueprintForArchetype(
  archetype: EditorialArchetypeId | null | undefined,
): PublicationBlueprint {
  return (
    PUBLICATION_BLUEPRINTS.find((blueprint) => blueprint.archetype === archetype) ??
    monocleMagazine
  );
}


/**
 * Standalone full-bleed cover page used by the Design tab preview, rendered by
 * the same blueprint that prints the PDF cover.
 */
export function renderBlueprintCoverDocument(input: {
  blueprint: PublicationBlueprint;
  book: BlueprintBook;
  css: string;
}): string {
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(input.book.title)}</title>
<style>
${input.css}
html, body { width: 100%; height: 100%; margin: 0; overflow: hidden; background: #141518; box-sizing: border-box; }
body { display: grid; place-items: center; }
body .cover { width: 100%; height: 100%; min-height: 0; margin: 0; box-shadow: 0 16px 48px rgba(0,0,0,.24); }
@media print {
  @page { size: 210mm 297mm; margin: 0; }
  body .cover { width: 210mm; height: 297mm; box-shadow: none; }
}
</style>
</head>
<body>${input.blueprint.cover(input.book)}</body>
</html>`;
  return stripDisallowedSvgMarkup(html);
}

export type {
  BlueprintBook,
  BlueprintCallout,
  BlueprintFonts,
  BlueprintOpener,
  BlueprintOutcome,
  BlueprintQuote,
  BlueprintReferences,
  BlueprintSource,
  BlueprintTocEntry,
  BlueprintTracker,
  BlueprintTrackerDay,
  OpenerArchitecture,
  PublicationBlueprint,
} from "./types";
export { buildBookModel } from "./model";
