"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { EbookProject } from "@/lib/types";
import { cn } from "@/lib/cn";
import { notifyToast } from "@/lib/ui/toast";
import { projectStep, projectTitle } from "@/lib/ui/projectProgress";
import { usePersistedViewState } from "@/lib/ui/usePersistedViewState";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { HorizontalChipTabs } from "@/components/ui/HorizontalChipTabs";
import { InlineEdit } from "@/components/ui/InlineEdit";
import { ActionMenu } from "@/components/ui/ActionMenu";
import { StatusBadge } from "./StatusBadge";

type FilterId = "all" | "in_progress" | "designed" | "published";
type SortId = "updated" | "newest" | "title" | "words";

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toISOString().slice(0, 10);
}

export function EbooksLibraryGrid({
  initialProjects,
  publishedProjectIds = [],
}: {
  initialProjects: EbookProject[];
  publishedProjectIds?: string[];
}) {
  const [projects, setProjects] = useState(initialProjects);
  const [view, setView] = usePersistedViewState("kwyre:library:view", {
    filter: "all" as FilterId,
    sort: "updated" as SortId,
    query: "",
  });
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; title: string } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const published = useMemo(() => new Set(publishedProjectIds), [publishedProjectIds]);

  const counts = useMemo(
    () => ({
      all: projects.length,
      in_progress: projects.filter(
        (project) => project.status !== "designed" && project.status !== "ready",
      ).length,
      designed: projects.filter(
        (project) => project.status === "designed" || project.status === "ready",
      ).length,
      published: projects.filter((project) => published.has(project.id)).length,
    }),
    [projects, published],
  );

  const visible = useMemo(() => {
    const query = view.query.trim().toLowerCase();
    const list = projects.filter((project) => {
      if (view.filter === "in_progress" && (project.status === "designed" || project.status === "ready")) {
        return false;
      }
      if (view.filter === "designed" && project.status !== "designed" && project.status !== "ready") {
        return false;
      }
      if (view.filter === "published" && !published.has(project.id)) return false;
      if (!query) return true;
      return [
        projectTitle(project),
        project.selectedTopic,
        project.corePromise,
        project.authorName,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(query);
    });

    return [...list].sort((a, b) => {
      if (view.sort === "title") return projectTitle(a).localeCompare(projectTitle(b));
      if (view.sort === "words") return b.wordCount - a.wordCount;
      if (view.sort === "newest") return b.createdAt.localeCompare(a.createdAt);
      return b.updatedAt.localeCompare(a.updatedAt);
    });
  }, [projects, published, view]);

  async function renameProject(id: string, title: string) {
    const response = await fetch(`/api/ebooks/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title }),
    });
    const data = (await response.json().catch(() => ({}))) as {
      project?: EbookProject;
      error?: string;
    };
    if (!response.ok || !data.project) {
      throw new Error(data.error || `Rename failed (HTTP ${response.status}).`);
    }
    setProjects((previous) => previous.map((item) => (item.id === id ? data.project! : item)));
    notifyToast(`Renamed to “${title}”.`);
  }

  async function duplicateProject(project: EbookProject) {
    try {
      const response = await fetch(`/api/ebooks/${project.id}/duplicate`, { method: "POST" });
      const data = (await response.json().catch(() => ({}))) as {
        project?: EbookProject;
        error?: string;
      };
      if (!response.ok || !data.project) {
        throw new Error(data.error || `Duplicate failed (HTTP ${response.status}).`);
      }
      setProjects((previous) => [data.project!, ...previous]);
      notifyToast(`Duplicated “${projectTitle(project)}”.`);
    } catch (err) {
      notifyToast(err instanceof Error ? err.message : String(err), "error");
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    setError(null);
    try {
      const response = await fetch(`/api/ebooks/${deleteTarget.id}`, { method: "DELETE" });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(data.error || `Delete failed (HTTP ${response.status}).`);
      setProjects((previous) => previous.filter((item) => item.id !== deleteTarget.id));
      notifyToast(`Deleted “${deleteTarget.title}”.`);
      setDeleteTarget(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      notifyToast(err instanceof Error ? err.message : String(err), "error");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <>
      <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:items-center">
        <div className="min-w-0 flex-1">
          <label htmlFor="library-search" className="sr-only">
            Search ebooks
          </label>
          <input
            id="library-search"
            className="input h-11 w-full"
            value={view.query}
            onChange={(event) => setView((previous) => ({ ...previous, query: event.target.value }))}
            placeholder="Search titles, angles, promises, authors"
          />
        </div>
        <div className="flex w-full flex-col gap-1 sm:w-auto sm:flex-row sm:items-center sm:gap-2">
          <label htmlFor="library-sort" className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">
            Sort
          </label>
          <select
            id="library-sort"
            className="input h-11 w-full max-w-full min-w-0 sm:w-auto"
            value={view.sort}
            onChange={(event) =>
              setView((previous) => ({ ...previous, sort: event.target.value as SortId }))
            }
          >
            <option value="updated">Recently updated</option>
            <option value="newest">Newest</option>
            <option value="title">Title</option>
            <option value="words">Word count</option>
          </select>
        </div>
      </div>

      <HorizontalChipTabs
        className="mt-3"
        value={view.filter}
        onChange={(filter) => setView((previous) => ({ ...previous, filter }))}
        tabs={[
          { id: "all", label: "All", count: counts.all },
          { id: "in_progress", label: "In progress", count: counts.in_progress },
          { id: "designed", label: "Designed", count: counts.designed },
          { id: "published", label: "Published", count: counts.published },
        ]}
      />

      {visible.length === 0 ? (
        <div className="card mt-4 p-6">
          <p className="font-serif text-lg">No projects in this view.</p>
          <p className="mt-1 max-w-xl text-sm leading-6 text-muted">
            {projects.length === 0
              ? "Start with a niche, or let the researcher pick an evergreen pain point from live evidence."
              : "Clear the search or switch the filter to see your other ebooks."}
          </p>
          {projects.length === 0 ? (
            <Link href="/ebooks/new" className="btn-secondary mt-3 w-full sm:w-fit">
              Start the first guide
            </Link>
          ) : null}
        </div>
      ) : (
        <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {visible.map((project) => {
            const title = projectTitle(project);
                          const progress = projectStep(project, published.has(project.id));
            return (
              <article
                key={project.id}
                className="card flex min-w-0 max-w-full flex-col gap-2.5 overflow-hidden p-4 sm:p-5"
              >
                <div className="flex min-w-0 items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <InlineEdit
                      value={title}
                      label="ebook"
                      onSave={(next) => renameProject(project.id, next)}
                      className="font-serif text-lg font-semibold leading-snug"
                    />
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <StatusBadge status={project.status} />
                      <span className="badge">{project.wordCount.toLocaleString("en-US")} words</span>
                      {published.has(project.id) ? (
                        <span className="badge-accent">● Listed</span>
                      ) : null}
                    </div>
                  </div>
                  <div className="shrink-0">
                    <ActionMenu
                      items={[
                        { label: "Open studio", href: `/ebooks/${project.id}` },
                        { label: "Duplicate", onSelect: () => void duplicateProject(project) },
                        {
                          label: "Delete",
                          tone: "danger",
                          onSelect: () => {
                            setError(null);
                            setDeleteTarget({ id: project.id, title });
                          },
                        },
                      ]}
                    />
                  </div>
                </div>

                <p className="line-clamp-2 min-w-0 text-sm leading-6 text-muted">
                  {project.corePromise ||
                    project.research?.ideas[0]?.core_pain ||
                    "Research not started yet."}
                </p>

                <div className="mt-auto flex flex-wrap items-center justify-between gap-3 pt-1">
                  <span className={cn("min-w-0 text-[11px] leading-5 text-muted")}>
                    Step {progress.step}/7 · {progress.label} · {formatDate(project.updatedAt)}
                  </span>
                  <Link href={`/ebooks/${project.id}`} className="btn-secondary btn-sm shrink-0">
                    Open Studio
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {error ? (
        <p className="mt-3 rounded-lg border border-[#E6C9C4] bg-[#FBF0EE] px-3 py-2 text-xs text-[#8C3A2B]">
          {error}
        </p>
      ) : null}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={deleteTarget ? `Delete ‘${deleteTarget.title}’?` : "Delete project?"}
        description="This permanently removes the book, its chapters, design, voice profile, launch kit, and any linked Whop listing record."
        confirmLabel="Delete Ebook"
        destructive
        loading={deleting}
        onCancel={() => {
          if (!deleting) {
            setDeleteTarget(null);
            setError(null);
          }
        }}
        onConfirm={() => void confirmDelete()}
      />
    </>
  );
}
