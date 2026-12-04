"use client";

import { useState } from "react";
import type { ProviderId, ProviderKeyPublic } from "@/lib/types";
import type { ProviderUiMeta } from "@/lib/settings";
import { cn } from "@/lib/cn";

interface Props {
  meta: ProviderUiMeta;
  saved: ProviderKeyPublic | undefined;
  onKeys: (keys: ProviderKeyPublic[]) => void;
  onError: (message: string | null) => void;
  onNotice: (message: string | null) => void;
}

async function json<T>(url: string, init?: RequestInit): Promise<T> {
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
    throw new Error((data as { error?: string } | null)?.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export function ProviderCard({ meta, saved, onKeys, onError, onNotice }: Props) {
  const [apiKey, setApiKey] = useState("");
  const [accountId, setAccountId] = useState(saved?.accountId ?? "");
  const [busy, setBusy] = useState<"save" | "test" | "remove" | "toggle" | null>(null);
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirmingRemove, setConfirmingRemove] = useState(false);

  const configured = Boolean(saved);
  const failed = Boolean(saved?.lastStatus?.startsWith("failed"));
  const paused = configured && saved?.isActive === false;

  async function save() {
    setBusy("save");
    setConfirmingRemove(false);
    onError(null);
    onNotice(null);
    setTestResult(null);
    try {
      const data = await json<{ keys: ProviderKeyPublic[]; saved: ProviderId }>(
        "/api/settings/keys",
        {
          method: "POST",
          body: JSON.stringify({
            provider: meta.id,
            apiKey: apiKey.trim(),
            accountId: meta.needsAccountId ? accountId.trim() : null,
          }),
        },
      );
      onKeys(data.keys);
      setApiKey("");
      onNotice(`${meta.label} key saved and encrypted.`);
    } catch (error) {
      onError(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(null);
    }
  }

  async function test() {
    setBusy("test");
    setConfirmingRemove(false);
    onError(null);
    onNotice(null);
    try {
      const data = await json<{
        ok: boolean;
        status: string;
        detail: string | null;
        keys: ProviderKeyPublic[];
      }>("/api/settings/keys/test", {
        method: "POST",
        body: JSON.stringify({ provider: meta.id }),
      });
      onKeys(data.keys);
      setTestResult({ ok: data.ok, text: `${data.status}${data.detail ? ` — ${data.detail}` : ""}` });
      if (data.ok) onNotice(`${meta.label}: ${data.status}`);
      else onError(`${meta.label}: ${data.status}${data.detail ? ` — ${data.detail}` : ""}`);
    } catch (error) {
      onError(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(null);
    }
  }

  async function toggleActive() {
    if (!saved) return;
    setBusy("toggle");
    setConfirmingRemove(false);
    onError(null);
    onNotice(null);
    try {
      const data = await json<{ keys: ProviderKeyPublic[] }>("/api/settings/keys", {
        method: "PATCH",
        body: JSON.stringify({ provider: meta.id, isActive: !saved.isActive }),
      });
      onKeys(data.keys);
      onNotice(`${meta.label} ${saved.isActive ? "paused" : "resumed"}.`);
    } catch (error) {
      onError(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    setBusy("remove");
    setConfirmingRemove(false);
    onError(null);
    try {
      const data = await json<{ keys: ProviderKeyPublic[] }>(
        `/api/settings/keys?provider=${encodeURIComponent(meta.id)}`,
        { method: "DELETE" },
      );
      onKeys(data.keys);
      setTestResult(null);
      onNotice(`${meta.label} key removed.`);
    } catch (error) {
      onError(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(null);
    }
  }

  return (
    <article className="card min-w-0 max-w-full overflow-hidden p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={cn(
                "h-2 w-2 rounded-full",
                !configured
                  ? "bg-[#C9C4BA]"
                  : paused
                    ? "bg-[#C29A4A]"
                    : failed
                      ? "bg-[#B4553F]"
                      : "bg-accent",
              )}
            />
            <h3 className="min-w-0 break-words text-sm font-semibold">{meta.label}</h3>
            {configured ? (
              <span className={paused ? "badge" : "badge-accent"}>
                ● {paused ? "Paused" : "Connected"}
              </span>
            ) : (
              <span className="badge">Not configured</span>
            )}
            {configured && saved?.source === "env" ? <span className="badge">Env</span> : null}
          </div>
          <p className="mt-1 text-xs leading-5 text-muted">{meta.blurb}</p>
        </div>
        <a
          href={meta.docsUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 items-center text-[11px] font-semibold text-accent underline decoration-accent/40"
        >
          Get key ↗
        </a>
      </div>

      {configured ? (
        <div className="mt-3 space-y-1 rounded-lg border border-line bg-[#F8F6F2] px-3 py-2 text-[11px] leading-5">
          <p className="break-all font-mono text-ink">{saved?.maskedKey}</p>
          {saved?.accountId ? <p className="text-muted">Account: {saved.accountId}</p> : null}
          {saved?.lastStatus ? (
            <p className={failed ? "text-[#8C3A2B]" : "text-muted"}>{saved.lastStatus}</p>
          ) : null}
          {saved?.cooldownUntil ? (
            <p className="text-[#7A5A25]">Cooling down until {saved.cooldownUntil}</p>
          ) : null}
        </div>
      ) : null}

      <div className="mt-3 space-y-2">
        <div>
          <label htmlFor={`key-${meta.id}`} className="label">
            {configured ? "Replace key" : "API key"}
          </label>
          <input
            id={`key-${meta.id}`}
            type="password"
            autoComplete="off"
            className="input mt-1"
            value={apiKey}
            onChange={(event) => setApiKey(event.target.value)}
            placeholder={meta.keyPlaceholder}
          />
        </div>
        {meta.needsAccountId ? (
          <div>
            <label htmlFor={`account-${meta.id}`} className="label">Account ID</label>
            <input
              id={`account-${meta.id}`}
              className="input mt-1"
              value={accountId}
              onChange={(event) => setAccountId(event.target.value)}
              placeholder="Cloudflare account ID"
            />
          </div>
        ) : null}
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          className="btn-primary"
          onClick={() => void save()}
          disabled={busy !== null || !apiKey.trim()}
        >
          {busy === "save" ? "Saving…" : "Save key"}
        </button>
        <button
          type="button"
          className="btn-secondary"
          onClick={() => void test()}
          disabled={busy !== null || !configured}
        >
          {busy === "test" ? "Testing…" : "Test"}
        </button>
        {configured ? (
          <button
            type="button"
            className="btn-secondary"
            onClick={() => void toggleActive()}
            disabled={busy !== null}
          >
            {busy === "toggle" ? "Saving…" : paused ? "Resume" : "Pause"}
          </button>
        ) : null}
        {configured && saved?.source === "workspace" ? (
          confirmingRemove ? (
            <>
              <button
                type="button"
                className="btn-secondary border-[#E6C9C4] text-[#8C3A2B]"
                onClick={() => void remove()}
                disabled={busy !== null}
              >
                {busy === "remove" ? "Removing…" : "Confirm remove"}
              </button>
              <button
                type="button"
                className="btn-ghost"
                onClick={() => setConfirmingRemove(false)}
                disabled={busy !== null}
              >
                Cancel
              </button>
            </>
          ) : (
            <button
              type="button"
              className="btn-ghost text-[#8C3A2B]"
              onClick={() => setConfirmingRemove(true)}
              disabled={busy !== null}
            >
              Remove
            </button>
          )
        ) : null}
      </div>

      {testResult ? (
        <p
          className={cn(
            "mt-2 rounded-md px-2.5 py-1.5 text-[11px] leading-5",
            testResult.ok ? "bg-accentSoft text-accent" : "bg-[#FBF0EE] text-[#8C3A2B]",
          )}
        >
          {testResult.text}
        </p>
      ) : null}
      <p className="mt-2 text-[10px] text-muted">{meta.freeTier} · stored encrypted with AES-256-GCM.</p>
    </article>
  );
}
