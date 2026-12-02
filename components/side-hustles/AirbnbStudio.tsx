"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import type { PhotoAnalysis } from "@/lib/sideHustles/airbnb";
import type { PublicIdea } from "@/lib/sideHustles/ideas";
import type { SideHustleProject } from "@/lib/types";
import { cn } from "@/lib/cn";
import {
  DownloadPackButton,
  json,
  OutreachCard,
  WhopPushCard,
} from "./shared";

interface LocalPhoto {
  id: string;
  before: string;
  analysis?: PhotoAnalysis;
}

interface StoredPhoto {
  before: string;
  after: string;
  analysis: PhotoAnalysis;
  source?: string;
  note?: string;
}

const MAX_PHOTOS = 10;

async function compressPhoto(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error(`${file.name} is not an image.`);
  const url = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error(`${file.name} could not be opened.`));
      element.src = url;
    });
    const max = 1_400;
    const scale = Math.min(1, max / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas is not available in this browser.");
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.82);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function ScorePill({ score }: { score: number }) {
  return (
    <span
      className={cn(
        "rounded-full border px-2.5 py-1 text-[10px] font-semibold tabular-nums",
        score >= 78
          ? "border-[#BFDCCF] bg-accentSoft text-accent"
          : score >= 55
            ? "border-[#E6D9BF] bg-[#FBF6EC] text-[#7A5A25]"
            : "border-[#E6C9C4] bg-[#FBF0EE] text-[#8C3A2B]",
      )}
    >
      Score {score}
    </span>
  );
}

function Compare({
  before,
  after,
  index,
}: {
  before: string;
  after: string;
  index: number;
}) {
  const [position, setPosition] = useState(52);
  return (
    <div>
      <div className="relative aspect-[4/3] w-full overflow-hidden rounded-lg border border-line bg-[#EDEAE4]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={after} alt={`Enhanced listing photo ${index}`} className="absolute inset-0 h-full w-full object-cover" />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={before}
          alt={`Original listing photo ${index}`}
          className="absolute inset-0 h-full w-full object-cover"
          style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}
        />
        <span className="absolute left-2 top-2 rounded-full bg-[#111214]/70 px-2 py-1 text-[10px] font-semibold text-white">
          Before
        </span>
        <span className="absolute right-2 top-2 rounded-full bg-accent px-2 py-1 text-[10px] font-semibold text-white">
          After
        </span>
        <span
          aria-hidden="true"
          className="absolute inset-y-0 w-0.5 bg-white/90 shadow"
          style={{ left: `${position}%` }}
        />
        <input
          type="range"
          min={0}
          max={100}
          value={position}
          aria-label={`Before and after slider for photo ${index}`}
          onChange={(event) => setPosition(Number(event.target.value))}
          className="absolute inset-x-0 bottom-0 h-11 w-full cursor-ew-resize accent-white"
        />
      </div>
      <p className="mt-1 text-center text-[10px] text-muted">Drag the slider to compare</p>
    </div>
  );
}

