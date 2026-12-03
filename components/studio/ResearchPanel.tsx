"use client";

import { useEffect, useRef, useState } from "react";
import type { EbookProject, ResearchIdea, ResearchPayload } from "@/lib/types";
import { BLUE_OCEAN_MIN_SCORE } from "@/lib/search/trendPipeline";
import { cn } from "@/lib/cn";
import { LiveActionLoader } from "@/components/LiveActionLoader";
import type { ProgressStage } from "@/lib/ui/useDynamicProgress";
import { apiJson, PanelHeading, ScoreBar } from "./shared";

const RESEARCH_STAGES: ProgressStage[] = [
  {
    key: "scan",
    label: "Scanning recent buyer pain…",
    detail: "Checking dated Reddit, Google News, Hacker News, and recency-aware web results.",
    expectedSeconds: 18,
  },
  {
    key: "audit",
    label: "Auditing each candidate separately…",
    detail: "Running distinct Etsy, Gumroad, Amazon, and Whop searches for every pain cluster.",
    expectedSeconds: 24,
  },
  {
    key: "synthesize",
    label: "Synthesizing distinct, evidence-bound angles…",
    detail: "Validating quotes, links, positioning, and provider output before showing results.",
    expectedSeconds: 14,
  },
];

function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}

function ResearchProofDetails({ idea }: { idea: ResearchIdea }) {
  return (
    <div className="mt-4 space-y-4 border-t border-line pt-4">
      {idea.real_buyer_quotes.length > 0 ? (
        <div className="space-y-2">
          <p className="label">Real quotes from live results</p>
          {idea.real_buyer_quotes.map((quote, index) => (
            <blockquote key={index} className="border-l-2 border-line pl-3 text-sm leading-6 text-ink">
              “{quote.quote}”
              <a
                href={quote.source_url}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-1 block text-[11px] font-semibold text-accent underline decoration-accent/40"
              >
                {quote.platform || "Source"} ↗
              </a>
            </blockquote>
          ))}
        </div>
      ) : null}

      {idea.existing_paid_products.length > 0 ? (
        <div>
          <p className="label">Buyers already pay for</p>
          <ul className="mt-1.5 space-y-1.5">
            {idea.existing_paid_products.map((product, index) => (
              <li key={index} className="text-sm leading-5">
                <a
                  href={product.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-accent underline decoration-accent/40"
                >
                  {product.title}
                </a>
                <span className="text-xs text-muted">
                  {" "}· {product.platform} · {product.price_hint}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {idea.verified_sources.length > 0 ? (
        <div>
          <p className="label">Verified sources ({idea.verified_sources.length})</p>
          <ul className="mt-1.5 space-y-1.5">
            {idea.verified_sources.map((source, index) => (
              <li key={index} className="text-sm leading-5">
                <a
                  href={source.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-accent underline decoration-accent/40"
                >
                  {source.title}
                </a>
                {source.summary ? (
                  <span className="block text-xs leading-5 text-muted">{source.summary}</span>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

interface Props {
  project: EbookProject;
  onProject: (project: EbookProject) => void;
  onError: (message: string | null) => void;
  onNotice: (message: string | null) => void;
  onDone: () => void;
}

export function ResearchPanel({ project, onProject, onError, onNotice, onDone }: Props) {
  const [seed, setSeed] = useState(project.nicheQuery ?? "");
  const [busy, setBusy] = useState<"niche" | "discover" | "autopick" | "select" | null>(null);
  const [researchStage, setResearchStage] = useState(0);
  const [pivotSuggestions, setPivotSuggestions] = useState<string[]>([]);
  const [bestBelowGate, setBestBelowGate] = useState<ResearchIdea | null>(null);
  const [showBestDetails, setShowBestDetails] = useState(false);
  const [showRunnerUps, setShowRunnerUps] = useState(false);
  const [expandedRunnerUpIds, setExpandedRunnerUpIds] = useState<Record<string, boolean>>({});
  const [showMetaNotes, setShowMetaNotes] = useState(false);
  const controllerRef = useRef<AbortController | null>(null);
  const sortedIdeas = [...(project.research?.ideas ?? [])].sort(
    (a, b) => (b.blue_ocean_score ?? 0) - (a.blue_ocean_score ?? 0) || b.demand_score - a.demand_score,
  );
  const bestPick = sortedIdeas[0] ?? null;
  const runnerUps = sortedIdeas.slice(1);
  const meta = project.research?.meta;

  useEffect(() => {
    setSeed(project.nicheQuery ?? "");
    setPivotSuggestions([]);
    setBestBelowGate(null);
    setShowBestDetails(false);
    setShowRunnerUps(false);
    setExpandedRunnerUpIds({});
    setShowMetaNotes(false);
  }, [project.id, project.nicheQuery]);

  useEffect(() => {
    setShowBestDetails(false);
  }, [bestPick?.id]);

  async function runResearch(discover: boolean) {
    const controller = new AbortController();
    controllerRef.current = controller;
    setBusy(discover ? "discover" : "niche");
    setResearchStage(0);
    onError(null);
    onNotice(null);
    try {
      const requestBody = JSON.stringify({
        seed: discover ? "" : seed.trim(),
        projectId: project.id,
      });
      const scanResult = await apiJson<{ scan: unknown; warning?: string | null }>(
        "/api/ebooks/research/scan",
        {
          method: "POST",
          body: requestBody,
          signal: controller.signal,
        },
      );
      setResearchStage(1);
      const auditResult = await apiJson<{ audits: unknown[] }>("/api/ebooks/research/audit", {
        method: "POST",
        body: JSON.stringify({ scan: scanResult.scan }),
        signal: controller.signal,
      });
      setResearchStage(2);
      const data = await apiJson<{
        project: EbookProject;
        ideas: ResearchIdea[];
        meta: ResearchPayload["meta"];
      }>("/api/ebooks/research/synthesize", {
        method: "POST",
        body: JSON.stringify({
          projectId: project.id,
          scan: scanResult.scan,
          audits: auditResult.audits,
        }),
        signal: controller.signal,
      });
      onProject(data.project);
      setSeed(data.meta.seed);
      onNotice(
        `Found ${data.ideas.length} angles from ${data.meta.evidence_count} recent evidence items across ${data.meta.queries_run} live searches.${
          scanResult.warning ? ` ${scanResult.warning}` : ""
        }`,
      );
    } catch (error) {
      if (isAbortError(error)) return;
      onError(error instanceof Error ? error.message : String(error));
    } finally {
      if (controllerRef.current === controller) controllerRef.current = null;
      setBusy(null);
    }
  }

  async function autoPickBest(overrideSeed?: string) {
    const controller = new AbortController();
    controllerRef.current = controller;
    setBusy("autopick");
    setResearchStage(0);
    setPivotSuggestions([]);
    setBestBelowGate(null);
    onError(null);
    onNotice(null);
    const activeSeed = (overrideSeed ?? seed).trim();

    try {
      let latestProject = project;
      let winner: ResearchIdea | null = null;
      let bestAvailable: ResearchIdea | null = null;
      let pivots: string[] = [];

      for (let round = 0; round <= 3; round += 1) {
        if (controller.signal.aborted) break;
        setResearchStage(round === 0 ? 0 : 1);
        const res = await apiJson<{
          project: EbookProject;
          passedGate: boolean;
          winner: ResearchIdea | null;
          bestAvailable: ResearchIdea | null;
          pivotSuggestions: string[];
        }>("/api/ebooks/research/auto-pick", {
          method: "POST",
          signal: controller.signal,
          body: JSON.stringify({
            projectId: project.id,
            seed: activeSeed,
            round,
            minScore: BLUE_OCEAN_MIN_SCORE,
            lock: true,
          }),
        });
        latestProject = res.project;
        onProject(latestProject);
        winner = res.winner;
        bestAvailable = res.bestAvailable;
        pivots = res.pivotSuggestions;
        if (res.passedGate && winner) break;
      }

      if (winner) {
        setResearchStage(2);
        onNotice(
          `Auto-Picked >= ${BLUE_OCEAN_MIN_SCORE} Winner: "${winner.topic}" (Score: ${winner.blue_ocean_score}/100 · High Demand · Very Low Competition · Verified Live Evidence).`,
        );
      } else {
        setBestBelowGate(bestAvailable);
        setPivotSuggestions(pivots);
        onNotice(
          `Honest score check: top verified angle reached ${bestAvailable?.blue_ocean_score ?? 0}/100 (below the ${BLUE_OCEAN_MIN_SCORE} gate). Choose a 1-click adjacent pivot or lock manually.`,
        );
      }
    } catch (error) {
      if (isAbortError(error)) return;
      onError(error instanceof Error ? error.message : String(error));
    } finally {
      if (controllerRef.current === controller) controllerRef.current = null;
      setBusy(null);
    }
  }

  function cancelResearch() {
    controllerRef.current?.abort();
    controllerRef.current = null;
    setBusy(null);
  }

  async function chooseIdea(idea: ResearchIdea, advance = false) {
    setBusy("select");
    onError(null);
    try {
      const data = await apiJson<{ project: EbookProject }>(`/api/ebooks/${project.id}`, {
        method: "PATCH",
        body: JSON.stringify({ ideaId: idea.id }),
      });
      onProject(data.project);
      onNotice(`Angle locked: ${idea.topic}`);
      if (advance) onDone();
    } catch (error) {
      onError(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(null);
    }
  }

  return (
    <section>
      <PanelHeading
        eyebrow="Step 1 · Research"
        title="Find a problem people already pay to fix."
        description="Reddit threads and marketplace listings are fetched live. Every quote and link below came from that search — the model is only allowed to organize what was actually returned."
      />

      <div className="card mt-5 p-4 sm:p-5">
        <label htmlFor="seed" className="label">Niche or seed</label>
        <div className="mt-2 flex flex-col gap-2 sm:flex-row">
          <input
            id="seed"
            className="input"
            value={seed}
            onChange={(event) => setSeed(event.target.value)}
            placeholder="e.g. Etsy sellers pricing digital downloads"
            maxLength={160}
          />
          <button
            type="button"
            className="btn-primary shrink-0"
            onClick={() => void runResearch(false)}
            disabled={busy !== null || !seed.trim()}
          >
            {busy === "niche" ? "Researching…" : "Research this niche"}
          </button>
          <button
            type="button"
            className="btn-secondary min-h-11 shrink-0"
            onClick={() => void runResearch(true)}
            disabled={busy !== null}
          >
            {busy === "discover" ? "Scanning…" : "Discover trending pain points"}
          </button>
          <button
            type="button"
            className="btn-secondary min-h-11 shrink-0 border-accent/40 text-accent hover:bg-accentSoft"
            onClick={() => void autoPickBest()}
            disabled={busy !== null}
          >
            {busy === "autopick" ? "Hunting >= 89…" : "Auto-Pick Best (>= 89)"}
          </button>
        </div>
        <p className="mt-2 text-xs text-muted">
          Keyless: Reddit JSON + DuckDuckGo. A free Tavily, Exa, Serper, or Firecrawl key in
          Settings adds richer results, but is never required.
        </p>
      </div>

      {pivotSuggestions.length > 0 ? (
        <div className="mt-4 rounded-xl border border-amber-300/80 bg-amber-50 p-4 text-xs text-amber-950">
          <p className="font-semibold">
            Highest honest score in this seed: {bestBelowGate?.blue_ocean_score ?? 0}/100 (below &gt;= 89).
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {pivotSuggestions.map((pivot) => (
              <button
                key={pivot}
                type="button"
                className="btn-primary btn-sm min-h-11"
                disabled={busy !== null}
                onClick={() => {
                  setSeed(pivot);
                  void autoPickBest(pivot);
                }}
              >
                Pivot to Adjacent &gt;= 89: {pivot}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      <LiveActionLoader
        title={
          busy === "autopick"
            ? "Hunting verified >= 89 Blue-Ocean winner"
            : busy === "discover"
              ? "Discovering recent buyer pain"
              : "Researching your niche"
        }
        stages={RESEARCH_STAGES}
        activeStageIndex={researchStage}
        isRunning={busy === "niche" || busy === "discover" || busy === "autopick"}
        compactOnComplete
        onCancel={
          busy === "niche" || busy === "discover" || busy === "autopick"
            ? cancelResearch
            : undefined
        }
      />

      {meta ? (
        <div className="mt-4 flex flex-wrap items-center gap-2 text-[11px]">
          <span className="badge-accent">
            {meta.synthesis === "ai" ? "AI-synthesized from evidence" : "Evidence-built"}
          </span>
          <span className="badge">{meta.evidence_count} live results</span>
          <span className="badge">{meta.queries_run} queries</span>
          {meta.providers_used.map((provider) => (
            <span key={provider} className="badge">{provider}</span>
          ))}
          {meta.notes?.length ? (
            <button
              type="button"
              className="text-[11px] font-semibold text-muted underline"
              onClick={() => setShowMetaNotes((prev) => !prev)}
            >
              {showMetaNotes ? "Hide methodology notes" : "Methodology notes"}
            </button>
          ) : null}
        </div>
      ) : null}

      {showMetaNotes && meta?.notes?.length ? (
        <ul className="mt-2 space-y-1 text-xs leading-5 text-muted">
          {meta.notes.map((note, index) => (
            <li key={index}>• {note}</li>
          ))}
        </ul>
      ) : null}

      {sortedIdeas.length === 0 && busy === null ? (
        <p className="mt-5 rounded-lg border border-dashed border-line px-4 py-5 text-sm text-muted">
          No research yet. Enter a niche or discover one — this usually takes 10–25 seconds.
        </p>
      ) : null}

      {bestPick ? (
        (() => {
          const selected = project.selectedTopic === bestPick.topic;
          const score = bestPick.blue_ocean_score ?? 0;
          const meetsGate = score >= BLUE_OCEAN_MIN_SCORE && !bestPick.saturated;
          const hasProof =
            bestPick.real_buyer_quotes.length > 0 ||
            bestPick.existing_paid_products.length > 0 ||
            bestPick.verified_sources.length > 0;
          return (
            <article
              key={bestPick.id}
              className={cn(
                "card mt-5 p-5 sm:p-6",
                selected ? "border-accent/60 ring-1 ring-accent/25" : "border-accent/35",
              )}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="badge-accent font-semibold">Best Pick</span>
                  <span
                    className={cn(
                      "badge font-semibold tabular-nums",
                      meetsGate ? "border-[#BFDCCF] bg-accentSoft text-accent" : "",
                    )}
                  >
                    Score: {score}/100{meetsGate ? ` · Verified >= ${BLUE_OCEAN_MIN_SCORE}` : ""}
                  </span>
                  {bestPick.saturated ? (
                    <span className="badge border-[#E6C9C4] bg-[#FBF0EE] text-[#8C3A2B]">
                      Crowded search
                    </span>
                  ) : null}
                  {selected ? <span className="badge-accent">Selected</span> : null}
                </div>
                <span className="text-[11px] font-medium text-muted">
                  #1 Recommended Ebook Angle
                </span>
              </div>

              <h3 className="mt-3 font-serif text-xl leading-snug sm:text-2xl">
                {bestPick.starter_title || bestPick.topic}
              </h3>
              {bestPick.starter_subtitle ? (
                <p className="mt-1 text-sm font-medium text-muted">{bestPick.starter_subtitle}</p>
              ) : null}
              <p className="mt-2 text-xs font-semibold uppercase tracking-[0.08em] text-accent">
                Angle: {bestPick.topic}
              </p>

              <div className="mt-4 space-y-2 text-sm leading-6">
                <p>
                  <span className="font-semibold">Target buyer:</span>{" "}
                  <span className="text-muted">{bestPick.target_buyer || "Not stated"}</span>
                </p>
                {bestPick.core_promise ? (
                  <p>
                    <span className="font-semibold">Core promise:</span>{" "}
                    <span className="text-ink">{bestPick.core_promise}</span>
                  </p>
                ) : null}
                {bestPick.market_gap ? (
                  <p>
                    <span className="font-semibold">Why it’s underserved:</span>{" "}
                    <span className="text-muted">{bestPick.market_gap}</span>
                  </p>
                ) : null}
              </div>

              <div className="mt-4 grid gap-3 sm:grid-cols-3">
                <ScoreBar label="Demand" value={bestPick.demand_score} />
                <ScoreBar label="Competition" value={bestPick.competition_score} tone="warm" />
                <ScoreBar label="Blue ocean" value={score} />
              </div>

              <div className="mt-5 flex flex-wrap items-center gap-2.5">
                {selected ? (
                  <button
                    type="button"
                    className="btn-primary btn-sm min-h-11"
                    onClick={onDone}
                  >
                    Continue to Title Lab →
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      className="btn-primary btn-sm min-h-11"
                      onClick={() => void chooseIdea(bestPick, true)}
                      disabled={busy !== null}
                    >
                      Continue to Title Lab →
                    </button>
                    <button
                      type="button"
                      className="btn-secondary btn-sm min-h-11"
                      onClick={() => void chooseIdea(bestPick)}
                      disabled={busy !== null}
                    >
                      Use this angle
                    </button>
                  </>
                )}

                {hasProof ? (
                  <button
                    type="button"
                    className="btn-secondary btn-sm min-h-11"
                    aria-expanded={showBestDetails}
                    onClick={() => setShowBestDetails((prev) => !prev)}
                  >
                    {showBestDetails
                      ? "Hide research details"
                      : `Show research details (${bestPick.verified_sources.length} verified sources)`}
                  </button>
                ) : null}
              </div>

              {showBestDetails && hasProof ? <ResearchProofDetails idea={bestPick} /> : null}
            </article>
          );
        })()
      ) : null}

      {runnerUps.length > 0 ? (
        <div className="mt-4">
          <button
            type="button"
            className="btn-secondary btn-sm w-full justify-between px-4 py-2.5 text-left"
            aria-expanded={showRunnerUps}
            onClick={() => setShowRunnerUps((prev) => !prev)}
          >
            <span>
              {showRunnerUps ? "Hide" : "View"} {runnerUps.length} other researched{" "}
              {runnerUps.length === 1 ? "angle" : "angles"}
            </span>
            <span className="text-xs text-muted">{showRunnerUps ? "▲" : "▼"}</span>
          </button>

          {showRunnerUps ? (
            <div className="mt-3 space-y-3">
              {runnerUps.map((idea) => {
                const selected = project.selectedTopic === idea.topic;
                const score = idea.blue_ocean_score ?? 0;
                const expanded = Boolean(expandedRunnerUpIds[idea.id]);
                return (
                  <article
                    key={idea.id}
                    className={cn(
                      "card p-4",
                      selected ? "border-accent/50 ring-1 ring-accent/20" : "",
                    )}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="badge font-semibold tabular-nums">Score: {score}/100</span>
                          {idea.saturated ? (
                            <span className="badge border-[#E6C9C4] bg-[#FBF0EE] text-[#8C3A2B]">
                              Crowded search
                            </span>
                          ) : null}
                          {selected ? <span className="badge-accent">Selected</span> : null}
                        </div>
                        <h4 className="mt-1.5 font-serif text-base leading-snug">
                          {idea.starter_title || idea.topic}
                        </h4>
                        <p className="mt-0.5 text-xs text-muted">
                          {idea.topic} · Buyer: {idea.target_buyer || "Not stated"}
                        </p>
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        <button
                          type="button"
                          className="btn-secondary btn-sm"
                          aria-expanded={expanded}
                          onClick={() =>
                            setExpandedRunnerUpIds((prev) => ({
                              ...prev,
                              [idea.id]: !prev[idea.id],
                            }))
                          }
                        >
                          {expanded ? "Hide details" : "Show details"}
                        </button>
                        <button
                          type="button"
                          className={selected ? "btn-secondary btn-sm" : "btn-primary btn-sm"}
                          onClick={() => (selected ? onDone() : void chooseIdea(idea))}
                          disabled={busy !== null}
                        >
                          {selected ? "Continue to Title Lab →" : "Use this angle"}
                        </button>
                      </div>
                    </div>

                    {expanded ? (
                      <div className="mt-3 border-t border-line pt-3">
                        {idea.core_promise ? (
                          <p className="text-sm leading-6 text-ink">
                            <span className="font-semibold">Core promise:</span> {idea.core_promise}
                          </p>
                        ) : null}
                        {idea.market_gap ? (
                          <p className="mt-1 text-sm leading-6 text-muted">
                            <span className="font-semibold text-ink">Why it’s underserved:</span>{" "}
                            {idea.market_gap}
                          </p>
                        ) : null}
                        <div className="mt-3 grid gap-3 sm:grid-cols-3">
                          <ScoreBar label="Demand" value={idea.demand_score} />
                          <ScoreBar label="Competition" value={idea.competition_score} tone="warm" />
                          <ScoreBar label="Blue ocean" value={score} />
                        </div>
                        <ResearchProofDetails idea={idea} />
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </div>
          ) : null}
        </div>
      ) : null}

      {sortedIdeas.length > 0 ? (
        <p className="mt-4 text-[11px] leading-5 text-muted">
          Demand and competition are relative scores derived from verified evidence and filtered product listings, not a guarantee of sales.
        </p>
      ) : null}
    </section>
  );
}
