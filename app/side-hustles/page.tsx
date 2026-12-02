import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { requireViewer } from "@/lib/auth";
import { getStore } from "@/lib/store";
import { SIDE_HUSTLE_MODULES, type SideHustleModule } from "@/lib/types";

export const dynamic = "force-dynamic";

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

export default async function SideHustlesPage() {
  const viewer = await requireViewer();
  const store = getStore();
  const projects = await store.listSideHustles(viewer.userId);

  return (
    <AppShell viewer={viewer} storeMode={store.mode}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="label">Sprint 4 · Cash-flow studios</p>
          <h1 className="mt-2 font-serif text-3xl leading-tight">Three side hustles, one workspace.</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">
            Deliver a finished asset, send a personal pitch, and push the package to Whop. Every
            studio runs without a paid key; optional AI and stock keys only sharpen the output.
          </p>
        </div>
        <Link href="/creators" className="btn-secondary w-full sm:w-auto">
          Find creators
        </Link>
      </div>

      <div className="mt-3 flex flex-wrap gap-2 text-[11px] text-muted">
        <span className="badge">{projects.length} saved packages</span>
        <span className="badge">
          {projects.filter((project) => project.status === "published").length} published
        </span>
        <span className="badge">{store.mode === "local" ? "Local workspace" : "Cloud workspace"}</span>
      </div>

      <section className="mt-5 grid gap-3 lg:grid-cols-3">
        {SIDE_HUSTLE_MODULES.map((entry) => {
          const copy = COPY[entry.id];
          const count = projects.filter((project) => project.moduleType === entry.id).length;
          return (
            <article key={entry.id} className="card flex flex-col gap-3 p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2">
                <span className="badge-accent">{copy.kicker}</span>
                <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
                  {copy.price}
                </span>
              </div>
              <div>
                <h2 className="font-serif text-lg leading-snug">{entry.label}</h2>
                <p className="mt-2 text-xs leading-5 text-muted">{copy.body}</p>
              </div>
              <ul className="grid gap-1 text-[11px] leading-5 text-muted">
                {copy.deliverables.map((item) => (
                  <li key={item}>• {item}</li>
                ))}
              </ul>
              <div className="mt-auto flex items-center justify-between gap-2">
                <span className="text-[10px] text-muted">{count} saved</span>
                <Link href={entry.href} className="btn-primary">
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
              const moduleMeta = SIDE_HUSTLE_MODULES.find((item) => item.id === project.moduleType);
              const whop = project.output?.whop as { status?: string; storeUrl?: string } | undefined;
              return (
                <article key={project.id} className="card flex flex-col gap-2 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-accent">
                        {moduleMeta?.label ?? project.moduleType}
                      </p>
                      <h3 className="mt-0.5 break-words font-serif text-base leading-snug">
                        {project.title}
                      </h3>
                    </div>
                    <span className="badge shrink-0">{project.status}</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5 text-[10px] text-muted">
                    <span className="badge">Updated {formatDate(project.updatedAt)}</span>
                    <span className="badge">
                      Whop {whop?.status === "published" ? "live" : whop ? "staged" : "not pushed"}
                    </span>
                  </div>
                  <div className="mt-auto flex flex-wrap gap-2">
                    <Link href={moduleMeta?.href ?? "/side-hustles"} className="btn-secondary">
                      Open studio
                    </Link>
                    {whop?.storeUrl ? (
                      <a
                        href={whop.storeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn-secondary"
                      >
                        Store ↗
                      </a>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </AppShell>
  );
}
