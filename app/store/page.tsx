import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { requireViewer } from "@/lib/auth";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function StorePage() {
  const viewer = await requireViewer();
  const store = getStore();
  const listings = await store.listWhopListings(viewer.userId);

  const live = listings.filter((listing) => listing.mode === "live");
  const sales = listings.reduce((sum, listing) => sum + listing.salesCount, 0);
  const revenueValues = listings
    .map((listing) => listing.revenue)
    .filter((value): value is number => typeof value === "number");
  const revenue = revenueValues.length ? revenueValues.reduce((sum, value) => sum + value, 0) : null;

  return (
    <AppShell viewer={viewer} storeMode={store.mode}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="label">Store</p>
          <h1 className="mt-2 font-serif text-3xl leading-tight">Whop listings.</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">
            Every ebook listing and side-hustle package is staged locally first. Live totals come
            only from real Whop responses — no projections.
          </p>
        </div>
        <Link href="/settings" className="btn-secondary w-full sm:w-auto">
          Whop key
        </Link>
      </div>

      <section className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-4">
        {[
          ["Listings", String(listings.length)],
          ["Live", String(live.length)],
          ["Sales", String(sales)],
          ["Revenue", revenue === null ? "—" : `$${revenue.toLocaleString("en-US")}`],
        ].map(([label, value]) => (
          <div key={label} className="card px-3 py-3 sm:px-5 sm:py-4">
            <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">{label}</p>
            <p className="mt-1 font-serif text-2xl sm:text-3xl">{value}</p>
          </div>
        ))}
      </section>

      {listings.length === 0 ? (
        <div className="card mt-5 p-6">
          <p className="font-serif text-lg">No listings yet.</p>
          <p className="mt-1 max-w-xl text-sm leading-6 text-muted">
            Finish an ebook or a side-hustle package and use its Whop push card. Staged previews work
            without a key; add one in Settings to publish for real.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link href="/ebooks" className="btn-secondary">
              Open ebooks
            </Link>
            <Link href="/side-hustles" className="btn-primary">
              Open side hustles
            </Link>
          </div>
        </div>
      ) : (
        <div className="mt-5 grid gap-3 lg:grid-cols-2">
          {listings.map((listing) => (
            <article key={listing.id} className="card flex flex-col gap-2 p-4 sm:p-5">
              <div className="flex items-start justify-between gap-3">
                <h2 className="min-w-0 break-words font-serif text-lg leading-snug">
                  {listing.title}
                </h2>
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
              {listing.note ? <p className="text-[11px] leading-5 text-muted">{listing.note}</p> : null}
              <div className="mt-auto flex flex-wrap gap-2">
                <Link href={`/ebooks/${listing.projectId}`} className="btn-secondary">
                  Open project
                </Link>
                {listing.storeUrl ? (
                  <a
                    href={listing.storeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-secondary"
                  >
                    Store ↗
                  </a>
                ) : null}
                {listing.checkoutUrl ? (
                  <a
                    href={listing.checkoutUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-primary"
                  >
                    Checkout ↗
                  </a>
                ) : null}
              </div>
            </article>
          ))}
        </div>
      )}

      <p className="mt-5 text-[11px] leading-5 text-muted">
        Side-hustle packages pushed to Whop keep their product and checkout links inside the package
        itself, so this list stays dedicated to ebook listings.
      </p>
    </AppShell>
  );
}
