"use client";

import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";
import Link from "next/link";
import type {
  CreatorLead,
  CreatorPlatform,
  CreatorVoiceProfile,
  EbookChapter,
  EbookProject,
  LaunchKit,
  LaunchPitch,
} from "@/lib/types";
import { cn } from "@/lib/cn";
import { countWords } from "@/lib/text";
import { LiveActionLoader } from "@/components/LiveActionLoader";
import type { ProgressStage } from "@/lib/ui/useDynamicProgress";
import { ChapterEditor } from "./ChapterEditor";
import { apiJson, CopyButton, PanelHeading } from "./shared";

const EXTRACT_STAGES: ProgressStage[] = [
  {
    key: "read",
    label: "Reading your captions, transcripts, and bio…",
    detail: "Only the samples you pasted are used. No profile facts are invented.",
    expectedSeconds: 4,
  },
  {
    key: "voice",
    label: "Mapping tone, cadence, and vocabulary…",
    detail: "Pulling recurring phrases and hooks out of your own sentences.",
    expectedSeconds: 6,
  },
  {
    key: "save",
    label: "Saving the creator voice profile…",
    detail: "Storing the profile with the project so every chapter can reuse it.",
    expectedSeconds: 3,
  },
];

interface Props {
  project: EbookProject;
  chapters: EbookChapter[];
  initialProfile: CreatorVoiceProfile | null;
  initialKit: LaunchKit | null;
  onProfile: Dispatch<SetStateAction<CreatorVoiceProfile | null>>;
  onKit: Dispatch<SetStateAction<LaunchKit | null>>;
  onChapters: Dispatch<SetStateAction<EbookChapter[]>>;
  onProject: Dispatch<SetStateAction<EbookProject>>;
  onError: (message: string | null) => void;
  onNotice: (message: string | null) => void;
}

function Chips({ label, values }: { label: string; values: string[] }) {
  if (values.length === 0) return null;
  return (
    <div className="min-w-0">
      <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">{label}</p>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {values.map((value) => (
          <span key={value} className="badge max-w-full break-words text-left normal-case">
            {value}
          </span>
        ))}
      </div>
    </div>
  );
}

function pitchCopy(pitch: LaunchPitch): string {
  return `Subject: ${pitch.subject}\n\n${pitch.body}`;
}

function followUpCopy(pitch: LaunchPitch): string {
  return `${pitch.followUpSubject ? `Subject: ${pitch.followUpSubject}\n\n` : ""}${pitch.followUpBody}`;
}

interface DiscoveredCreatorOption {
  name: string;
  handle: string;
  platform: CreatorPlatform;
  profileUrl: string;
  bioSnippet: string;
  niche: string;
  fitScore: number;
  followerHint?: string | null;
}

interface SampleSourceProof {
  title: string;
  url: string;
  excerpt: string;
  kind: "profile" | "article" | "search";
}

