"use client";

import { useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";
import type { EbookChapter, EbookOutline, EbookProject } from "@/lib/types";
import { countWords } from "@/lib/text";
import { ChapterBadge } from "@/components/StatusBadge";
import { LiveActionLoader } from "@/components/LiveActionLoader";
import type { ProgressStage } from "@/lib/ui/useDynamicProgress";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ActionMenu } from "@/components/ui/ActionMenu";
import { notifyToast } from "@/lib/ui/toast";
import { apiJson, EmptyPanel, PanelHeading } from "./shared";
import { ChapterEditor } from "./ChapterEditor";

const PLANNING_STAGES: ProgressStage[] = [
  {
    key: "angle",
    label: "Reading your locked angle and verified sources…",
    detail: "Keeping the buyer, promise, and evidence aligned.",
    expectedSeconds: 6,
  },
  {
    key: "shape",
    label: "Mapping an 8–10 chapter blueprint…",
    detail: "One mechanism and one action checklist per chapter.",
    expectedSeconds: 9,
  },
  {
    key: "sequence",
    label: "Sequencing chapters from pain to execution…",
    detail: "Ending with a 14-day plan and printable tracker.",
    expectedSeconds: 7,
  },
  {
    key: "save",
    label: "Saving the outline and chapter shells…",
    detail: "Preparing one checkpointed writing step per chapter.",
    expectedSeconds: 4,
  },
];

function chapterWritingStages(index: number, title: string): ProgressStage[] {
  return [
    {
      key: `draft-${index}`,
      label: `Writing chapter ${index}: ${title}…`,
      detail: "Drafting the mechanism, checklist, and source-backed guidance.",
      expectedSeconds: 18,
    },
    {
      key: `verify-${index}`,
      label: "Checking quotes and verified sources…",
      detail: "Removing any claim or link that was not in the live research.",
      expectedSeconds: 7,
    },
    {
      key: `save-${index}`,
      label: "Saving your chapter checkpoint…",
      detail: "Preserving the draft so a dropped connection never loses it.",
      expectedSeconds: 4,
    },
  ];
}

interface Props {
  project: EbookProject;
  chapters: EbookChapter[];
  selectedTitle: string;
  selectedSubtitle: string;
  onProject: Dispatch<SetStateAction<EbookProject>>;
  onChapters: Dispatch<SetStateAction<EbookChapter[]>>;
  onError: (message: string | null) => void;
  onNotice: (message: string | null) => void;
}

