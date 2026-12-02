"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { LiveActionLoader } from "@/components/LiveActionLoader";
import type { ProgressStage } from "@/lib/ui/useDynamicProgress";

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
  const [niche, setNiche] = useState("");
  const [busyMode, setBusyMode] = useState<"manual" | "autobuild" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const controllerRef = useRef<AbortController | null>(null);

  async function start(mode: "manual" | "autobuild") {
    const controller = new AbortController();
    controllerRef.current = controller;
    setBusyMode(mode);
    setError(null);
    try {
      const res = await fetch("/api/ebooks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nicheQuery: niche.trim() || null }),
        signal: controller.signal,
      });
      const data = (await res.json()) as { project?: { id: string }; error?: string };
      if (!res.ok || !data.project) throw new Error(data.error ?? "Could not create the project.");
      router.push(
        mode === "autobuild"
          ? `/ebooks/${data.project.id}?autobuild=1`
          : `/ebooks/${data.project.id}`,
      );
    } catch (err) {
      if (isAbortError(err)) return;
      setError(err instanceof Error ? err.message : String(err));
      setBusyMode(null);
    } finally {
      if (controllerRef.current === controller) controllerRef.current = null;
    }
  }

  function cancel() {
    controllerRef.current?.abort();
    controllerRef.current = null;
    setBusyMode(null);
  }

  const busy = busyMode !== null;

  return (
    <div className="card mt-6 p-5 sm:p-6">
      <label htmlFor="niche" className="label">
        Niche or seed (optional)
      </label>
      <p className="mt-1 text-sm leading-6 text-muted">
        Leave it blank to let the Blue-Ocean hunter discover a verified high-demand,
        very-low-competition opportunity (Score &gt;= 89), or enter your own topic.
      </p>
      <div className="mt-3 flex flex-col gap-2.5 sm:flex-row">
        <input
          id="niche"
          className="input min-h-11"
          value={niche}
          onChange={(event) => setNiche(event.target.value)}
          placeholder="e.g. AI workflow automation for solo clinics"
          maxLength={160}
          disabled={busy}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !busy) void start("manual");
          }}
        />
        <button
          type="button"
          className="btn-primary min-h-11 shrink-0"
          onClick={() => void start("autobuild")}
          disabled={busy}
        >
          {busyMode === "autobuild"
            ? "Launching Auto-Build…"
            : "Auto-Build Best Ebook (Score >= 89)"}
        </button>
        <button
          type="button"
          className="btn-secondary min-h-11 shrink-0"
          onClick={() => void start("manual")}
          disabled={busy}
        >
          {busyMode === "manual" ? "Creating…" : "Create workspace"}
        </button>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        {SUGGESTIONS.map((suggestion) => (
          <button
            key={suggestion}
            type="button"
            className="min-h-11 rounded-full border border-line bg-[#F7F5F1] px-3.5 text-xs text-muted hover:border-accent hover:text-accent"
            disabled={busy}
            onClick={() => setNiche(suggestion)}
          >
            {suggestion}
          </button>
        ))}
      </div>

      {error ? (
        <p className="mt-4 rounded-lg border border-[#E6C9C4] bg-[#FBF0EE] px-3 py-2 text-sm text-[#8C3A2B]">
          {error}
        </p>
      ) : null}

      <LiveActionLoader
        title={
          busyMode === "autobuild"
            ? "Preparing 1-Click Auto-Build (Score >= 89)"
            : "Creating your Ebook Studio"
        }
        stages={CREATION_STAGES}
        isRunning={busy}
        onCancel={cancel}
      />

      <div className="mt-6 grid gap-3 border-t border-line pt-5 sm:grid-cols-3">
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
