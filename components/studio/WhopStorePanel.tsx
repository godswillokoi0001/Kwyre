"use client";

import { useState, type Dispatch, type SetStateAction } from "react";
import Link from "next/link";
import type { EbookProject, WhopListing } from "@/lib/types";
import { cn } from "@/lib/cn";
import { apiJson, PanelHeading } from "./shared";

interface Props {
  project: EbookProject;
  initialListing: WhopListing | null;
  whopConfigured: boolean;
  onListing: Dispatch<SetStateAction<WhopListing | null>>;
  onError: (message: string | null) => void;
  onNotice: (message: string | null) => void;
}

const STATUS_LABEL: Record<WhopListing["status"], string> = {
  preview: "Staged locally",
  published: "Published to Whop",
  needs_attention: "Needs attention",
};

export function WhopStorePanel({
  project,
  initialListing,
  whopConfigured,
  onListing,
  onError,
  onNotice,
}: Props) {
  const [listing, setListing] = useState(initialListing);
  const [title, setTitle] = useState(
    initialListing?.title ?? project.outline?.title ?? project.selectedTopic ?? "",
  );
  const [price, setPrice] = useState(String(initialListing?.price ?? 19));
  const [description, setDescription] = useState(initialListing?.description ?? "");
  const [accessNote, setAccessNote] = useState(
    initialListing?.accessNote ||
      "Instant digital download (PDF) plus the printable tracker and checklists.",
  );
  const [busy, setBusy] = useState<"preview" | "live" | null>(null);

  async function publish(mode: "preview" | "live") {
    const numericPrice = Number(price);
    if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
      onError("Enter a price above 0 before staging the listing.");
      return;
    }
    if (!title.trim()) {
      onError("Add a listing title first.");
      return;
    }
    setBusy(mode);
    onError(null);
    onNotice(null);
    try {
      const data = await apiJson<{
        listing: WhopListing;
        staged: boolean;
        published: boolean;
        reason?: string;
        warning?: string | null;
      }>(`/api/ebooks/${project.id}/whop/publish`, {
        method: "POST",
        body: JSON.stringify({
          title: title.trim(),
          price: numericPrice,
          currency: "usd",
          description: description.trim(),
          accessNote: accessNote.trim(),
          mode,
        }),
      });
      setListing(data.listing);
      onListing(data.listing);
      if (data.published) {
        onNotice("Published to Whop. Confirm the price on the variant in your Whop dashboard.");
      } else if (data.reason === "missing_key") {
        onNotice(
          "Staged locally in preview mode. Add a Whop API key in Settings → Whop Store to sync live.",
        );
      } else if (data.reason === "whop_error") {
        onNotice(
          `${data.warning ?? "Whop did not accept the listing."} It is saved as a staged preview.`,
        );
      } else {
        onNotice("Staged locally. Nothing was sent to Whop.");
      }
    } catch (error) {
      onError(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(null);
    }
  }

  return (
    <section>
      <PanelHeading
        eyebrow="Step 6 · Whop Store"
        title="Stage the listing now, publish when the key is ready."
        description="A staged preview always saves locally, so the store step never dead-ends. With a Whop API key saved, the same button creates or updates the real product and reads real sales — no invented links or revenue."
      />

      <div
        className={cn(
          "mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border px-3 py-2.5",
          whopConfigured
            ? "border-[#BFDCCF] bg-accentSoft"
            : "border-[#E6D9BF] bg-[#FBF6EC]",
        )}
      >
        <span
          className={cn(
            "text-[11px] font-semibold uppercase tracking-[0.12em]",
            whopConfigured ? "text-accent" : "text-[#7A5A25]",
          )}
        >
          {whopConfigured ? "Whop key connected" : "Preview mode"}
        </span>
        <span className={cn("text-xs leading-5", whopConfigured ? "text-accent" : "text-[#7A5A25]")}>
          {whopConfigured
            ? "Publish creates or updates the product on Whop and syncs real sales totals."
            : "No Whop key saved yet. Listings save locally as staged previews; add a key in Settings to sync live."}
        </span>
        {!whopConfigured ? (
          <Link
            href="/settings"
            className="inline-flex min-h-11 items-center text-xs font-semibold text-[#7A5A25] underline decoration-[#C9A96E] underline-offset-2"
          >
            Add Whop key
          </Link>
        ) : null}
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <div className="card min-w-0 p-4 sm:p-5">
          <h3 className="font-serif text-lg">Listing</h3>
          <p className="mt-1 text-xs leading-5 text-muted">
            Title, access note, and short description are yours to edit. Price is never guessed from
            research.
          </p>

          <label className="mt-3 block text-xs font-medium text-muted">
            Title
            <input
              className="input mt-1"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="The Rate Card"
              maxLength={80}
            />
          </label>

          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            <label className="block text-xs font-medium text-muted">
              Price (USD)
              <input
                className="input mt-1"
                inputMode="decimal"
                value={price}
                onChange={(event) => setPrice(event.target.value)}
                placeholder="19"
              />
            </label>
            <label className="block text-xs font-medium text-muted">
              Billing
              <input className="input mt-1" value="One-time payment" readOnly aria-readonly="true" />
            </label>
          </div>

          <label className="mt-2 block text-xs font-medium text-muted">
            Billing / access note
            <textarea
              className="input mt-1 min-h-[76px] py-2 leading-6"
              value={accessNote}
              onChange={(event) => setAccessNote(event.target.value)}
              placeholder="Instant PDF download, lifetime updates, printable tracker included."
              maxLength={240}
            />
          </label>

          <label className="mt-2 block text-xs font-medium text-muted">
            Short description
            <textarea
              className="input mt-1 min-h-[110px] py-2 leading-6"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Leave blank to build the description from the outline and promise."
            />
          </label>

          <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            <button
              type="button"
              className="btn-secondary w-full sm:w-auto"
              onClick={() => void publish("preview")}
              disabled={busy !== null}
            >
              {busy === "preview" ? "Staging…" : "Save staged preview"}
            </button>
            <button
              type="button"
              className="btn-primary w-full sm:w-auto"
              onClick={() => void publish("live")}
              disabled={busy !== null}
            >
              {busy === "live"
                ? whopConfigured
                  ? "Syncing…"
                  : "Staging…"
                : listing?.mode === "live"
                  ? "Sync to Whop"
                  : "Publish / Sync to Whop"}
            </button>
          </div>
        </div>

        <div className="card min-w-0 p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <h3 className="font-serif text-lg">Listing status</h3>
            {listing ? (
              <span
                className={cn(
                  "rounded-full border px-2.5 py-1 text-[11px] font-semibold",
                  listing.status === "published"
                    ? "border-[#BFDCCF] bg-accentSoft text-accent"
                    : listing.status === "needs_attention"
                      ? "border-[#E6C9C4] bg-[#FBF0EE] text-[#8C3A2B]"
                      : "border-line bg-[#F6F4F0] text-muted",
                )}
              >
                {STATUS_LABEL[listing.status]}
              </span>
            ) : null}
          </div>

          {!listing ? (
            <p className="mt-2 text-sm leading-6 text-muted">
              Nothing staged yet. Stage a preview to save the listing locally, or publish once a
              Whop key is configured.
            </p>
          ) : (
            <div className="mt-2 min-w-0 space-y-3">
              <div className="min-w-0">
                <p className="break-words text-sm font-semibold">{listing.title}</p>
                <p className="mt-1 whitespace-pre-wrap break-words text-xs leading-5 text-muted">
                  {listing.description}
                </p>
                {listing.accessNote ? (
                  <p className="mt-2 rounded-md bg-[#F7F5F1] px-2.5 py-1.5 text-xs leading-5 text-ink">
                    <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
                      Access ·{" "}
                    </span>
                    {listing.accessNote}
                  </p>
                ) : null}
              </div>

              <div className="flex flex-wrap gap-2 text-[11px] text-muted">
                <span className="badge">
                  {listing.price} {listing.currency.toUpperCase()}
                </span>
                <span className="badge">{listing.mode === "live" ? "Live" : "Preview"}</span>
                <span className="badge">
                  {listing.salesCount} sale{listing.salesCount === 1 ? "" : "s"}
                </span>
                {listing.revenue !== null ? (
                  <span className="badge">
                    {listing.revenue} {listing.currency.toUpperCase()} revenue
                  </span>
                ) : null}
              </div>

              <div className="flex flex-wrap gap-2">
                {listing.checkoutUrl ? (
                  <a
                    href={listing.checkoutUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-primary w-full sm:w-auto"
                  >
                    Open checkout
                  </a>
                ) : null}
                {listing.storeUrl ? (
                  <a
                    href={listing.storeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-secondary w-full sm:w-auto"
                  >
                    Open store
                  </a>
                ) : null}
                {listing.whopProductId ? (
                  <span className="badge max-w-full break-all font-mono">{listing.whopProductId}</span>
                ) : null}
              </div>

              {listing.note ? (
                <p className="rounded-lg border border-line bg-[#F7F5F1] px-3 py-2 text-xs leading-5 text-muted">
                  {listing.note}
                </p>
              ) : null}

              {listing.mode === "preview" ? (
                <p className="text-xs leading-5 text-muted">
                  Preview mode keeps this listing on your workspace only. Add the key in{" "}
                  <Link
                    href="/settings"
                    className="inline-flex min-h-11 items-center font-semibold text-accent hover:underline"
                  >
                    Settings
                  </Link>{" "}
                  to sync it live.
                </p>
              ) : null}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
