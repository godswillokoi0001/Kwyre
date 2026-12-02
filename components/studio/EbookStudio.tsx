"use client";

import Link from "next/link";
import { useState } from "react";
import type {
  CreatorVoiceProfile,
  EbookChapter,
  EbookProject,
  LaunchKit,
  WhopListing,
} from "@/lib/types";
import { DeleteProjectButton } from "@/components/DeleteProjectButton";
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
}: {
  project: EbookProject;
  chapters: EbookChapter[];
  storeMode: "local" | "supabase";
  voiceProfile: CreatorVoiceProfile | null;
  launchKit: LaunchKit | null;
  whopListing: WhopListing | null;
  whopConfigured: boolean;
  initialTab?: StudioTab;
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
        <div className="min-w-0">
          <h1 className="font-serif text-2xl leading-tight sm:text-3xl">{title}</h1>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-muted">
            {project.corePromise ||
              project.research?.ideas[0]?.core_pain ||
              "Start with live research, then write one chapter at a time."}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <StatusBadge status={project.status} />
          <span className="text-xs text-muted">{project.wordCount.toLocaleString("en-US")} words</span>
        </div>
      </div>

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
            project={project}
            onProject={setProject}
            onError={setError}
            onNotice={setNotice}
            onDone={() => setTab("titles")}
          />
        ) : null}
        {tab === "titles" ? (
          <TitleLabPanel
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
            project={project}
            chapters={chapters}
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