export function AirbnbStudio({ initialProject }: { initialProject: SideHustleProject | null }) {
  const [project, setProject] = useState(initialProject);
  const [photos, setPhotos] = useState<LocalPhoto[]>([]);
  const [location, setLocation] = useState(
    typeof initialProject?.input?.location === "string" ? initialProject.input.location : "",
  );
  const [useCloudflare, setUseCloudflare] = useState(false);
  const [ideas, setIdeas] = useState<PublicIdea[]>([]);
  const [ideasNote, setIdeasNote] = useState<string | null>(null);
  const [ideasBusy, setIdeasBusy] = useState(false);
  const [mode, setMode] = useState<"analyze" | "enhance" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const stored = Array.isArray(project?.output?.photos)
    ? (project.output.photos as StoredPhoto[])
    : [];
  const summary = (project?.output?.summary ?? null) as
    | { count?: number; averageScore?: number; issues?: string[] }
    | null;

  async function addFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    setError(null);
    setNotice(null);
    const room = MAX_PHOTOS - photos.length;
    const selected = Array.from(files).slice(0, room);
    if (files.length > room) {
      setError(`A listing pack holds up to ${MAX_PHOTOS} photos. Extra files were skipped.`);
    }
    const added: LocalPhoto[] = [];
    for (const file of selected) {
      try {
        added.push({ id: crypto.randomUUID(), before: await compressPhoto(file) });
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    }
    if (added.length > 0) {
      setPhotos((current) => [...current, ...added]);
      setProject(null);
    }
    if (fileRef.current) fileRef.current.value = "";
  }

  async function analyze() {
    if (photos.length === 0) {
      setError("Add at least one listing photo first.");
      return;
    }
    setMode("analyze");
    setError(null);
    setNotice(null);
    try {
      const data = await json<{ analyses: { index: number; analysis: PhotoAnalysis }[] }>(
        "/api/side-hustles/airbnb/analyze",
        { method: "POST", body: JSON.stringify({ photos: photos.map((photo) => photo.before) }) },
      );
      setPhotos((current) =>
        current.map((photo, index) => ({
          ...photo,
          analysis: data.analyses.find((item) => item.index === index)?.analysis,
        })),
      );
      setNotice("Weak spots measured from real pixels. Nothing was generated or guessed.");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setMode(null);
    }
  }

  async function enhance() {
    const source = photos.length > 0 ? photos.map((photo) => photo.before) : stored.map((photo) => photo.before);
    if (source.length === 0) {
      setError("Add 1–10 listing photos first.");
      return;
    }
    setMode("enhance");
    setError(null);
    setNotice(null);
    try {
      const data = await json<{ project: SideHustleProject; skipped: number }>(
        "/api/side-hustles/airbnb/enhance",
        {
          method: "POST",
          body: JSON.stringify({
            photos: source,
            location,
            projectId: project?.id ?? null,
            useCloudflare,
          }),
        },
      );
      setProject(data.project);
      setPhotos([]);
      setNotice(
        `Enhanced ${source.length - data.skipped} photo${source.length - data.skipped === 1 ? "" : "s"}. Download the pack or send the outreach.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setMode(null);
    }
  }

  async function findIdeas() {
    if (location.trim().length < 2) {
      setError("Add a city or location first.");
      return;
    }
    setIdeasBusy(true);
    setError(null);
    try {
      const data = await json<{ ideas: PublicIdea[]; note: string }>(
        "/api/side-hustles/airbnb/ideas",
        { method: "POST", body: JSON.stringify({ location }) },
      );
      setIdeas(data.ideas);
      setIdeasNote(data.note);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setIdeasBusy(false);
    }
  }

  function startOver() {
    setProject(null);
    setPhotos([]);
    setLocation("");
    setIdeas([]);
    setIdeasNote(null);
    setError(null);
    setNotice(null);
  }

  return (
    <div className="pb-4">
      <Link
        href="/side-hustles"
        className="inline-flex min-h-11 items-center text-xs font-semibold text-muted hover:text-ink"
      >
        ← Side hustles
      </Link>

      <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="label">Airbnb photo pack</p>
          <h1 className="mt-2 font-serif text-3xl leading-tight">Fix the first photo. Win the click.</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">
            Upload 1–10 listing photos for a real brightness, contrast, warmth, and focus read.
            Enhancement preserves the actual room — no generated furniture, no invented views.
          </p>
        </div>
        {project ? (
          <button type="button" className="btn-secondary" onClick={startOver}>
            Start another set
          </button>
        ) : null}
      </div>

      {error ? (
        <div className="mt-4 flex items-start justify-between gap-3 rounded-lg border border-[#E6C9C4] bg-[#FBF0EE] px-3 py-2.5 text-sm text-[#8C3A2B]">
          <span className="min-w-0 break-words">{error}</span>
          <button type="button" className="shrink-0 text-xs font-semibold" onClick={() => setError(null)}>
            Dismiss
          </button>
        </div>
      ) : null}
      {notice ? (
        <div className="mt-4 flex items-start justify-between gap-3 rounded-lg border border-[#BFDCCF] bg-accentSoft px-3 py-2.5 text-sm text-accent">
          <span className="min-w-0 break-words">{notice}</span>
          <button type="button" className="shrink-0 text-xs font-semibold" onClick={() => setNotice(null)}>
            Dismiss
          </button>
        </div>
      ) : null}

      <section className="card mt-4 p-4 sm:p-5">
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-muted">
              City or listing location (optional)
              <input
                className="input mt-1"
                value={location}
                onChange={(event) => setLocation(event.target.value.slice(0, 120))}
                placeholder="Asheville, NC"
              />
            </label>
            <button
              type="button"
              className="btn-secondary mt-2 w-full sm:w-auto"
              onClick={() => void findIdeas()}
              disabled={ideasBusy || mode !== null}
            >
              {ideasBusy ? "Searching…" : "Find public listing ideas"}
            </button>
            <p className="mt-1 text-[11px] leading-5 text-muted">
              Optional: pulls public search examples for the city. Private listing data is never
              scraped, and photo analysis works without this.
            </p>
          </div>
          <div className="flex flex-col justify-end">
            <label className="flex min-h-11 items-center gap-2 rounded-lg border border-line bg-[#F8F6F2] px-3 text-xs font-medium">
              <input
                type="checkbox"
                checked={useCloudflare}
                onChange={(event) => setUseCloudflare(event.target.checked)}
                className="h-4 w-4 accent-[#0F6E4F]"
              />
              Try Cloudflare polish first (slower, optional)
            </label>
            <p className="mt-1 text-[11px] leading-5 text-muted">
              The built-in pipeline always runs as the fallback and keeps the room structure intact.
            </p>
          </div>
        </div>

        {ideasNote ? (
          <div className="mt-3 rounded-lg border border-line bg-[#F8F6F2] p-3">
            <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
              Public listing ideas · {location}
            </p>
            {ideas.length > 0 ? (
              <ul className="mt-2 space-y-1.5">
                {ideas.map((idea) => (
                  <li key={idea.url} className="break-words text-xs leading-5">
                    <a
                      href={idea.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-medium text-accent hover:underline"
                    >
                      {idea.title}
                    </a>{" "}
                    <span className="text-[10px] text-muted">· {idea.domain}</span>
                    {idea.snippet ? (
                      <p className="text-[10px] leading-4 text-muted">{idea.snippet}</p>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : null}
            <p className="mt-1 text-[10px] leading-4 text-muted">{ideasNote}</p>
          </div>
        ) : null}

        <div
          className="mt-3 flex min-h-24 flex-col items-center justify-center rounded-xl border border-dashed border-line bg-[#F8F6F2] p-4 text-center"
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault();
            void addFiles(event.dataTransfer.files);
          }}
        >
          <p className="text-sm font-semibold">Drop listing photos here</p>
          <p className="mt-1 text-[11px] text-muted">JPG, PNG, or WebP · up to {MAX_PHOTOS} photos</p>
          <button type="button" className="btn-secondary mt-3" onClick={() => fileRef.current?.click()}>
            Choose photos
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            className="sr-only"
            onChange={(event) => void addFiles(event.target.files)}
          />
        </div>

        {photos.length > 0 ? (
          <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-5">
            {photos.map((photo) => (
              <div key={photo.id} className="relative overflow-hidden rounded-lg border border-line">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photo.before} alt="Selected listing photo" className="aspect-square w-full object-cover" />
                <button
                  type="button"
                  aria-label="Remove photo"
                  className="absolute right-1 top-1 flex h-8 w-8 items-center justify-center rounded-full bg-[#111214]/75 text-xs text-white"
                  onClick={() => setPhotos((current) => current.filter((item) => item.id !== photo.id))}
                >
                  ×
                </button>
                {photo.analysis ? (
                  <span className="absolute bottom-1 left-1 rounded-full bg-[#111214]/75 px-1.5 py-0.5 text-[9px] font-semibold text-white">
                    {photo.analysis.score}
                  </span>
                ) : null}
              </div>
            ))}
          </div>
        ) : null}

        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            className="btn-secondary w-full sm:w-auto"
            onClick={() => void analyze()}
            disabled={mode !== null || photos.length === 0}
          >
            {mode === "analyze" ? "Measuring…" : "Analyze weak spots"}
          </button>
          <button
            type="button"
            className="btn-primary w-full sm:w-auto"
            onClick={() => void enhance()}
            disabled={mode !== null || (photos.length === 0 && stored.length === 0)}
          >
            {mode === "enhance"
              ? "Enhancing…"
              : `Enhance ${photos.length || stored.length} photo${(photos.length || stored.length) === 1 ? "" : "s"}`}
          </button>
        </div>
      </section>

      {photos.some((photo) => photo.analysis) ? (
        <section className="mt-4 grid gap-3 sm:grid-cols-2">
          {photos
            .filter((photo) => photo.analysis)
            .map((photo, index) => (
              <article key={photo.id} className="card p-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold">Photo {index + 1}</p>
                  <ScorePill score={photo.analysis?.score ?? 0} />
                </div>
                <div className="mt-2 flex flex-wrap gap-1 text-[10px] text-muted">
                  <span className="badge">Brightness {photo.analysis?.brightness}</span>
                  <span className="badge">Contrast {photo.analysis?.contrast}</span>
                  <span className="badge">Warmth {photo.analysis?.warmth}</span>
                  <span className="badge">Focus {photo.analysis?.sharpness}</span>
                </div>
                <ul className="mt-2 space-y-1 text-[11px] leading-5 text-muted">
                  {(photo.analysis?.issues ?? []).slice(0, 3).map((issue) => (
                    <li key={issue}>• {issue}</li>
                  ))}
                </ul>
                {photo.analysis?.fixes[0] ? (
                  <p className="mt-2 rounded-md bg-accentSoft px-2.5 py-1.5 text-[11px] leading-5 text-accent">
                    Fix: {photo.analysis.fixes[0]}
                  </p>
                ) : null}
              </article>
            ))}
        </section>
      ) : null}

      {project && stored.length > 0 ? (
        <>
          <section className="mt-6">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <h2 className="font-serif text-xl">Before / after</h2>
                <p className="mt-1 text-xs text-muted">
                  {project.title} · {summary?.count ?? stored.length} photos · average score{" "}
                  {summary?.averageScore ?? "—"}/100
                </p>
              </div>
              <DownloadPackButton projectId={project.id} />
            </div>

            <div className="mt-3 grid gap-4 lg:grid-cols-2">
              {stored.map((photo, index) => (
                <article key={`${project.id}-${index}`} className="card p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold">Photo {index + 1}</p>
                    <ScorePill score={photo.analysis.score} />
                  </div>
                  <div className="mt-2">
                    <Compare before={photo.before} after={photo.after} index={index + 1} />
                  </div>
                  <p className="mt-2 text-[10px] leading-4 text-muted">{photo.note}</p>
                </article>
              ))}
            </div>
          </section>

          {summary?.issues?.length ? (
            <section className="card mt-4 p-4">
              <h2 className="font-serif text-lg">What the set needed most</h2>
              <ul className="mt-2 grid gap-1 text-xs leading-5 text-muted sm:grid-cols-2">
                {summary.issues.map((issue) => (
                  <li key={issue}>• {issue}</li>
                ))}
              </ul>
            </section>
          ) : null}

          <div className="mt-4 grid gap-4">
            <OutreachCard
              outreach={project.outreachCopy}
              note="Replace the greeting with the host's name and confirm the photo count before sending."
            />
            <WhopPushCard project={project} defaultPrice={49} onProject={setProject} />
          </div>
        </>
      ) : null}
    </div>
  );
}
