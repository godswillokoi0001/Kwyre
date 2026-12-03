"use client";

import { useState } from "react";
import type { EbookProject, ResearchIdea } from "@/lib/types";
import { cn } from "@/lib/cn";

export async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...(init?.headers ?? {}),
    },
  });
  const type = res.headers.get("content-type") ?? "";
  const data = type.includes("application/json") ? await res.json() : null;
  if (!res.ok) {
    const failure = data as {
      error?: unknown;
      stage?: unknown;
      code?: unknown;
      details?: unknown;
      hint?: unknown;
    } | null;
    const message =
      typeof failure?.error === "string" ? failure.error : `Request failed (${res.status}).`;
    const diagnostics = [
      typeof failure?.stage === "string" ? `Stage: ${failure.stage}` : null,
      typeof failure?.code === "string" ? `Code: ${failure.code}` : null,
      typeof failure?.details === "string" ? `Details: ${failure.details}` : null,
      typeof failure?.hint === "string" ? `Hint: ${failure.hint}` : null,
    ].filter((item): item is string => item !== null);
    throw new Error([message, ...diagnostics].join("\n"));
  }
  return data as T;
}

export function CopyButton({
  text,
  label = "Copy",
  className,
}: {
  text: string;
  label?: string;
  className?: string;
}) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  async function copy() {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const area = document.createElement("textarea");
        area.value = text;
        area.setAttribute("readonly", "true");
        area.style.position = "fixed";
        area.style.opacity = "0";
        document.body.appendChild(area);
        area.select();
        document.execCommand("copy");
        document.body.removeChild(area);
      }
      setState("copied");
      window.setTimeout(() => setState("idle"), 1600);
    } catch {
      setState("failed");
      window.setTimeout(() => setState("idle"), 2000);
    }
  }

  return (
    <button
      type="button"
      className={cn("btn-secondary", className)}
      onClick={() => void copy()}
      aria-label={`${label}: ${text.replace(/\s+/g, " ").slice(0, 60)}`}
    >
      {state === "copied" ? "Copied" : state === "failed" ? "Copy failed" : label}
    </button>
  );
}

export function selectedIdea(project: EbookProject): ResearchIdea | null {
  const ideas = project.research?.ideas ?? [];
  if (ideas.length === 0) return null;
  return (
    ideas.find((idea) => idea.topic === project.selectedTopic) ??
    (project.selectedTopic ? null : ideas[0])
  );
}

export function ScoreBar({
  label,
  value,
  tone = "accent",
}: {
  label: string;
  value: number;
  tone?: "accent" | "warm";
}) {
  return (
    <div>
      <div className="flex items-center justify-between text-[11px] font-medium text-muted">
        <span>{label}</span>
        <span className="tabular-nums text-ink">{value}</span>
      </div>
      <div className="meter mt-1">
        <span
          className={cn(tone === "accent" ? "bg-accent" : "bg-[#B08968]")}
          style={{ width: `${Math.max(2, Math.min(100, value))}%` }}
        />
      </div>
    </div>
  );
}

export function PanelHeading({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string;
  title: string;
  description: string;
}) {
  return (
    <div>
      <p className="label">{eyebrow}</p>
      <h2 className="mt-2 font-serif text-2xl leading-tight">{title}</h2>
      <p className="mt-1.5 max-w-2xl text-sm leading-6 text-muted">{description}</p>
    </div>
  );
}

export function EmptyPanel({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="card mt-5 flex flex-col items-start gap-3 p-6">
      <h3 className="font-serif text-lg">{title}</h3>
      <p className="max-w-xl text-sm leading-6 text-muted">{body}</p>
      {action}
    </div>
  );
}
