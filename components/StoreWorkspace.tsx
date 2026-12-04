"use client";

import Link from "next/link";
import { useMemo } from "react";
import type { WhopListing } from "@/lib/types";
import { cn } from "@/lib/cn";
import { notifyToast } from "@/lib/ui/toast";
import { usePersistedViewState } from "@/lib/ui/usePersistedViewState";
import { HorizontalChipTabs } from "@/components/ui/HorizontalChipTabs";
import { PageHeader } from "@/components/ui/PageHeader";
import { ResponsiveDataList } from "@/components/ui/ResponsiveDataList";

type FilterId = "all" | "published" | "staged" | "needs_attention";

function statusLabel(listing: WhopListing): string {
  if (listing.status === "published") return "Published";
  if (listing.status === "needs_attention") return "Needs attention";
  return "Staged preview";
}

function statusClass(listing: WhopListing): string {
  if (listing.status === "published") return "badge-accent";
  if (listing.status === "needs_attention") {
    return "inline-flex items-center gap-1 rounded-full border border-[#E6C9C4] bg-[#FBF0EE] px-2.5 py-1 text-[11px] font-semibold text-[#8C3A2B]";
  }
  return "badge";
}

function copyLink(value: string, label: string) {
  void navigator.clipboard
    ?.writeText(value)
    .then(() => notifyToast(`${label} copied.`))
    .catch(() => notifyToast(`Could not copy the ${label.toLowerCase()}.`, "error"));
}