export function PlanPanel({
  project,
  chapters,
  selectedTitle,
  selectedSubtitle,
  onProject,
  onChapters,
  onError,
  onNotice,
}: Props) {
  const [planning, setPlanning] = useState(false);
  const [writingAll, setWritingAll] = useState(false);
  const [writingIndex, setWritingIndex] = useState<number | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [adding, setAdding] = useState(false);
  const [busyChapter, setBusyChapter] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<number | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [deleteIndex, setDeleteIndex] = useState<number | null>(null);
  const [deleting, setDeleting] = useState(false);
  const cancelRef = useRef(false);

  const writingStages = useMemo<ProgressStage[]>(() => {
    if (!writingAll) {
      if (writingIndex === null) return [];
      const chapter = chapters.find((item) => item.chapterIndex === writingIndex);
      return chapter
        ? chapterWritingStages(chapter.chapterIndex, chapter.title)
        : [
            {
              key: `draft-${writingIndex}`,
              label: `Writing chapter ${writingIndex}…`,
              detail: "Drafting a source-backed chapter checkpoint.",
              expectedSeconds: 18,
            },
          ];
    }

    const pending = chapters
      .filter((chapter) => chapter.status !== "done")
      .sort((a, b) => a.chapterIndex - b.chapterIndex);
    return [
      ...pending.map<ProgressStage>((chapter) => ({
        key: `chapter-${chapter.chapterIndex}`,
        label: `Writing chapter ${chapter.chapterIndex}: ${chapter.title}…`,
        detail: "Drafting, checking sources, then saving this chapter before the next one.",
        expectedSeconds: 24,
      })),
      {
        key: "finalise",
        label: "Saving the final writing pass…",
        detail: "Updating word count, status, and export readiness.",
        expectedSeconds: 5,
      },
    ];
  }, [chapters, writingAll, writingIndex]);

  const activeWritingStageIndex = useMemo(() => {
    if (!writingAll || writingIndex === null) return 0;
    const index = writingStages.findIndex(
      (stage) => stage.key === `chapter-${writingIndex}`,
    );
    return index >= 0 ? index : 0;
  }, [writingAll, writingIndex, writingStages]);

  const outline = project.outline;
  const done = chapters.filter((chapter) => chapter.status === "done").length;
  const total = chapters.length;
  const percent = total > 0 ? Math.round((done / total) * 100) : 0;

  async function generatePlan() {
    setPlanning(true);
    onError(null);
    onNotice(null);
    try {
      const data = await apiJson<{ outline: EbookOutline; chapters: EbookChapter[] }>(
        `/api/ebooks/${project.id}/plan`,
        { method: "POST", body: JSON.stringify({ selectedTitle, selectedSubtitle }) },
      );
      onProject((previous) => ({
        ...previous,
        outline: data.outline,
        status: "planned",
        targetBuyer: previous.targetBuyer || data.outline.target_buyer,
        corePromise: previous.corePromise || data.outline.core_promise,
        updatedAt: new Date().toISOString(),
      }));
      onChapters(data.chapters);
      onNotice(`Blueprint ready: ${data.outline.chapters.length} chapters.`);
    } catch (error) {
      onError(error instanceof Error ? error.message : String(error));
    } finally {
      setPlanning(false);
    }
  }

  async function autoPlanAndWriteAll() {
    setPlanning(true);
    onError(null);
    onNotice(null);
    try {
      const data = await apiJson<{ outline: EbookOutline; chapters: EbookChapter[] }>(
        `/api/ebooks/${project.id}/plan`,
        { method: "POST", body: JSON.stringify({ selectedTitle, selectedSubtitle }) },
      );
      onProject((previous) => ({
        ...previous,
        outline: data.outline,
        status: "planned",
        targetBuyer: previous.targetBuyer || data.outline.target_buyer,
        corePromise: previous.corePromise || data.outline.core_promise,
        updatedAt: new Date().toISOString(),
      }));
      onChapters(data.chapters);
      setPlanning(false);

      setWritingAll(true);
      cancelRef.current = false;
      let latest = data.chapters;
      const ordered = [...latest].sort((a, b) => a.chapterIndex - b.chapterIndex);
      for (const target of ordered) {
        if (cancelRef.current) break;
        setWritingIndex(target.chapterIndex);
        const chRes = await generateOne(target.chapterIndex, latest);
        latest = latest.map((chapter) =>
          chapter.chapterIndex === chRes.chapter.chapterIndex ? chRes.chapter : chapter,
        );
        onChapters(latest);
      }
      setWritingIndex(null);
      setWritingAll(false);
      if (!cancelRef.current) {
        onNotice(`Auto-Plan & Write complete: ${latest.length} chapters drafted.`);
      }
    } catch (error) {
      setPlanning(false);
      setWritingIndex(null);
      setWritingAll(false);
      onError(error instanceof Error ? error.message : String(error));
    }
  }

  async function generateOne(index: number, latest: EbookChapter[]) {
    const data = await apiJson<{
      chapter: EbookChapter;
      wordCount: number;
      provider: string;
      model: string;
    }>(`/api/ebooks/${project.id}/chapters/${index}/generate`, { method: "POST" });
    const next = latest.map((chapter) =>
      chapter.chapterIndex === data.chapter.chapterIndex ? data.chapter : chapter,
    );
    onChapters(next);
    onProject((previous) => ({
      ...previous,
      wordCount: data.wordCount,
      status: previous.status === "planned" ? "writing" : previous.status,
    }));
    return data;
  }

  async function writeSingle(index: number) {
    setWritingIndex(index);
    onError(null);
    onNotice(null);
    try {
      const data = await generateOne(index, chapters);
      onNotice(`Chapter ${index} written with ${data.provider} · ${data.model}.`);
    } catch (error) {
      onError(`Chapter ${index}: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setWritingIndex(null);
    }
  }

  async function writeAll() {
    const targets = chapters
      .filter((chapter) => chapter.status !== "done")
      .sort((a, b) => a.chapterIndex - b.chapterIndex);
    if (targets.length === 0) {
      onNotice("Every chapter is already written.");
      return;
    }

    setWritingAll(true);
    cancelRef.current = false;
    onError(null);
    onNotice(null);
    let latest = chapters;

    for (const target of targets) {
      if (cancelRef.current) break;
      setWritingIndex(target.chapterIndex);
      try {
        const data = await generateOne(target.chapterIndex, latest);
        latest = latest.map((chapter) =>
          chapter.chapterIndex === data.chapter.chapterIndex ? data.chapter : chapter,
        );
        onChapters(latest);
      } catch (error) {
        onError(
          `Stopped at chapter ${target.chapterIndex}: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
        break;
      }
    }

    setWritingIndex(null);
    setWritingAll(false);
    if (!cancelRef.current) {
      const finished = latest.filter((chapter) => chapter.status === "done").length;
      onNotice(`Writing pass finished: ${finished} of ${latest.length} chapters done.`);
    }
  }

  async function addChapter() {
    setAdding(true);
    onError(null);
    try {
      const data = await apiJson<{ chapter: EbookChapter }>(
        `/api/ebooks/${project.id}/chapters`,
        { method: "POST", body: JSON.stringify({ title: "New chapter" }) },
      );
      const next = [...chapters, data.chapter].sort(
        (a, b) => a.chapterIndex - b.chapterIndex,
      );
      onChapters(next);
      onNotice(`Chapter ${data.chapter.chapterIndex} added.`);
      notifyToast("Chapter added.");
    } catch (error) {
      onError(error instanceof Error ? error.message : String(error));
    } finally {
      setAdding(false);
    }
  }

  async function moveChapter(index: number, direction: "up" | "down") {
    setBusyChapter(`move-${index}`);
    onError(null);
    try {
      const data = await apiJson<{ chapters: EbookChapter[] }>(
        `/api/ebooks/${project.id}/chapters/move`,
        { method: "POST", body: JSON.stringify({ chapterIndex: index, direction }) },
      );
      onChapters(data.chapters);
      onNotice(`Chapter moved ${direction}.`);
    } catch (error) {
      onError(error instanceof Error ? error.message : String(error));
    } finally {
      setBusyChapter(null);
    }
  }

  async function renameChapter(index: number, nextTitle: string) {
    const clean = nextTitle.trim();
    if (!clean) {
      onError("A chapter title is required.");
      return;
    }
    setBusyChapter(`rename-${index}`);
    onError(null);
    try {
      const data = await apiJson<{ chapter: EbookChapter }>(
        `/api/ebooks/${project.id}/chapters/${index}`,
        { method: "PATCH", body: JSON.stringify({ title: clean }) },
      );
      onChapters((previous) =>
        previous.map((chapter) =>
          chapter.chapterIndex === data.chapter.chapterIndex ? data.chapter : chapter,
        ),
      );
      setRenaming(null);
      onNotice(`Chapter ${index} renamed.`);
    } catch (error) {
      onError(error instanceof Error ? error.message : String(error));
    } finally {
      setBusyChapter(null);
    }
  }

  async function removeChapter(index: number) {
    setDeleting(true);
    onError(null);
    try {
      const response = await fetch(`/api/ebooks/${project.id}/chapters/${index}`, {
        method: "DELETE",
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error || `Delete failed (HTTP ${response.status}).`);
      }
      const data = await apiJson<{ chapters: EbookChapter[] }>(
        `/api/ebooks/${project.id}/chapters`,
      ).catch(() => null);
      const next = data?.chapters ?? chapters.filter((chapter) => chapter.chapterIndex !== index);
      onChapters(next);
      setDeleteIndex(null);
      notifyToast(`Chapter ${index} deleted.`);
    } catch (error) {
      onError(error instanceof Error ? error.message : String(error));
    } finally {
      setDeleting(false);
    }
  }

  async function saveChapter(
    index: number,
    payload: { title: string; summary: string; contentMarkdown: string },
  ) {
    setSavingEdit(true);
    onError(null);
    try {
      const data = await apiJson<{ chapter: EbookChapter; wordCount: number }>(
        `/api/ebooks/${project.id}/chapters/${index}`,
        { method: "PATCH", body: JSON.stringify(payload) },
      );
      onChapters((previous) =>
        previous.map((chapter) =>
          chapter.chapterIndex === data.chapter.chapterIndex ? data.chapter : chapter,
        ),
      );
      onProject((previous) => ({ ...previous, wordCount: data.wordCount }));
      setEditing(null);
      onNotice(`Chapter ${index} saved.`);
    } catch (error) {
      onError(error instanceof Error ? error.message : String(error));
    } finally {
      setSavingEdit(false);
    }
  }

  if (!project.selectedTopic) {
    return (
      <section>
        <PanelHeading
          eyebrow="Step 3 · Plan & Write"
          title="Lock the angle before writing."
          description="The blueprint is built from the buyer, promise, and verified sources of one research angle."
        />
        <EmptyPanel
          title="No angle selected"
          body="Open the Research tab, choose the angle with the strongest demand-to-competition gap, then come back here."
        />
      </section>
    );
  }

  if (!selectedTitle.trim() || !selectedSubtitle.trim()) {
    return (
      <section>
        <PanelHeading
          eyebrow="Step 3 · Plan & Write"
          title="Choose a title before planning."
          description="The outline and cover will use the title you select in the Title Lab."
        />
        <EmptyPanel
          title="Title not selected"
          body="Open the Title Lab, choose or edit a candidate, then continue to the outline."
        />
      </section>
    );
  }

  return (
    <section>
      <PanelHeading
        eyebrow="Step 3 · Plan & Write"
        title={outline ? outline.title : "Plan an actionable 8–10 chapter guide."}
        description={
          outline
            ? outline.subtitle
            : "Every chapter teaches one concrete mechanism and ends with an action checklist. The final chapter is a 14-day execution plan with a printable tracker."
        }
      />

      <LiveActionLoader
        title={
          planning
            ? "Planning your chapter blueprint"
            : writingAll
              ? "Writing every chapter"
              : writingIndex !== null
                ? `Writing chapter ${writingIndex}`
                : "Writing your chapter"
        }
        stages={planning ? PLANNING_STAGES : writingStages}
        isRunning={planning || writingAll || writingIndex !== null}
        activeStageIndex={planning ? undefined : activeWritingStageIndex}
        onCancel={
          writingAll
            ? () => {
                cancelRef.current = true;
              }
            : undefined
        }
      />

      {!outline ? (
        <div className="card mt-5 flex flex-col items-start gap-3 p-5">
          <p className="text-sm leading-6 text-muted">
            The planner uses the locked angle and its verified sources. One call, 8–10 chapters,
            no filler chapters.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="btn-primary min-h-11"
              onClick={() => void generatePlan()}
              disabled={planning || writingAll}
            >
              {planning ? "Planning…" : "Generate chapter blueprint"}
            </button>
            <button
              type="button"
              className="btn-secondary min-h-11 border-accent/40 text-accent hover:bg-accentSoft"
              onClick={() => void autoPlanAndWriteAll()}
              disabled={planning || writingAll}
            >
              Auto-Pick Best · Plan &amp; Write All
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="card mt-5 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm font-semibold">
                  {done} of {total} chapters written
                </p>
                <p className="text-xs text-muted">
                  {project.wordCount.toLocaleString("en-US")} words · {outline.chapters.length} chapters
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {writingAll ? (
                  <button
                    type="button"
                    className="btn-secondary btn-sm"
                    onClick={() => {
                      cancelRef.current = true;
                    }}
                  >
                    Stop after current
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn-primary btn-sm"
                    onClick={() => void writeAll()}
                    disabled={writingIndex !== null || done === total}
                  >
                    {done === total ? "All chapters written" : "Write all chapters"}
                  </button>
                )}
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  onClick={() => void generatePlan()}
                  disabled={planning || writingAll}
                >
                  {planning ? "Replanning…" : "Regenerate outline"}
                </button>
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  onClick={() => void addChapter()}
                  disabled={adding || writingAll || writingIndex !== null}
                >
                  {adding ? "Adding…" : "+ Add chapter"}
                </button>
              </div>
            </div>
            <div className="meter mt-3">
              <span style={{ width: `${percent}%` }} />
            </div>
            {writingAll ? (
              <p className="mt-2 text-xs text-muted">
                Writing one chapter per request so progress is saved even if the connection drops.
              </p>
            ) : null}
          </div>

          <div className="mt-4 space-y-3">
            {chapters.map((chapter) => {
              const isWriting = writingIndex === chapter.chapterIndex;
              const words = countWords(chapter.contentMarkdown);
              return (
                <article key={chapter.id} className="card min-w-0 max-w-full overflow-hidden p-4 sm:p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-accent">
                        Chapter {String(chapter.chapterIndex).padStart(2, "0")}
                      </p>
                      <h3 className="mt-1 line-clamp-2 break-words font-serif text-lg leading-snug">
                        {chapter.title}
                      </h3>
                    </div>
                    <ChapterBadge status={chapter.status} />
                  </div>
                  <p className="mt-1.5 text-sm leading-6 text-muted">{chapter.summary}</p>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      className="btn-secondary btn-sm"
                      onClick={() =>
                        editing === chapter.chapterIndex
                          ? setEditing(null)
                          : setEditing(chapter.chapterIndex)
                      }
                    >
                      {editing === chapter.chapterIndex ? "Close editor" : "Read & edit"}
                    </button>
                    <button
                      type="button"
                      className="btn-primary btn-sm"
                      onClick={() => void writeSingle(chapter.chapterIndex)}
                      disabled={writingIndex !== null || writingAll}
                    >
                      {isWriting
                        ? "Writing…"
                        : chapter.status === "done"
                          ? "Regenerate chapter"
                          : "Write chapter"}
                    </button>
                    <span className="text-xs text-muted">{words.toLocaleString("en-US")} words</span>
                    <ActionMenu
                      items={[
                        {
                          label: "Move up",
                          disabled:
                            chapter.chapterIndex === 1 || busyChapter !== null || writingAll,
                          onSelect: () => void moveChapter(chapter.chapterIndex, "up"),
                        },
                        {
                          label: "Move down",
                          disabled:
                            chapter.chapterIndex === chapters.length ||
                            busyChapter !== null ||
                            writingAll,
                          onSelect: () => void moveChapter(chapter.chapterIndex, "down"),
                        },
                        {
                          label: "Rename chapter",
                          disabled: busyChapter !== null || writingAll,
                          onSelect: () => {
                            setRenaming(chapter.chapterIndex);
                            setRenameDraft(chapter.title);
                          },
                        },
                        {
                          label: "Delete chapter",
                          tone: "danger",
                          disabled: busyChapter !== null || writingAll,
                          onSelect: () => setDeleteIndex(chapter.chapterIndex),
                        },
                      ]}
                    />
                  </div>

                  {renaming === chapter.chapterIndex ? (
                    <form
                      className="mt-2 flex flex-col gap-2 sm:flex-row"
                      onSubmit={(event) => {
                        event.preventDefault();
                        void renameChapter(chapter.chapterIndex, renameDraft);
                      }}
                    >
                      <label className="min-w-0 flex-1">
                        <span className="sr-only">Chapter title</span>
                        <input
                          className="input h-11"
                          value={renameDraft}
                          maxLength={140}
                          autoFocus
                          disabled={busyChapter !== null}
                          onChange={(event) => setRenameDraft(event.target.value)}
                          onKeyDown={(event) => {
                            if (event.key === "Escape") {
                              event.preventDefault();
                              setRenaming(null);
                            }
                          }}
                        />
                      </label>
                      <button
                        type="submit"
                        className="btn-primary btn-sm min-h-11"
                        disabled={busyChapter !== null || !renameDraft.trim()}
                      >
                        {busyChapter === `rename-${chapter.chapterIndex}` ? "Saving…" : "Save title"}
                      </button>
                      <button
                        type="button"
                        className="btn-secondary btn-sm min-h-11"
                        disabled={busyChapter !== null}
                        onClick={() => setRenaming(null)}
                      >
                        Cancel
                      </button>
                    </form>
                  ) : null}

                  {editing === chapter.chapterIndex ? (
                    <ChapterEditor
                      key={`${chapter.chapterIndex}-${chapter.updatedAt}`}
                      chapter={chapter}
                      saving={savingEdit}
                      onCancel={() => setEditing(null)}
                      onSave={(payload) => saveChapter(chapter.chapterIndex, payload)}
                    />
                  ) : null}
                </article>
              );
            })}
          </div>

          <ConfirmDialog
            open={deleteIndex !== null}
            title={`Delete chapter ${deleteIndex ?? ""}?`}
            description="This removes the chapter and its written content. Remaining chapters are renumbered automatically."
            confirmLabel="Delete Chapter"
            destructive
            loading={deleting}
            onCancel={() => {
              if (!deleting) setDeleteIndex(null);
            }}
            onConfirm={() => {
              if (deleteIndex !== null) void removeChapter(deleteIndex);
            }}
          />
        </>
      )}
    </section>
  );
}
