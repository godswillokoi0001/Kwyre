"use client";

import Link from "next/link";
import { useState } from "react";
import type { EbookProject, WhopListing } from "@/lib/types";
import { notifyToast } from "@/lib/ui/toast";
import { projectStep, projectTitle } from "@/lib/ui/projectProgress";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { InlineEdit } from "@/components/ui/InlineEdit";
import { ActionMenu } from "@/components/ui/ActionMenu";
import { PageHeader } from "@/components/ui/PageHeader";
import { StatusBadge } from "./StatusBadge";

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toISOString().slice(0, 10);
}

function CoverPreview({ project, title }: { project: EbookProject; title: string }) {
  return (
    <div className="relative h-20 w-[60px] shrink-0 overflow-hidden rounded-md border border-line bg-tint">
      {project.coverImageUrl ? (
        <div
          role="img"
          aria-label={`Cover for ${title}`}
          className="h-full w-full bg-cover bg-center"
          style={{ backgroundImage: `url(${project.coverImageUrl})` }}
        />
      ) : (
        <div className="flex h-full w-full flex-col justify-between p-1.5">
          <span aria-hidden="true" className="h-0.5 w-4 rounded bg-accent" />
          <span className="overflow-hidden line-clamp-4 break-words font-serif text-[8px] font-semibold leading-[1.15] text-ink">
            {title}
          </span>
          <span aria-hidden="true" className="text-[6px] uppercase tracking-[0.1em] text-muted">
            {project.authorName || "Kwyre"}
          </span>
        </div>
      )}
    </div>
  );
}

