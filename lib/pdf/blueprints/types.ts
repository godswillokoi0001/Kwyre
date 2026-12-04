import type {
  ArtPalette,
  EditorialArchetypeId,
  PublicationBlueprintId,
} from "@/lib/types";

export interface BlueprintFonts {
  displayFont: string;
  bodyFont: string;
  displayStack: string;
  bodyStack: string;
  googleFontsUrl: string;
}

export interface BlueprintTocEntry {
  chapterIndex: number;
  title: string;
  summary: string;
  readMinutes: number;
}

export interface BlueprintOutcome {
  label: string;
  detail: string;
}

/** Everything a blueprint needs to compose its pages. */
export interface BlueprintBook {
  title: string;
  subtitle: string;
  authorName: string;
  eyebrow: string;
  niche: string;
  targetBuyer: string;
  corePromise: string;
  year: number;
  chapterCount: number;
  totalWords: number;
  /** Sanitized raster cover art, or "" for a pure typographic cover. */
  coverImageUrl: string;
  palette: ArtPalette;
  fonts: BlueprintFonts;
  chapters: BlueprintTocEntry[];
  /** Two bespoke paragraphs of front matter written from the book's chapters. */
  editorNote: string[];
  outcomes: BlueprintOutcome[];
  thesis: string;
}

export type OpenerArchitecture = "panoramic" | "split" | "ink" | "gallery";

export interface BlueprintOpener {
  chapterIndex: number;
  title: string;
  deck: string;
  readMinutes: number;
  imageUrl: string;
  imageCaption: string;
  architecture: OpenerArchitecture;
  sectionWord: string;
  totalChapters: number;
  /** Prev/next chapter titles for a printed folio line. */
  previousTitle: string;
  nextTitle: string;
}

export interface BlueprintQuote {
  text: string;
  attribution: string;
  chapterIndex: number;
}

export interface BlueprintCallout {
  kind: "takeaways" | "checklist";
  kicker: string;
  items: string[];
  chapterIndex: number;
  /** Short chapter title, used as the card's source line. */
  chapterTitle: string;
}

export interface BlueprintTrackerDay {
  day: number;
  milestone: string;
  target: string;
}

export interface BlueprintTracker {
  days: BlueprintTrackerDay[];
  chapterCount: number;
  eyebrow: string;
}

export interface BlueprintSource {
  label: string;
  url: string;
  index: number;
}

export interface BlueprintReferences {
  sources: BlueprintSource[];
  photoCredits: string[];
  colophon: string;
  year: number;
}

/**
 * A publication blueprint owns every structural decision for one book: its
 * cover composition, page-two front matter, contents geometry, chapter
 * openers, pull-quotes, callouts, running chrome and print CSS.
 */
export interface PublicationBlueprint {
  id: PublicationBlueprintId;
  label: string;
  feel: string;
  description: string;
  /** The persisted `design_archetype` value this blueprint writes. */
  archetype: EditorialArchetypeId;
  fonts: BlueprintFonts;
  palette: ArtPalette;
  /** Section word printed in openers, e.g. "Chapter" / "Section" / "Brief". */
  sectionWord: string;
  cover(book: BlueprintBook): string;
  frontMatter(book: BlueprintBook): string;
  contents(book: BlueprintBook): string;
  chapterOpener(input: BlueprintOpener): string;
  pullQuote(input: BlueprintQuote): string;
  callout(input: BlueprintCallout): string;
  tracker(input: BlueprintTracker): string;
  references(input: BlueprintReferences): string;
  /** Blueprint print stylesheet, appended after the shared sheet. */
  styles: string;
}
