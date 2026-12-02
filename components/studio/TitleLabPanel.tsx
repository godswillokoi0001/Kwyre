"use client";

import { useEffect, useState } from "react";
import type { EbookProject } from "@/lib/types";
import { pickBestTitleCandidate, scoreTitleConversion } from "@/lib/ebooks/autoBuild";
import type { TitleCandidate } from "@/lib/titles";
import { cn } from "@/lib/cn";
import { apiJson, EmptyPanel, PanelHeading } from "./shared";

interface Props {
  project: EbookProject;
  selectedTitle: string;
  selectedSubtitle: string;
  onSelect: (title: string, subtitle: string) => void;
  onError: (message: string | null) => void;
  onNotice: (message: string | null) => void;
  onDone: () => void;
}

export function TitleLabPanel({
  project,
  selectedTitle,
  selectedSubtitle,
  onSelect,
  onError,
  onNotice,
  onDone,
}: Props) {
  const [candidates, setCandidates] = useState<TitleCandidate[]>([]);
  const [customTitle, setCustomTitle] = useState("");
  const [customSubtitle, setCustomSubtitle] = useState("");
  const [busy, setBusy] = useState(false);

  // Reset local title state whenever project or selected angle changes
  useEffect(() => {
    setCandidates([]);
    setCustomTitle("");
    setCustomSubtitle("");
  }, [project.id, project.selectedTopic]);

  const bestPick = pickBestTitleCandidate(candidates);

  function autoPickBestTitle() {
    if (!bestPick.best) return;
    onSelect(bestPick.best.title.trim(), bestPick.best.subtitle.trim());
    onNotice(
      `Auto-Picked #1 title "${bestPick.best.title}" (Conversion score: ${bestPick.score}/100).`,
    );
  }

  async function generate(mode: "generate" | "sharper") {
    setBusy(true);
    onError(null);
    onNotice(null);
    try {
      const data = await apiJson<{ candidates: TitleCandidate[] }>(
        `/api/ebooks/${project.id}/titles`,
        {
          method: "POST",
          body: JSON.stringify({
            mode,
            previousTitles: [
              ...candidates.map((candidate) => candidate.title),
              ...(selectedTitle ? [selectedTitle] : []),
            ].slice(0, 10),
          }),
        },
      );
      setCandidates(data.candidates);
      onSelect("", "");
      onNotice(
        mode === "sharper"
          ? "Five sharper title directions are ready. Choose or edit one to continue."
          : "Five distinct title directions are ready.",
      );
    } catch (error) {
      onError(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  if (!project.selectedTopic) {
    return (
      <section>
        <PanelHeading
          eyebrow="Step 2 · Title Lab"
          title="Choose a research angle first."
          description="The Title Lab uses the selected buyer and promise to make specific title options."
        />
        <EmptyPanel
          title="No angle selected"
          body="Choose an angle in Research before generating title candidates."
        />
      </section>
    );
  }

  return (
    <section>
      <PanelHeading
        eyebrow="Step 2 · Title Lab"
        title="Find the title that earns the click."
        description="Five formula-distinct options, scored for curiosity, buy desire, and specificity. Edit any candidate or enter your own."
      />

      <div className="card mt-5 flex flex-wrap items-center justify-between gap-3 p-4">
        <p className="max-w-xl text-sm leading-6 text-muted">
          Grounded in <span className="font-semibold text-ink">{project.selectedTopic}</span>.
          Generic guide clichés are filtered out.
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="btn-primary btn-sm"
            onClick={() => void generate("generate")}
            disabled={busy}
          >
            {busy ? "Generating…" : candidates.length ? "New directions" : "Generate 5 titles"}
          </button>
          {candidates.length ? (
            <>
              <button
                type="button"
                className="btn-secondary btn-sm min-h-11 border-accent/40 text-accent hover:bg-accentSoft"
                onClick={autoPickBestTitle}
                disabled={busy}
              >
                Auto-Pick Best ({bestPick.score}/100)
              </button>
              <button
                type="button"
                className="btn-secondary btn-sm"
                onClick={() => void generate("sharper")}
                disabled={busy}
              >
                Regenerate sharper
              </button>
            </>
          ) : null}
        </div>
      </div>

      {candidates.length ? (
        <div className="mt-4 grid gap-3 lg:grid-cols-2">
          {candidates.map((candidate, index) => {
            const isSelected =
              selectedTitle === candidate.title && selectedSubtitle === candidate.subtitle;
            return (
              <article
                key={`${candidate.formula}-${index}`}
                className={cn(
                  "card p-4 sm:p-5",
                  isSelected ? "border-accent/50 ring-1 ring-accent/20" : "",
                )}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <span className="badge">{candidate.formula}</span>
                  <div className="flex flex-wrap gap-1">
                    {bestPick.best?.title === candidate.title ? (
                      <span className="badge-accent">
                        Best · {scoreTitleConversion(candidate)}/100
                      </span>
                    ) : null}
                    {isSelected ? <span className="badge-accent">Selected</span> : null}
                  </div>
                </div>
                <label className="label mt-4 block" htmlFor={`title-${index}`}>
                  Candidate {index + 1}
                </label>
                <input
                  id={`title-${index}`}
                  className="input mt-1.5 font-serif text-lg"
                  value={candidate.title}
                  maxLength={90}
                  onChange={(event) =>
                    setCandidates((current) =>
                      current.map((item, itemIndex) =>
                        itemIndex === index ? { ...item, title: event.target.value } : item,
                      ),
                    )
                  }
                />
                <label className="label mt-3 block" htmlFor={`subtitle-${index}`}>
                  Subtitle
                </label>
                <input
                  id={`subtitle-${index}`}
                  className="input mt-1.5"
                  value={candidate.subtitle}
                  maxLength={150}
                  onChange={(event) =>
                    setCandidates((current) =>
                      current.map((item, itemIndex) =>
                        itemIndex === index
                          ? { ...item, subtitle: event.target.value }
                          : item,
                      ),
                    )
                  }
                />
                <div className="mt-3 grid grid-cols-3 gap-2">
                  {[
                    ["Curiosity", candidate.scores.curiosity],
                    ["Buy desire", candidate.scores.buyDesire],
                    ["Specificity", candidate.scores.specificity],
                  ].map(([label, value]) => (
                    <div key={label} className="rounded-lg bg-[#F4F1EC] px-2.5 py-2">
                      <p className="text-[10px] text-muted">{label}</p>
                      <p className="mt-0.5 text-sm font-semibold tabular-nums">{value}</p>
                    </div>
                  ))}
                </div>
                <p className="mt-3 text-xs leading-5 text-muted">{candidate.rationale}</p>
                <button
                  type="button"
                  className={cn("mt-4", isSelected ? "btn-secondary btn-sm" : "btn-primary btn-sm")}
                  onClick={() =>
                    onSelect(candidate.title.trim(), candidate.subtitle.trim())
                  }
                  disabled={
                    candidate.title.trim().length < 3 ||
                    candidate.subtitle.trim().length < 5
                  }
                >
                  {isSelected ? "Title selected" : "Use this title"}
                </button>
              </article>
            );
          })}
        </div>
      ) : null}

      <div className="card mt-4 p-4 sm:p-5">
        <label htmlFor="custom-title" className="label">Or write a custom title and subtitle</label>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          <input
            id="custom-title"
            className="input"
            value={customTitle}
            onChange={(event) => setCustomTitle(event.target.value)}
            maxLength={120}
            placeholder="Your own concise, specific title"
          />
          <input
            id="custom-subtitle"
            className="input"
            value={customSubtitle}
            onChange={(event) => setCustomSubtitle(event.target.value)}
            maxLength={180}
            placeholder="A clear outcome-led subtitle"
          />
          <button
            type="button"
            className="btn-secondary sm:col-span-2"
            onClick={() => onSelect(customTitle.trim(), customSubtitle.trim())}
            disabled={
              customTitle.trim().length < 3 ||
              customSubtitle.trim().length < 5
            }
          >
            Use custom title
          </button>
        </div>
      </div>

      {selectedTitle && selectedSubtitle ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-accent/30 bg-accentSoft p-4">
          <p className="min-w-0 text-sm">
            Selected: <span className="font-semibold">{selectedTitle}</span>
            <span className="block text-xs text-muted">{selectedSubtitle}</span>
          </p>
          <button type="button" className="btn-primary shrink-0" onClick={onDone}>
            Continue to outline →
          </button>
        </div>
      ) : null}
    </section>
  );
}
