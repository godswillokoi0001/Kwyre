"use client";

import { useState } from "react";
import Link from "next/link";
import { CopyButton } from "@/components/studio/shared";
import { gmailComposeUrl } from "@/lib/creators/links";
import { cn } from "@/lib/cn";
import type { SideHustleOutreach, SideHustleProject, SideHustleWhopState } from "@/lib/types";

export async function json<T>(url: string, init?: RequestInit): Promise<T> {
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
    throw new Error((data as { error?: string } | null)?.error || `Request failed (${res.status}).`);
  }
  return data as T;
}

export function svgSrc(svg: unknown): string {
  return typeof svg === "string" && svg.trim()
    ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
    : "";
}

export function whopStateOf(project: SideHustleProject | null): SideHustleWhopState | null {
  const value = project?.output?.whop;
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  return {
    mode: row.mode === "live" ? "live" : "preview",
    status:
      row.status === "published"
        ? "published"
        : row.status === "needs_attention"
          ? "needs_attention"
          : "preview",
    price: Number(row.price ?? 0) || 0,
    currency: typeof row.currency === "string" ? row.currency : "usd",
    productId: typeof row.productId === "string" ? row.productId : null,
    storeUrl: typeof row.storeUrl === "string" ? row.storeUrl : null,
    checkoutUrl: typeof row.checkoutUrl === "string" ? row.checkoutUrl : null,
    note: typeof row.note === "string" ? row.note : null,
    pushedAt: typeof row.pushedAt === "string" ? row.pushedAt : null,
  };
}

export function OutreachCard({
  outreach,
  emailTo,
  note,
}: {
  outreach: SideHustleOutreach | null;
  emailTo?: string | null;
  note?: string;
}) {
  if (!outreach) return null;
  const email = `Subject: ${outreach.subject}\n\n${outreach.body}`;

  return (
    <section className="card p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-serif text-lg">Ready-to-send outreach</h2>
          <p className="mt-1 text-xs leading-5 text-muted">
            {note ?? "Personalize the first line before sending. Nothing is sent automatically."}
          </p>
        </div>
        <span className="badge-accent">{outreach.offer}</span>
      </div>

      <div className="mt-3 rounded-lg border border-line bg-[#F8F6F2] p-3">
        <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">Email</p>
        <p className="mt-1 break-words text-sm font-semibold">{outreach.subject}</p>
        <pre className="mt-1 whitespace-pre-wrap break-words font-sans text-xs leading-6 text-ink">
          {outreach.body}
        </pre>
        <div className="mt-2 flex flex-wrap gap-2">
          <a
            href={gmailComposeUrl({ to: emailTo ?? "", subject: outreach.subject, body: outreach.body })}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-primary w-full sm:w-auto"
          >
            Open in Gmail
          </a>
          <CopyButton label="Copy email" text={email} />
        </div>
      </div>

      <div className="mt-3 rounded-lg border border-line bg-[#F8F6F2] p-3">
        <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">DM</p>
        <p className="mt-1 whitespace-pre-wrap break-words text-xs leading-6">{outreach.dm}</p>
        <CopyButton className="mt-2 w-full sm:w-auto" label="Copy DM" text={outreach.dm} />
      </div>
    </section>
  );
}

export function WhopPushCard({
  project,
  defaultPrice,
  onProject,
}: {
  project: SideHustleProject;
  defaultPrice: number;
  onProject: (project: SideHustleProject) => void;
}) {
  const [price, setPrice] = useState(String(whopStateOf(project)?.price ?? defaultPrice));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const state = whopStateOf(project);

  async function push() {
    setBusy(true);
    setError(null);
    try {
      const data = await json<{ project: SideHustleProject }>(
        `/api/side-hustles/${project.id}/whop`,
        { method: "POST", body: JSON.stringify({ price }) },
      );
      onProject(data.project);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="font-serif text-lg">Push package to Whop</h2>
          <p className="mt-1 text-xs leading-5 text-muted">
            Works without a key as a staged preview. A real product is created only when a Whop key
            is saved in Settings.
          </p>
        </div>
        <span
          className={cn(
            "rounded-full border px-2.5 py-1 text-[10px] font-semibold",
            state?.status === "published"
              ? "border-[#BFDCCF] bg-accentSoft text-accent"
              : state?.status === "needs_attention"
                ? "border-[#E6C9C4] bg-[#FBF0EE] text-[#8C3A2B]"
                : "border-line bg-[#F6F4F0] text-muted",
          )}
        >
          {state?.status === "published"
            ? "Live on Whop"
            : state?.status === "needs_attention"
              ? "Needs attention"
              : state
                ? "Staged preview"
                : "Not pushed"}
        </span>
      </div>

      <div className="mt-3 flex flex-wrap items-end gap-2">
        <label className="block text-xs font-medium text-muted">
          Package price (USD)
          <input
            className="input mt-1 w-32"
            inputMode="decimal"
            value={price}
            onChange={(event) => setPrice(event.target.value.replace(/[^0-9.]/g, ""))}
          />
        </label>
        <button type="button" className="btn-primary" onClick={() => void push()} disabled={busy}>
          {busy ? "Pushing…" : state?.status === "published" ? "Update Whop product" : "Push to Whop"}
        </button>
        <Link href="/settings" className="btn-secondary">
          Whop key
        </Link>
      </div>

      {state?.note ? <p className="mt-2 text-[11px] leading-5 text-muted">{state.note}</p> : null}
      {state?.storeUrl || state?.checkoutUrl ? (
        <div className="mt-2 flex flex-wrap gap-2">
          {state.storeUrl ? (
            <a
              href={state.storeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-secondary"
            >
              Open store ↗
            </a>
          ) : null}
          {state.checkoutUrl ? (
            <a
              href={state.checkoutUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-primary"
            >
              Checkout ↗
            </a>
          ) : null}
        </div>
      ) : null}
      {error ? (
        <p className="mt-2 rounded-md bg-[#FBF0EE] px-2.5 py-1.5 text-[11px] leading-5 text-[#8C3A2B]">
          {error}
        </p>
      ) : null}
    </section>
  );
}

export function DownloadPackButton({ projectId }: { projectId: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className="btn-primary"
      disabled={busy}
      onClick={() => {
        setBusy(true);
        window.location.href = `/api/side-hustles/${projectId}/pack`;
        window.setTimeout(() => setBusy(false), 2_000);
      }}
    >
      {busy ? "Preparing pack…" : "Download ZIP pack"}
    </button>
  );
}
