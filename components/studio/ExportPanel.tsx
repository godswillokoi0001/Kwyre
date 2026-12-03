"use client";

import { useEffect, useRef, useState } from "react";
import type { EbookChapter, EbookProject } from "@/lib/types";
import { THEMES } from "@/lib/types";
import type { AutoBuildReceipt } from "@/lib/ebooks/autoBuild";
import { archetypeMeta, selectArchetypeForTopic } from "@/lib/pdf/archetypes";
import { extractVisualBlocks } from "@/lib/pdf/visualBlocks";
import { coverLayoutStorageKey, isCoverLayoutId, type CoverLayoutId } from "@/lib/cover/layouts";
import { LiveActionLoader } from "@/components/LiveActionLoader";
import type { ProgressStage } from "@/lib/ui/useDynamicProgress";
import { PanelHeading, selectedIdea } from "./shared";
import { cn } from "@/lib/cn";

const EXPORT_STAGES: ProgressStage[] = [
  {
    key: "collect",
    label: "Collecting written chapters and sources…",
    detail: "Only finished chapters and verified links enter the print book.",
    expectedSeconds: 4,
  },
  {
    key: "layout",
    label: "Laying out the A4 cover, contents, and chapters…",
    detail: "Applying the live print theme and page counters.",
    expectedSeconds: 8,
  },
  {
    key: "render",
    label: "Rendering the print-ready PDF…",
    detail: "Rendering server-side or preparing the instant browser print fallback.",
    expectedSeconds: 12,
  },
  {
    key: "download",
    label: "Preparing your download…",
    detail: "Handing back the PDF without losing the preview path.",
    expectedSeconds: 3,
  },
];

function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}

interface Props {
  project: EbookProject;
  chapters: EbookChapter[];
  autoBuildReceipt?: AutoBuildReceipt | null;
  onOpenVoice?: () => void;
  onOpenStore?: () => void;
  onError: (message: string | null) => void;
  onNotice: (message: string | null) => void;
}

