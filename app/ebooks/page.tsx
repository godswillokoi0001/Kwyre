import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { StatusBadge } from "@/components/StatusBadge";
import { requireViewer } from "@/lib/auth";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toISOString().slice(0, 10);
}

export default async function EbooksPage() {
  const viewer = await requireViewer();
  const store = getStore();
  const projects = await store.listProjects(viewer.userId);

  return (
    <AppShell viewer={viewer} storeMode={store.mode}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="label">Library</p>
          <h1 className="mt-2 font-serif text-3xl leading-tight">Your ebooks.</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">
            Research, outline, write, design, and export every guide. Each project keeps its own
            chapters, voice profile, launch kit, and Whop listing.
          </p>
        </div>
        <Link href="/ebooks/new" className="btn-primary w-full sm:w-auto">
          + Build new ebook
        </Link>
      </div>

      {projects.length === 0 ? (
        <div className="card mt-5 p-6">
          <p className="font-serif text-lg">No projects yet.</p>
          <p className="mt-1 max-w-xl text-sm leading-6 text-muted">
            Start with a niche, or let the researcher pick an evergreen pain point from live
            Reddit and marketplace evidence.
          </p>
          <Link href="/ebooks/new" className="btn-secondary mt-3 w-fit">
            Start the first guide
          </Link>
        </div>
      ) : (
        <div className="mt-5 grid gap-3 lg:grid-cols-2">
          {projects.map((project) => {
            const title =
              project.outline?.title ||
              project.selectedTopic ||
              project.nicheQuery ||
              "Untitled project";
            return (
              <article key={project.id} className="card flex flex-col gap-3 p-4 sm:p-5">
                <div className="flex items-start justify-between gap-3">
                  <h2 className="min-w-0 font-serif text-lg leading-snug">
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
                <Link href={`/ebooks/${project.id}`} className="btn-secondary w-fit">
                  Open studio
                </Link>
              </article>
            );
          })}
        </div>
      )}
    </AppShell>
  );
}
