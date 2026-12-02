import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { StatusBadge } from "@/components/StatusBadge";
import { requireViewer } from "@/lib/auth";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toISOString().slice(0, 10);
}

const ROADMAP = [
  {
    sprint: "Sprint 2",
    title: "Niche Monitor",
    body: "Weekly pain-point alerts from Reddit and marketplaces, with demand drift tracking.",
  },
  {
    sprint: "Sprint 3",
    title: "Launch Kit",
    body: "Sales page copy, email sequence, and listing variants generated from the same research.",
  },
  {
    sprint: "Sprint 4",
    title: "Revenue OS",
    body: "Checkout, delivery, and audience tracking wired to each published product.",
  },
];

export default async function DashboardPage() {
  const viewer = await requireViewer();
  const store = getStore();
  const projects = await store.listProjects(viewer.userId);

  const totalWords = projects.reduce((sum, project) => sum + project.wordCount, 0);
  const ready = projects.filter(
    (project) => project.status === "designed" || project.status === "ready",
  ).length;

  return (
    <AppShell viewer={viewer} storeMode={store.mode}>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="label">Workspace</p>
          <h1 className="mt-2 font-serif text-3xl leading-tight sm:text-[34px]">
            Digital products, built from real demand.
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">
            Research live buyer pain points, plan a fact-checked guide, write it chapter by
            chapter, then export a magazine-grade PDF. Runs at $0 with keyless search and print
            export.
          </p>
        </div>
        <Link href="/ebooks/new" className="btn-primary shrink-0">
          + Build new ebook
        </Link>
      </div>

      <section className="mt-7 grid grid-cols-3 gap-2.5 sm:gap-4">
        <div className="card px-3 py-3 sm:px-5 sm:py-4">
          <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
            Projects
          </p>
          <p className="mt-1 font-serif text-2xl sm:text-3xl">{projects.length}</p>
        </div>
        <div className="card px-3 py-3 sm:px-5 sm:py-4">
          <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
            Words written
          </p>
          <p className="mt-1 font-serif text-2xl sm:text-3xl">{totalWords.toLocaleString("en-US")}</p>
        </div>
        <div className="card px-3 py-3 sm:px-5 sm:py-4">
          <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
            Designed
          </p>
          <p className="mt-1 font-serif text-2xl sm:text-3xl">{ready}</p>
        </div>
      </section>

      <section className="mt-9">
        <div className="flex items-baseline justify-between">
          <h2 className="font-serif text-xl">Your ebooks</h2>
          <span className="text-xs text-muted">
            {store.mode === "local" ? "Local workspace" : "Cloud workspace"}
          </span>
        </div>

        {projects.length === 0 ? (
          <div className="card mt-4 flex flex-col items-start gap-4 px-5 py-8 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-serif text-lg">No projects yet.</p>
              <p className="mt-1 max-w-md text-sm leading-6 text-muted">
                Start with a niche, or let the researcher pick an evergreen pain point and build
                four angles from live Reddit and marketplace evidence.
              </p>
            </div>
            <Link href="/ebooks/new" className="btn-secondary shrink-0">
              Start the first guide
            </Link>
          </div>
        ) : (
          <div className="mt-4 grid gap-3 lg:grid-cols-2">
            {projects.map((project) => {
              const title =
                project.outline?.title ||
                project.selectedTopic ||
                project.nicheQuery ||
                "Untitled project";
              const written = project.outline?.chapters.length ?? 0;
              return (
                <article key={project.id} className="card flex flex-col gap-3 p-5">
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="min-w-0 font-serif text-lg leading-snug">
                      <Link href={`/ebooks/${project.id}`} className="hover:text-accent">
                        {title}
                      </Link>
                    </h3>
                    <StatusBadge status={project.status} />
                  </div>
                  <p className="line-clamp-2 text-sm leading-6 text-muted">
                    {project.corePromise ||
                      project.research?.ideas[0]?.core_pain ||
                      "Research not started yet."}
                  </p>
                  <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
                    <span>{project.wordCount.toLocaleString("en-US")} words</span>
                    <span>{written} chapters planned</span>
                    <span>Updated {formatDate(project.updatedAt)}</span>
                  </div>
                  <Link href={`/ebooks/${project.id}`} className="btn-secondary btn-sm w-fit">
                    Open studio
                  </Link>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section className="mt-10">
        <h2 className="font-serif text-xl">Coming next</h2>
        <p className="mt-1 text-sm text-muted">
          Sprint 1 ships the research, writing, and PDF factory. These modules build on it.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          {ROADMAP.map((item) => (
            <article key={item.sprint} className="card flex flex-col gap-2 border-dashed p-5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">
                  {item.sprint}
                </span>
                <span className="badge">Coming next</span>
              </div>
              <h3 className="font-serif text-base">{item.title}</h3>
              <p className="text-xs leading-5 text-muted">{item.body}</p>
            </article>
          ))}
        </div>
      </section>
    </AppShell>
  );
}
