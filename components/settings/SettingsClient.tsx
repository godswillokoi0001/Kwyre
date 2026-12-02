"use client";

import { useState } from "react";
import type { ExecutionLog, ProviderKeyPublic } from "@/lib/types";
import type { ProviderUiMeta } from "@/lib/settings";
import { cn } from "@/lib/cn";
import { ProviderCard } from "./ProviderCard";

type SettingsTab = "ai" | "search" | "media" | "store" | "receipts";

const TABS: { id: SettingsTab; label: string }[] = [
  { id: "ai", label: "AI Engines" },
  { id: "search", label: "Web Search" },
  { id: "media", label: "Media & PDF" },
  { id: "store", label: "Whop Store" },
  { id: "receipts", label: "Live Receipts" },
];

function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toISOString().slice(0, 19).replace("T", " ");
}

export function SettingsClient({
  providers,
  initialKeys,
  initialLogs,
  mode,
  supabaseAuth,
  keylessBanner,
}: {
  providers: ProviderUiMeta[];
  initialKeys: ProviderKeyPublic[];
  initialLogs: ExecutionLog[];
  mode: "local" | "supabase";
  supabaseAuth: boolean;
  keylessBanner: string;
}) {
  const [tab, setTab] = useState<SettingsTab>("ai");
  const [keys, setKeys] = useState(initialKeys);
  const [logs, setLogs] = useState(initialLogs);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const byGroup = (group: ProviderUiMeta["group"]) =>
    providers.filter((provider) => provider.group === group);
  const configured = keys.filter((key) => key.isActive).length;

  async function refreshLogs() {
    setRefreshing(true);
    setError(null);
    try {
      const res = await fetch("/api/settings/receipts?limit=100");
      const data = (await res.json()) as { logs?: ExecutionLog[]; error?: string };
      if (!res.ok) throw new Error(data.error ?? "Could not load receipts.");
      setLogs(data.logs ?? []);
      setNotice(`Loaded ${data.logs?.length ?? 0} receipts.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <div>
      <p className="label">Settings</p>
      <h1 className="mt-2 font-serif text-3xl leading-tight">Engines, keys, and receipts.</h1>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">
        Every key is encrypted before it is stored. The app works without any of them: search
        falls back to Reddit and DuckDuckGo, covers to typographic SVG, PDFs to browser print.
      </p>

      <div className="mt-4 flex flex-wrap items-center gap-2 rounded-lg border border-[#BFDCCF] bg-accentSoft px-3 py-2.5">
        <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-accent">
          Keyless mode
        </span>
        <span className="text-xs leading-5 text-accent">{keylessBanner}</span>
      </div>

      <div className="mt-3 flex flex-wrap gap-2 text-[11px] text-muted">
        <span className="badge">{configured} providers configured</span>
        <span className="badge">{mode === "local" ? "Local storage" : "Supabase storage"}</span>
        <span className="badge">{supabaseAuth ? "Auth enabled" : "Auth not configured"}</span>
      </div>

      {error ? (
        <div className="mt-4 flex items-start justify-between gap-3 rounded-lg border border-[#E6C9C4] bg-[#FBF0EE] px-3 py-2.5 text-sm text-[#8C3A2B]">
          <span>{error}</span>
          <button type="button" className="text-xs font-semibold" onClick={() => setError(null)}>Dismiss</button>
        </div>
      ) : null}
      {notice ? (
        <div className="mt-4 flex items-start justify-between gap-3 rounded-lg border border-[#BFDCCF] bg-accentSoft px-3 py-2.5 text-sm text-accent">
          <span>{notice}</span>
          <button type="button" className="text-xs font-semibold" onClick={() => setNotice(null)}>Dismiss</button>
        </div>
      ) : null}

      <div
        role="tablist"
        aria-label="Settings sections"
        className="mt-5 grid grid-cols-2 gap-1 rounded-xl border border-line bg-[#F4F1EC] p-1 sm:grid-cols-5"
      >
        {TABS.map((item) => (
          <button
            key={item.id}
            role="tab"
            type="button"
            aria-selected={tab === item.id}
            onClick={() => setTab(item.id)}
            className={cn(
              "min-h-11 rounded-lg px-2 text-xs font-semibold transition-colors sm:text-sm",
              tab === item.id ? "bg-paper text-ink shadow-card" : "text-muted hover:text-ink",
            )}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === "store" ? (
        <div className="mt-4 rounded-lg border border-[#BFDCCF] bg-accentSoft px-3 py-2.5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-accent">
            Preview works without a key
          </p>
          <p className="mt-1 text-xs leading-5 text-accent">
            Every ebook can be staged as a local Whop listing before you add a key. Add the key here
            to publish or sync that listing live and read real sales. The key is encrypted with
            AES-256-GCM before storage and is never sent to the browser.
          </p>
        </div>
      ) : null}

      {tab !== "receipts" ? (
        <div className="mt-5 grid gap-3 lg:grid-cols-2">
          {byGroup(
            tab === "ai" ? "ai" : tab === "search" ? "search" : tab === "store" ? "store" : "media",
          ).map((meta) => (
            <ProviderCard
              key={meta.id}
              meta={meta}
              saved={keys.find((key) => key.provider === meta.id)}
              onKeys={setKeys}
              onError={setError}
              onNotice={setNotice}
            />
          ))}
        </div>
      ) : (
        <div className="mt-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold">AI execution receipts</p>
            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={() => void refreshLogs()}
              disabled={refreshing}
            >
              {refreshing ? "Refreshing…" : "Refresh receipts"}
            </button>
          </div>
          <p className="mt-1 text-xs leading-5 text-muted">
            One row per provider attempt, including failed hops, so the exact free engine behind
            every step is verifiable.
          </p>

          <div className="mt-3 overflow-hidden rounded-card border border-line bg-paper">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-xs">
                <thead className="bg-[#F7F5F1] text-[10px] uppercase tracking-[0.1em] text-muted">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Time (UTC)</th>
                    <th className="px-3 py-2 font-semibold">Engine</th>
                    <th className="px-3 py-2 font-semibold">Model</th>
                    <th className="px-3 py-2 font-semibold">Seat / task</th>
                    <th className="px-3 py-2 font-semibold">Latency</th>
                    <th className="px-3 py-2 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-3 py-6 text-center text-muted">
                        No attempts logged yet. Every research, plan, and chapter call writes a
                        receipt here.
                      </td>
                    </tr>
                  ) : (
                    logs.map((log) => (
                      <tr key={log.id} className="border-t border-line align-top">
                        <td className="whitespace-nowrap px-3 py-2 text-muted">{formatTime(log.createdAt)}</td>
                        <td className="px-3 py-2 font-medium">{log.provider}</td>
                        <td className="px-3 py-2 font-mono text-[11px]">{log.model}</td>
                        <td className="px-3 py-2 text-muted">{log.seat} · {log.taskName}</td>
                        <td className="whitespace-nowrap px-3 py-2 tabular-nums">{log.latencyMs} ms</td>
                        <td className="px-3 py-2">
                          <span
                            className={cn(
                              "inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold",
                              log.status === "success"
                                ? "border-[#BFDCCF] bg-accentSoft text-accent"
                                : "border-[#E6C9C4] bg-[#FBF0EE] text-[#8C3A2B]",
                            )}
                          >
                            {log.status}
                          </span>
                          {log.errorMessage ? (
                            <span className="mt-1 block max-w-[220px] text-[10px] leading-4 text-muted">
                              {log.errorMessage}
                            </span>
                          ) : null}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      <div className="mt-6 rounded-lg border border-line bg-[#F7F5F1] px-4 py-3 text-xs leading-5 text-muted">
        Keys pasted here override environment variables. The free pools are ordered Google →
        Cerebras → Groq → NVIDIA → OpenRouter → Cloudflare, with a burst 429 benching only the
        affected model for 45–60 seconds and daily exhaustion benched separately.
      </div>
    </div>
  );
}
