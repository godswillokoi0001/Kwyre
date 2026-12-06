import { apiViewer, okResponse, apiStore } from "@/lib/api";
import { resolveCredential } from "@/lib/settings";
import type { WhopOverview } from "@/lib/types";
import { fetchWhopSales } from "@/lib/whop/listing";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 20;

export async function GET() {
  const auth = await apiViewer();
  if ("response" in auth) return auth.response;

  const storeLookup = apiStore();

  if ("response" in storeLookup) return storeLookup.response;

  const store = storeLookup.store;
  const listings = await store.listWhopListings(auth.viewer.userId);
  const credential = await resolveCredential(auth.viewer.userId, "whop");

  const storedSales = listings.reduce((sum, listing) => sum + listing.salesCount, 0);
  const storedRevenueValues = listings
    .map((listing) => listing.revenue)
    .filter((value): value is number => typeof value === "number");
  const storedRevenue = storedRevenueValues.length
    ? Math.round(storedRevenueValues.reduce((sum, value) => sum + value, 0) * 100) / 100
    : null;

  // Saved listings never stand in for real payment data. Without a key the
  // overview reports zero sales and a null revenue instead of guessed numbers.
  let sales = credential ? storedSales : 0;
  let revenue = credential ? storedRevenue : null;
  let currency = listings[0]?.currency ?? "usd";
  let warning: string | null = credential
    ? null
    : listings.length > 0
      ? "Preview listings are saved. Connect a Whop API key in Settings to read real sales and revenue."
      : null;

  if (credential) {
    const live = await fetchWhopSales({ apiKey: credential.apiKey, timeoutMs: 8_000 });
    if (live.ok) {
      if (live.sales !== null) sales = live.sales;
      if (live.revenue !== null) revenue = live.revenue;
      if (live.currency) currency = live.currency;
      warning = live.error;
    } else {
      warning = live.error;
    }
  }

  const overview: WhopOverview = {
    connected: Boolean(credential),
    mode: listings.some((listing) => listing.mode === "live") ? "live" : "preview",
    listings,
    totals: {
      listings: listings.length,
      live: listings.filter((listing) => listing.mode === "live").length,
      sales,
      revenue,
      currency,
    },
    warning,
  };

  return okResponse({ overview });
}
