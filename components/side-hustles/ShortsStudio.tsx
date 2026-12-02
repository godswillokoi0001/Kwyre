"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import type { ShortScene, ShortsScript } from "@/lib/sideHustles/shorts";
import type { SideHustleProject } from "@/lib/types";
import { cn } from "@/lib/cn";
import {
  DownloadPackButton,
  json,
  OutreachCard,
  WhopPushCard,
} from "./shared";

interface ShortsOutput {
  script?: ShortsScript;
  srt?: string;
  productionSheet?: string;
  scriptSource?: string;
  scriptNote?: string;
  searchSignals?: { title: string; url: string; domain: string }[];
  searchProviders?: string[];
  visualCounts?: { ai?: number; flux?: number; pixabay?: number; unsplash?: number; storyboard?: number };
}

export function ShortsStudio({ initialProject }: { initialProject: SideHustleProject | null }) {
  const initialInput = (initialProject?.input ?? {}) as Record<string, unknown>;
  const [project, setProject] = useState(initialProject);
  const [topic, setTopic] = useState(typeof initialInput.topic === "string" ? initialInput.topic : "");
  const [audience, setAudience] = useState(
    typeof initialInput.audience === "string" ? initialInput.audience : "",
  );
  const [angle, setAngle] = useState(typeof initialInput.angle === "string" ? initialInput.angle : "");
  const [busy, setBusy] = useState<"script" | "assemble" | "render" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [ffmpeg, setFfmpeg] = useState<{ available: boolean; note: string } | null>(null);
  const [playing, setPlaying] = useState(false);
  const [voice, setVoice] = useState(false);
  const [sceneIndex, setSceneIndex] = useState(0);
  const timer = useRef<number | null>(null);

  const output = (project?.output ?? {}) as ShortsOutput;
  const script = output.script;
  const scenes = useMemo(() => script?.scenes ?? [], [script]);

  useEffect(() => {
    let cancelled = false;
    json<{ available: boolean; note: string }>("/api/side-hustles/shorts/render")
      .then((data) => {
        if (!cancelled) setFfmpeg(data);
      })
      .catch(() => {
        if (!cancelled) {
          setFfmpeg({
            available: false,
            note: "MP4 rendering needs ffmpeg on the host. The browser preview and ZIP pack still work.",
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!playing || scenes.length === 0) return;
    timer.current = window.setInterval(() => {
      setSceneIndex((current) => {
        if (current + 1 >= scenes.length) {
          setPlaying(false);
          return current;
        }
        return current + 1;
      });
    }, 3_200);
    return () => {
      if (timer.current) window.clearInterval(timer.current);
    };
  }, [playing, scenes.length]);

  useEffect(() => {
    if (!playing || !voice || scenes.length === 0) return;
    const scene = scenes[sceneIndex];
    if (!scene || typeof window === "undefined" || !window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(scene.line);
    utterance.rate = 1.05;
    window.speechSynthesis.speak(utterance);
    return () => window.speechSynthesis.cancel();
  }, [playing, voice, sceneIndex, scenes]);

  async function generateScript() {
    if (topic.trim().length < 3) {
      setError("Add a topic for the Short.");
      return;
    }
    setBusy("script");
    setError(null);
    setNotice(null);
    try {
      const data = await json<{ project: SideHustleProject; note: string }>(
        "/api/side-hustles/shorts/script",
        {
          method: "POST",
          body: JSON.stringify({ topic, audience, angle, projectId: project?.id ?? null }),
        },
      );
      setProject(data.project);
      setSceneIndex(0);
      setPlaying(false);
      setNotice(data.note);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function assemble() {
    if (!project) return;
    setBusy("assemble");
    setError(null);
    setNotice(null);
    try {
      const data = await json<{
        project: SideHustleProject;
        counts: { ai?: number; flux?: number; pixabay?: number; unsplash?: number; storyboard?: number };
      }>("/api/side-hustles/shorts/assemble", {
        method: "POST",
        body: JSON.stringify({ projectId: project.id }),
      });
      setProject(data.project);
      setSceneIndex(0);
      setPlaying(false);
      const aiCount = data.counts.ai ?? data.counts.flux ?? 0;
      const stockCount = (data.counts.pixabay ?? 0) + (data.counts.unsplash ?? 0);
      const boardCount = data.counts.storyboard ?? 0;
      setNotice(
        `Visuals ready — ${aiCount} AI, ${stockCount} stock, ${boardCount} storyboard frames. The .srt is generated.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function renderMp4() {
    if (!project) return;
    setBusy("render");
    setError(null);
    try {
      const res = await fetch(`/api/side-hustles/shorts/render?id=${project.id}`, { method: "POST" });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(data?.error ?? `Render failed (${res.status}).`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `short-${project.id.slice(0, 8)}.mp4`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 4_000);
      setNotice("MP4 rendered and downloaded.");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  function reset() {
    setProject(null);
    setTopic("");
    setAudience("");
    setAngle("");
    setPlaying(false);
    setSceneIndex(0);
    setError(null);
    setNotice(null);
  }

  const current = scenes[sceneIndex];

  return (
    <div className="pb-4">
      <Link
        href="/side-hustles"
        className="inline-flex min-h-11 items-center text-xs font-semibold text-muted hover:text-ink"
      >
        ← Side hustles
      </Link>

      <div className="mt-4">
        <p className="label">Faceless Shorts builder</p>
        <h1 className="mt-2 font-serif text-3xl leading-tight">A 35-second Short, start to caption file.</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">
          One retention script, six scenes, a production sheet, and a real .srt. Visuals come from
          Cloudflare FLUX, Pixabay, Unsplash, Pollinations, or clean storyboard art — never a crashed pipeline.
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
      {notice ? (
        <div className="mt-4 flex items-start justify-between gap-3 rounded-lg border border-[#BFDCCF] bg-accentSoft px-3 py-2.5 text-sm text-accent">
          <span className="min-w-0 break-words">{notice}</span>
          <button type="button" className="shrink-0 text-xs font-semibold" onClick={() => setNotice(null)}>
            Dismiss
          </button>
        </div>
      ) : null}

      <section className="card mt-4 p-4 sm:p-5">
        <h2 className="font-serif text-lg">Step 1 · Topic &amp; script</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="block text-xs font-medium text-muted">
            Topic
            <input
              className="input mt-1"
              value={topic}
              onChange={(event) => setTopic(event.target.value.slice(0, 140))}
              placeholder="why freelance quotes get ignored"
            />
          </label>
          <label className="block text-xs font-medium text-muted">
            Audience
            <input
              className="input mt-1"
              value={audience}
              onChange={(event) => setAudience(event.target.value.slice(0, 140))}
              placeholder="new freelancers"
            />
          </label>
          <label className="block text-xs font-medium text-muted sm:col-span-2">
            Angle (optional)
            <input
              className="input mt-1"
              value={angle}
              onChange={(event) => setAngle(event.target.value.slice(0, 180))}
              placeholder="a 3-line rewrite that gets a reply"
            />
          </label>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" className="btn-primary w-full sm:w-auto" onClick={() => void generateScript()} disabled={busy !== null}>
            {busy === "script" ? "Writing script…" : project ? "Regenerate script" : "Generate script"}
          </button>
          {project ? (
            <button type="button" className="btn-secondary w-full sm:w-auto" onClick={reset}>
              Start another Short
            </button>
          ) : null}
        </div>
      </section>

      {project && script ? (
        <>
          <section className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,340px)_minmax(0,1fr)]">
            <div className="card p-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-serif text-lg">9:16 preview</h2>
                <span className="badge">{script.totalSeconds}s</span>
              </div>

              <div className="relative mx-auto mt-3 aspect-[9/16] w-full max-w-[300px] overflow-hidden rounded-xl border border-line bg-[#111214]">
                {current?.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={current.imageUrl}
                    alt={`Scene ${sceneIndex + 1}`}
                    className="absolute inset-0 h-full w-full object-cover"
                  />
                ) : (
                  <div className="absolute inset-0 bg-[linear-gradient(160deg,#0F6E4F,#111214)]" />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-[#111214]/90 via-transparent to-[#111214]/30" />
                <div className="absolute inset-x-0 top-3 flex gap-1 px-3">
                  {scenes.map((scene, index) => (
                    <span
                      key={scene.index}
                      className={cn(
                        "h-1 flex-1 rounded-full",
                        index <= sceneIndex ? "bg-white" : "bg-white/30",
                      )}
                    />
                  ))}
                </div>
                <div className="absolute inset-x-0 bottom-0 p-4">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#CFE6DB]">
                    Scene {sceneIndex + 1} / {scenes.length}
                  </p>
                  <p className="mt-1 text-center text-2xl font-bold leading-tight text-white drop-shadow">
                    {current?.caption}
                  </p>
                  <p className="mt-2 line-clamp-3 text-center text-[11px] leading-5 text-white/80">
                    {current?.line}
                  </p>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => {
                    if (playing) {
                      setPlaying(false);
                      window.speechSynthesis?.cancel();
                    } else {
                      if (sceneIndex >= scenes.length - 1) setSceneIndex(0);
                      setPlaying(true);
                    }
                  }}
                >
                  {playing ? "Pause" : "Play preview"}
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => {
                    setSceneIndex((currentIndex) => (currentIndex + 1) % scenes.length);
                    setPlaying(false);
                  }}
                >
                  Next scene
                </button>
              </div>
              <label className="mt-2 flex min-h-11 items-center justify-center gap-2 text-[11px] font-medium text-muted">
                <input
                  type="checkbox"
                  checked={voice}
                  onChange={(event) => setVoice(event.target.checked)}
                  className="h-4 w-4 accent-[#0F6E4F]"
                />
                Browser voiceover (Web Speech)
              </label>
            </div>

            <div className="card min-w-0 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-serif text-lg">{script.title}</h2>
                  <p className="mt-1 text-xs text-muted">
                    {output.scriptSource === "ai" ? "AI script" : "Keyless template"} · {output.scriptNote}
                  </p>
                </div>
                {output.visualCounts ? (
                  <span className="badge">
                    {output.visualCounts.ai ?? output.visualCounts.flux ?? 0} AI ·{" "}
                    {(output.visualCounts.pixabay ?? 0) + (output.visualCounts.unsplash ?? 0)} stock ·{" "}
                    {output.visualCounts.storyboard ?? 0} board
                  </span>
                ) : null}
              </div>

              {output.searchSignals?.length ? (
                <div className="mt-3 rounded-lg border border-line bg-[#F8F6F2] p-2.5">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
                    Public angle signals · {output.searchProviders?.join(", ") || "search"}
                  </p>
                  <ul className="mt-1 space-y-1">
                    {output.searchSignals.slice(0, 4).map((signal) => (
                      <li key={signal.url} className="break-words text-[11px] leading-5">
                        <a
                          href={signal.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-medium text-accent hover:underline"
                        >
                          {signal.title}
                        </a>{" "}
                        <span className="text-muted">· {signal.domain}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-1 text-[10px] leading-4 text-muted">
                    Context from public search, not view or revenue data.
                  </p>
                </div>
              ) : null}

              <ol className="mt-3 space-y-2">
                {scenes.map((scene: ShortScene, index) => (
                  <li
                    key={scene.index}
                    className={cn(
                      "rounded-lg border p-2.5",
                      index === sceneIndex ? "border-accent bg-accentSoft" : "border-line bg-[#F8F6F2]",
                    )}
                  >
                    <div className="flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-[0.1em] text-muted">
                      <span>
                        Scene {scene.index} · {scene.start}–{scene.end}s
                      </span>
                      <span>{scene.caption}</span>
                    </div>
                    <p className="mt-1 break-words text-xs leading-5">{scene.line}</p>
                    {scene.imageSource ? (
                      <p className="mt-1 text-[10px] text-muted">Visual: {scene.imageSource}</p>
                    ) : null}
                  </li>
                ))}
              </ol>

              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  className="btn-primary w-full sm:w-auto"
                  onClick={() => void assemble()}
                  disabled={busy !== null}
                >
                  {busy === "assemble" ? "Assembling visuals…" : output.srt ? "Re-assemble visuals" : "Assemble visuals + .srt"}
                </button>
                {output.srt ? (
                  <a href={`/api/side-hustles/${project.id}/srt`} className="btn-secondary w-full sm:w-auto">
                    Download .srt
                  </a>
                ) : null}
                {output.srt ? <DownloadPackButton projectId={project.id} /> : null}
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  className="btn-secondary w-full sm:w-auto"
                  onClick={() => void renderMp4()}
                  disabled={busy !== null || !ffmpeg?.available || !output.srt}
                >
                  {busy === "render" ? "Rendering…" : "Render MP4"}
                </button>
                <p className="text-[10px] leading-4 text-muted">{ffmpeg?.note ?? "Checking ffmpeg…"}</p>
              </div>
            </div>
          </section>

          <div className="mt-4 grid gap-4">
            <OutreachCard
              outreach={project.outreachCopy}
              note="Replace the channel reference with the actual video you are repurposing."
            />
            <WhopPushCard project={project} defaultPrice={149} onProject={setProject} />
          </div>
        </>
      ) : null}
    </div>
  );
}
