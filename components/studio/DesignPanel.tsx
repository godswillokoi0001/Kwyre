"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import type {
  ArtDirectionInput,
  EbookChapter,
  EbookProject,
  VisualAssetSource,
} from "@/lib/types";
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
      label: "Art-directing cover palette & negative space…",
      detail: "Keeping live HTML typography crisp outside the artwork.",
      expectedSeconds: 4,
    },
    {
      key: "cover-art",
      label: "Generating bespoke Cloudflare FLUX cover art…",
      detail: "Compressing to 800×1120 JPEG with clean typographic hardcover fallback.",
      expectedSeconds: 12,
    },
    {
      key: "cover-save",
      label: "Updating the live 3D cover & print template…",
      detail: "Zero SVG artwork guaranteed.",
      expectedSeconds: 3,
    },
  ],
  visuals: [
    {
      key: "visual-plan",
      label: "Planning 3–5 contextual visual beats per chapter…",
      detail: "Mixing Cloudflare FLUX bespoke art (~75%) with selective real photos (~25%) and data blocks.",
      expectedSeconds: 6,
    },
    {
      key: "visual-art",
      label: "Illustrating cover and chapters sequentially…",
      detail: "Compressing every visual with sharp and weaving them across subheadings.",
      expectedSeconds: 35,
    },
    {
      key: "visual-save",
      label: "Finalizing magazine layout & PDF rhythm…",
      detail: "Refreshing live print preview.",
      expectedSeconds: 4,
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

type VisualDensity = "balanced" | "rich";

interface ProviderDiagnostic {
  code: "ok" | "auth_error" | "quota_exceeded" | "no_key" | "partial";
  message: string;
}

interface IllustrateCoverResponse {
  scope: "cover";
  coverImageUrl: string;
  coverImageSource: VisualAssetSource;
  diagnostic: ProviderDiagnostic;
  project: EbookProject;
}

interface IllustrateChapterResponse {
  scope: "chapter";
  chapterIndex: number;
  chapter: EbookChapter;
  counts: {
    totalVisuals: number;
    images: number;
    fluxIllustrations: number;
    realPhotos: number;
    visualBlocks: number;
  };
  diagnostic: ProviderDiagnostic;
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
  const [density, setDensity] = useState<VisualDensity>("balanced");
  const [progressLabel, setProgressLabel] = useState<string | null>(null);
  const [providerDiag, setProviderDiag] = useState<ProviderDiagnostic | null>(null);
  const [coverLayout, setCoverLayout] = useState<CoverLayoutId>("stripe_press");
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    setAuthorDraft(project.authorName ?? "");
  }, [project.authorName]);

  useEffect(() => {
    const saved = window.localStorage.getItem(coverLayoutStorageKey(project.id));
    if (isCoverLayoutId(saved)) setCoverLayout(saved);
  }, [project.id]);

  // Summarize autonomous visuals + legacy fallback across chapters
  const allChapterVisuals = chapters.flatMap((chapter) => chapter.chapterVisuals ?? []);
  const inlineImageCount =
    allChapterVisuals.length > 0
      ? allChapterVisuals.length
      : chapters.filter((chapter) => chapter.featureImageUrl).length;
  const fluxCount = allChapterVisuals.filter((item) => item.source === "flux").length;
  const realPhotoCount = allChapterVisuals.filter((item) => item.kind === "real_photo").length;
  const visualBlocksCount = chapters.reduce(
    (sum, chapter) => sum + extractVisualBlocks(chapter.contentMarkdown).blocks.length,
    0,
  );
  const totalBookVisuals = inlineImageCount + visualBlocksCount;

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

  function stopIllustrationRun() {
    abortRef.current?.abort();
  }

  async function illustrateCoverOnly() {
    setBusy("cover");
    setProgressLabel("Generating bespoke book cover…");
    setProviderDiag(null);
    onError(null);
    onNotice(null);
    try {
      const data = await apiJson<IllustrateCoverResponse>(`/api/ebooks/${project.id}/illustrate`, {
        method: "POST",
        body: JSON.stringify({ scope: "cover", coverLayout }),
      });
      onProject((previous) => ({
        ...previous,
        coverImageUrl: data.coverImageUrl || null,
        coverImageSource: data.coverImageSource,
        status: data.project.status,
      }));
      if (data.diagnostic.code !== "ok") {
        setProviderDiag(data.diagnostic);
      }
      setPreviewKey((key) => key + 1);
      onNotice(
        data.coverImageUrl
          ? "Cover regenerated via Creative Director."
          : "Clean typographic hardcover applied.",
      );
    } catch (error) {
      onError(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(null);
      setProgressLabel(null);
    }
  }

  async function autoIllustrateEntireBook() {
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy("visuals");
    setProviderDiag(null);
    onError(null);
    onNotice(null);

    const orderedChapters = chapters
      .slice()
      .sort((a, b) => a.chapterIndex - b.chapterIndex);

    try {
      // Step 1: Cover
      setProgressLabel(`Step 1/${orderedChapters.length + 1} · Illustrating full-bleed cover…`);
      const coverRes = await apiJson<IllustrateCoverResponse>(`/api/ebooks/${project.id}/illustrate`, {
        method: "POST",
        signal: controller.signal,
        body: JSON.stringify({ scope: "cover", coverLayout }),
      });
      onProject((previous) => ({
        ...previous,
        coverImageUrl: coverRes.coverImageUrl || null,
        coverImageSource: coverRes.coverImageSource,
        status: coverRes.project.status,
      }));
      let latestDiag: ProviderDiagnostic | null =
        coverRes.diagnostic.code === "auth_error" || coverRes.diagnostic.code === "quota_exceeded"
          ? coverRes.diagnostic
          : null;

      // Step 2..N+1: Sequential Chapter Illustration
      let totalImages = 0;
      let totalBlocks = 0;
      for (let i = 0; i < orderedChapters.length; i += 1) {
        if (controller.signal.aborted) break;
        const ch = orderedChapters[i];
        setProgressLabel(
          `Step ${i + 2}/${orderedChapters.length + 1} · Illustrating Chapter ${ch.chapterIndex}: ${ch.title}`,
        );
        const chRes = await apiJson<IllustrateChapterResponse>(
          `/api/ebooks/${project.id}/illustrate`,
          {
            method: "POST",
            signal: controller.signal,
            body: JSON.stringify({
              scope: "chapter",
              chapterIndex: ch.chapterIndex,
              density,
            }),
          },
        );
        totalImages += chRes.counts.images;
        totalBlocks += chRes.counts.visualBlocks;
        if (
          !latestDiag &&
          (chRes.diagnostic.code === "auth_error" || chRes.diagnostic.code === "quota_exceeded")
        ) {
          latestDiag = chRes.diagnostic;
        }
        onChapters((previous) =>
          previous.map((item) =>
            item.chapterIndex === ch.chapterIndex ? { ...item, ...chRes.chapter } : item,
          ),
        );
      }

      if (latestDiag) setProviderDiag(latestDiag);
      setPreviewKey((key) => key + 1);
      onNotice(
        controller.signal.aborted
          ? "Illustration run stopped cleanly after completing finished chapters."
          : `Entire book illustrated: cover + ${totalImages} chapter visuals + ${totalBlocks} structured visual blocks.`,
      );
    } catch (error) {
      if ((error as { name?: string })?.name === "AbortError") {
        setPreviewKey((key) => key + 1);
        onNotice("Illustration run paused. Completed visuals have been saved.");
      } else {
        onError(error instanceof Error ? error.message : String(error));
      }
    } finally {
      abortRef.current = null;
      setBusy(null);
      setProgressLabel(null);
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
        description="Autonomous Creative Director places 3–5 contextual visuals per chapter (Cloudflare FLUX artwork + selective real photos + HTML/CSS data blocks) alongside clean hardcover typography — zero SVG clip-art."
      />

      <LiveActionLoader
        title={
          busy === "theme"
            ? "Applying your print theme"
            : busy === "visuals"
              ? progressLabel || "Auto-illustrating entire book"
              : "Regenerating your cover"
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

      <div className="card mt-4 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">Autonomous Visual Direction</p>
            <p className="mt-1 max-w-[64ch] text-xs leading-5 text-muted">
              Cloudflare Workers AI generates bespoke editorial illustrations matched to your palette,
              mixed selectively with real photography and print-ready HTML/CSS data blocks across
              every chapter.
            </p>
            <p className="mt-2 text-xs font-medium text-ink">
              {project.coverImageUrl ? "Cover" : "Typographic cover"} + {totalBookVisuals} visual
              {totalBookVisuals === 1 ? "" : "s"} ready · {fluxCount} Cloudflare FLUX illustration
              {fluxCount === 1 ? "" : "s"} · {realPhotoCount} real photo
              {realPhotoCount === 1 ? "" : "s"} · {visualBlocksCount} visual block
              {visualBlocksCount === 1 ? "" : "s"}
            </p>
            {progressLabel ? (
              <p className="mt-1.5 text-xs font-semibold text-accent">{progressLabel}</p>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-line bg-[#F7F5F1] p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setDensity("balanced")}
                disabled={busy !== null}
                aria-pressed={density === "balanced"}
                className={cn(
                  "rounded-md px-2.5 py-1 font-medium transition-colors",
                  density === "balanced" ? "bg-white text-ink shadow-sm" : "text-muted",
                )}
              >
                Balanced · 3/ch
              </button>
              <button
                type="button"
                onClick={() => setDensity("rich")}
                disabled={busy !== null}
                aria-pressed={density === "rich"}
                className={cn(
                  "rounded-md px-2.5 py-1 font-medium transition-colors",
                  density === "rich" ? "bg-white text-ink shadow-sm" : "text-muted",
                )}
              >
                Rich · 4–5/ch
              </button>
            </div>
            <button
              type="button"
              className="btn-primary btn-sm"
              onClick={() => void autoIllustrateEntireBook()}
              disabled={busy !== null || chapters.length === 0}
            >
              {busy === "visuals" ? "Illustrating…" : "Auto-Illustrate Entire Book"}
            </button>
            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={() => void illustrateCoverOnly()}
              disabled={busy !== null}
            >
              {busy === "cover" ? "Regenerating…" : "Regenerate Cover Only"}
            </button>
            {busy === "visuals" ? (
              <button
                type="button"
                className="btn-secondary btn-sm"
                onClick={stopIllustrationRun}
              >
                Stop
              </button>
            ) : null}
            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={() => setPreviewKey((key) => key + 1)}
              disabled={busy !== null}
            >
              Refresh preview
            </button>
          </div>
        </div>

        {providerDiag && (providerDiag.code === "auth_error" || providerDiag.code === "quota_exceeded") ? (
          <div className="mt-3 rounded-lg border border-amber-300/80 bg-amber-50 px-3 py-2.5 text-xs text-amber-950">
            <span className="font-semibold">
              {providerDiag.code === "auth_error" ? "Cloudflare Auth Notice: " : "Cloudflare Quota Notice: "}
            </span>
            {providerDiag.message}{" "}
            <Link href="/settings" className="font-semibold underline">
              Open Settings → Media &amp; PDF
            </Link>
          </div>
        ) : null}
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
