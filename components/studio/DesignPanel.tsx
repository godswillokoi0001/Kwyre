"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import type {
  EbookChapter,
  EbookProject,
  EditorialArchetypeId,
  VisualAssetSource,
} from "@/lib/types";
import { buildDesignSpec, shouldAutoStartDesign } from "@/lib/pdf/archetypes";
import { blueprintById } from "@/lib/pdf/blueprints";
import { extractVisualBlocks } from "@/lib/pdf/visualBlocks";
import { LiveActionLoader } from "@/components/LiveActionLoader";
import type { ProgressStage } from "@/lib/ui/useDynamicProgress";
import { apiJson, PanelHeading } from "./shared";

const DESIGN_STAGES: Record<"design" | "cover" | "export", ProgressStage[]> = {
  design: [
    {
      key: "lock-direction",
      label: "Selecting bespoke editorial archetype & palette…",
      detail: "Matching typography, contrast, and topic eyebrow to your book.",
      expectedSeconds: 3,
    },
    {
      key: "generate-cover",
      label: "Generating full-bleed Cloudflare FLUX cover artwork…",
      detail: "Compressing to print-ready JPEG with crisp live HTML masthead.",
      expectedSeconds: 12,
    },
    {
      key: "illustrate-chapters",
      label: "Illustrating chapters & structured visual spreads…",
      detail: "Weaving FLUX illustrations, selective photography, and data cards.",
      expectedSeconds: 30,
    },
    {
      key: "finalize-magazine",
      label: "Assembling multi-layout magazine PDF preview…",
      detail: "Refreshing live cover and interior spreads.",
      expectedSeconds: 3,
    },
  ],
  cover: [
    {
      key: "cover-art",
      label: "Regenerating full-bleed cover artwork…",
      detail: "Using Cloudflare FLUX with stock fallback and sharp compression.",
      expectedSeconds: 12,
    },
    {
      key: "cover-refresh",
      label: "Updating live magazine cover & 3D mockup…",
      detail: "Keeping your interior spreads and chapters intact.",
      expectedSeconds: 3,
    },
  ],
  export: [
    {
      key: "export-build",
      label: "Rendering your bespoke magazine PDF…",
      detail: "Packaging cover, varied chapter layouts, tracker, and references.",
      expectedSeconds: 12,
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
  const [busy, setBusy] = useState<"design" | "cover" | "export" | null>(null);
  const [progressLabel, setProgressLabel] = useState<string | null>(null);
  const [previewKey, setPreviewKey] = useState(0);
  const [providerDiag, setProviderDiag] = useState<ProviderDiagnostic | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const autoStartedForProjectRef = useRef<string | null>(null);
  const projectRef = useRef(project);
  const chaptersRef = useRef(chapters);

  projectRef.current = project;
  chaptersRef.current = chapters;

  const topicText = [
    project.outline?.title,
    project.outline?.subtitle,
    project.selectedTopic,
    project.nicheQuery,
  ]
    .filter(Boolean)
    .join(" ");

  const activeSpec =
    project.designSpec ??
    buildDesignSpec({
      topicText,
      title: project.outline?.title,
      subtitle: project.outline?.subtitle,
      niche: project.selectedTopic ?? project.nicheQuery,
      seed: project.artDirection?.seed ?? 0,
      archetype: project.designArchetype ?? null,
    });

  const activeArchetype: EditorialArchetypeId = activeSpec.archetype;
  // The publication blueprint owns the printed identity of the book.
  const meta = blueprintById(activeSpec.blueprint);

  const allChapterVisuals = chapters.flatMap((chapter) => chapter.chapterVisuals ?? []);
  const inlineImageCount =
    allChapterVisuals.length > 0
      ? allChapterVisuals.length
      : chapters.filter((chapter) => chapter.featureImageUrl).length;
  const visualBlocksCount = chapters.reduce(
    (sum, chapter) => sum + extractVisualBlocks(chapter.contentMarkdown).blocks.length,
    0,
  );
  const totalBookVisuals = (project.coverImageUrl ? 1 : 0) + inlineImageCount + visualBlocksCount;

  const stopDesignRun = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  const runDesignPipeline = useCallback(
    async (mode: "auto" | "regenerate") => {
      const currentProject = projectRef.current;
      const currentChapters = chaptersRef.current;
      if (!currentProject.outline) return;

      const controller = new AbortController();
      abortRef.current = controller;
      setBusy("design");
      setProviderDiag(null);
      onError(null);
      onNotice(null);

      const orderedChapters = currentChapters
        .filter((ch) => ch.status === "done" || Boolean(ch.contentMarkdown?.trim()))
        .sort((a, b) => a.chapterIndex - b.chapterIndex);
      const totalSteps = orderedChapters.length + 2;

      try {
        const nextSeed =
          mode === "regenerate"
            ? (currentProject.designSpec?.seed ?? currentProject.artDirection?.seed ?? 0) + 1
            : currentProject.designSpec?.seed ?? currentProject.artDirection?.seed ?? 0;
        const excludeArchetype =
          mode === "regenerate"
            ? currentProject.designSpec?.archetype ?? currentProject.designArchetype ?? null
            : null;
        // Regeneration always lands on a different publication blueprint.
        const excludeBlueprint =
          mode === "regenerate" ? currentProject.designSpec?.blueprint ?? null : null;

        // Step 1: Lock bespoke archetype, topic palette, typography & custom eyebrow
        setProgressLabel(
          `Step 1/${totalSteps} · Locking editorial archetype & custom palette…`,
        );
        const lockRes = await apiJson<{ project: EbookProject }>(
          `/api/ebooks/${currentProject.id}`,
          {
            method: "PATCH",
            signal: controller.signal,
            body: JSON.stringify({
              autoLockDesign: true,
              seed: nextSeed,
              excludeArchetype,
              excludeBlueprint,
              designStatus: "designing",
            }),
          },
        );
        const lockedArchetype =
          lockRes.project.designSpec?.archetype ??
          lockRes.project.designArchetype ??
          activeArchetype;

        onProject((previous) => ({
          ...previous,
          ...lockRes.project,
        }));
        setPreviewKey((key) => key + 1);

        // Step 2: Generate full-bleed cover artwork
        setProgressLabel(
          `Step 2/${totalSteps} · Generating full-bleed cover artwork…`,
        );
        const coverRes = await apiJson<IllustrateCoverResponse>(
          `/api/ebooks/${currentProject.id}/illustrate`,
          {
            method: "POST",
            signal: controller.signal,
            body: JSON.stringify({
              scope: "cover",
              archetype: lockedArchetype,
            }),
          },
        );
        onProject((previous) => ({
          ...previous,
          coverImageUrl: coverRes.coverImageUrl || null,
          coverImageSource: coverRes.coverImageSource,
          status: coverRes.project.status,
          designArchetype: coverRes.project.designArchetype ?? lockedArchetype,
        }));
        setPreviewKey((key) => key + 1);

        let latestDiag: ProviderDiagnostic | null =
          coverRes.diagnostic.code !== "ok" ? coverRes.diagnostic : null;

        // Step 3..N: Illustrate each written chapter sequentially
        let totalImages = 0;
        let totalBlocks = 0;
        for (let i = 0; i < orderedChapters.length; i += 1) {
          if (controller.signal.aborted) break;
          const ch = orderedChapters[i];
          setProgressLabel(
            `Step ${i + 3}/${totalSteps} · Designing Chapter ${ch.chapterIndex}: ${ch.title}`,
          );
          const chRes = await apiJson<IllustrateChapterResponse>(
            `/api/ebooks/${currentProject.id}/illustrate`,
            {
              method: "POST",
              signal: controller.signal,
              body: JSON.stringify({
                scope: "chapter",
                chapterIndex: ch.chapterIndex,
                density: "balanced",
              }),
            },
          );
          totalImages += chRes.counts.images;
          totalBlocks += chRes.counts.visualBlocks;
          if (chRes.diagnostic.code !== "ok") {
            if (
              !latestDiag ||
              chRes.diagnostic.code === "auth_error" ||
              chRes.diagnostic.code === "quota_exceeded"
            ) {
              latestDiag = chRes.diagnostic;
            }
          }
          onChapters((previous) =>
            previous.map((item) =>
              item.chapterIndex === ch.chapterIndex ? { ...item, ...chRes.chapter } : item,
            ),
          );
          setPreviewKey((key) => key + 1);
        }

        // Mark designStatus ready cleanly
        if (!controller.signal.aborted) {
          const readyRes = await apiJson<{ project: EbookProject }>(
            `/api/ebooks/${currentProject.id}`,
            {
              method: "PATCH",
              body: JSON.stringify({ designStatus: "ready" }),
            },
          );
          onProject((previous) => ({
            ...previous,
            designStatus: readyRes.project.designStatus ?? "ready",
          }));
        }

        if (latestDiag) setProviderDiag(latestDiag);
        setPreviewKey((key) => key + 1);
        const lockedMeta = blueprintById(
          lockRes.project.designSpec?.blueprint ?? activeSpec.blueprint,
        );
        onNotice(
          controller.signal.aborted
            ? "Design run paused. Completed visuals have been saved."
            : `${lockedMeta.label} ready: cover + ${totalImages} illustrations + ${totalBlocks} visual spreads.`,
        );
      } catch (error) {
        if ((error as { name?: string })?.name === "AbortError") {
          setPreviewKey((key) => key + 1);
          onNotice("Design run paused. Completed visuals have been saved.");
        } else {
          onError(error instanceof Error ? error.message : String(error));
        }
      } finally {
        abortRef.current = null;
        setBusy(null);
        setProgressLabel(null);
      }
    },
    [activeArchetype, activeSpec.blueprint, onChapters, onError, onNotice, onProject],
  );

  // Zero-click auto-design on entering the Design tab when book isn't designed yet
  useEffect(() => {
    if (autoStartedForProjectRef.current === project.id) return;
    if (!shouldAutoStartDesign(project, chapters)) return;
    autoStartedForProjectRef.current = project.id;
    void runDesignPipeline("auto");
  }, [chapters, project, runDesignPipeline]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  async function regenerateCoverOnly() {
    setBusy("cover");
    setProgressLabel("Regenerating bespoke cover artwork…");
    setProviderDiag(null);
    onError(null);
    onNotice(null);
    try {
      const data = await apiJson<IllustrateCoverResponse>(`/api/ebooks/${project.id}/illustrate`, {
        method: "POST",
        body: JSON.stringify({
          scope: "cover",
          archetype: activeArchetype,
        }),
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
          ? `Cover regenerated for ${meta.label}.`
          : "Clean typographic cover applied.",
      );
    } catch (error) {
      onError(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(null);
      setProgressLabel(null);
    }
  }

  async function exportMagazinePdf() {
    setBusy("export");
    setProgressLabel("Building your bespoke magazine PDF…");
    onError(null);
    onNotice(null);
    try {
      const res = await fetch(`/api/ebooks/${project.id}/export-pdf`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const type = res.headers.get("content-type") ?? "";
      if (res.ok && type.includes("application/pdf")) {
        const blob = await res.blob();
        if (blob.size <= 2048) {
          throw new Error("Exported PDF was incomplete. Use Open full magazine → Print / Save as PDF.");
        }
        const source = res.headers.get("x-pdf-source") ?? "PDF";
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = `${(project.outline?.title || "magazine")
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-+|-+$/g, "")}.pdf`;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        setTimeout(() => URL.revokeObjectURL(url), 20_000);
        onNotice(`Magazine PDF downloaded from ${source}.`);
        return;
      }

      const raw = await res.text();
      const data = raw
        ? (JSON.parse(raw) as {
            ok?: boolean;
            error?: string;
            badge?: string;
            note?: string;
            previewUrl?: string;
          })
        : {};
      if (!res.ok || data.ok === false) {
        throw new Error(data.error ?? `PDF export failed (${res.status}).`);
      }
      onNotice(`${data.badge ?? "Print view"}: ${data.note ?? "Choose Save as PDF."}`);
      if (data.previewUrl) window.open(data.previewUrl, "_blank", "noopener,noreferrer");
    } catch (error) {
      onError(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(null);
      setProgressLabel(null);
    }
  }

  if (!project.outline) {
    return (
      <section>
        <PanelHeading
          eyebrow="Step 4 · Design"
          title="Design begins once your blueprint is ready."
          description="Generate your chapter plan in Step 3 so the Autonomous Creative Director can build your magazine layout and cover."
        />
        <p className="mt-5 rounded-lg border border-dashed border-line px-4 py-5 text-sm text-muted">
          Open Step 3 and generate the chapter blueprint first.
        </p>
      </section>
    );
  }

  const writtenCount = chapters.filter(
    (ch) => ch.status === "done" || Boolean(ch.contentMarkdown?.trim()),
  ).length;
  const coverPreviewUrl = `/api/ebooks/${project.id}/cover-preview?archetype=${activeArchetype}&v=${previewKey}`;
  const bookPreviewUrl = `/api/ebooks/${project.id}/preview-html?archetype=${activeArchetype}&v=${previewKey}`;

  return (
    <section>
      <PanelHeading
        eyebrow="Step 4 · Magazine Design Studio"
        title="Bespoke editorial direction, built automatically."
        description="Every book receives a topic-matched editorial archetype, full-bleed FLUX cover art, varied chapter layouts, and magazine spreads — zero manual tweaking required."
      />

      <LiveActionLoader
        title={
          busy === "design"
            ? progressLabel || "Designing your magazine edition"
            : busy === "cover"
              ? "Regenerating full-bleed cover artwork"
              : "Exporting magazine PDF"
        }
        stages={busy ? DESIGN_STAGES[busy] : DESIGN_STAGES.design}
        isRunning={busy !== null}
        onCancel={busy === "design" ? stopDesignRun : undefined}
      />

      {/* Single-focus Creative Direction bar */}
      <div className="card mt-5 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center rounded-full border border-[#BFDCCF] bg-accentSoft px-3 py-1 text-xs font-semibold text-accent">
                {meta.label} · Auto-Matched Palette · {totalBookVisuals} visual
                {totalBookVisuals === 1 ? "" : "s"} ready
              </span>
              <span
                className={
                  providerDiag && providerDiag.code !== "ok"
                    ? "inline-flex items-center rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-950"
                    : project.coverImageSource === "flux"
                      ? "inline-flex items-center rounded-full border border-[#BFDCCF] bg-accentSoft/60 px-2.5 py-1 text-[11px] font-semibold text-accent"
                      : "inline-flex items-center rounded-full border border-line bg-[#F7F5F1] px-2.5 py-1 text-[11px] font-medium text-muted"
                }
              >
                {providerDiag && providerDiag.code !== "ok"
                  ? `Cloudflare FLUX: ${
                      providerDiag.code === "auth_error"
                        ? "Auth Error (401/403)"
                        : providerDiag.code === "quota_exceeded"
                          ? "Quota Exceeded (429)"
                          : providerDiag.code === "no_key"
                            ? "No Key Connected"
                            : "Partial Fallback"
                    }`
                  : project.coverImageSource === "flux"
                    ? "Cloudflare FLUX: Active"
                    : project.coverImageSource
                      ? `Cover: ${project.coverImageSource}`
                      : "Cloudflare FLUX First"}
              </span>
              <span className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted">
                {activeSpec.eyebrow}
              </span>
            </div>
            <p className="mt-2 text-xs leading-5 text-muted">
              {meta.feel} · {activeSpec.displayFont} + {activeSpec.bodyFont} · {meta.description}
            </p>
            {progressLabel ? (
              <p className="mt-1.5 text-xs font-semibold text-accent">{progressLabel}</p>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="btn-primary"
              onClick={() => void runDesignPipeline("regenerate")}
              disabled={busy !== null}
            >
              {busy === "design" ? "Designing…" : "Regenerate Design"}
            </button>
            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={() => void regenerateCoverOnly()}
              disabled={busy !== null}
            >
              {busy === "cover" ? "Regenerating…" : "Regenerate Cover Only"}
            </button>
            {busy === "design" ? (
              <button
                type="button"
                className="btn-secondary btn-sm"
                onClick={stopDesignRun}
              >
                Stop
              </button>
            ) : null}
          </div>
        </div>

        {providerDiag && providerDiag.code !== "ok" ? (
          <div className="mt-3 rounded-lg border border-amber-300/80 bg-amber-50 px-3 py-2.5 text-xs text-amber-950">
            <span className="font-semibold">
              {providerDiag.code === "auth_error"
                ? "Cloudflare Auth Notice: "
                : providerDiag.code === "quota_exceeded"
                  ? "Cloudflare Quota Notice: "
                  : "Visual Engine Notice: "}
            </span>
            {providerDiag.message}{" "}
            <Link href="/settings" className="font-semibold underline">
              Open Settings → Media &amp; PDF
            </Link>
          </div>
        ) : null}
      </div>

      {/* Live multi-page magazine preview (cover spread + full interior magazine spreads) */}
      <div className="mt-5 grid gap-4 lg:grid-cols-[260px_1fr]">
        <div className="card flex flex-col justify-between p-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">
              Cover &amp; Store Thumbnail
            </p>
            <div className="mt-4 flex flex-col items-center gap-4">
              <div className="relative w-[176px] shrink-0 [perspective:900px]">
                <div className="h-[244px] overflow-hidden border-l-[5px] border-[#26231E] bg-[#141518] shadow-xl [transform:rotateY(-10deg)]">
                  <iframe
                    key={`mockup-${previewKey}`}
                    title={`${meta.label} 3D cover mockup`}
                    src={coverPreviewUrl}
                    className="h-full w-full border-0"
                    tabIndex={-1}
                  />
                </div>
                <span className="absolute right-[-4px] top-1 h-[240px] w-1 bg-[#D7D1C8]" />
              </div>

              <div className="flex items-center gap-3 self-start">
                <div className="h-24 w-[70px] shrink-0 overflow-hidden rounded-sm border border-line bg-white shadow-card">
                  <iframe
                    key={`thumbnail-${previewKey}`}
                    title="Store thumbnail preview"
                    src={coverPreviewUrl}
                    className="h-full w-full border-0"
                    tabIndex={-1}
                  />
                </div>
                <div className="text-xs leading-5 text-muted">
                  <p className="font-semibold text-ink">{meta.label}</p>
                  <p>Whop / Gumroad thumbnail scale check</p>
                  <a
                    href={coverPreviewUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-1 inline-flex min-h-11 items-center font-semibold text-accent underline decoration-accent/40"
                  >
                    Open full cover ↗
                  </a>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-5 border-t border-line pt-4">
            <button
              type="button"
              className="btn-primary w-full"
              onClick={() => void exportMagazinePdf()}
              disabled={busy !== null || writtenCount === 0}
            >
              {busy === "export" ? "Building PDF…" : "Export Magazine PDF"}
            </button>
            <button
              type="button"
              className="mt-2 inline-flex min-h-11 w-full items-center justify-center text-center text-xs font-semibold text-muted hover:text-ink"
              onClick={onDone}
            >
              Open Export &amp; Print options →
            </button>
          </div>
        </div>

        <div className="overflow-hidden rounded-card border border-line bg-white">
          <div className="flex items-center justify-between border-b border-line bg-[#F7F5F1] px-3.5 py-2.5">
            <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">
              Live Magazine Spreads · Cover + {writtenCount} Chapter{writtenCount === 1 ? "" : "s"}
            </span>
            <a
              href={bookPreviewUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[11px] font-semibold text-accent underline decoration-accent/40"
            >
              Open full magazine ↗
            </a>
          </div>
          <iframe
            key={`book-${previewKey}`}
            title="Live magazine preview"
            src={bookPreviewUrl}
            className="h-[680px] w-full bg-white"
          />
        </div>
      </div>
    </section>
  );
}
