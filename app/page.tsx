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



export default async function DashboardPage() {
  const viewer = await requireViewer();
  const store = getStore();
  const [projects, listings, sideHustles] = await Promise.all([
    store.listProjects(viewer.userId),
    store.listWhopListings(viewer.userId),
    store.listSideHustles(viewer.userId),
  ]);

  const totalWords = projects.reduce((sum, project) => sum + project.wordCount, 0);
  const ready = projects.filter(
    (project) => project.status === "designed" || project.status === "ready",
  ).length;
  const liveListings = listings.filter((listing) => listing.mode === "live");
  const storeSales = listings.reduce((sum, listing) => sum + listing.salesCount, 0);
  const revenueValues = listings
    .map((listing) => listing.revenue)
    .filter((value): value is number => typeof value === "number");
  const storeRevenue = revenueValues.length
    ? revenueValues.reduce((sum, value) => sum + value, 0)
    : null;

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
                  <Link href={`/ebooks/${project.id}`} className="btn-secondary w-fit">
                    Open studio
                  </Link>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section className="mt-10">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-serif text-xl">Whop store</h2>
          <Link
            href="/settings"
            className="inline-flex min-h-11 items-center text-xs font-semibold text-accent hover:underline"
          >
            Whop key
          </Link>
        </div>
        <p className="mt-1 text-sm text-muted">
          Listings are staged locally first. Live listings and sales totals come only from real Whop
          responses.
        </p>

        {listings.length === 0 ? (
          <div className="card mt-4 p-5">
            <p className="text-sm leading-6 text-muted">
              No listings yet. Open a project, finish the outline, then use the Whop Store step to
              stage the first one.
            </p>
          </div>
        ) : (
          <>
            <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-4">
              <div className="card px-3 py-3 sm:px-5 sm:py-4">
                <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
                  Listings
                </p>
                <p className="mt-1 font-serif text-2xl">{listings.length}</p>
              </div>
              <div className="card px-3 py-3 sm:px-5 sm:py-4">
                <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
                  Live
                </p>
                <p className="mt-1 font-serif text-2xl">{liveListings.length}</p>
              </div>
              <div className="card px-3 py-3 sm:px-5 sm:py-4">
                <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
                  Sales
                </p>
                <p className="mt-1 font-serif text-2xl">{storeSales}</p>
              </div>
              <div className="card px-3 py-3 sm:px-5 sm:py-4">
                <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
                  Revenue
                </p>
                <p className="mt-1 font-serif text-2xl">
                  {storeRevenue === null ? "—" : `$${storeRevenue.toLocaleString("en-US")}`}
                </p>
              </div>
            </div>

            <div className="mt-4 grid gap-3 lg:grid-cols-2">
              {listings.map((listing) => (
                <article key={listing.id} className="card flex flex-col gap-2 p-5">
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="min-w-0 break-words font-serif text-lg leading-snug">
                      {listing.title}
                    </h3>
                    <span
                      className={
                        listing.status === "published"
                          ? "badge-accent shrink-0"
                          : listing.status === "needs_attention"
                            ? "shrink-0 rounded-full border border-[#E6C9C4] bg-[#FBF0EE] px-2.5 py-1 text-[11px] font-semibold text-[#8C3A2B]"
                            : "badge shrink-0"
                      }
                    >
                      {listing.status === "published"
                        ? "Published"
                        : listing.status === "needs_attention"
                          ? "Needs attention"
                          : "Staged preview"}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2 text-[11px] text-muted">
                    <span className="badge">
                      {listing.price} {listing.currency.toUpperCase()}
                    </span>
                    <span className="badge">
                      {listing.salesCount} sale{listing.salesCount === 1 ? "" : "s"}
                    </span>
                    {listing.revenue !== null ? (
                      <span className="badge">
                        {listing.revenue} {listing.currency.toUpperCase()}
                      </span>
                    ) : null}
                  </div>
                  <div className="mt-auto flex flex-wrap gap-2">
                    <Link
                      href={`/ebooks/${listing.projectId}`}
                      className="btn-secondary w-fit"
                    >
                      Open studio
                    </Link>
                    {listing.storeUrl ? (
                      <a
                        href={listing.storeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn-secondary w-fit"
                      >
                        Store
                      </a>
                    ) : null}
                    {listing.checkoutUrl ? (
                      <a
                        href={listing.checkoutUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn-primary w-fit"
                      >
                        Checkout
                      </a>
                    ) : null}
                  </div>
                </article>
              ))}
            </div>
          </>
        )}
      </section>

      <section className="mt-10">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-serif text-xl">Side hustles</h2>
          <Link
            href="/side-hustles"
            className="inline-flex min-h-11 items-center text-xs font-semibold text-accent hover:underline"
          >
            All studios
          </Link>
        </div>
        <p className="mt-1 text-sm text-muted">
          Three $0-friendly studios that deliver a finished asset, a personal pitch, and a Whop
          package. {sideHustles.length} saved.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          {[
            {
              href: "/side-hustles/airbnb",
              kicker: "Photo pack",
              title: "Airbnb photos",
              body: "Real pixel analysis with a structure-preserving before/after pack.",
            },
            {
              href: "/side-hustles/ads",
              kicker: "Static ad",
              title: "Local ad remakes",
              body: "One offer, sharp copy, square and story frames with vector type.",
            },
            {
              href: "/side-hustles/shorts",
              kicker: "Faceless Short",
              title: "Shorts builder",
              body: "Timestamped script, six scenes, .srt captions, and a vertical preview.",
            },
          ].map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="card flex flex-col gap-2 p-4 transition-colors hover:border-accent"
            >
              <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-accent">
                {item.kicker}
              </span>
              <h3 className="font-serif text-base">{item.title}</h3>
              <p className="text-xs leading-5 text-muted">{item.body}</p>
              <span className="mt-auto inline-flex min-h-11 items-center text-xs font-semibold text-accent">
                Open studio →
              </span>
            </Link>
          ))}
        </div>
      </section>
    </AppShell>
  );
}
