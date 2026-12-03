"use client";

import { useEffect, useRef, useState } from "react";
import type { ExecutionLog, ProviderKeyPublic } from "@/lib/types";
import type { ProviderUiMeta } from "@/lib/settings";
import { cn } from "@/lib/cn";
import { AdaptiveSheet } from "@/components/ui/AdaptiveSheet";
import { HorizontalChipTabs } from "@/components/ui/HorizontalChipTabs";
import { PageHeader } from "@/components/ui/PageHeader";
import { usePersistedViewState } from "@/lib/ui/usePersistedViewState";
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
  initialTab,
}: {
  providers: ProviderUiMeta[];
  initialKeys: ProviderKeyPublic[];
  initialLogs: ExecutionLog[];
  mode: "local" | "supabase";
  supabaseAuth: boolean;
  keylessBanner: string;
  initialTab?: SettingsTab;
}) {
  const [view, setView] = usePersistedViewState("kwyre:settings:view", {
    tab: (initialTab ?? "ai") as SettingsTab,
    receiptFilter: "all" as "all" | "success" | "failed",
  });
  const appliedTabRef = useRef<SettingsTab | null>(null);
  useEffect(() => {
    if (!initialTab || appliedTabRef.current === initialTab) return;
    appliedTabRef.current = initialTab;
    setView((previous) =>
      previous.tab === initialTab ? previous : { ...previous, tab: initialTab },
    );
  }, [initialTab, setView]);
  const tab = view.tab;
  const setTab = (next: SettingsTab) => setView((previous) => ({ ...previous, tab: next }));
  const [keys, setKeys] = useState(initialKeys);
  const [logs, setLogs] = useState(initialLogs);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [receiptDetail, setReceiptDetail] = useState<ExecutionLog | null>(null);

  const byGroup = (group: ProviderUiMeta["group"]) =>
    providers.filter((provider) => provider.group === group);
  const configured = keys.filter((key) => key.isActive).length;

  const visibleLogs = logs.filter((log) =>
    view.receiptFilter === "success"
      ? log.status === "success"
      : view.receiptFilter === "failed"
        ? log.status !== "success"
        : true,
  );
  const receiptCounts = {
    all: logs.length,
    success: logs.filter((log) => log.status === "success").length,
    failed: logs.filter((log) => log.status !== "success").length,
  };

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
      <PageHeader
        title="Engines, keys, and receipts."
        subtitle="Every key is encrypted with AES-256-GCM before it is stored. The app works without any of them: search falls back to Reddit and DuckDuckGo, covers to typographic SVG, PDFs to browser print."
        secondary={
          tab !== "receipts" ? (
            <button
              type="button"
              className="btn-secondary w-full sm:w-auto"
              onClick={() => setTab("receipts")}
            >
              Live Receipts
            </button>
          ) : (
            <button
              type="button"
              className="btn-secondary w-full sm:w-auto"
              onClick={() => void refreshLogs()}
              disabled={refreshing}
            >
              {refreshing ? "Refreshing…" : "Refresh Receipts"}
            </button>
          )
        }
      />

      <div className="mt-4 flex flex-wrap items-center gap-2 text-[11px] text-muted">
        <span className={configured > 0 ? "badge-accent" : "badge"}>
          ● {configured > 0 ? `${configured} connected` : "No keys yet"}
        </span>
        <span className="badge">{mode === "local" ? "Local storage" : "Supabase storage"}</span>
        <span className="badge">{supabaseAuth ? "Auth enabled" : "Auth not configured"}</span>
        <span className="badge">{logs.filter((log) => log.status === "success").length} successful calls</span>
      </div>

      {configured === 0 ? (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-[#BFDCCF] bg-accentSoft px-3 py-2.5">
          <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-accent">
            Keyless mode
          </span>
          <span className="text-xs leading-5 text-accent">{keylessBanner}</span>
        </div>
      ) : null}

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

      <HorizontalChipTabs
        className="mt-5"
        value={tab}
        onChange={(next) => setTab(next as SettingsTab)}
        tabs={TABS.map((item) => ({
          id: item.id,
          label: item.label,
          count:
            item.id === "receipts"
              ? logs.length
              : keys.filter((key) =>
                  item.id === "ai"
                    ? byGroup("ai").some((meta) => meta.id === key.provider && key.isActive)
                    : item.id === "search"
                      ? byGroup("search").some((meta) => meta.id === key.provider)
                      : item.id === "media"
                        ? byGroup("media").some((meta) => meta.id === key.provider)
                        : byGroup("store").some((meta) => meta.id === key.provider),
                ).length,
        }))}
      />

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

          <HorizontalChipTabs
            className="mt-3"
            value={view.receiptFilter}
            onChange={(next) =>
              setView((previous) => ({
                ...previous,
                receiptFilter: next as "all" | "success" | "failed",
              }))
            }
            tabs={[
              { id: "all", label: "All", count: receiptCounts.all },
              { id: "success", label: "Success", count: receiptCounts.success },
              { id: "failed", label: "Failed", count: receiptCounts.failed },
            ]}
          />

          <div className="mt-3 hidden overflow-hidden rounded-card border border-line bg-paper md:block">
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
                  {visibleLogs.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-3 py-6 text-center text-muted">
                        No attempts logged yet. Every research, plan, and chapter call writes a
                        receipt here.
                      </td>
                    </tr>
                  ) : (
                                          visibleLogs.map((log) => (
                      <tr
                        key={log.id}
                        className="cursor-pointer border-t border-line align-top hover:bg-[#FAF8F5]"
                        onClick={() => setReceiptDetail(log)}
                      >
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

          <div className="mt-3 divide-y divide-[#ECEAE4] overflow-hidden rounded-2xl border border-line bg-white md:hidden">
            {visibleLogs.length === 0 ? (
              <p className="px-4 py-6 text-center text-xs text-muted">
                No attempts in this view. Every research, plan, and chapter call writes a receipt here.
              </p>
            ) : (
              visibleLogs.map((log) => (
                <button
                  key={log.id}
                  type="button"
                  onClick={() => setReceiptDetail(log)}
                  className="flex min-h-[56px] w-full flex-col gap-1 px-4 py-3 text-left transition-colors active:bg-tint"
                >
                  <div className="flex w-full items-start justify-between gap-2">
                    <span className="min-w-0 truncate text-sm font-semibold text-ink">
                      {log.provider} · {log.model}
                    </span>
                    <span
                      className={cn(
                        "shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold",
                        log.status === "success"
                          ? "border-[#BFDCCF] bg-accentSoft text-accent"
                          : "border-[#E6C9C4] bg-[#FBF0EE] text-[#8C3A2B]",
                      )}
                    >
                      {log.status}
                    </span>
                  </div>
                  <span className="min-w-0 truncate text-[11px] text-muted">
                    {formatTime(log.createdAt)} · {log.seat} · {log.latencyMs} ms
                  </span>
                </button>
              ))
            )}
          </div>

          <AdaptiveSheet
            open={Boolean(receiptDetail)}
            onClose={() => setReceiptDetail(null)}
            title="Execution receipt"
          >
            {receiptDetail ? (
              <dl className="space-y-2.5 text-sm">
                {[
                  ["Time (UTC)", formatTime(receiptDetail.createdAt)],
                  ["Engine", receiptDetail.provider],
                  ["Model", receiptDetail.model],
                  ["Seat / task", `${receiptDetail.seat} · ${receiptDetail.taskName}`],
                  ["Latency", `${receiptDetail.latencyMs} ms`],
                  ["Status", receiptDetail.status],
                ].map(([label, value]) => (
                  <div key={label} className="flex min-w-0 items-start justify-between gap-3">
                    <dt className="shrink-0 text-[11px] font-semibold uppercase tracking-[0.1em] text-muted">
                      {label}
                    </dt>
                    <dd className="min-w-0 break-words text-right text-ink">{value}</dd>
                  </div>
                ))}
                {receiptDetail.errorMessage ? (
                  <div>
                    <dt className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted">
                      Diagnostics
                    </dt>
                    <dd className="mt-1 whitespace-pre-wrap break-words rounded-lg border border-[#E6C9C4] bg-[#FBF0EE] px-3 py-2 text-xs leading-5 text-[#8C3A2B]">
                      {receiptDetail.errorMessage}
                    </dd>
                  </div>
                ) : null}
              </dl>
            ) : null}
          </AdaptiveSheet>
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