function ListingActions({ listing }: { listing: WhopListing }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Link href={`/ebooks/${listing.projectId}`} className="btn-secondary btn-sm min-h-11">
        Open Project
      </Link>
      {listing.storeUrl ? (
        <a
          href={listing.storeUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="btn-secondary btn-sm min-h-11"
        >
          Store ↗
        </a>
      ) : null}
      {listing.checkoutUrl ? (
        <a
          href={listing.checkoutUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="btn-primary btn-sm min-h-11"
        >
          Checkout ↗
        </a>
      ) : null}
      {listing.storeUrl ? (
        <button
          type="button"
          className="text-[11px] font-semibold text-accent underline decoration-accent/40"
          onClick={() => copyLink(listing.storeUrl!, "Store link")}
        >
          Copy store link
        </button>
      ) : null}
    </div>
  );
}

export function StoreWorkspace({ initialListings }: { initialListings: WhopListing[] }) {
  const [view, setView] = usePersistedViewState("kwyre:store:view", {
    filter: "all" as FilterId,
    query: "",
  });

  const live = initialListings.filter((listing) => listing.mode === "live");
  const sales = initialListings.reduce((sum, listing) => sum + listing.salesCount, 0);
  const revenueValues = initialListings
    .map((listing) => listing.revenue)
    .filter((value): value is number => typeof value === "number");
  const revenue = revenueValues.length
    ? revenueValues.reduce((sum, value) => sum + value, 0)
    : null;

  const counts = useMemo(
    () => ({
      all: initialListings.length,
      published: initialListings.filter((listing) => listing.status === "published").length,
      staged: initialListings.filter(
        (listing) => listing.status !== "published" && listing.status !== "needs_attention",
      ).length,
      needs_attention: initialListings.filter(
        (listing) => listing.status === "needs_attention",
      ).length,
    }),
    [initialListings],
  );

  const visible = useMemo(() => {
    const query = view.query.trim().toLowerCase();
    return initialListings.filter((listing) => {
      if (view.filter === "published" && listing.status !== "published") return false;
      if (
        view.filter === "staged" &&
        (listing.status === "published" || listing.status === "needs_attention")
      ) {
        return false;
      }
      if (view.filter === "needs_attention" && listing.status !== "needs_attention") return false;
      if (!query) return true;
      return `${listing.title} ${listing.note ?? ""}`.toLowerCase().includes(query);
    });
  }, [initialListings, view]);

  return (
    <>
      <PageHeader
        title="Whop store."
        subtitle="Every ebook listing and side-hustle package is staged locally first. Live totals come only from real Whop responses — no projections."
        primary={
          <Link href="/ebooks" className="btn-primary w-full sm:w-auto">
            Open Ebooks
          </Link>
        }
        secondary={
          <Link href="/settings" className="btn-secondary w-full sm:w-auto">
            Whop Key
          </Link>
        }
      />

      <section className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          ["Total listings", String(initialListings.length)],
          ["Published live", String(live.length)],
          ["Verified sales", String(sales)],
          ["Revenue", revenue === null ? "—" : `$${revenue.toLocaleString("en-US")}`],
        ].map(([label, value]) => (
          <div key={label} className="card px-4 py-3.5 sm:px-5 sm:py-4">
            <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
              {label}
            </p>
            <p className="mt-1 font-serif text-2xl tabular-nums text-ink sm:text-3xl">{value}</p>
          </div>
        ))}
      </section>

      <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:items-center">
        <div className="min-w-0 flex-1">
          <label htmlFor="store-search" className="sr-only">
            Search listings
          </label>
          <input
            id="store-search"
            className="input h-11 w-full"
            value={view.query}
            onChange={(event) =>
              setView((previous) => ({ ...previous, query: event.target.value }))
            }
            placeholder="Search listings"
          />
        </div>
      </div>

      <HorizontalChipTabs
        className="mt-3"
        value={view.filter}
        onChange={(filter) => setView((previous) => ({ ...previous, filter }))}
        tabs={[
          { id: "all", label: "All", count: counts.all },
          { id: "published", label: "Published", count: counts.published },
          { id: "staged", label: "Staged", count: counts.staged },
          { id: "needs_attention", label: "Needs attention", count: counts.needs_attention },
        ]}
      />

      {initialListings.length === 0 ? (
        <div className="card mt-4 p-6">
          <p className="font-serif text-lg">No listings yet.</p>
          <p className="mt-1 max-w-xl text-sm leading-6 text-muted">
            Finish an ebook or a side-hustle package and use its Whop push card. Staged previews
            work without a key; add one in Settings to publish for real.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link href="/ebooks" className="btn-secondary w-full sm:w-auto">
              Open ebooks
            </Link>
            <Link href="/side-hustles" className="btn-primary w-full sm:w-auto">
              Open side hustles
            </Link>
          </div>
        </div>
      ) : visible.length === 0 ? (
        <div className="card mt-4 p-6">
          <p className="font-serif text-lg">No listings in this view.</p>
          <p className="mt-1 max-w-xl text-sm leading-6 text-muted">
            Clear the search or switch the filter to see the rest of your store.
          </p>
        </div>
      ) : (
        <ResponsiveDataList
          className="mt-4"
          desktop={
            <div className="overflow-hidden rounded-card border border-line bg-paper">
              <table className="w-full table-fixed text-left text-sm">
                <thead className="bg-[#F7F5F1] text-[10px] uppercase tracking-[0.1em] text-muted">
                  <tr>
                    <th className="w-[38%] px-4 py-2.5 font-semibold">Listing</th>
                    <th className="w-[14%] px-4 py-2.5 font-semibold">Price</th>
                    <th className="w-[14%] px-4 py-2.5 font-semibold">Sales</th>
                    <th className="w-[16%] px-4 py-2.5 font-semibold">Status</th>
                    <th className="w-[18%] px-4 py-2.5 font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((listing) => (
                    <tr key={listing.id} className="border-t border-line align-top">
                      <td className="px-4 py-3">
                        <span className="block truncate font-medium text-ink">
                          {listing.title}
                        </span>
                        <span className="mt-0.5 block truncate text-[11px] text-muted">
                          {listing.note || "Ebook listing"}
                        </span>
                      </td>
                      <td className="px-4 py-3 tabular-nums">
                        {listing.price} {listing.currency.toUpperCase()}
                      </td>
                      <td className="px-4 py-3 tabular-nums">{listing.salesCount}</td>
                      <td className="px-4 py-3">
                        <span className={cn(statusClass(listing), "whitespace-nowrap")}>
                          {statusLabel(listing)}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <ListingActions listing={listing} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          }
          mobile={
            <div className="divide-y divide-[#ECEAE4] overflow-hidden rounded-2xl border border-line bg-white">
              {visible.map((listing) => (
                <article key={listing.id} className="min-w-0 max-w-full overflow-hidden p-4">
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="min-w-0 flex-1 line-clamp-2 break-words font-serif text-base leading-snug">
                      {listing.title}
                    </h2>
                    <span className={cn(statusClass(listing), "shrink-0 whitespace-nowrap")}>
                      {statusLabel(listing)}
                    </span>
                  </div>
                  <p className="mt-2 flex flex-wrap gap-1.5 text-[11px] text-muted">
                    <span className="badge tabular-nums">
                      {listing.price} {listing.currency.toUpperCase()}
                    </span>
                    <span className="badge tabular-nums">
                      {listing.salesCount} sale{listing.salesCount === 1 ? "" : "s"}
                    </span>
                  </p>
                  <div className="mt-3">
                    <ListingActions listing={listing} />
                  </div>
                </article>
              ))}
            </div>
          }
        />
      )}

      <p className="mt-4 text-[11px] leading-5 text-muted">
        Side-hustle packages pushed to Whop keep their product and checkout links inside the package
        itself, so this list stays dedicated to ebook listings.
      </p>
    </>
  );
}
