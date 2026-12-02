import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { DashboardEbooksWorkspace } from "@/components/DashboardEbooksWorkspace";
import { requireViewer } from "@/lib/auth";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const viewer = await requireViewer();
  const store = getStore();
  const [projects, listings, sideHustles] = await Promise.all([
    store.listProjects(viewer.userId),
    store.listWhopListings(viewer.userId),
    store.listSideHustles(viewer.userId),
  ]);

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

      <DashboardEbooksWorkspace
        initialProjects={projects}
        initialListings={listings}
        storeMode={store.mode}
      />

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
