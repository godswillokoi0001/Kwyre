"use client";

import Link from "next/link";
import { useState } from "react";
import type { EbookProject } from "@/lib/types";
import { DeleteProjectButton } from "./DeleteProjectButton";
import { StatusBadge } from "./StatusBadge";

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toISOString().slice(0, 10);
}

export function EbooksLibraryGrid({ initialProjects }: { initialProjects: EbookProject[] }) {
  const [projects, setProjects] = useState(initialProjects);

  function handleDeleted(deletedId: string) {
    setProjects((prev) => prev.filter((item) => item.id !== deletedId));
  }

  if (projects.length === 0) {
    return (
      <div className="card mt-5 p-6">
        <p className="font-serif text-lg">No projects yet.</p>
        <p className="mt-1 max-w-xl text-sm leading-6 text-muted">
          Start with a niche, or let the researcher pick an evergreen pain point from live Reddit
          and marketplace evidence.
        </p>
        <Link href="/ebooks/new" className="btn-secondary mt-3 w-fit">
          Start the first guide
        </Link>
      </div>
    );
  }

  return (
    <div className="mt-5 grid gap-3 lg:grid-cols-2">
      {projects.map((project) => {
        const title =
          project.outline?.title ||
          project.selectedTopic ||
          project.nicheQuery ||
          "Untitled project";
        return (
          <article key={project.id} className="card flex flex-col gap-3 p-4 sm:p-5">
            <div className="flex items-start justify-between gap-2">
              <h2 className="min-w-0 break-words font-serif text-lg leading-snug">
                <Link href={`/ebooks/${project.id}`} className="hover:text-accent">
                  {title}
                </Link>
              </h2>
              <StatusBadge status={project.status} />
            </div>
            <p className="line-clamp-2 text-sm leading-6 text-muted">
              {project.corePromise ||
                project.research?.ideas[0]?.core_pain ||
                "Research not started yet."}
            </p>
            <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
              <span>{project.wordCount.toLocaleString("en-US")} words</span>
              <span>{project.outline?.chapters.length ?? 0} chapters</span>
              <span>Updated {formatDate(project.updatedAt)}</span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Link href={`/ebooks/${project.id}`} className="btn-secondary min-h-11 w-fit">
                Open studio
              </Link>
              <DeleteProjectButton
                id={project.id}
                title={title}
                kind="ebook"
                onDeleted={handleDeleted}
              />
            </div>
          </article>
        );
      })}
    </div>
  );
}