export function VoiceLaunchPanel({
  project,
  chapters,
  initialProfile,
  initialKit,
  onProfile,
  onKit,
  onChapters,
  onProject,
  onError,
  onNotice,
}: Props) {
  const [profile, setProfile] = useState(initialProfile);
  const [kit, setKit] = useState(initialKit);
  const [creatorMode, setCreatorMode] = useState<"auto" | "manual">("auto");
  const [handle, setHandle] = useState(initialProfile?.handle ?? "");
  const [name, setName] = useState(initialProfile?.name ?? "");
  const [niche, setNiche] = useState(
    initialProfile?.niche ?? project.selectedTopic ?? project.nicheQuery ?? "",
  );
  const [audienceNotes, setAudienceNotes] = useState(initialProfile?.audienceNotes ?? "");
  const [samples, setSamples] = useState("");
  const [discoveringCreators, setDiscoveringCreators] = useState(false);
  const [fetchingSamplesFor, setFetchingSamplesFor] = useState<string | null>(null);
  const [discoveredCreators, setDiscoveredCreators] = useState<DiscoveredCreatorOption[]>([]);
  const [savedLeads, setSavedLeads] = useState<CreatorLead[]>([]);
  const [selectedSavedLeadId, setSelectedSavedLeadId] = useState("");
  const [sampleSources, setSampleSources] = useState<SampleSourceProof[]>([]);
  const [sampleNote, setSampleNote] = useState<string | null>(null);
  const [extracting, setExtracting] = useState(false);
  const [adapting, setAdapting] = useState(false);
  const [buildingKit, setBuildingKit] = useState(false);
  const [passTargets, setPassTargets] = useState<number[]>([]);
  const [activeAdaptIndex, setActiveAdaptIndex] = useState<number | null>(null);
  const [adaptedThisPass, setAdaptedThisPass] = useState(0);
  const [failed, setFailed] = useState<{ index: number; message: string } | null>(null);
  const [selectedChapter, setSelectedChapter] = useState("");
  const [editing, setEditing] = useState<number | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const cancelRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/creators", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { creators?: CreatorLead[] } | null) => {
        if (active && Array.isArray(data?.creators)) {
          setSavedLeads(data.creators);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const written = useMemo(
    () =>
      chapters
        .filter((chapter) => chapter.contentMarkdown.trim().length > 0)
        .sort((a, b) => a.chapterIndex - b.chapterIndex),
    [chapters],
  );

  const adaptedIndexes = profile?.adaptedChapters ?? [];
  const adaptedCount = written.filter((chapter) =>
    adaptedIndexes.includes(chapter.chapterIndex),
  ).length;
  const unadapted = written.filter((chapter) => !adaptedIndexes.includes(chapter.chapterIndex));

  const selectedIndex = useMemo(() => {
    const chosen = written.find((chapter) => String(chapter.chapterIndex) === selectedChapter);
    return chosen?.chapterIndex ?? written[0]?.chapterIndex ?? 0;
  }, [written, selectedChapter]);

  const adaptStages = useMemo<ProgressStage[]>(() => {
    if (passTargets.length === 0) {
      return [
        {
          key: "adapt",
          label: "Adapting your chapter…",
          detail: "Voice changes only. Facts, links, and checklists stay intact.",
          expectedSeconds: 12,
        },
      ];
    }
    return passTargets.map<ProgressStage>((index) => {
      const chapter = chapters.find((item) => item.chapterIndex === index);
      return {
        key: `adapt-${index}`,
        label: `Adapting chapter ${index}${chapter ? `: ${chapter.title}` : ""}…`,
        detail: "Rewriting rhythm and word choice, then restoring any dropped citation.",
        expectedSeconds: 11,
      };
    });
  }, [passTargets, chapters]);

  const activeStageIndex =
    activeAdaptIndex === null ? null : Math.max(0, passTargets.indexOf(activeAdaptIndex));

  async function findMatchingCreators() {
    setDiscoveringCreators(true);
    onError(null);
    onNotice(null);
    try {
      const data = await apiJson<{
        niche: string;
        creators: DiscoveredCreatorOption[];
        savedCreators?: CreatorLead[];
        warnings?: string[];
      }>(`/api/ebooks/${project.id}/voice/find-creators`, {
        method: "POST",
        body: JSON.stringify({ niche }),
      });
      setDiscoveredCreators(data.creators ?? []);
      if (Array.isArray(data.savedCreators)) setSavedLeads(data.savedCreators);
      if ((data.creators ?? []).length > 0) {
        onNotice(`Found ${data.creators.length} matching public creators for "${data.niche}".`);
      } else {
        onNotice(
          data.warnings?.[0] ??
            "No public creators surfaced from this search — try broadening the niche or pick a saved lead below.",
        );
      }
    } catch (error) {
      onError(error instanceof Error ? error.message : String(error));
    } finally {
      setDiscoveringCreators(false);
    }
  }

  async function applyCreatorForVoice(creator: DiscoveredCreatorOption) {
    setFetchingSamplesFor(creator.profileUrl || creator.handle);
    setSampleNote(null);
    setSampleSources([]);
    onError(null);
    onNotice(null);

    // Immediately prefill verified identity fields
    const cleanHandle = creator.handle.startsWith("@") ? creator.handle : `@${creator.handle}`;
    setHandle(cleanHandle);
    setName(creator.name);
    if (creator.niche) setNiche(creator.niche);
    if (creator.bioSnippet) setAudienceNotes(creator.bioSnippet);

    try {
      const data = await apiJson<{
        handle: string;
        name: string;
        niche: string;
        audienceNotes: string;
        samplesText: string;
        sources: SampleSourceProof[];
        limitedByLoginWall: boolean;
        note: string;
      }>(`/api/ebooks/${project.id}/voice/fetch-samples`, {
        method: "POST",
        body: JSON.stringify({
          handle: cleanHandle,
          name: creator.name,
          platform: creator.platform,
          profileUrl: creator.profileUrl,
          bioSnippet: creator.bioSnippet,
          niche: creator.niche || niche,
        }),
      });
      if (data.handle) setHandle(data.handle);
      if (data.name) setName(data.name);
      if (data.niche) setNiche(data.niche);
      if (data.audienceNotes) setAudienceNotes(data.audienceNotes);
      if (data.samplesText) setSamples(data.samplesText);
      setSampleSources(data.sources ?? []);
      setSampleNote(data.note);
      onNotice(data.note);
    } catch (error) {
      onError(error instanceof Error ? error.message : String(error));
    } finally {
      setFetchingSamplesFor(null);
    }
  }

  function stopRun() {
    cancelRef.current = true;
    abortRef.current?.abort();
  }

  async function extractProfile() {
    if (samples.trim().length < 20 && !profile) {
      onError("Paste at least one caption, reel transcript, or bio line.");
      return;
    }
    setExtracting(true);
    cancelRef.current = false;
    setPassTargets([]);
    onError(null);
    onNotice(null);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const data = await apiJson<{ profile: CreatorVoiceProfile }>(
        `/api/ebooks/${project.id}/adapt-voice`,
        {
          method: "POST",
          body: JSON.stringify({
            handle,
            name,
            niche,
            audienceNotes,
            samples,
            action: "extract",
          }),
          signal: controller.signal,
        },
      );
      setProfile(data.profile);
      onProfile(data.profile);
      setSamples("");
      onNotice(
        `Voice profile saved from ${data.profile.sampleCount} sample${
          data.profile.sampleCount === 1 ? "" : "s"
        }. Facts and citations stay untouched.`,
      );
    } catch (error) {
      if (!cancelRef.current) {
        onError(error instanceof Error ? error.message : String(error));
      }
    } finally {
      abortRef.current = null;
      setExtracting(false);
      if (cancelRef.current) onNotice("Voice extraction stopped.");
    }
  }

  async function runAdaptation(targets: number[]) {
    if (targets.length === 0) {
      onNotice("Every written chapter already carries this voice.");
      return;
    }
    cancelRef.current = false;
    setFailed(null);
    setAdaptedThisPass(0);
    setPassTargets(targets);
    setAdapting(true);
    onError(null);
    onNotice(null);

    let completed = 0;

    for (const index of targets) {
      if (cancelRef.current) break;
      setActiveAdaptIndex(index);
      const controller = new AbortController();
      abortRef.current = controller;
      try {
        const data = await apiJson<{
          profile: CreatorVoiceProfile;
          adapted: { chapterIndex: number; chapter: EbookChapter }[];
          remaining: number[];
        }>(`/api/ebooks/${project.id}/adapt-voice`, {
          method: "POST",
          body: JSON.stringify({ chapterIndex: index }),
          signal: controller.signal,
        });

        setProfile(data.profile);
        onProfile(data.profile);
        const updated = data.adapted[0]?.chapter;
        if (updated) {
          onChapters((previous) =>
            previous.map((chapter) =>
              chapter.chapterIndex === updated.chapterIndex ? updated : chapter,
            ),
          );
        }
        completed += 1;
        setAdaptedThisPass(completed);
      } catch (error) {
        if (cancelRef.current) break;
        const message = error instanceof Error ? error.message : String(error);
        setFailed({ index, message });
        onError(`Chapter ${index} could not be adapted: ${message}`);
        break;
      }
    }

    abortRef.current = null;
    setActiveAdaptIndex(null);
    setAdapting(false);

    if (cancelRef.current) {
      onNotice(
        `Stopped after ${completed} chapter${completed === 1 ? "" : "s"}. Finished chapters are saved.`,
      );
      return;
    }
    if (completed > 0) {
      onNotice(
        `Adapted ${completed} chapter${completed === 1 ? "" : "s"} to the creator voice. Facts, links, and checklists were preserved.`,
      );
    }
  }

  async function saveChapter(
    index: number,
    payload: { title: string; summary: string; contentMarkdown: string },
  ) {
    setSavingEdit(true);
    onError(null);
    try {
      const data = await apiJson<{ chapter: EbookChapter; wordCount: number }>(
        `/api/ebooks/${project.id}/chapters/${index}`,
        { method: "PATCH", body: JSON.stringify(payload) },
      );
      onChapters((previous) =>
        previous.map((chapter) =>
          chapter.chapterIndex === data.chapter.chapterIndex ? data.chapter : chapter,
        ),
      );
      onProject((previous) => ({ ...previous, wordCount: data.wordCount }));
      setEditing(null);
      onNotice(`Chapter ${index} saved. Unverified links were removed server-side.`);
    } catch (error) {
      onError(error instanceof Error ? error.message : String(error));
    } finally {
      setSavingEdit(false);
    }
  }

  async function generateKit() {
    setBuildingKit(true);
    onError(null);
    onNotice(null);
    try {
      const data = await apiJson<{ kit: LaunchKit; restoredDays?: number }>(
        `/api/ebooks/${project.id}/launch-kit`,
        { method: "POST" },
      );
      setKit(data.kit);
      onKit(data.kit);
      onNotice(
        `7-day launch kit ready: ${data.kit.days.length} days, ${data.kit.pitches.length} pitches, and ${
          data.kit.assets.captions.length + data.kit.assets.reels.length
        } copy assets.`,
      );
    } catch (error) {
      onError(error instanceof Error ? error.message : String(error));
    } finally {
      setBuildingKit(false);
    }
  }

  return (
    <section>
      <PanelHeading
        eyebrow="Step 5 · Voice & Launch"
        title="Write it in your voice, then launch it in seven days."
        description="The voice profile is extracted from your own captions, transcripts, and bio. Chapters keep every verified fact, citation, and checklist while the sentence rhythm changes. The launch kit turns the guide into a daily plan, outreach emails, and publish-ready copy."
      />

      {!project.outline ? (
        <div className="card mt-5 p-5 text-sm leading-6 text-muted">
          The launch kit needs the chapter blueprint. Finish Plan &amp; Write first.
        </div>
      ) : null}

      <LiveActionLoader
        title={adapting ? "Adapting chapters to your voice" : "Extracting your creator voice"}
        stages={adapting ? adaptStages : EXTRACT_STAGES}
        isRunning={extracting || adapting}
        activeStageIndex={adapting ? activeStageIndex : undefined}
        onCancel={extracting || adapting ? stopRun : undefined}
      />

      <div className="mt-5 grid gap-3 lg:grid-cols-2">
        <div className="card min-w-0 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-serif text-lg">Creator voice profile</h3>
            <div className="inline-flex rounded-lg border border-line bg-[#F4F1EC] p-0.5 text-[11px] font-semibold">
              <button
                type="button"
                className={cn(
                  "inline-flex min-h-11 items-center rounded-md px-2.5 transition-colors sm:min-h-9",
                  creatorMode === "auto" ? "bg-paper text-ink shadow-card" : "text-muted hover:text-ink",
                )}
                onClick={() => setCreatorMode("auto")}
              >
                Auto-Find Creators
              </button>
              <button
                type="button"
                className={cn(
                  "inline-flex min-h-11 items-center rounded-md px-2.5 transition-colors sm:min-h-9",
                  creatorMode === "manual" ? "bg-paper text-ink shadow-card" : "text-muted hover:text-ink",
                )}
                onClick={() => setCreatorMode("manual")}
              >
                Paste Manually
              </button>
            </div>
          </div>

          {creatorMode === "auto" ? (
            <div className="mt-3 rounded-xl border border-line bg-[#FAF9F7] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs leading-5 text-muted">
                  Discover real creators matching this ebook’s niche and pull public bio &amp; writing excerpts cleanly.
                </p>
                <button
                  type="button"
                  className="btn-primary btn-sm shrink-0"
                  onClick={() => void findMatchingCreators()}
                  disabled={discoveringCreators || fetchingSamplesFor !== null}
                >
                  {discoveringCreators ? "Finding creators…" : "Find Best Creators Automatically"}
                </button>
              </div>

              {savedLeads.length > 0 ? (
                <label className="mt-2.5 block text-[11px] font-medium text-muted">
                  Or pick from your saved /creators leads
                  <select
                    className="input mt-1 text-xs"
                    value={selectedSavedLeadId}
                    onChange={(event) => {
                      const nextId = event.target.value;
                      setSelectedSavedLeadId(nextId);
                      const lead = savedLeads.find((item) => item.id === nextId);
                      if (lead) {
                        void applyCreatorForVoice({
                          name: lead.name,
                          handle: lead.handle,
                          platform: lead.platform,
                          profileUrl: lead.profileUrl,
                          bioSnippet: lead.bioSnippet,
                          niche: lead.niche,
                          fitScore: lead.fitScore,
                          followerHint: lead.followerHint,
                        });
                      }
                    }}
                    disabled={fetchingSamplesFor !== null}
                  >
                    <option value="">Select a saved creator…</option>
                    {savedLeads.map((lead) => (
                      <option key={lead.id} value={lead.id}>
                        {lead.name} ({lead.handle} · {lead.platform} · Fit {lead.fitScore})
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}

              {discoveredCreators.length > 0 ? (
                <ul className="mt-3 space-y-2">
                  {discoveredCreators.map((creator) => {
                    const key = creator.profileUrl || creator.handle;
                    const loadingThis = fetchingSamplesFor === key;
                    return (
                      <li key={key} className="rounded-lg border border-line bg-paper p-2.5">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-xs font-semibold text-ink">{creator.name}</span>
                              <span className="badge text-[10px]">{creator.handle}</span>
                              <span className="badge text-[10px] capitalize">{creator.platform}</span>
                              <span className="badge-accent text-[10px] tabular-nums">
                                Fit {creator.fitScore}
                              </span>
                            </div>
                            {creator.bioSnippet ? (
                              <p className="mt-1 line-clamp-2 text-[11px] leading-4 text-muted">
                                {creator.bioSnippet}
                              </p>
                            ) : null}
                            <a
                              href={creator.profileUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="mt-1 inline-block text-[11px] font-medium text-accent underline decoration-accent/40"
                            >
                              View profile ↗
                            </a>
                          </div>
                          <button
                            type="button"
                            className="btn-secondary btn-sm shrink-0"
                            onClick={() => void applyCreatorForVoice(creator)}
                            disabled={fetchingSamplesFor !== null}
                          >
                            {loadingThis ? "Loading samples…" : "Use This Creator"}
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              ) : null}

              {sampleNote ? (
                <p className="mt-2.5 rounded-md border border-[#BFDCCF] bg-accentSoft/60 px-2.5 py-1.5 text-[11px] text-accent">
                  {sampleNote}
                </p>
              ) : null}

              {sampleSources.length > 0 ? (
                <div className="mt-2 text-[11px] text-muted">
                  <span className="font-semibold text-ink">Writing sample sources: </span>
                  {sampleSources.map((src, idx) => (
                    <span key={`${src.url}-${idx}`}>
                      {idx > 0 ? " · " : ""}
                      <a
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-accent underline decoration-accent/40"
                      >
                        {src.title} ↗
                      </a>
                    </span>
                  ))}
                </div>
              ) : null}
            </div>
          ) : (
            <p className="mt-1 text-xs leading-5 text-muted">
              Paste real writing — captions, reel transcripts, a bio. Nothing is invented and no
              metrics are stored.
            </p>
          )}

          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <label className="block text-xs font-medium text-muted">
              Handle
              <input
                className="input mt-1"
                value={handle}
                onChange={(event) => setHandle(event.target.value)}
                placeholder="@yourhandle"
                autoComplete="off"
              />
            </label>
            <label className="block text-xs font-medium text-muted">
              Creator name
              <input
                className="input mt-1"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Your name"
                autoComplete="off"
              />
            </label>
          </div>

          <label className="mt-2 block text-xs font-medium text-muted">
            Niche / audience notes
            <input
              className="input mt-1"
              value={niche}
              onChange={(event) => setNiche(event.target.value)}
              placeholder="What you teach and who follows you"
            />
          </label>

          <label className="mt-2 block text-xs font-medium text-muted">
            Audience notes
            <textarea
              className="input mt-1 min-h-[76px] py-2 leading-6"
              value={audienceNotes}
              onChange={(event) => setAudienceNotes(event.target.value)}
              placeholder="What they already know, what they keep asking for."
            />
          </label>

          <label className="mt-2 block text-xs font-medium text-muted">
            Samples (one caption, script, or bio per line)
            <textarea
              className="input mt-1 min-h-[132px] py-2 leading-6"
              value={samples}
              onChange={(event) => setSamples(event.target.value)}
              placeholder={"Paste 2–5 real captions or a reel transcript.\nSeparate each sample with a blank line."}
            />
          </label>

          <button
            type="button"
            className="btn-primary mt-3 w-full sm:w-auto"
            onClick={() => void extractProfile()}
            disabled={extracting || adapting}
          >
            {extracting
              ? "Extracting voice…"
              : profile
                ? "Re-extract voice profile"
                : "Extract voice & adapt chapters"}
          </button>
        </div>

        <div className="card min-w-0 p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <h3 className="font-serif text-lg">Adapt chapters</h3>
            <span className="badge">
              {written.length === 0 ? "No chapters written" : `${adaptedCount}/${written.length} adapted`}
            </span>
          </div>
          <p className="mt-1 text-xs leading-5 text-muted">
            One chapter per request keeps every call fast and saved. Stop between chapters any time
            and the finished ones stay adapted.
          </p>

          {written.length > 0 ? (
            <div className="mt-3">
              <label htmlFor="adapt-chapter" className="block text-xs font-medium text-muted">
                Chapter
                <select
                  id="adapt-chapter"
                  className="input mt-1"
                  value={String(selectedIndex)}
                  onChange={(event) => setSelectedChapter(event.target.value)}
                  disabled={adapting || extracting}
                >
                  {written.map((chapter) => (
                    <option key={chapter.chapterIndex} value={String(chapter.chapterIndex)}>
                      {chapter.chapterIndex}. {chapter.title}
                      {adaptedIndexes.includes(chapter.chapterIndex) ? " — adapted" : ""}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          ) : null}

          <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            <button
              type="button"
              className="btn-primary w-full sm:w-auto"
              onClick={() => void runAdaptation(unadapted.map((chapter) => chapter.chapterIndex))}
              disabled={adapting || extracting || !profile || unadapted.length === 0}
            >
              {adapting
                ? "Adapting…"
                : unadapted.length > 0
                  ? `Adapt remaining chapters (${unadapted.length})`
                  : "All written chapters adapted"}
            </button>
            <button
              type="button"
              className="btn-secondary w-full sm:w-auto"
              onClick={() => void runAdaptation([selectedIndex])}
              disabled={adapting || extracting || !profile || written.length === 0}
            >
              Adapt selected chapter
            </button>
            {adapting ? (
              <button type="button" className="btn-secondary w-full sm:w-auto" onClick={stopRun}>
                Stop
              </button>
            ) : null}
          </div>

          {!profile ? (
            <p className="mt-2 text-xs leading-5 text-muted">
              Extract a voice profile first. Adaptation needs the tone, cadence, and vocabulary it
              produces.
            </p>
          ) : null}

          {adapting ? (
            <p className="mt-2 text-xs font-medium text-ink">
              {adaptedThisPass} of {passTargets.length} adapted this pass.
            </p>
          ) : null}

          {failed ? (
            <div className="mt-3 rounded-lg border border-[#E6C9C4] bg-[#FBF0EE] px-3 py-2">
              <p className="text-xs leading-5 text-[#8C3A2B]">
                Chapter {failed.index} failed: {failed.message}
              </p>
              <button
                type="button"
                className="btn-secondary mt-2 w-full border-[#E6C9C4] sm:w-auto"
                onClick={() => void runAdaptation([failed.index])}
                disabled={adapting || extracting}
              >
                Retry chapter {failed.index}
              </button>
            </div>
          ) : null}
        </div>
      </div>

      {profile ? (
        <div className="card mt-3 min-w-0 p-4 sm:p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="font-serif text-lg">
              {profile.name || profile.handle || "Voice profile"}
            </h3>
            <span className="text-[11px] text-muted">
              {profile.sampleCount} samples · {profile.provider ?? "AI"} {profile.model ?? ""}
            </span>
          </div>
          {profile.cadence ? (
            <p className="mt-2 text-sm leading-6 text-muted">{profile.cadence}</p>
          ) : null}
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <Chips label="Tone" values={profile.toneTraits} />
            <Chips label="Vocabulary" values={profile.vocabulary} />
            <Chips label="Recurring phrases" values={profile.signaturePhrases} />
            <Chips label="Hooks" values={profile.hooks} />
          </div>
          {profile.audienceFraming ? (
            <p className="mt-3 text-sm leading-6 text-ink">
              <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
                Audience framing ·{" "}
              </span>
              {profile.audienceFraming}
            </p>
          ) : null}
          <Chips label="Never use" values={profile.doNotUse} />
        </div>
      ) : null}

      {written.length > 0 ? (
        <div className="card mt-3 min-w-0 p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="font-serif text-lg">Adapted chapters</h3>
              <p className="mt-1 text-xs leading-5 text-muted">
                Read or edit any adapted chapter. Saving re-checks every link against the verified
                research, so a hallucinated URL cannot slip in.
              </p>
            </div>
            <span className="badge">{adaptedCount} adapted</span>
          </div>

          <div className="mt-3 space-y-2">
            {written.map((chapter) => {
              const isAdapted = adaptedIndexes.includes(chapter.chapterIndex);
              const isEditing = editing === chapter.chapterIndex;
              return (
                <article key={chapter.id} className="min-w-0 rounded-lg border border-line bg-paper p-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-accent">
                        Chapter {String(chapter.chapterIndex).padStart(2, "0")}
                      </p>
                      <h4 className="mt-0.5 break-words font-serif text-base leading-snug">
                        {chapter.title}
                      </h4>
                    </div>
                    <span
                      className={cn(
                        "shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-semibold",
                        isAdapted
                          ? "border-[#BFDCCF] bg-accentSoft text-accent"
                          : "border-line bg-[#F6F4F0] text-muted",
                      )}
                    >
                      {isAdapted ? "Adapted" : "Original"}
                    </span>
                  </div>

                  {!isEditing ? (
                    <>
                      <p className="mt-1.5 line-clamp-3 break-words text-xs leading-5 text-muted">
                        {chapter.contentMarkdown.replace(/[#*>_`|-]/g, " ").replace(/\s+/g, " ").slice(0, 280)}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          className="btn-secondary w-full sm:w-auto"
                          onClick={() => setEditing(isEditing ? null : chapter.chapterIndex)}
                        >
                          Read &amp; edit
                        </button>
                        <button
                          type="button"
                          className="btn-secondary w-full sm:w-auto"
                          onClick={() => void runAdaptation([chapter.chapterIndex])}
                          disabled={adapting || extracting || !profile}
                        >
                          Re-adapt
                        </button>
                        <span className="text-xs text-muted">
                          {countWords(chapter.contentMarkdown).toLocaleString("en-US")} words ·{" "}
                          {chapter.citations.length} citation
                          {chapter.citations.length === 1 ? "" : "s"}
                        </span>
                      </div>
                    </>
                  ) : (
                    <ChapterEditor
                      key={`${chapter.chapterIndex}-${chapter.updatedAt}`}
                      chapter={chapter}
                      saving={savingEdit}
                      onCancel={() => setEditing(null)}
                      onSave={(payload) => saveChapter(chapter.chapterIndex, payload)}
                    />
                  )}
                </article>
              );
            })}
          </div>
        </div>
      ) : null}

      <div className="card mt-3 min-w-0 p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="font-serif text-lg">7-day launch kit</h3>
            <p className="mt-1 text-xs leading-5 text-muted">
              Daily plan, outreach emails with a follow-up nudge, reels, captions, story prompts,
              FAQs, and a transparent disclosure. Every block copies in one tap.
            </p>
          </div>
          <button
            type="button"
            className="btn-primary w-full sm:w-auto"
            onClick={() => void generateKit()}
            disabled={buildingKit || !project.outline}
          >
            {buildingKit ? "Building launch kit…" : kit ? "Rebuild launch kit" : "Generate 7-day launch kit"}
          </button>
        </div>

        {!kit ? (
          <p className="mt-3 text-sm leading-6 text-muted">
            Nothing generated yet. The kit uses the ebook outline, your voice profile, and the
            verified sources already in this project.
          </p>
        ) : (
          <div className="mt-4 space-y-4">
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {kit.days.map((day) => (
                <article key={day.day} className="min-w-0 rounded-lg border border-line bg-[#FBFAF8] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-accent">
                      Day {day.day}
                    </span>
                    <span className="badge">{day.channel}</span>
                  </div>
                  <p className="mt-1.5 text-sm font-semibold leading-5">{day.objective}</p>
                  <p className="mt-1 text-xs leading-5 text-muted">{day.angle}</p>
                  <p className="mt-1.5 text-xs leading-5 text-ink">
                    <span className="text-muted">Asset · </span>
                    {day.asset}
                  </p>
                  <CopyButton
                    className="mt-2 w-full"
                    label="Copy day"
                    text={`Day ${day.day} — ${day.objective}\nChannel: ${day.channel}\nAngle: ${day.angle}\nAsset: ${day.asset}`}
                  />
                </article>
              ))}
            </div>

            {kit.pitches.length > 0 ? (
              <div className="min-w-0">
                <h4 className="text-sm font-semibold">Outreach &amp; collab pitches</h4>
                <div className="mt-2 space-y-2">
                  {kit.pitches.map((pitch, index) => (
                    <article
                      key={`${pitch.subject}-${index}`}
                      className="min-w-0 rounded-lg border border-line bg-paper p-3"
                    >
                      <p className="break-words text-sm font-semibold">{pitch.subject}</p>
                      <pre className="mt-1.5 whitespace-pre-wrap break-words font-sans text-xs leading-6 text-ink">
                        {pitch.body}
                      </pre>
                      <div className="mt-2 flex flex-wrap gap-2">
                        <CopyButton label="Copy email" text={pitchCopy(pitch)} />
                      </div>
                      {pitch.followUpBody ? (
                        <div className="mt-3 border-t border-line pt-3">
                          <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
                            Gentle follow-up
                            {pitch.followUpSubject ? ` · ${pitch.followUpSubject}` : ""}
                          </p>
                          <pre className="mt-1 whitespace-pre-wrap break-words font-sans text-xs leading-6 text-ink">
                            {pitch.followUpBody}
                          </pre>
                          <CopyButton
                            className="mt-2"
                            label="Copy follow-up"
                            text={followUpCopy(pitch)}
                          />
                        </div>
                      ) : null}
                    </article>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="grid gap-3 md:grid-cols-2">
              {kit.assets.reels.length > 0 ? (
                <div className="min-w-0 rounded-lg border border-line p-3">
                  <h4 className="text-sm font-semibold">Short-form video / Reels scripts</h4>
                  <ul className="mt-2 space-y-3">
                    {kit.assets.reels.map((reel) => (
                      <li key={reel.title} className="min-w-0">
                        <p className="text-xs font-semibold">{reel.title}</p>
                        <p className="mt-0.5 whitespace-pre-wrap break-words text-xs leading-5 text-muted">
                          {reel.script}
                        </p>
                        <CopyButton
                          className="mt-1.5"
                          label="Copy script"
                          text={`${reel.title}\n\n${reel.script}`}
                        />
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {kit.assets.captions.length > 0 ? (
                <div className="min-w-0 rounded-lg border border-line p-3">
                  <h4 className="text-sm font-semibold">Captions</h4>
                  <ul className="mt-2 space-y-2">
                    {kit.assets.captions.map((caption, index) => (
                      <li key={`caption-${index}`} className="min-w-0">
                        <p className="break-words text-xs leading-5">{caption}</p>
                        <CopyButton
                          className="mt-1.5"
                          label="Copy caption"
                          text={caption}
                        />
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {kit.assets.emailNotes.length > 0 ? (
                <div className="min-w-0 rounded-lg border border-line p-3">
                  <h4 className="text-sm font-semibold">Email list notes</h4>
                  <ul className="mt-2 space-y-2">
                    {kit.assets.emailNotes.map((note, index) => (
                      <li key={`email-${index}`} className="min-w-0">
                        <p className="break-words text-xs leading-5">{note}</p>
                        <CopyButton className="mt-1.5" label="Copy note" text={note} />
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {kit.assets.storyPrompts.length > 0 ? (
                <div className="min-w-0 rounded-lg border border-line p-3">
                  <h4 className="text-sm font-semibold">Story prompts</h4>
                  <ul className="mt-2 space-y-2">
                    {kit.assets.storyPrompts.map((prompt, index) => (
                      <li key={`story-${index}`} className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                        <p className="min-w-0 break-words text-xs leading-5">{prompt}</p>
                        <CopyButton label="Copy" text={prompt} />
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>

            {kit.assets.faqs.length > 0 ? (
              <div className="min-w-0 rounded-lg border border-line p-3">
                <h4 className="text-sm font-semibold">FAQs</h4>
                <div className="mt-2 space-y-3">
                  {kit.assets.faqs.map((faq) => (
                    <div key={faq.question} className="min-w-0">
                      <p className="text-xs font-semibold">{faq.question}</p>
                      <p className="mt-0.5 text-xs leading-5 text-muted">{faq.answer}</p>
                      <CopyButton
                        className="mt-1.5"
                        label="Copy Q&A"
                        text={`Q: ${faq.question}\nA: ${faq.answer}`}
                      />
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="rounded-lg border border-[#BFDCCF] bg-accentSoft px-3 py-2.5">
              <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-accent">
                Partnership &amp; disclosure
              </p>
              <p className="mt-1 text-xs leading-5 text-accent">{kit.assets.disclosure}</p>
              <CopyButton className="mt-2" label="Copy disclosure" text={kit.assets.disclosure} />
            </div>

            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
              <span>
                Publish the listing in the <span className="font-semibold text-ink">Whop Store</span>{" "}
                step, then rebuild the kit to include the real checkout link.
              </span>
              <Link
                href="/settings"
                className="inline-flex min-h-11 items-center font-semibold text-accent hover:underline"
              >
                Add a Whop key
              </Link>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
