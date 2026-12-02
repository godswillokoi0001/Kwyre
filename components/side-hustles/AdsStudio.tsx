"use client";

import { useState } from "react";
import Link from "next/link";
import type { SideHustleProject } from "@/lib/types";
import { cn } from "@/lib/cn";
import {
  DownloadPackButton,
  json,
  OutreachCard,
  svgSrc,
  WhopPushCard,
} from "./shared";

interface AdCreative {
  business: string;
  niche: string;
  offer: string;
  headline: string;
  subheadline: string;
  badge: string;
  cta: string;
  caption: string;
}

interface StoredFrame {
  svg?: string;
  width?: number;
  height?: number;
}

export function AdsStudio({ initialProject }: { initialProject: SideHustleProject | null }) {
  const initialInput = (initialProject?.input ?? {}) as Record<string, unknown>;
  const [project, setProject] = useState(initialProject);
  const [business, setBusiness] = useState(
    typeof initialInput.business === "string" ? initialInput.business : "",
  );
  const [niche, setNiche] = useState(typeof initialInput.niche === "string" ? initialInput.niche : "");
  const [offer, setOffer] = useState(typeof initialInput.offer === "string" ? initialInput.offer : "");
  const [weakAd, setWeakAd] = useState(
    typeof initialInput.weakAd === "string" ? initialInput.weakAd : "",
  );
  const [format, setFormat] = useState<"square" | "story">("square");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const output = (project?.output ?? {}) as {
    creative?: AdCreative;
    frames?: { square?: StoredFrame; story?: StoredFrame };
    before?: string;
    note?: string;
    source?: string;
  };
  const creative = output.creative;
  const frame = output.frames?.[format];

  async function remake() {
    if (!business.trim() && !niche.trim()) {
      setError("Add the business name or the local service niche.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const data = await json<{ project: SideHustleProject }>("/api/side-hustles/ads/remake", {
        method: "POST",
        body: JSON.stringify({
          business,
          niche,
          offer,
          weakAd,
          projectId: project?.id ?? null,
        }),
      });
      setProject(data.project);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  function reset() {
    setProject(null);
    setBusiness("");
    setNiche("");
    setOffer("");
    setWeakAd("");
    setError(null);
  }

  return (
    <div className="pb-4">
      <Link
        href="/side-hustles"
        className="inline-flex min-h-11 items-center text-xs font-semibold text-muted hover:text-ink"
      >
        ← Side hustles
      </Link>

      <div className="mt-4">
        <p className="label">Local ad remaker</p>
        <h1 className="mt-2 font-serif text-3xl leading-tight">One offer. One sharp static ad.</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">
          A direct-response rewrite plus clean 1080×1080 and 1080×1920 frames. Typography is real
          vector text; the artwork never contains generated letters or invented claims.
        </p>
      </div>

      {error ? (
        <div className="mt-4 flex items-start justify-between gap-3 rounded-lg border border-[#E6C9C4] bg-[#FBF0EE] px-3 py-2.5 text-sm text-[#8C3A2B]">
          <span className="min-w-0 break-words">{error}</span>
          <button type="button" className="shrink-0 text-xs font-semibold" onClick={() => setError(null)}>
            Dismiss
          </button>
        </div>
      ) : null}

      <section className="card mt-4 p-4 sm:p-5">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-xs font-medium text-muted">
            Business name
            <input
              className="input mt-1"
              value={business}
              onChange={(event) => setBusiness(event.target.value.slice(0, 80))}
              placeholder="Northline Roofing"
            />
          </label>
          <label className="block text-xs font-medium text-muted">
            Local service niche
            <input
              className="input mt-1"
              value={niche}
              onChange={(event) => setNiche(event.target.value.slice(0, 80))}
              placeholder="roofing"
            />
          </label>
          <label className="block text-xs font-medium text-muted">
            Real offer
            <input
              className="input mt-1"
              value={offer}
              onChange={(event) => setOffer(event.target.value.slice(0, 60))}
              placeholder="Free roof inspection"
            />
          </label>
          <label className="block text-xs font-medium text-muted">
            Existing weak ad (optional)
            <textarea
              className="input mt-1 min-h-24 py-2"
              value={weakAd}
              onChange={(event) => setWeakAd(event.target.value.slice(0, 500))}
              placeholder="Paste the current ad so the before/after is honest."
            />
          </label>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" className="btn-primary w-full sm:w-auto" onClick={() => void remake()} disabled={busy}>
            {busy ? "Remaking…" : project ? "Remake this ad" : "Remake the ad"}
          </button>
          {project ? (
            <button type="button" className="btn-secondary w-full sm:w-auto" onClick={reset}>
              Start another ad
            </button>
          ) : null}
        </div>
        <p className="mt-2 text-[11px] leading-5 text-muted">
          Works without an AI key: a structured ad is built from your real inputs. With a key, the
          copy is rewritten and sanitized. FLUX backgrounds are optional.
        </p>
      </section>

      {project && creative && frame ? (
        <>
          <section className="mt-6">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <h2 className="font-serif text-xl">Before / after</h2>
                <p className="mt-1 text-xs text-muted">
                  {output.source === "ai" ? "AI copy, sanitized" : "Built from your inputs at $0"} ·{" "}
                  {output.note}
                </p>
              </div>
              <DownloadPackButton projectId={project.id} />
            </div>

            <div className="mt-3 grid gap-4 lg:grid-cols-2">
              <article className="card p-3">
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">
                  Before · weak ad
                </p>
                <div className="mt-2 flex min-h-64 flex-col justify-center rounded-lg border border-dashed border-line bg-[#F2EFE9] p-4">
                  {output.before ? (
                    <p className="whitespace-pre-wrap break-words text-sm leading-6 text-muted">
                      {output.before}
                    </p>
                  ) : (
                    <p className="text-sm leading-6 text-muted">
                      No weak ad was pasted. Add one above to make this comparison exact — the
                      remake itself is still complete.
                    </p>
                  )}
                  <div className="mt-4 rounded-md bg-[#E5E2DC] px-3 py-2 text-[10px] font-semibold text-[#6B6862]">
                    Unclear offer · no single CTA
                  </div>
                </div>
              </article>

              <article className="card p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-accent">
                    After · remade
                  </p>
                  <div className="flex gap-1 rounded-lg border border-line bg-[#F4F1EC] p-1">
                    {(["square", "story"] as const).map((item) => (
                      <button
                        key={item}
                        type="button"
                        onClick={() => setFormat(item)}
                        aria-pressed={format === item}
                        className={cn(
                          "min-h-11 min-w-11 rounded-md px-2.5 text-[10px] font-semibold",
                          format === item ? "bg-paper text-ink shadow-card" : "text-muted",
                        )}
                      >
                        {item === "square" ? "1:1" : "9:16"}
                      </button>
                    ))}
                  </div>
                </div>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={svgSrc(frame.svg)}
                  alt={`${creative.business} remade ${format} ad`}
                  className={cn(
                    "mt-2 w-full rounded-lg border border-line object-contain",
                    format === "story" ? "max-h-[520px]" : "",
                  )}
                />
                <div className="mt-2 flex flex-wrap gap-2">
                  <a
                    href={`/api/side-hustles/${project.id}/frame?format=${format}`}
                    className="btn-secondary w-full sm:w-auto"
                  >
                    Download {format} image
                  </a>
                </div>
              </article>
            </div>

            <div className="card mt-4 p-4">
              <h2 className="font-serif text-lg">Ad copy</h2>
              <dl className="mt-2 grid gap-2 text-xs sm:grid-cols-2">
                {[
                  ["Headline", creative.headline],
                  ["Subheadline", creative.subheadline],
                  ["Offer badge", creative.badge],
                  ["CTA", creative.cta],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-lg border border-line bg-[#F8F6F2] p-2.5">
                    <dt className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
                      {label}
                    </dt>
                    <dd className="mt-0.5 break-words text-sm">{value}</dd>
                  </div>
                ))}
              </dl>
              <div className="mt-2 rounded-lg border border-line bg-[#F8F6F2] p-3">
                <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
                  Primary caption
                </p>
                <p className="mt-1 whitespace-pre-wrap break-words text-xs leading-6">
                  {creative.caption}
                </p>
              </div>
            </div>
          </section>

          <div className="mt-4 grid gap-4">
            <OutreachCard
              outreach={project.outreachCopy}
              note="Replace the greeting with the owner's name and confirm the offer before sending."
            />
            <WhopPushCard project={project} defaultPrice={99} onProject={setProject} />
          </div>
        </>
      ) : null}
    </div>
  );
}
