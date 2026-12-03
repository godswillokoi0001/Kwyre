"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type {
  CreatorVoiceProfile,
  EbookChapter,
  EbookProject,
  LaunchKit,
  ResearchIdea,
  WhopListing,
} from "@/lib/types";
import {
  AUTO_BUILD_STAGES,
  runAutoBuildPipeline,
  type AutoBuildReceipt,
} from "@/lib/ebooks/autoBuild";
import { LiveActionLoader } from "@/components/LiveActionLoader";
import { StatusBadge } from "@/components/StatusBadge";
import { AdaptiveSheet } from "@/components/ui/AdaptiveSheet";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { InlineEdit } from "@/components/ui/InlineEdit";
import { MoreMenu } from "@/components/ui/MoreMenu";
import { StepTabs, type StepTab } from "@/components/ui/StepTabs";
import { notifyToast } from "@/lib/ui/toast";
import { ResearchPanel } from "./ResearchPanel";
import { PlanPanel } from "./PlanPanel";
import { DesignPanel } from "./DesignPanel";
import { ExportPanel } from "./ExportPanel";
import { TitleLabPanel } from "./TitleLabPanel";
import { VoiceLaunchPanel } from "./VoiceLaunchPanel";
import { WhopStorePanel } from "./WhopStorePanel";

export type StudioTab =
  | "research"
  | "titles"
  | "plan"
  | "design"
  | "export"
  | "voice"
  | "store";

const TABS: { id: StudioTab; label: string; step: string }[] = [
  { id: "research", label: "Research", step: "01" },
  { id: "titles", label: "Title Lab", step: "02" },
  { id: "plan", label: "Plan & Write", step: "03" },
  { id: "design", label: "Design", step: "04" },
  { id: "export", label: "Export", step: "05" },
  { id: "voice", label: "Voice & Launch", step: "06" },
  { id: "store", label: "Whop Store", step: "07" },
];

function defaultStudioTab(project: EbookProject): StudioTab {
  if (!project.research || !project.selectedTopic) return "research";
  if (!project.outline) return "titles";
  if (project.designStatus !== "ready" || !project.coverImageUrl) return "design";
  return "export";
}

