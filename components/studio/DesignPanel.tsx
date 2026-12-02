"use client";

import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import type { ArtDirectionInput, EbookChapter, EbookProject, VisualAssetSource } from "@/lib/types";
import { THEMES } from "@/lib/types";
import {
  ART_DIRECTION_PRESETS,
  TOPIC_LABELS,
  autoArtDirection,
  contrastReport,
} from "@/lib/pdf/artDirection";
import { extractVisualBlocks } from "@/lib/pdf/visualBlocks";
import {
  COVER_LAYOUTS,
  coverLayoutStorageKey,
  isCoverLayoutId,
  type CoverLayoutId,
} from "@/lib/cover/layouts";
import { cn } from "@/lib/cn";
import { LiveActionLoader } from "@/components/LiveActionLoader";
import type { ProgressStage } from "@/lib/ui/useDynamicProgress";
import { apiJson, PanelHeading } from "./shared";
import { VisualsStudio } from "./VisualsStudio";

const DESIGN_STAGES: Record<"theme" | "cover" | "visuals", ProgressStage[]> = {
  theme: [
    {
      key: "theme-read",
      label: "Reading the chosen print theme…",
      detail: "Loading palette, type, and checklist styling.",
      expectedSeconds: 3,
    },
    {
      key: "theme-save",
      label: "Applying the theme to the live preview…",
      detail: "Refreshing the print view without losing your chapters.",
      expectedSeconds: 3,
    },
  ],
  cover: [
    {
      key: "cover-read",
      label: "Reading title, subtitle, and theme…",
      detail: "Keeping live HTML typography crisp outside the artwork.",
      expectedSeconds: 4,
    },
    {
      key: "cover-art",
      label: "Art-directing a full-bleed cover…",
      detail: "Composing the image around the print theme.",
      expectedSeconds: 12,
    },
    {
      key: "cover-save",
      label: "Storing the cover on your project…",
      detail: "Preparing the design step and PDF export.",
      expectedSeconds: 4,
    },
  ],
  visuals: [
    {
      key: "visual-plan",
      label: "Choosing cover, chapter banners, and frameworks…",
      detail: "One visual set, not a pile of unrelated images.",
      expectedSeconds: 5,
    },
    {
      key: "visual-art",
      label: "Generating editorial artwork…",
      detail: "Cascading NVIDIA NIM → Cloudflare FLUX → Hugging Face → Pollinations → typographic fallback.",
      expectedSeconds: 22,
    },
    {
      key: "visual-save",
      label: "Attaching visuals to chapters…",
      detail: "Refreshing captions and the live print preview.",
      expectedSeconds: 5,
    },
  ],
};

interface Props {
  project: EbookProject;
  chapters: EbookChapter[];
  onProject: Dispatch<SetStateAction<EbookProject>>;
  onChapters: Dispatch<SetStateAction<EbookChapter[]>>;
  onError: (message: string | null) => void;
  onNotice: (message: string | null) => void;
  onDone: () => void;
}

type VisualSource = VisualAssetSource;

interface VisualResponse {
  cover: { imageUrl: string; source: VisualSource; model: string; note?: string };
  features: {
    chapterIndex: number;
    imageUrl: string;
    caption: string;
    source: VisualSource;
    model: string;
    note?: string;
  }[];
  project: EbookProject;
  chapters: EbookChapter[];
  engine: string;
  counts?: {
    nvidia?: number;
    flux?: number;
    huggingface?: number;
    pollinations?: number;
    typographic?: number;
  };
}

