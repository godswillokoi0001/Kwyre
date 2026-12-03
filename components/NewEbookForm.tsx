"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { LiveActionLoader } from "@/components/LiveActionLoader";
import type { ProgressStage } from "@/lib/ui/useDynamicProgress";
import { notifyToast } from "@/lib/ui/toast";

const SUGGESTIONS = [
  "AI workflow automation for solo clinics",
  "home sourdough fermentation troubleshooting",
  "first-time landlord maintenance systems",
  "etsy digital product pricing and conversion",
];

const CREATION_STAGES: ProgressStage[] = [
  {
    key: "workspace",
    label: "Creating project workspace…",
    detail: "Saving your niche and opening a private workspace.",
    expectedSeconds: 4,
  },
  {
    key: "market",
    label: "Preparing Blue-Ocean hunter & studio…",
    detail: "Checking workspace keys and initializing live research.",
    expectedSeconds: 8,
  },
  {
    key: "studio",
    label: "Launching Ebook Studio…",
    detail: "Loading research, title lab, writing, design, and export tools.",
    expectedSeconds: 6,
  },
];

function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}

export function NewEbookForm() {
  const router = useRouter();
  const [seed, setSeed] = useState("");
  const [topic, setTopic] = useState("");
  const [audience, setAudience] = useState("");
  const [author, setAuthor] = useState("");
  const [busyMode, setBusyMode] = useState<"discover" | "topic" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const controllerRef = useRef<AbortController | null>(null);

  async function createProject(nicheQuery: string | null) {
    const controller = new AbortController();
    controllerRef.current = controller;
    const response = await fetch("/api/ebooks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nicheQuery }),
      signal: controller.signal,
    });
    const data = (await response.json().catch(() => ({}))) as {
      project?: { id: string };
      error?: string;
    };
    if (!response.ok || !data.project) {
      throw new Error(data.error ?? `Could not create the project (HTTP ${response.status}).`);
    }
    return data.project.id;
  }

  async function startDiscover() {
    setBusyMode("discover");
    setError(null);
    try {
      const id = await createProject(seed.trim() || null);
      router.push(`/ebooks/${id}?autobuild=1`);
    } catch (err) {
      if (isAbortError(err)) return;
      setError(err instanceof Error ? err.message : String(err));
      setBusyMode(null);
    } finally {
      if (controllerRef.current) controllerRef.current = null;
    }
  }

  async function startTopic() {
    if (topic.trim().length < 2) {
      setError("Add the topic or niche you want to build.");
      return;
    }
    setBusyMode("topic");
    setError(null);
    try {
      const id = await createProject(topic.trim());
      const patch: Record<string, string> = {};
      if (audience.trim()) patch.targetBuyer = audience.trim();
      if (author.trim()) patch.authorName = author.trim();
      if (Object.keys(patch).length > 0) {
        const response = await fetch(`/api/ebooks/${id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch),
        });
        if (!response.ok) {
          const data = (await response.json().catch(() => ({}))) as { error?: string };
          notifyToast(data.error || "Project saved, but the details did not apply.", "error");
        } else {
          notifyToast("Project created with your topic and reader.");
        }
      }
      router.push(`/ebooks/${id}`);
    } catch (err) {
      if (isAbortError(err)) return;
      setError(err instanceof Error ? err.message : String(err));
      setBusyMode(null);
    } finally {
      if (controllerRef.current) controllerRef.current = null;
    }
  }

  function cancel() {
    controllerRef.current?.abort();
    controllerRef.current = null;
    setBusyMode(null);
  }

  const busy = busyMode !== null;

  return (
    <div className="mt-6 grid gap-4 lg:grid-cols-2">
      <section className="card flex flex-col p-5 sm:p-6">
        <p className="badge-accent w-fit">Featured path</p>
        <h2 className="mt-3 font-serif text-2xl leading-tight">Auto-discover a trending pain point.</h2>
        <p className="mt-2 text-sm leading-6 text-muted">
          Leave the seed blank and the Blue-Ocean hunter scans live demand for a verified
          opportunity (score &ge; 89). Add a seed only if you want it sharpened.
        </p>

        <label htmlFor="seed" className="label mt-5">
          Niche seed (optional)
        </label>
        <input
          id="seed"
          className="input mt-1.5"
          value={seed}
          onChange={(event) => setSeed(event.target.value)}
          placeholder="e.g. AI workflow automation for solo clinics"
          maxLength={160}
          disabled={busy}
        />
        <div className="mt-3 flex flex-wrap gap-1.5">
          {SUGGESTIONS.slice(0, 2).map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              className="min-h-11 rounded-full border border-line bg-paper px-3 text-[11px] text-muted hover:border-accent hover:text-accent"
              disabled={busy}
              onClick={() => setSeed(suggestion)}
            >
              {suggestion}
            </button>
          ))}
        </div>

        <button
          type="button"
          className="btn-primary mt-5 w-full"
          onClick={() => void startDiscover()}
          disabled={busy}
        >
          {busyMode === "discover" ? "Launching…" : "Auto-Discover & Open Studio →"}
        </button>
      </section>

      <section className="card flex flex-col p-5 sm:p-6">
        <p className="badge w-fit">Your own topic</p>
        <h2 className="mt-3 font-serif text-2xl leading-tight">Start from a topic you already know.</h2>
        <p className="mt-2 text-sm leading-6 text-muted">
          Open Step 1 immediately with your niche. Every extra field is optional and saved with the
          project.
        </p>

        <div className="mt-5 space-y-3">
          <div>
            <label htmlFor="topic" className="label">
              Topic / niche
            </label>
            <input
              id="topic"
              className="input mt-1.5"
              value={topic}
              onChange={(event) => setTopic(event.target.value)}
              placeholder="freelance pricing for designers"
              maxLength={160}
              disabled={busy}
            />
          </div>
          <div>
            <label htmlFor="audience" className="label">
              Target reader (optional)
            </label>
            <input
              id="audience"
              className="input mt-1.5"
              value={audience}
              onChange={(event) => setAudience(event.target.value)}
              placeholder="new freelance designers under $2k/mo"
              maxLength={160}
              disabled={busy}
            />
          </div>
          <div>
            <label htmlFor="author" className="label">
              Author / brand name (optional)
            </label>
            <input
              id="author"
              className="input mt-1.5"
              value={author}
              onChange={(event) => setAuthor(event.target.value)}
              placeholder="Your name or studio"
              maxLength={80}
              disabled={busy}
            />
          </div>
        </div>

        <button
          type="button"
          className="btn-secondary mt-5 w-full border-accent/40 text-accent hover:bg-accentSoft"
          onClick={() => void startTopic()}
          disabled={busy}
        >
          {busyMode === "topic" ? "Creating…" : "Create & open Step 1 →"}
        </button>
      </section>

      {error ? (
        <p className="rounded-lg border border-[#E6C9C4] bg-[#FBF0EE] px-3 py-2 text-sm text-[#8C3A2B] lg:col-span-2">
          {error}
        </p>
      ) : null}

      <div className="lg:col-span-2">
        <LiveActionLoader
          title={
            busyMode === "discover"
              ? "Preparing 1-Click Auto-Build (Score >= 89)"
              : "Creating your Ebook Studio"
          }
          stages={CREATION_STAGES}
          isRunning={busy}
          onCancel={cancel}
        />
      </div>

      <div className="mt-2 grid gap-3 border-t border-line pt-5 sm:grid-cols-3 lg:col-span-2">
        {[
          [
            "1. Auto-Research (>= 89)",
            "Multi-round live buyer pain & marketplace gap hunter with anti-inflation scoring.",
          ],
          [
            "2. Auto-Title & Write",
            "Topic-locked titles and sequential chapters with verified inline citations.",
          ],
          [
            "3. Bespoke Magazine PDF",
            "Auto-matched editorial archetype, FLUX cover, and ready-to-sell export receipt.",
          ],
        ].map(([title, body]) => (
          <div key={title}>
            <p className="text-xs font-semibold text-ink">{title}</p>
            <p className="mt-1 text-xs leading-5 text-muted">{body}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