export function ExportPanel({
  project,
  chapters,
  autoBuildReceipt,
  onOpenVoice,
  onOpenStore,
  onError,
  onNotice,
}: Props) {
  const [busy, setBusy] = useState(false);
  const [badge, setBadge] = useState<string | null>(null);
  const [coverLayout, setCoverLayout] = useState<CoverLayoutId | null>(null);
  const controllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (project.designArchetype || project.designSpec) {
      setCoverLayout(null);
      return;
    }
    const saved = window.localStorage.getItem(coverLayoutStorageKey(project.id));
    if (isCoverLayoutId(saved)) setCoverLayout(saved);
  }, [project.designArchetype, project.designSpec, project.id]);

  const done = chapters.filter((chapter) => chapter.status === "done").length;
  const idea = selectedIdea(project);
  const sources = idea?.verified_sources.length ?? 0;
  const activeArchetype =
    project.designSpec?.archetype ??
    project.designArchetype ??
    selectArchetypeForTopic(
      [project.outline?.title, project.selectedTopic, project.nicheQuery].filter(Boolean).join(" "),
    );
  const theme =
    archetypeMeta(activeArchetype).label ??
    THEMES.find((item) => item.id === project.designTheme)?.label ??
    project.designTheme;

  async function exportPdf() {
    const controller = new AbortController();
    controllerRef.current = controller;
    setBusy(true);
    onError(null);
    onNotice(null);
    try {
      const res = await fetch(`/api/ebooks/${project.id}/export-pdf`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(coverLayout ? { coverLayout } : {}),
        signal: controller.signal,
      });
      const type = res.headers.get("content-type") ?? "";

      if (res.ok && type.includes("application/pdf")) {
        let blob: Blob;
        try {
          blob = await res.blob();
        } catch {
          throw new Error(
            "The PDF download was interrupted. Open the print view and choose Save as PDF.",
          );
        }
        if (blob.size <= 2048) {
          throw new Error(
            "Downloaded PDF was empty or incomplete. Open the print view and choose Save as PDF.",
          );
        }
        const source = res.headers.get("x-pdf-source") ?? "PDF";
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = `${(project.outline?.title || "ebook")
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-+|-+$/g, "")}.pdf`;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        setTimeout(() => URL.revokeObjectURL(url), 20_000);
        setBadge(source);
        onNotice(`PDF downloaded from ${source}.`);
        return;
      }

      const raw = await res.text();
      let data: {
        ok?: boolean;
        error?: string;
        badge?: string;
        note?: string;
        previewUrl?: string;
      };
      try {
        data = raw ? (JSON.parse(raw) as typeof data) : {};
      } catch {
        throw new Error(
          `The export service returned an unreadable response (${res.status}). Open the print view and choose Save as PDF.`,
        );
      }

      if (!res.ok || data.ok === false) {
        throw new Error(
          data.error ??
            `PDF export failed (${res.status}). Open the print view and choose Save as PDF.`,
        );
      }
      if (data.badge) setBadge(data.badge);
      onNotice(`${data.badge ?? "Print fallback"}: ${data.note ?? "Use Print / Save as PDF."}`);
      if (data.previewUrl) window.open(data.previewUrl, "_blank", "noopener,noreferrer");
    } catch (error) {
      if (isAbortError(error)) return;
      const message = error instanceof Error ? error.message : String(error);
      onError(
        /failed to fetch|networkerror|load failed/i.test(message)
          ? "The export request could not reach the server. Open the print view and choose Save as PDF — it does not depend on the PDF service."
          : message,
      );
    } finally {
      if (controllerRef.current === controller) controllerRef.current = null;
      setBusy(false);
    }
  }

  function cancelExport() {
    controllerRef.current?.abort();
    controllerRef.current = null;
    setBusy(false);
  }

  const totalVisuals =
    (project.coverImageUrl ? 1 : 0) +
    chapters.reduce(
      (sum, ch) =>
        sum +
        (ch.chapterVisuals?.length || (ch.featureImageUrl ? 1 : 0)) +
        extractVisualBlocks(ch.contentMarkdown).blocks.length,
      0,
    );
  const verifiedWinnerScore = idea?.blue_ocean_score ?? null;

  return (
    <section>
      <PanelHeading
        eyebrow="Step 5 · Export"
        title="A crisp A4 PDF, or instant browser print."
        description="With a Cloudflare token, the PDF is rendered server-side and saved to Supabase Storage. Without one, the print view opens with exact print CSS — export never blocks the workflow."
      />

      {autoBuildReceipt || (project.designStatus === "ready" && verifiedWinnerScore !== null) ? (
        <div className="mt-5 rounded-xl border border-[#BFDCCF] bg-accentSoft p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-accent">
                Auto-Build Receipt · Ready to Sell
              </p>
              <h3 className="mt-1 font-serif text-xl text-ink">
                {autoBuildReceipt?.winningTitle ?? project.outline?.title ?? project.selectedTopic}
              </h3>
              <p className="mt-1 text-xs text-muted">
                Blue-Ocean Score:{" "}
                <strong className="text-ink">
                  {autoBuildReceipt?.blueOceanScore ?? verifiedWinnerScore}/100
                </strong>
                {autoBuildReceipt ? (
                  <>
                    {" "}· Title Conversion:{" "}
                    <strong className="text-ink">{autoBuildReceipt.titleConversionScore}/100</strong>
                  </>
                ) : null}{" "}
                · {done} Chapters · {totalVisuals} Visuals · {theme}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="btn-primary btn-sm min-h-11"
                onClick={() => void exportPdf()}
                disabled={busy || done === 0}
              >
                {busy ? "Building PDF…" : "Download Magazine PDF"}
              </button>
              {onOpenVoice ? (
                <button
                  type="button"
                  className="btn-secondary btn-sm min-h-11"
                  onClick={onOpenVoice}
                >
                  Generate 7-Day Launch Kit
                </button>
              ) : null}
              {onOpenStore ? (
                <button
                  type="button"
                  className="btn-secondary btn-sm min-h-11"
                  onClick={onOpenStore}
                >
                  Publish to Whop Store
                </button>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      <LiveActionLoader
        title="Exporting your print-ready book"
        stages={EXPORT_STAGES}
        isRunning={busy}
        onCancel={cancelExport}
      />

      <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {[
          ["Words", project.wordCount.toLocaleString("en-US")],
          ["Chapters", `${done}/${chapters.length}`],
          ["Verified sources", String(sources)],
          ["Theme", theme],
        ].map(([label, value]) => (
          <div key={label} className="card px-3 py-3">
            <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">{label}</p>
            <p className="mt-1 truncate font-serif text-lg">{value}</p>
          </div>
        ))}
      </div>

      <div className="card mt-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold">Print-ready book</p>
            <p className="mt-0.5 text-xs leading-5 text-muted">
              {done === 0
                ? "Write at least one chapter first. The PDF includes every written chapter."
                : "Includes cover, clickable contents, chapters, checklists, the 14-day tracker, and clickable sources."}
            </p>
          </div>
          <button
            type="button"
            className="btn-primary"
            onClick={() => void exportPdf()}
            disabled={busy || done === 0}
          >
            {busy ? "Building PDF…" : "Generate & download PDF"}
          </button>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span
            className={cn(
              "inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-semibold",
              badge === "Cloudflare Browser Run"
                ? "border-[#BFDCCF] bg-accentSoft text-accent"
                : "border-line bg-[#F6F4F0] text-muted",
            )}
          >
            {badge ?? "Export engine: auto"}
          </span>
          <a
            href={`/api/ebooks/${project.id}/preview-html?print=1${coverLayout ? `&layout=${coverLayout}` : ""}`}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-secondary btn-sm"
          >
            Open print view (Save as PDF)
          </a>
          {project.pdfPublicUrl ? (
            <a
              href={project.pdfPublicUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs font-semibold text-accent underline decoration-accent/40"
            >
              Last stored PDF ↗
            </a>
          ) : null}
        </div>
      </div>

      <div className="mt-4 rounded-lg border border-line bg-[#F7F5F1] px-4 py-3 text-xs leading-5 text-muted">
        <strong className="font-semibold text-ink">Why two engines?</strong> Cloudflare Browser Run
        gives a stored, sharable PDF. Browser print is the zero-key guarantee: it uses the same
        print CSS, opens instantly, and never depends on a third party.{" "}
        <span className="font-medium text-ink">
          Tip: Uncheck &ldquo;Headers and footers&rdquo; in Print settings if using Browser Print.
        </span>
      </div>
    </section>
  );
}