export function DesignPanel({
  project,
  chapters,
  onProject,
  onChapters,
  onError,
  onNotice,
  onDone,
}: Props) {
  const [busy, setBusy] = useState<"theme" | "cover" | "visuals" | null>(null);
  const [paletteBusy, setPaletteBusy] = useState(false);
  const [authorBusy, setAuthorBusy] = useState(false);
  const [authorDraft, setAuthorDraft] = useState(project.authorName ?? "");
  const [previewKey, setPreviewKey] = useState(0);
  const [coverNote, setCoverNote] = useState<string | null>(null);
  const [coverLayout, setCoverLayout] = useState<CoverLayoutId>("stripe_press");

  useEffect(() => {
    setAuthorDraft(project.authorName ?? "");
  }, [project.authorName]);

  useEffect(() => {
    const saved = window.localStorage.getItem(coverLayoutStorageKey(project.id));
    if (isCoverLayoutId(saved)) setCoverLayout(saved);
  }, [project.id]);

  const featured = chapters.filter((chapter) => chapter.featureImageUrl);
  const visualBlocks = chapters.reduce(
    (sum, chapter) => sum + extractVisualBlocks(chapter.contentMarkdown).blocks.length,
    0,
  );
  const topicText = [
    project.outline?.title,
    project.outline?.subtitle,
    project.selectedTopic,
    project.nicheQuery,
  ]
    .filter(Boolean)
    .join(" ");
  const art = project.artDirection ?? autoArtDirection(topicText);
  const report = contrastReport(art.palette);
  const autoMatched = project.artDirection?.mode !== "preset";

  async function chooseTheme(theme: EbookProject["designTheme"]) {
    if (theme === project.designTheme) return;
    setBusy("theme");
    onError(null);
    try {
      const data = await apiJson<{ project: EbookProject }>(`/api/ebooks/${project.id}`, {
        method: "PATCH",
        body: JSON.stringify({ designTheme: theme }),
      });
      onProject((previous) => ({ ...previous, designTheme: data.project.designTheme }));
      setPreviewKey((key) => key + 1);
    } catch (error) {
      onError(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(null);
    }
  }

  async function applyArtDirection(input: ArtDirectionInput) {
    setPaletteBusy(true);
    onError(null);
    try {
      const data = await apiJson<{ project: EbookProject }>(`/api/ebooks/${project.id}`, {
        method: "PATCH",
        body: JSON.stringify({ artDirection: input }),
      });
      onProject((previous) => ({ ...previous, artDirection: data.project.artDirection }));
      setPreviewKey((key) => key + 1);
      onNotice(data.project.artDirection?.note ?? "Palette updated for the print template.");
    } catch (error) {
      onError(error instanceof Error ? error.message : String(error));
    } finally {
      setPaletteBusy(false);
    }
  }

  function regeneratePalette() {
    const seed = (project.artDirection?.seed ?? 0) + 1;
    void applyArtDirection({ mode: "auto", seed });
  }

  async function saveAuthorName() {
    setAuthorBusy(true);
    onError(null);
    try {
      const data = await apiJson<{ project: EbookProject }>(`/api/ebooks/${project.id}`, {
        method: "PATCH",
        body: JSON.stringify({ authorName: authorDraft.trim() || null }),
      });
      onProject((previous) => ({ ...previous, authorName: data.project.authorName ?? null }));
      setPreviewKey((key) => key + 1);
      onNotice(
        data.project.authorName
          ? `Footer & cover attribution set to "${data.project.authorName}".`
          : "Footer attribution reset to the book title.",
      );
    } catch (error) {
      onError(error instanceof Error ? error.message : String(error));
    } finally {
      setAuthorBusy(false);
    }
  }

  async function generateVisuals() {
    setBusy("visuals");
    onError(null);
    onNotice(null);
    try {
      const data = await apiJson<VisualResponse>(`/api/ebooks/${project.id}/generate-visuals`, {
        method: "POST",
        body: JSON.stringify({ coverLayout }),
      });
      onProject((previous) => ({
        ...previous,
        coverImageUrl: data.cover.imageUrl,
        status: data.project.status,
      }));
      if (data.chapters.length > 0) {
        onChapters((previous) =>
          previous.map((chapter) => {
            const next = data.chapters.find(
              (item) => item.chapterIndex === chapter.chapterIndex,
            );
            return next ? { ...chapter, ...next } : chapter;
          }),
        );
      }
      const counts = data.counts ?? {
        nvidia: data.features.filter((feature) => feature.source === "nvidia").length,
        flux: data.features.filter((feature) => feature.source === "flux").length,
        huggingface: data.features.filter((feature) => feature.source === "huggingface").length,
        pollinations: data.features.filter((feature) => feature.source === "pollinations").length,
        typographic: data.features.filter((feature) => feature.source === "typographic").length,
      };
      const aiCount =
        (counts.nvidia ?? 0) +
        (counts.flux ?? 0) +
        (counts.huggingface ?? 0) +
        (counts.pollinations ?? 0);
      setCoverNote(
        data.cover.source === "typographic"
          ? data.cover.note || "Typographic cover on the matched palette."
          : `Cover generated via ${data.cover.source.toUpperCase()} (${data.cover.model}). Title and type stay live HTML.`,
      );
      const typoCount = counts.typographic ?? 0;
      onNotice(
        `Visual set ready: ${aiCount} AI illustration${aiCount === 1 ? "" : "s"}, ${typoCount} typographic opener${
          typoCount === 1 ? "" : "s"
        }.`,
      );
      setPreviewKey((key) => key + 1);
    } catch (error) {
      onError(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(null);
    }
  }

  async function generateCover() {
    setBusy("cover");
    onError(null);
    onNotice(null);
    try {
      const data = await apiJson<{
        imageUrl: string;
        source: VisualSource;
        model: string;
        note: string | null;
        project: EbookProject;
      }>(`/api/ebooks/${project.id}/cover`, {
        method: "POST",
        body: JSON.stringify({ coverLayout }),
      });
      onProject((previous) => ({
        ...previous,
        coverImageUrl: data.imageUrl,
        status: data.project.status,
      }));
      setCoverNote(
        data.source === "typographic"
          ? data.note || "Typographic cover on the matched palette."
          : `${data.source.toUpperCase()} cover generated (${data.model}). Title and type stay crisp HTML.`,
      );
      setPreviewKey((key) => key + 1);
      onNotice(
        data.source === "typographic"
          ? "Typographic cover generated. No image key needed."
          : "AI cover generated. Title and subtitle stay crisp HTML typography.",
      );
    } catch (error) {
      onError(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(null);
    }
  }

  function chooseCoverLayout(layout: CoverLayoutId) {
    setCoverLayout(layout);
    window.localStorage.setItem(coverLayoutStorageKey(project.id), layout);
    setPreviewKey((key) => key + 1);
  }

  const coverPreviewUrl = `/api/ebooks/${project.id}/cover-preview?layout=${coverLayout}&v=${previewKey}`;
  const bookPreviewUrl = `/api/ebooks/${project.id}/preview-html?layout=${coverLayout}&v=${previewKey}`;

  if (!project.outline) {
    return (
      <section>
        <PanelHeading
          eyebrow="Step 4 · Design"
          title="Design comes after the blueprint."
          description="The cover needs a title and subtitle, so generate the chapter plan first."
        />
        <p className="mt-5 rounded-lg border border-dashed border-line px-4 py-5 text-sm text-muted">
          Open Step 2 and generate the chapter blueprint.
        </p>
      </section>
    );
  }

  return (
    <section>
      <PanelHeading
        eyebrow="Step 4 · Design"
        title="Art-directed like a magazine, printed like a field guide."
        description="One full-bleed cover plus 3–4 editorial chapter banners powered by the 4-provider free image pool (NVIDIA NIM → Cloudflare FLUX → Hugging Face → Pollinations) plus optional Unsplash stock — never clip-art SVG."
      />

      <LiveActionLoader
        title={
          busy === "theme"
            ? "Applying your print theme"
            : busy === "visuals"
              ? "Building the magazine visual set"
              : "Generating your cover"
        }
        stages={busy ? DESIGN_STAGES[busy] : DESIGN_STAGES.cover}
        isRunning={busy !== null}
      />

      <div className="mt-5 grid gap-2.5 sm:grid-cols-3">
        {THEMES.map((theme) => (
          <button
            key={theme.id}
            type="button"
            onClick={() => void chooseTheme(theme.id)}
            disabled={busy !== null}
            aria-pressed={project.designTheme === theme.id}
            className={cn(
              "card flex flex-col items-start gap-2 p-4 text-left transition-colors",
              project.designTheme === theme.id
                ? "border-accent/60 ring-1 ring-accent/20"
                : "hover:border-[#C9C4BA]",
            )}
          >
            <span className="flex gap-1">
              {theme.swatch.map((color) => (
                <span
                  key={color}
                  className="h-5 w-5 rounded-sm border border-black/5"
                  style={{ backgroundColor: color }}
                />
              ))}
            </span>
            <span className="text-sm font-semibold">{theme.label}</span>
            <span className="text-xs leading-5 text-muted">{theme.blurb}</span>
            <span className="text-[10px] font-semibold uppercase tracking-wide text-accent">
              {project.designTheme === theme.id ? "Active theme" : "Use theme"}
            </span>
          </button>
        ))}
      </div>

      <div className="card mt-4 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold">Color &amp; type engine</p>
            <p className="mt-1 max-w-[62ch] text-xs leading-5 text-muted">
              {art.note} Ink, muted, and accent text are each checked to WCAG AA (4.5:1) on paper
              before anything reaches the PDF.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center rounded-full border border-[#BFDCCF] bg-accentSoft px-2.5 py-1 text-[11px] font-semibold text-accent">
              {autoMatched ? "Auto-matched to topic" : "Curated preset"}
            </span>
            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={regeneratePalette}
              disabled={paletteBusy || busy !== null}
            >
              {paletteBusy ? "Regenerating…" : "Regenerate palette"}
            </button>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2">
          <span className="flex gap-1" aria-hidden="true">
            {(["paper", "ink", "accent", "soft"] as const).map((key) => (
              <span
                key={key}
                className="h-6 w-6 rounded-sm border border-black/5"
                style={{ backgroundColor: art.palette[key] }}
              />
            ))}
          </span>
          <span className="text-[11px] leading-4 text-muted">
            {TOPIC_LABELS[art.topic]} · {art.displayFont} + {art.bodyFont} · ink {report.inkOnPaper}
            :1 · accent {report.accentOnPaper}:1
          </span>
        </div>

        <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {ART_DIRECTION_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => void applyArtDirection({ mode: "preset", presetId: preset.id })}
              disabled={paletteBusy || busy !== null}
              aria-pressed={art.presetId === preset.id}
              className={cn(
                "rounded-lg border p-3 text-left transition-colors",
                art.presetId === preset.id
                  ? "border-accent/60 bg-accentSoft ring-1 ring-accent/20"
                  : "border-line hover:border-[#C9C4BA]",
              )}
            >
              <span className="flex gap-1" aria-hidden="true">
                {(["paper", "ink", "accent", "soft"] as const).map((key) => (
                  <span
                    key={key}
                    className="h-4 w-4 rounded-sm border border-black/5"
                    style={{ backgroundColor: preset.palette[key] }}
                  />
                ))}
              </span>
              <span className="mt-1.5 block text-xs font-semibold">{preset.label}</span>
              <span className="mt-0.5 block text-[11px] leading-4 text-muted">{preset.blurb}</span>
              <span className="mt-1 block text-[10px] font-semibold uppercase tracking-wide text-accent">
                {art.presetId === preset.id ? "Active palette" : "Use palette"}
              </span>
            </button>
          ))}
        </div>
      </div>

      <div className="card mt-4 p-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <label className="min-w-[220px] flex-1 text-xs font-medium text-muted">
            Author / Brand Name (cover &amp; PDF footer)
            <input
              type="text"
              maxLength={80}
              className="input mt-1"
              value={authorDraft}
              onChange={(event) => setAuthorDraft(event.target.value)}
              placeholder={`Leave blank to use "${project.outline.title}"`}
            />
          </label>
          <button
            type="button"
            className="btn-secondary btn-sm min-h-11"
            onClick={() => void saveAuthorName()}
            disabled={authorBusy || busy !== null}
          >
            {authorBusy ? "Saving…" : "Save Author / Brand"}
          </button>
        </div>
      </div>

      <VisualsStudio
        project={project}
        chapters={chapters}
        onProject={onProject}
        onChapters={onChapters}
        onRefreshPreview={() => setPreviewKey((key) => key + 1)}
        onError={onError}
        onNotice={onNotice}
      />

      <div className="card mt-4 flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="min-w-0">
          <p className="text-sm font-semibold">Magazine visual set</p>
          <p className="text-xs leading-5 text-muted">
            {coverNote ||
              (project.coverImageUrl
                ? "Cover stored. Generate the set to add in-chapter banners."
                : "No visuals yet. Generate a cover plus 3–4 in-chapter banners and framework diagrams.")}
          </p>
          <p className="mt-1 text-[11px] text-muted">
            {featured.length} chapter banner{featured.length === 1 ? "" : "s"} · {visualBlocks} structured
            visual block{visualBlocks === 1 ? "" : "s"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="btn-primary btn-sm"
            onClick={() => void generateVisuals()}
            disabled={busy !== null || chapters.length === 0}
          >
            {busy === "visuals" ? "Art-directing…" : "Generate visual set"}
          </button>
          <button
            type="button"
            className="btn-secondary btn-sm"
            onClick={() => void generateCover()}
            disabled={busy !== null}
          >
            {busy === "cover" ? "Generating…" : "Cover only"}
          </button>
          <button
            type="button"
            className="btn-secondary btn-sm"
            onClick={() => setPreviewKey((key) => key + 1)}
          >
            Refresh preview
          </button>
        </div>
      </div>

      <div className="card mt-4 p-4">
        <div>
          <p className="text-sm font-semibold">Cover Studio</p>
          <p className="mt-1 text-xs leading-5 text-muted">
            Choose a publication-ready composition. Artwork stays text-free; titles and supporting
            copy remain sharp, selectable HTML.
          </p>
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          {COVER_LAYOUTS.map((layout) => (
            <button
              key={layout.id}
              type="button"
              onClick={() => chooseCoverLayout(layout.id)}
              aria-pressed={coverLayout === layout.id}
              className={cn(
                "rounded-lg border p-3 text-left transition-colors",
                coverLayout === layout.id
                  ? "border-accent/60 bg-accentSoft ring-1 ring-accent/20"
                  : "border-line hover:border-[#C9C4BA]",
              )}
            >
              <span className="block text-xs font-semibold">{layout.label}</span>
              <span className="mt-1 block text-[11px] leading-4 text-muted">
                {layout.description}
              </span>
            </button>
          ))}
        </div>
        <div className="mt-5 flex flex-wrap items-center gap-8">
          <figure className="flex items-end gap-3">
            <div className="relative w-[176px] shrink-0 [perspective:900px]">
              <div className="h-[236px] overflow-hidden border-l-[5px] border-[#493D30] bg-[#F7F5F1] shadow-xl [transform:rotateY(-12deg)]">
                <iframe
                  key={`mockup-${previewKey}`}
                  title={`${COVER_LAYOUTS.find((item) => item.id === coverLayout)?.label} 3D cover mockup`}
                  src={coverPreviewUrl}
                  className="h-full w-full border-0"
                  tabIndex={-1}
                />
              </div>
              <span className="absolute right-[-4px] top-1 h-[232px] w-1 bg-[#D7D1C8]" />
            </div>
            <figcaption className="max-w-[150px] text-xs leading-5 text-muted">
              CSS 3D book mockup
            </figcaption>
          </figure>
          <figure className="flex items-end gap-3">
            <div className="h-28 w-[84px] overflow-hidden rounded-sm border border-line bg-white shadow-card">
              <iframe
                key={`thumbnail-${previewKey}`}
                title="Cover thumbnail preview"
                src={coverPreviewUrl}
                className="h-full w-full border-0"
                tabIndex={-1}
              />
            </div>
            <figcaption className="max-w-[140px] text-xs leading-5 text-muted">
              Whop store thumbnail preview · {COVER_LAYOUTS.find((item) => item.id === coverLayout)?.label}
            </figcaption>
          </figure>
          <a
            href={coverPreviewUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs font-semibold text-accent underline decoration-accent/40"
          >
            Open full-page cover ↗
          </a>
        </div>
        <div className="mt-4 overflow-hidden rounded-lg border border-line bg-[#E8E5DF]">
          <iframe
            key={`full-cover-${previewKey}`}
            title="Full-page cover preview"
            src={coverPreviewUrl}
            className="h-[560px] w-full border-0"
          />
        </div>
      </div>

      {project.coverImageUrl ? (
        <div className="mt-4 flex items-start gap-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={project.coverImageUrl}
            alt="Generated cover artwork"
            className="w-24 rounded-md border border-line sm:w-32"
          />
          <p className="text-xs leading-5 text-muted">
            The cover artwork is stored on the project. Title, subtitle, and promise are always
            rendered as live HTML typography, so nothing is garbled inside the image.
          </p>
        </div>
      ) : null}

      {featured.length > 0 ? (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {featured.map((chapter) => (
            <figure
              key={chapter.id}
              className="overflow-hidden rounded-lg border border-line bg-white"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={chapter.featureImageUrl ?? ""}
                alt={`Chapter ${chapter.chapterIndex} artwork`}
                className="h-28 w-full object-cover"
              />
              <figcaption className="px-3 py-2 text-xs leading-5 text-muted">
                <span className="font-semibold uppercase tracking-[0.12em] text-accent">
                  Chapter {String(chapter.chapterIndex).padStart(2, "0")}
                </span>
                <span className="mt-0.5 block">{chapter.featureCaption || chapter.summary}</span>
              </figcaption>
            </figure>
          ))}
        </div>
      ) : null}

      <div className="mt-5 overflow-hidden rounded-card border border-line bg-white">
        <div className="flex items-center justify-between border-b border-line bg-[#F7F5F1] px-3 py-2">
          <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">
            Live print preview
          </span>
          <a
            href={`/api/ebooks/${project.id}/preview-html`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[11px] font-semibold text-accent underline decoration-accent/40"
          >
            Open full page ↗
          </a>
        </div>
        <iframe
          key={previewKey}
          title="Ebook print preview"
          src={bookPreviewUrl}
          className="h-[620px] w-full bg-white"
        />
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" className="btn-primary" onClick={onDone}>
          Continue to export →
        </button>
      </div>
    </section>
  );
}