export function DashboardEbooksWorkspace({
  initialProjects,
  initialListings,
  sideHustles,
  creatorsCount,
  activeProviders,
  storeMode,
}: {
  initialProjects: EbookProject[];
  initialListings: WhopListing[];
  sideHustles: { id: string; title: string; moduleType: string; status: string }[];
  creatorsCount: number;
  activeProviders: number;
  storeMode: "local" | "supabase";
}) {
  const [projects, setProjects] = useState(initialProjects);
  const [listings, setListings] = useState(initialListings);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; title: string } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ready = projects.filter(
    (project) => project.status === "designed" || project.status === "ready",
  ).length;
  const liveListings = listings.filter((listing) => listing.mode === "live");
  const sales = listings.reduce((sum, listing) => sum + listing.salesCount, 0);
  const revenueValues = listings
    .map((listing) => listing.revenue)
    .filter((value): value is number => typeof value === "number");
  const revenue = revenueValues.length
    ? revenueValues.reduce((sum, value) => sum + value, 0)
    : null;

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
      setListings((previous) =>
        previous.filter((listing) => listing.projectId !== deleteTarget.id),
      );
      notifyToast(`Deleted “${deleteTarget.title}”.`);
      setDeleteTarget(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Digital products, built from real demand."
        subtitle={`Research live buyer pain, write a fact-checked guide, then export a magazine PDF. ${
          storeMode === "local" ? "Local workspace." : "Cloud workspace."
        }`}
        primary={
          <Link href="/ebooks/new" className="btn-primary w-full sm:w-auto">
            + New Ebook
          </Link>
        }
        secondary={
          <Link href="/creators" className="btn-secondary w-full sm:w-auto">
            Find Creators
          </Link>
        }
        more={
          <ActionMenu
            items={[
              { label: "Open library", href: "/ebooks" },
              { label: "Open Whop store", href: "/store" },
              { label: "Side-hustle studios", href: "/side-hustles" },
              { label: "API keys & receipts", href: "/settings" },
            ]}
          />
        }
      />

      <section className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: "Ebooks created", value: String(projects.length) },
          { label: "Ready / designed", value: String(ready) },
          { label: "Saved creators", value: String(creatorsCount), href: "/creators" },
          {
            label: "Connected providers",
            value: `${activeProviders} active`,
            href: "/settings",
          },
        ].map((item) => {
          const inner = (
            <>
              <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
                {item.label}
              </p>
              <p className="mt-1 font-serif text-2xl tabular-nums text-ink sm:text-3xl">
                {item.value}
              </p>
            </>
          );
          return item.href ? (
            <Link key={item.label} href={item.href} className="card px-4 py-3.5 hover:border-lineHover sm:px-5 sm:py-4">
              {inner}
            </Link>
          ) : (
            <div key={item.label} className="card px-4 py-3.5 sm:px-5 sm:py-4">
              {inner}
            </div>
          );
        })}
      </section>

      <section className="mt-9">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-serif text-xl">Your ebooks</h2>
          <Link href="/ebooks" className="inline-flex min-h-11 items-center text-xs font-semibold text-accent hover:underline">
            Full library →
          </Link>
        </div>

        {projects.length === 0 ? (
          <div className="card mt-4 flex flex-col items-start gap-4 px-5 py-8 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="font-serif text-lg">No projects yet.</p>
              <p className="mt-1 max-w-md text-sm leading-6 text-muted">
                Start with a niche, or let the researcher pick an evergreen pain point and build
                four angles from live evidence.
              </p>
            </div>
            <Link href="/ebooks/new" className="btn-secondary shrink-0">
              Start the first guide
            </Link>
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {projects.slice(0, 6).map((project) => {
              const title = projectTitle(project);
              const listed = listings.some((item) => item.projectId === project.id);
              const progress = projectStep(project, listed);
              return (
                <article
                  key={project.id}
                  className="card flex min-w-0 max-w-full flex-col gap-3 overflow-hidden p-4 sm:p-5"
                >
                  <div className="flex min-w-0 items-start justify-between gap-3">
                    <CoverPreview project={project} title={title} />
                    <div className="min-w-0 flex-1">
                      <InlineEdit
                        value={title}
                        label="ebook"
                        onSave={(next) => renameProject(project.id, next)}
                        className="font-serif text-lg font-semibold leading-snug"
                      />
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <StatusBadge status={project.status} />
                        <span className="badge">
                          Step {progress.step}/7 · {progress.label}
                        </span>
                      </div>
                    </div>
                    <div className="shrink-0">
                      <ActionMenu
                        items={[
                          { label: "Duplicate", onSelect: () => void duplicateProject(project) },
                          {
                            label: "Copy title",
                            onSelect: () => {
                              void navigator.clipboard
                                ?.writeText(title)
                                .then(() => notifyToast("Title copied."))
                                .catch(() => notifyToast("Could not copy the title.", "error"));
                            },
                          },
                          {
                            label: "Copy studio link",
                            onSelect: () => {
                              const url = `${window.location.origin}/ebooks/${project.id}`;
                              void navigator.clipboard
                                ?.writeText(url)
                                .then(() => notifyToast("Studio link copied."))
                                .catch(() => notifyToast("Could not copy the link.", "error"));
                            },
                          },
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
                    <span className="min-w-0 text-[11px] leading-5 tabular-nums text-muted">
                      {project.wordCount.toLocaleString("en-US")} words · Updated{" "}
                      {formatDate(project.updatedAt)}
                    </span>
                    <Link href={`/ebooks/${project.id}`} className="btn-primary btn-sm shrink-0">
                      Continue Studio →
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section className="mt-10">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-serif text-xl">Launch &amp; studios</h2>
          <Link href="/store" className="inline-flex min-h-11 items-center text-xs font-semibold text-accent hover:underline">
            Open store →
          </Link>
        </div>
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <article className="card flex flex-col gap-2 p-4 sm:p-5">
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-accent">
              Whop store snapshot
            </p>
            <div className="grid grid-cols-2 gap-2 pt-1 sm:grid-cols-4">
              {[
                ["Listings", String(listings.length)],
                ["Live", String(liveListings.length)],
                ["Sales", String(sales)],
                ["Revenue", revenue === null ? "—" : `$${revenue.toLocaleString("en-US")}`],
              ].map(([label, value]) => (
                <div key={label} className="min-w-0">
                  <p className="text-[10px] uppercase tracking-[0.1em] text-muted">{label}</p>
                  <p className="mt-0.5 font-serif text-lg tabular-nums">{value}</p>
                </div>
              ))}
            </div>
            <p className="text-[11px] leading-5 text-muted">
              Live totals come only from real Whop responses; staged previews work without a key.
            </p>
            <Link href="/store" className="btn-secondary mt-1 w-full sm:w-fit">
              Open Store →
            </Link>
          </article>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
            {[
              { href: "/side-hustles/airbnb", title: "Airbnb Photos", body: "Real pixel pass + before/after pack." },
              { href: "/side-hustles/ads", title: "Local Ad Remaker", body: "One offer, square + story frames." },
              { href: "/side-hustles/shorts", title: "Faceless Shorts", body: "Script, six scenes, .srt captions." },
            ].map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="card flex min-w-0 flex-col gap-1.5 p-4 transition-colors hover:border-accent"
              >
                <h3 className="break-words font-serif text-base leading-snug">{item.title}</h3>
                <p className="text-xs leading-5 text-muted">{item.body}</p>
                <span className="mt-auto inline-flex min-h-11 items-end text-xs font-semibold text-accent">
                  Open →
                </span>
              </Link>
            ))}
          </div>
        </div>
        <p className="mt-3 text-[11px] leading-5 text-muted">
          {sideHustles.length} saved side-hustle package
          {sideHustles.length === 1 ? "" : "s"} ·{" "}
          <Link href="/side-hustles" className="font-semibold text-accent hover:underline">
            All studios
          </Link>
        </p>
      </section>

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
      {error ? (
        <p className="mt-3 rounded-lg border border-[#E6C9C4] bg-[#FBF0EE] px-3 py-2 text-xs text-[#8C3A2B]">
          {error}
        </p>
      ) : null}
    </>
  );
}
