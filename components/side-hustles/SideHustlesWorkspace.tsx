"use client";

import Link from "next/link";
import { useState } from "react";
import { DeleteProjectButton } from "@/components/DeleteProjectButton";
import { InlineEdit } from "@/components/ui/InlineEdit";
import { SIDE_HUSTLE_MODULES, type SideHustleModule, type SideHustleProject } from "@/lib/types";
import { notifyToast } from "@/lib/ui/toast";

const COPY: Record<
  SideHustleModule,
  { kicker: string; body: string; deliverables: string[]; price: string }
> = {
  airbnb: {
    kicker: "Photo pack",
    body: "Upload listing photos, measure the weak ones from real pixels, and export a brightened before/after pack that keeps the actual room.",
    deliverables: ["Before/after slider", "ZIP photo pack", "Host email + DM", "Whop push"],
    price: "$49 pack",
  },
  ads: {
    kicker: "Static ad",
    body: "Rewrite a local service ad around one real offer, then download square and story frames with vector typography.",
    deliverables: ["Square + story frames", "Caption", "Retainer pitch", "Whop push"],
    price: "$200/mo pitch",
  },
  shorts: {
    kicker: "Faceless Short",
    body: "Write a 30–45s retention script, assemble six scene visuals, and export a real .srt with a vertical preview.",
    deliverables: ["Timestamped script", "6 scene visuals", ".srt captions", "Whop push"],
    price: "$150/mo pitch",
  },
};

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toISOString().slice(0, 10);
}

export function SideHustlesWorkspace({
  initialProjects,
  storeMode,
}: {
  initialProjects: SideHustleProject[];
  storeMode: "local" | "supabase";
}) {
  const [projects, setProjects] = useState(initialProjects);

  function handleDeleted(deletedId: string) {
    setProjects((prev) => prev.filter((item) => item.id !== deletedId));
  }

  async function renameProject(id: string, title: string) {
    const response = await fetch(`/api/side-hustles/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title }),
    });
    const data = (await response.json().catch(() => ({}))) as {
      project?: SideHustleProject;
      error?: string;
    };
    if (!response.ok || !data.project) {
      throw new Error(data.error || `Rename failed (HTTP ${response.status}).`);
    }
    setProjects((prev) => prev.map((item) => (item.id === id ? data.project! : item)));
    notifyToast(`Renamed to “${title}”.`);
  }

  return (
    <>
      <div className="mt-3 flex flex-wrap gap-2 text-[11px] text-muted">
        <span className="badge">{projects.length} saved packages</span>
        <span className="badge">
          {projects.filter((project) => project.status === "published").length} published
        </span>
        <span className="badge">{storeMode === "local" ? "Local workspace" : "Cloud workspace"}</span>
      </div>

      <section className="mt-5 grid gap-3 lg:grid-cols-3">
        {SIDE_HUSTLE_MODULES.map((entry) => {
          const copy = COPY[entry.id];
          const count = projects.filter((project) => project.moduleType === entry.id).length;
          return (
            <article
              key={entry.id}
              className="card flex min-w-0 max-w-full flex-col gap-3 overflow-hidden p-4 sm:p-5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="badge-accent">{copy.kicker}</span>
                <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
                  {copy.price}
                </span>
              </div>
              <div>
                <h2 className="line-clamp-2 break-words font-serif text-lg leading-snug">
                  {entry.label}
                </h2>
                <p className="mt-2 text-xs leading-5 text-muted">{copy.body}</p>
              </div>
              <ul className="grid gap-1 text-[11px] leading-5 text-muted">
                {copy.deliverables.map((item) => (
                  <li key={item}>• {item}</li>
                ))}
              </ul>
              <div className="mt-auto flex items-center justify-between gap-2">
                <span className="text-[10px] text-muted">{count} saved</span>
                <Link href={entry.href} className="btn-primary min-h-11">
                  Open studio
                </Link>
              </div>
            </article>
          );
        })}
      </section>

      <section className="mt-8">
        <h2 className="font-serif text-xl">Saved packages</h2>
        <p className="mt-1 text-sm text-muted">
          Every run is stored with its output, outreach copy, and Whop state.
        </p>

        {projects.length === 0 ? (
          <div className="card mt-4 p-5">
            <p className="text-sm leading-6 text-muted">
              Nothing saved yet. Start with one listing photo, one local offer, or one Short topic —
              each studio produces a complete pack on its own.
            </p>
          </div>
        ) : (
          <div className="mt-4 grid gap-3 lg:grid-cols-2">
            {projects.map((project) => {
              const moduleMeta = SIDE_HUSTLE_MODULES.find(
                (item) => item.id === project.moduleType,
              );
              const whop = project.output?.whop as { status?: string; storeUrl?: string } | undefined;
              return (
                <article
                  key={project.id}
                  className="card flex min-w-0 max-w-full flex-col gap-2 overflow-hidden p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-accent">
                        {moduleMeta?.label ?? project.moduleType}
                      </p>
                      <InlineEdit
                        value={project.title}
                        label="package"
                        onSave={(next) => renameProject(project.id, next)}
                        className="mt-0.5 font-serif text-base font-semibold leading-snug"
                      />
                    </div>
                    <span className="badge shrink-0">{project.status}</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5 text-[10px] text-muted">
                    <span className="badge">Updated {formatDate(project.updatedAt)}</span>
                    <span className="badge">
                      Whop {whop?.status === "published" ? "live" : whop ? "staged" : "not pushed"}
                    </span>
                  </div>
                  <div className="mt-auto flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap gap-2">
                      <Link
                        href={moduleMeta?.href ?? "/side-hustles"}
                        className="btn-secondary min-h-11"
                      >
                        Open studio
                      </Link>
                      {whop?.storeUrl ? (
                        <a
                          href={whop.storeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn-secondary min-h-11"
                        >
                          Store ↗
                        </a>
                      ) : null}
                    </div>
                    <DeleteProjectButton
                      id={project.id}
                      title={project.title}
                      kind="side_hustle"
                      onDeleted={handleDeleted}
                    />
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </>
  );
}
