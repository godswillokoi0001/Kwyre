"use client";

import Link from "next/link";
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
import { DeleteProjectButton } from "@/components/DeleteProjectButton";
import { LiveActionLoader } from "@/components/LiveActionLoader";
import { StatusBadge } from "@/components/StatusBadge";
import { cn } from "@/lib/cn";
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

  return (
    <div className="pb-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link href="/" className="inline-flex min-h-11 items-center text-xs font-semibold text-muted hover:text-ink">
          ← All projects
        </Link>
        <div className="flex items-center gap-2">
          <span className="text-[11px] text-muted">
            {storeMode === "local" ? "Local workspace" : "Cloud workspace"}
          </span>
          <DeleteProjectButton
            id={project.id}
            title={title}
            kind="ebook"
            showLabel
            redirectTo="/ebooks"
          />
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="font-serif text-2xl leading-tight sm:text-3xl">{title}</h1>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-muted">
            {project.corePromise ||
              project.research?.ideas[0]?.core_pain ||
              "Start with live research or run 1-Click Auto-Build (>= 89) to go from niche to finished magazine PDF."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            className="btn-primary btn-sm min-h-11"
            onClick={() => void startAutoBuild()}
            disabled={autoBuilding}
          >
            {autoBuilding ? "Auto-Building…" : "Auto-Build Best Ebook (Score >= 89)"}
          </button>
          {autoBuilding ? (
            <button
              type="button"
              className="btn-secondary btn-sm min-h-11"
              onClick={() => autoAbortRef.current?.abort()}
            >
              Stop / Pause
            </button>
          ) : null}
          <StatusBadge status={project.status} />
          <span className="text-xs text-muted">{project.wordCount.toLocaleString("en-US")} words</span>
        </div>
      </div>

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

      <div
        role="tablist"
        aria-label="Ebook studio steps"
        className="mt-5 grid grid-cols-3 gap-1 rounded-xl border border-line bg-[#F4F1EC] p-1 sm:grid-cols-7"
      >
        {TABS.map((item) => (
          <button
            key={item.id}
            role="tab"
            type="button"
            aria-selected={tab === item.id}
            onClick={() => setTab(item.id)}
            className={cn(
              "flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-1.5 text-xs font-semibold transition-colors sm:text-sm",
              tab === item.id
                ? "bg-paper text-ink shadow-card"
                : "text-muted hover:text-ink",
            )}
          >
            <span className="hidden text-[10px] tabular-nums text-accent sm:inline">{item.step}</span>
            <span className="truncate">{item.label}</span>
          </button>
        ))}
      </div>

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