export function EbookStudio({
  project: initialProject,
  chapters: initialChapters,
  storeMode,
  voiceProfile: initialProfile,
  launchKit: initialKit,
  whopListing: initialListing,
  whopConfigured,
  initialTab,
  autoBuildOnMount = false,
}: {
  project: EbookProject;
  chapters: EbookChapter[];
  storeMode: "local" | "supabase";
  voiceProfile: CreatorVoiceProfile | null;
  launchKit: LaunchKit | null;
  whopListing: WhopListing | null;
  whopConfigured: boolean;
  initialTab?: StudioTab;
  autoBuildOnMount?: boolean;
}) {
  const [project, setProject] = useState(initialProject);
  const [chapters, setChapters] = useState(initialChapters);
  const [voiceProfile, setVoiceProfile] = useState(initialProfile);
  const [launchKit, setLaunchKit] = useState(initialKit);
  const [whopListing, setWhopListing] = useState(initialListing);
  const [selectedTitle, setSelectedTitle] = useState(initialProject.outline?.title ?? "");
  const [selectedSubtitle, setSelectedSubtitle] = useState(initialProject.outline?.subtitle ?? "");
  const [tab, setTab] = useState<StudioTab>(() => initialTab ?? defaultStudioTab(initialProject));
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const router = useRouter();
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [detailTitle, setDetailTitle] = useState("");
  const [detailSubtitle, setDetailSubtitle] = useState("");
  const [detailAuthor, setDetailAuthor] = useState("");
  const [detailBuyer, setDetailBuyer] = useState("");
  const [savingDetails, setSavingDetails] = useState(false);
  const [detailsError, setDetailsError] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [duplicating, setDuplicating] = useState(false);

  // Auto-Build state
  const [autoBuilding, setAutoBuilding] = useState(false);
  const [autoStageIndex, setAutoStageIndex] = useState(0);
  const [autoStageDetail, setAutoStageDetail] = useState<string | null>(null);
  const [autoBuildReceipt, setAutoBuildReceipt] = useState<AutoBuildReceipt | null>(null);
  const [pivotPrompt, setPivotPrompt] = useState<{
    bestAvailable: ResearchIdea | null;
    suggestions: string[];
  } | null>(null);
  const autoAbortRef = useRef<AbortController | null>(null);
  const autoMountedRef = useRef<string | null>(null);
  const prevTopicRef = useRef<string | null>(initialProject.selectedTopic);

  // Reset all project-scoped state cleanly whenever navigating to another project ID
  useEffect(() => {
    setProject(initialProject);
    setChapters(initialChapters);
    setVoiceProfile(initialProfile);
    setLaunchKit(initialKit);
    setWhopListing(initialListing);
    setSelectedTitle(initialProject.outline?.title ?? "");
    setSelectedSubtitle(initialProject.outline?.subtitle ?? "");
    setError(null);
    setNotice(null);
    setPivotPrompt(null);
    setAutoBuildReceipt(null);
    prevTopicRef.current = initialProject.selectedTopic;
  }, [initialProject, initialChapters, initialProfile, initialKit, initialListing]);

  // Clear stale title selection whenever the user locks a different research angle
  useEffect(() => {
    if (prevTopicRef.current !== project.selectedTopic) {
      prevTopicRef.current = project.selectedTopic;
      if (!project.outline) {
        setSelectedTitle("");
        setSelectedSubtitle("");
      }
    }
  }, [project.selectedTopic, project.outline]);

  const startAutoBuild = useCallback(
    async (overrideSeed?: string) => {
      const controller = new AbortController();
      autoAbortRef.current = controller;
      setAutoBuilding(true);
      setAutoStageIndex(0);
      setAutoStageDetail("Initializing 1-Click Auto-Build (Score >= 89)…");
      setPivotPrompt(null);
      setError(null);
      setNotice(null);

      try {
        const outcome = await runAutoBuildPipeline({
          project,
          chapters,
          seed: overrideSeed,
          signal: controller.signal,
          onStage: (index, detail) => {
            setAutoStageIndex(index);
            setAutoStageDetail(detail);
          },
          onProject: (next) => setProject(next),
          onChapters: (next) => setChapters(next),
          onTitleSelected: (nextTitle, nextSubtitle) => {
            setSelectedTitle(nextTitle);
            setSelectedSubtitle(nextSubtitle);
          },
        });

        if (outcome.status === "completed") {
          setAutoBuildReceipt(outcome.receipt);
          setTab("export");
          setNotice(
            `Auto-Build complete: "${outcome.receipt.winningTitle}" (Blue-Ocean ${outcome.receipt.blueOceanScore}/100) is ready to export.`,
          );
        } else if (outcome.status === "needs_pivot") {
          setPivotPrompt({
            bestAvailable: outcome.bestAvailable,
            suggestions: outcome.pivotSuggestions,
          });
          setTab("research");
          setNotice(
            `After 3 live refinement rounds, the highest honest verified score in this seed was ${
              outcome.bestAvailable?.blue_ocean_score ?? 0
            }/100 (below the 89 gate). Pivot to an adjacent >= 89 sub-niche below or pick manually.`,
          );
        } else {
          setNotice("Auto-Build paused cleanly. Completed progress has been saved.");
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        autoAbortRef.current = null;
        setAutoBuilding(false);
        setAutoStageDetail(null);
      }
    },
    [chapters, project],
  );

  useEffect(() => {
    if (!autoBuildOnMount) return;
    if (autoMountedRef.current === project.id) return;
    autoMountedRef.current = project.id;
    void startAutoBuild();
  }, [autoBuildOnMount, project.id, startAutoBuild]);

  useEffect(() => {
    return () => {
      autoAbortRef.current?.abort();
    };
  }, []);

  const title =
    project.outline?.title ||
    project.selectedTopic ||
    project.nicheQuery ||
    "Untitled project";

  const writtenChapters = chapters.filter((chapter) => chapter.status === "done").length;
  const allWritten = chapters.length > 0 && writtenChapters === chapters.length;

  const steps: StepTab[] = TABS.map((item) => ({
    id: item.id,
    label: item.label,
    step: item.step,
    done:
      item.id === "research"
        ? Boolean(project.research && project.selectedTopic)
        : item.id === "titles"
          ? Boolean(project.outline?.title)
          : item.id === "plan"
            ? allWritten
            : item.id === "design"
              ? project.designStatus === "ready"
              : item.id === "export"
                ? Boolean(project.pdfPublicUrl)
                : item.id === "voice"
                  ? Boolean(voiceProfile)
                  : Boolean(whopListing),
  }));

  function openDetails() {
    setDetailTitle(project.outline?.title ?? "");
    setDetailSubtitle(project.outline?.subtitle ?? "");
    setDetailAuthor(project.authorName ?? "");
    setDetailBuyer(project.targetBuyer ?? "");
    setDetailsError(null);
    setDetailsOpen(true);
  }

  async function saveDetails() {
    if (!detailTitle.trim()) {
      setDetailsError("A book title is required.");
      return;
    }
    setSavingDetails(true);
    setDetailsError(null);
    try {
      const response = await fetch(`/api/ebooks/${project.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: detailTitle.trim(),
          subtitle: detailSubtitle.trim(),
          authorName: detailAuthor.trim(),
          targetBuyer: detailBuyer.trim(),
        }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        project?: EbookProject;
        error?: string;
      };
      if (!response.ok || !data.project) {
        throw new Error(data.error || `Save failed (HTTP ${response.status}).`);
      }
      setProject(data.project);
      setSelectedTitle(data.project.outline?.title ?? "");
      setSelectedSubtitle(data.project.outline?.subtitle ?? "");
      setDetailsOpen(false);
      notifyToast("Book details saved.");
    } catch (err) {
      setDetailsError(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingDetails(false);
    }
  }

  async function renameBook(next: string) {
    const response = await fetch(`/api/ebooks/${project.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: next }),
    });
    const data = (await response.json().catch(() => ({}))) as {
      project?: EbookProject;
      error?: string;
    };
    if (!response.ok || !data.project) {
      throw new Error(data.error || `Rename failed (HTTP ${response.status}).`);
    }
    setProject(data.project);
    setSelectedTitle(data.project.outline?.title ?? "");
    notifyToast(`Renamed to “${next}”.`);
  }

  async function duplicateBook() {
    setDuplicating(true);
    try {
      const response = await fetch(`/api/ebooks/${project.id}/duplicate`, { method: "POST" });
      const data = (await response.json().catch(() => ({}))) as {
        project?: { id: string };
        error?: string;
      };
      if (!response.ok || !data.project) {
        throw new Error(data.error || `Duplicate failed (HTTP ${response.status}).`);
      }
      notifyToast(`Duplicated “${title}”.`);
      router.push(`/ebooks/${data.project.id}`);
    } catch (err) {
      notifyToast(err instanceof Error ? err.message : String(err), "error");
    } finally {
      setDuplicating(false);
    }
  }

  function downloadMarkdownBackup() {
    const lines = [
      `# ${project.outline?.title || title}`,
      "",
      project.outline?.subtitle || project.corePromise || "",
      project.authorName ? `\nBy ${project.authorName}` : "",
      "",
    ];
    for (const chapter of [...chapters].sort((a, b) => a.chapterIndex - b.chapterIndex)) {
      lines.push(`## ${chapter.chapterIndex}. ${chapter.title}`, "");
      if (chapter.summary) lines.push(`> ${chapter.summary}`, "");
      lines.push(chapter.contentMarkdown || "_Not written yet._", "");
    }
    const blob = new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${(project.outline?.title || title)
      .replace(/[^a-z0-9]+/gi, "-")
      .slice(0, 60)
      .toLowerCase() || "kwyre-book"}.md`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
    notifyToast("Markdown backup downloaded.");
  }

  async function confirmDelete() {
    setDeleting(true);
    setDeleteError(null);
    try {
      const response = await fetch(`/api/ebooks/${project.id}`, { method: "DELETE" });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(data.error || `Delete failed (HTTP ${response.status}).`);
      router.push("/ebooks");
      router.refresh();
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : String(err));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="pb-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link href="/ebooks" className="inline-flex min-h-11 items-center text-xs font-semibold text-muted hover:text-ink">
          ← All ebooks
        </Link>
        <span className="text-[11px] text-muted">
          {storeMode === "local" ? "Local workspace" : "Cloud workspace"}
        </span>
      </div>

      <div className="mt-3 flex flex-col gap-3">
        <div className="min-w-0">
          <InlineEdit
            value={project.outline?.title || project.selectedTopic || project.nicheQuery || ""}
            onSave={renameBook}
            label="book"
            placeholder="Untitled project"
            className="font-serif text-2xl font-semibold leading-tight sm:text-[32px]"
          />
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <StatusBadge status={project.status} />
            <span className="badge tabular-nums">
              {project.wordCount.toLocaleString("en-US")} words
            </span>
            <span className="badge tabular-nums">
              {chapters.length} chapter{chapters.length === 1 ? "" : "s"}
            </span>
            <span className="hidden text-xs text-muted sm:inline">{project.authorName || "No author yet"}</span>
          </div>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">
            {project.corePromise ||
              project.research?.ideas[0]?.core_pain ||
              "Start with live research or run 1-Click Auto-Build (>= 89) to go from niche to finished magazine PDF."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="btn-primary min-h-11 w-full sm:w-auto"
            onClick={() => void startAutoBuild()}
            disabled={autoBuilding}
          >
            {autoBuilding ? "Auto-Building…" : "Auto-Build Best Ebook (Score >= 89)"}
          </button>
          {autoBuilding ? (
            <button
              type="button"
              className="btn-secondary min-h-11 w-full sm:w-auto"
              onClick={() => autoAbortRef.current?.abort()}
            >
              Stop / Pause
            </button>
          ) : (
            <button
              type="button"
              className="btn-secondary min-h-11 w-full sm:w-auto"
              disabled={chapters.length === 0}
              onClick={() => setTab("export")}
            >
              Export PDF
            </button>
          )}
          <MoreMenu
            className="w-full sm:w-auto"
            items={[
              { label: "Edit book details", onSelect: openDetails },
              {
                label: duplicating ? "Duplicating…" : "Duplicate book",
                onSelect: () => void duplicateBook(),
                disabled: duplicating,
              },
              { label: "Download Markdown (.md)", onSelect: downloadMarkdownBackup },
              {
                label: "Delete book",
                tone: "danger",
                onSelect: () => {
                  setDeleteError(null);
                  setDeleteOpen(true);
                },
              },
            ]}
          />
        </div>
      </div>

      <AdaptiveSheet
        open={detailsOpen}
        onClose={() => {
          if (!savingDetails) setDetailsOpen(false);
        }}
        title="Edit book details"
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              className="btn-secondary min-h-11 w-full sm:w-auto"
              disabled={savingDetails}
              onClick={() => setDetailsOpen(false)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn-primary min-h-11 w-full sm:w-auto"
              disabled={savingDetails}
              onClick={() => void saveDetails()}
            >
              {savingDetails ? "Saving…" : "Save details"}
            </button>
          </div>
        }
      >
        <div className="space-y-3">
          <div>
            <label htmlFor="book-title" className="label">Title</label>
            <input
              id="book-title"
              className="input mt-1.5"
              value={detailTitle}
              maxLength={160}
              disabled={savingDetails}
              onChange={(event) => setDetailTitle(event.target.value)}
            />
          </div>
          <div>
            <label htmlFor="book-subtitle" className="label">Subtitle</label>
            <input
              id="book-subtitle"
              className="input mt-1.5"
              value={detailSubtitle}
              maxLength={200}
              disabled={savingDetails}
              onChange={(event) => setDetailSubtitle(event.target.value)}
            />
          </div>
          <div>
            <label htmlFor="book-author" className="label">Author / brand name</label>
            <input
              id="book-author"
              className="input mt-1.5"
              value={detailAuthor}
              maxLength={80}
              disabled={savingDetails}
              onChange={(event) => setDetailAuthor(event.target.value)}
            />
          </div>
          <div>
            <label htmlFor="book-buyer" className="label">Target reader</label>
            <input
              id="book-buyer"
              className="input mt-1.5"
              value={detailBuyer}
              maxLength={200}
              disabled={savingDetails}
              onChange={(event) => setDetailBuyer(event.target.value)}
            />
          </div>
          {detailsError ? (
            <p className="rounded-lg border border-[#E6C9C4] bg-[#FBF0EE] px-3 py-2 text-xs text-[#8C3A2B]">
              {detailsError}
            </p>
          ) : null}
        </div>
      </AdaptiveSheet>

      <ConfirmDialog
        open={deleteOpen}
        title={`Delete ‘${title}’?`}
        description="This permanently removes the book, its chapters, design, voice profile, launch kit, and any linked Whop listing record."
        confirmLabel="Delete Book"
        destructive
        loading={deleting}
        onCancel={() => {
          if (!deleting) {
            setDeleteOpen(false);
            setDeleteError(null);
          }
        }}
        onConfirm={() => void confirmDelete()}
      />
      {deleteError ? (
        <p className="mt-3 rounded-lg border border-[#E6C9C4] bg-[#FBF0EE] px-3 py-2 text-xs text-[#8C3A2B]">
          {deleteError}
        </p>
      ) : null}

      <LiveActionLoader
        title={autoStageDetail || "Running 1-Click Auto-Build (Score >= 89)"}
        stages={AUTO_BUILD_STAGES}
        activeStageIndex={autoStageIndex}
        isRunning={autoBuilding}
        onCancel={() => autoAbortRef.current?.abort()}
      />

      {pivotPrompt ? (
        <div className="mt-4 rounded-xl border border-amber-300/80 bg-amber-50 p-4 text-sm text-amber-950">
          <p className="font-semibold">
            No candidate in this seed hit the verified &gt;= 89 Blue-Ocean gate (highest honest score:{" "}
            {pivotPrompt.bestAvailable?.blue_ocean_score ?? 0}/100).
          </p>
          <p className="mt-1 text-xs leading-5">
            {pivotPrompt.bestAvailable
              ? `Best verified candidate: "${pivotPrompt.bestAvailable.topic}". `
              : ""}
            Pivot in one click to a sharper adjacent micro-niche with thin marketplace competition, or continue manually below:
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {pivotPrompt.suggestions.map((suggestion) => (
              <button
                key={suggestion}
                type="button"
                className="btn-primary btn-sm min-h-11"
                disabled={autoBuilding}
                onClick={() => void startAutoBuild(suggestion)}
              >
                Pivot to Adjacent &gt;= 89: {suggestion}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      <StepTabs
        className="mt-5"
        steps={steps}
        value={tab}
        onChange={(next) => setTab(next as StudioTab)}
      />

      {error ? (
        <div className="mt-4 flex items-start justify-between gap-3 rounded-lg border border-[#E6C9C4] bg-[#FBF0EE] px-3 py-2.5 text-sm text-[#8C3A2B]">
          <span>{error}</span>
          <button type="button" className="shrink-0 text-xs font-semibold" onClick={() => setError(null)}>
            Dismiss
          </button>
        </div>
      ) : null}
      {notice ? (
        <div className="mt-4 flex items-start justify-between gap-3 rounded-lg border border-[#BFDCCF] bg-accentSoft px-3 py-2.5 text-sm text-accent">
          <span>{notice}</span>
          <button type="button" className="shrink-0 text-xs font-semibold" onClick={() => setNotice(null)}>
            Dismiss
          </button>
        </div>
      ) : null}

      <div className="mt-6">
        {tab === "research" ? (
          <ResearchPanel
            key={`research-${project.id}`}
            project={project}
            onProject={setProject}
            onError={setError}
            onNotice={setNotice}
            onDone={() => setTab("titles")}
          />
        ) : null}
        {tab === "titles" ? (
          <TitleLabPanel
            key={`titles-${project.id}-${project.selectedTopic ?? ""}`}
            project={project}
            selectedTitle={selectedTitle}
            selectedSubtitle={selectedSubtitle}
            onSelect={(nextTitle, nextSubtitle) => {
              setSelectedTitle(nextTitle);
              setSelectedSubtitle(nextSubtitle);
            }}
            onError={setError}
            onNotice={setNotice}
            onDone={() => setTab("plan")}
          />
        ) : null}
        {tab === "plan" ? (
          <PlanPanel
            key={`plan-${project.id}-${project.selectedTopic ?? ""}`}
            project={project}
            chapters={chapters}
            selectedTitle={selectedTitle}
            selectedSubtitle={selectedSubtitle}
            onProject={setProject}
            onChapters={setChapters}
            onError={setError}
            onNotice={setNotice}
          />
        ) : null}
        {tab === "design" ? (
          <DesignPanel
            key={`design-${project.id}`}
            project={project}
            chapters={chapters}
            onProject={setProject}
            onChapters={setChapters}
            onError={setError}
            onNotice={setNotice}
            onDone={() => setTab("export")}
          />
        ) : null}
        {tab === "export" ? (
          <ExportPanel
            key={`export-${project.id}`}
            project={project}
            chapters={chapters}
            autoBuildReceipt={autoBuildReceipt}
            onOpenVoice={() => setTab("voice")}
            onOpenStore={() => setTab("store")}
            onError={setError}
            onNotice={setNotice}
          />
        ) : null}
        {tab === "voice" ? (
          <VoiceLaunchPanel
            key={`voice-${project.id}`}
            project={project}
            chapters={chapters}
            initialProfile={voiceProfile}
            initialKit={launchKit}
            onProfile={setVoiceProfile}
            onKit={setLaunchKit}
            onChapters={setChapters}
            onProject={setProject}
            onError={setError}
            onNotice={setNotice}
          />
        ) : null}
        {tab === "store" ? (
          <WhopStorePanel
            key={`store-${project.id}`}
            project={project}
            initialListing={whopListing}
            whopConfigured={whopConfigured}
            onListing={setWhopListing}
            onError={setError}
            onNotice={setNotice}
          />
        ) : null}
      </div>
    </div>
  );
}
