"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { LiveActionLoader } from "@/components/LiveActionLoader";
import type { ProgressStage } from "@/lib/ui/useDynamicProgress";

const SUGGESTIONS = [
  "freelance client acquisition",
  "small business bookkeeping",
  "first-time landlord",
  "etsy digital product sellers",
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
    label: "Running initial market/niche check…",
    detail: "Checking buyer language and live evidence before the studio opens.",
    expectedSeconds: 8,
  },
  {
    key: "studio",
    label: "Preparing Ebook Studio…",
    detail: "Loading research, planning, writing, design, and export tools.",
    expectedSeconds: 6,
  },
];

function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}

export function NewEbookForm() {
  const router = useRouter();
  const [niche, setNiche] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const controllerRef = useRef<AbortController | null>(null);

  async function start() {
    const controller = new AbortController();
    controllerRef.current = controller;
    setBusy(true);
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
      router.push(`/ebooks/${data.project.id}`);
    } catch (err) {
      if (isAbortError(err)) return;
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    } finally {
      if (controllerRef.current === controller) controllerRef.current = null;
    }
  }

  function cancel() {
    controllerRef.current?.abort();
    controllerRef.current = null;
    setBusy(false);
  }

  return (
    <div className="card mt-6 p-5 sm:p-6">
      <label htmlFor="niche" className="label">
        Niche or seed (optional)
      </label>
      <p className="mt-1 text-sm leading-6 text-muted">
        Leave it blank to let the researcher pick an evergreen pain point and build four angles
        from live evidence.
      </p>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <input
          id="niche"
          className="input"
          value={niche}
          onChange={(event) => setNiche(event.target.value)}
          placeholder="e.g. bookkeeping for solo consultants"
          maxLength={160}
          disabled={busy}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !busy) void start();
          }}
        />
        <button type="button" className="btn-primary shrink-0" onClick={() => void start()} disabled={busy}>
          {busy ? "Creating…" : "Create workspace"}
        </button>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        {SUGGESTIONS.map((suggestion) => (
          <button
            key={suggestion}
            type="button"
            className="min-h-9 rounded-full border border-line bg-[#F7F5F1] px-3 text-xs text-muted hover:border-accent hover:text-accent"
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
        title="Creating your Ebook Studio"
        stages={CREATION_STAGES}
        isRunning={busy}
        onCancel={cancel}
      />

      <div className="mt-6 grid gap-3 border-t border-line pt-5 sm:grid-cols-3">
        {[
          ["1. Research", "Live Reddit threads and marketplace listings, with clickable sources."],
          ["2. Write", "One checkpointed chapter per call. Stop or regenerate any chapter."],
          ["3. Export", "Three print themes, AI or SVG cover, PDF or instant browser print."],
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
